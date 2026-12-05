// Song lyrics for karaoke mode, from LRCLIB (lrclib.net): a free, open lyrics library with time-synced lyrics.
// No account or key is needed. Only the song's title, artist, album and length are sent.
// Lyrics are kept in memory, so each song is looked up once (plus once more later if it wasn't found).

const pkg = require('../package.json');

const API = 'https://lrclib.net/api';
const UA = `Lawless-Dashboard/${pkg.version}`;
const cache = new Map(); // key -> { at, value }
const pending = new Map(); // key -> Promise, so two widgets asking at once share one lookup
const MAX = 60;
const MISS_RETRY_MS = 30 * 60e3; // a song that wasn't found is tried again after half an hour

async function getJson(pathname, params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
  let res;
  try {
    res = await fetch(`${API}${pathname}?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
  } catch (err) {
    throw new Error(`Can't reach lrclib.net for lyrics (${err.cause?.code || err.name || err.message})`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The lyrics service answered ${res.status}, trying again shortly`);
  return res.json();
}

// "[01:23.45] words" -> [{ t: 83.45, text: 'words' }], sorted. A line can carry several times ("[00:12][01:40] chorus").
function parseLrc(lrc) {
  const lines = [];
  let offset = 0;
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (off) { offset = Number(off[1]) / 1000; continue; }
    const times = [];
    let rest = raw;
    let m;
    while ((m = rest.match(/^\s*\[(\d+):(\d+(?:[.:]\d+)?)\]/))) {
      times.push(Number(m[1]) * 60 + Number(m[2].replace(':', '.')));
      rest = rest.slice(m[0].length);
    }
    if (!times.length) continue;
    const text = rest.replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim(); // drop word-level times from "enhanced" LRC
    for (const t of times) lines.push({ t: Math.max(0, t - offset), text });
  }
  lines.sort((a, b) => a.t - b.t);
  // Blank lines mark instrumental breaks (shown as "♪"). Keep one, not a run of them.
  return lines.filter((l, i) => l.text || i === 0 || lines[i - 1].text);
}

// Spotify titles often carry extras that lyric libraries don't: "Song - Remastered 2011", "Song (feat. X)".
function cleanTitle(title) {
  return String(title || '')
    .replace(/\s+-\s+.*\b(remaster(ed)?|live|version|edit|mix|mono|stereo|demo|acoustic|deluxe|bonus)\b.*$/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, '')
    .trim();
}

function shape(hit, how) {
  if (!hit) return { found: false };
  return {
    found: true,
    instrumental: !!hit.instrumental,
    synced: hit.syncedLyrics ? parseLrc(hit.syncedLyrics) : null,
    plain: hit.plainLyrics ? String(hit.plainLyrics).split(/\r?\n/) : null,
    how,
  };
}

async function lookup({ title, artist, album, duration }) {
  const secs = duration ? Math.round(duration / 1000) : null;
  const firstArtist = String(artist || '').split(',')[0].trim();
  // 1. Exact match on title, artist, album and length (LRCLIB allows a couple of seconds either way).
  const exact = await getJson('/get', { track_name: title, artist_name: firstArtist, album_name: album, duration: secs });
  if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) return shape(exact, 'exact');
  // 2. Search by cleaned-up title and artist, and take the closest length, preferring synced lyrics.
  const list = await getJson('/search', { track_name: cleanTitle(title), artist_name: firstArtist });
  if (!Array.isArray(list) || !list.length) return shape(exact, 'exact');
  const near = (h) => (secs && h.duration ? Math.abs(h.duration - secs) : 0);
  const usable = list.filter((h) => near(h) <= 8 && (h.syncedLyrics || h.plainLyrics || h.instrumental));
  usable.sort((a, b) => (!!b.syncedLyrics - !!a.syncedLyrics) || near(a) - near(b));
  return shape(usable[0] || exact, 'search');
}

// Lyrics for one song: { found, instrumental, synced: [{ t, text }] | null, plain: [line] | null }.
async function forSong(song) {
  if (!song?.title) return { found: false };
  const key = [song.title, song.artist, song.album, Math.round((song.duration || 0) / 2000)].join('\u0000').toLowerCase();
  const hit = cache.get(key);
  if (hit && (hit.value.found || Date.now() - hit.at < MISS_RETRY_MS)) {
    cache.delete(key); cache.set(key, hit); // most recently used last
    return hit.value;
  }
  if (pending.has(key)) return pending.get(key);
  const p = lookup(song).then((value) => {
    cache.set(key, { at: Date.now(), value });
    while (cache.size > MAX) cache.delete(cache.keys().next().value);
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

module.exports = { forSong, parseLrc, cleanTitle };
