// Data sources. Each one takes (widgetOptions, secrets) and returns plain JSON for a widget.
// To add a source, export another async function here with the same shape.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) HomeDashboard/0.1' };

async function getJson(url, headers = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { ...UA, ...headers } });
  } catch (err) {
    // Node's "fetch failed" hides the real reason (no internet, DNS, firewall); surface it.
    throw new Error(`Can't reach ${new URL(url).host} (${err.cause?.code || err.cause?.message || err.message})`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText} from ${new URL(url).host}${body ? `: ${body.slice(0, 160)}` : ''}`);
  }
  return { json: await res.json(), headers: res.headers };
}

// ---------- Weather (Open-Meteo, no API key) ----------
const geoCache = new Map();

const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// Accepts "Chicago", "Vincennes, IN", "Paris, France" or "Springfield, Illinois".
// Open-Meteo only searches the city name, so the part after the comma is used to pick the right match.
async function geocode(location) {
  if (geoCache.has(location)) return geoCache.get(location);
  const [city, ...rest] = location.split(',').map((p) => p.trim()).filter(Boolean);
  const region = rest.join(' ').toLowerCase();
  const regionFull = (US_STATES[region.toUpperCase()] || region).toLowerCase();
  const { json } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=20&language=en&format=json`);
  const results = json.results || [];
  const hit = !region ? results[0] : results.find((r) => [r.admin1, r.country, r.country_code]
    .filter(Boolean).some((v) => v.toLowerCase() === regionFull || v.toLowerCase() === region));
  if (!hit) throw new Error(`Could not find location "${location}"`);
  const place = { lat: hit.latitude, lon: hit.longitude, name: [hit.name, hit.admin1].filter(Boolean).join(', ') };
  geoCache.set(location, place);
  return place;
}

// Place search for the Settings menu: up to 8 matches for a name such as "Vincennes" or "Vincennes, IN".
async function searchPlaces(q) {
  const [city, ...rest] = q.split(',').map((p) => p.trim()).filter(Boolean);
  if (!city) return [];
  const region = rest.join(' ').toLowerCase();
  const regionFull = (US_STATES[region.toUpperCase()] || region).toLowerCase();
  const { json } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=20&language=en&format=json`);
  let results = json.results || [];
  if (region) {
    const matching = results.filter((r) => [r.admin1, r.country, r.country_code]
      .filter(Boolean).some((v) => v.toLowerCase() === regionFull || v.toLowerCase() === region));
    if (matching.length) results = matching;
  }
  return results.slice(0, 8).map((r) => ({
    name: [r.name, r.admin1 && r.admin1 !== r.name ? r.admin1 : null, r.country_code === 'US' ? null : r.country].filter(Boolean).join(', '),
    detail: [r.admin2, r.country].filter(Boolean).join(', '),
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

// A widget's location: latitude + longitude if given, otherwise a place name.
async function resolvePlace(opts) {
  return opts.latitude != null
    ? { lat: Number(opts.latitude), lon: Number(opts.longitude), name: opts.label || opts.location || '' }
    : geocode(opts.location || 'New York');
}

// Open-Meteo gives times like "2026-12-03T07:05" in the place's own time zone.
function localTime(str, offsetSec) {
  if (!str) return null;
  const t = Date.parse(`${str}:00Z`);
  return Number.isNaN(t) ? null : t - (offsetSec || 0) * 1000;
}

async function weather(opts) {
  const place = await resolvePlace(opts);
  const imperial = (opts.units || 'imperial') === 'imperial';
  const params = new URLSearchParams({
    latitude: place.lat,
    longitude: place.lon,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    temperature_unit: imperial ? 'fahrenheit' : 'celsius',
    wind_speed_unit: imperial ? 'mph' : 'kmh',
    timezone: 'auto',
    forecast_days: String(Math.min(Math.max((opts.days || 4) + 1, 1), 16)),
  });
  const { json } = await getJson(`https://api.open-meteo.com/v1/forecast?${params}`);
  const c = json.current;
  const d = json.daily;
  return {
    place: opts.label || place.name,
    units: imperial ? { temp: '°F', wind: 'mph' } : { temp: '°C', wind: 'km/h' },
    current: {
      temp: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      wind: c.wind_speed_10m,
      code: c.weather_code,
      isDay: !!c.is_day,
      // Today's sunrise and sunset as times (ms), for the live weather theme.
      sunrise: localTime(d.sunrise?.[0], json.utc_offset_seconds),
      sunset: localTime(d.sunset?.[0], json.utc_offset_seconds),
    },
    // Today, for the spoken weather briefing.
    today: {
      code: d.weather_code[0],
      high: d.temperature_2m_max[0],
      low: d.temperature_2m_min[0],
      precip: d.precipitation_probability_max?.[0] ?? null,
    },
    daily: d.time.map((date, i) => ({
      date,
      code: d.weather_code[i],
      high: d.temperature_2m_max[i],
      low: d.temperature_2m_min[i],
      precip: d.precipitation_probability_max?.[i] ?? null,
    })).slice(1, (opts.days || 4) + 1),
  };
}

// ---------- Stocks (Yahoo Finance by default, Finnhub if a key is set) ----------
async function yahooQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m&includePrePost=false`;
  const { json } = await getJson(url);
  const r = json.chart?.result?.[0];
  if (!r) throw new Error(json.chart?.error?.description || 'No data');
  const m = r.meta;
  const prev = m.chartPreviousClose ?? m.previousClose;
  const price = m.regularMarketPrice;
  const closes = (r.indicators?.quote?.[0]?.close || []).filter((v) => v != null);
  return {
    symbol,
    name: m.shortName || m.longName || symbol,
    price,
    change: price - prev,
    changePct: prev ? ((price - prev) / prev) * 100 : 0,
    currency: m.currency,
    spark: closes,
    prevClose: prev,
  };
}

async function finnhubQuote(symbol, key) {
  const { json } = await getJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`);
  return { symbol, name: symbol, price: json.c, change: json.d, changePct: json.dp, spark: [], prevClose: json.pc };
}

async function stocks(opts, secrets) {
  const key = secrets.stocks?.finnhubApiKey;
  const symbols = opts.symbols || [];
  const results = await Promise.all(symbols.map(async (s) => {
    try {
      return await (key ? finnhubQuote(s, key) : yahooQuote(s));
    } catch (err) {
      return { symbol: s, error: err.message };
    }
  }));
  return { quotes: results, provider: key ? 'Finnhub' : 'Yahoo Finance' };
}

// ---------- SolarWinds Service Desk ----------
async function solarwinds(opts, secrets) {
  const sw = secrets.solarwinds || {};
  if (!sw.apiToken) return { notConfigured: true };
  const host = (sw.region || 'us').toLowerCase() === 'eu' ? 'apieu.samanage.com' : 'api.samanage.com';
  const query = sw.query || 'per_page=25&sort_by=created_at&sort_order=DESC';
  const { json, headers } = await getJson(`https://${host}/incidents.json?${query}`, {
    'X-Samanage-Authorization': `Bearer ${sw.apiToken}`,
    Accept: 'application/vnd.samanage.v2.1+json',
  });
  const list = Array.isArray(json) ? json : [];
  const tickets = list.slice(0, opts.maxTickets || 8).map((t) => ({
    number: t.number,
    title: t.name,
    state: t.state,
    priority: t.priority,
    assignee: t.assignee?.name || t.assignee?.email || null,
    requester: t.requester?.name || null,
    createdAt: t.created_at,
    dueAt: t.due_at || null,
  }));
  const total = Number(headers.get('x-total-count')) || list.length;
  const byPriority = {};
  for (const t of list) byPriority[t.priority || 'None'] = (byPriority[t.priority || 'None'] || 0) + 1;
  return { tickets, total, byPriority };
}

// ---------- Lofi radio ----------
// Returns what's playing on the selected station (if it has a metadata URL)
// and any music files in the optional local folder.
const AUDIO = /\.(mp3|ogg|oga|opus|m4a|aac|flac|wav)$/i;

async function lofi(opts) {
  const station = (opts.stations || [])[opts.stationIndex || 0] || null;
  let nowPlaying = null;
  if (station?.nowPlayingUrl) {
    try {
      const { json } = await getJson(station.nowPlayingUrl);
      // SomaFM format: { songs: [{ title, artist, album }] }
      const song = json.songs?.[0] || json;
      if (song?.title) nowPlaying = { title: song.title, artist: song.artist || '', album: song.album || '' };
    } catch { /* metadata is optional, the stream still plays */ }
  }
  let localTracks = [];
  if (opts.localFolder && fs.existsSync(opts.localFolder)) {
    localTracks = fs.readdirSync(opts.localFolder)
      .filter((f) => AUDIO.test(f))
      .sort()
      .map((f) => ({ name: f.replace(AUDIO, ''), url: pathToFileURL(path.join(opts.localFolder, f)).href }));
  }
  return { nowPlaying, localTracks };
}

// ---------- World radio (Radio Browser, a free community directory, no key) ----------
// https://www.radio-browser.info - tries several mirrors in case one is down.
const RB_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];
let rbHost = 0;

async function radioBrowser(pathAndQuery) {
  let lastErr;
  for (let i = 0; i < RB_HOSTS.length; i++) {
    const host = RB_HOSTS[(rbHost + i) % RB_HOSTS.length];
    try {
      const { json } = await getJson(`https://${host}${pathAndQuery}`);
      rbHost = (rbHost + i) % RB_HOSTS.length;
      return json;
    } catch (err) { lastErr = err; }
  }
  throw lastErr;
}

const stationInfo = (s) => ({
  id: s.stationuuid,
  name: (s.name || '').trim(),
  url: s.url_resolved || s.url,
  favicon: s.favicon || null,
  country: s.country,
  countryCode: s.countrycode,
  state: s.state,
  tags: (s.tags || '').split(',').filter(Boolean).slice(0, 3),
  codec: s.codec,
  bitrate: s.bitrate,
});

// options.action: "countries" | "search" | "click"
async function worldradio(opts) {
  if (opts.action === 'countries') {
    const list = await radioBrowser('/json/countries?order=stationcount&reverse=true&hidebroken=true');
    return list.filter((c) => c.stationcount >= 5 && c.iso_3166_1)
      .map((c) => ({ code: c.iso_3166_1, name: c.name, count: c.stationcount }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  if (opts.action === 'click' && opts.id) {
    // Tells the directory a station was played, which keeps its popularity ranking useful.
    await radioBrowser(`/json/url/${encodeURIComponent(opts.id)}`).catch(() => {});
    return true;
  }
  const q = new URLSearchParams({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: String(opts.limit || 60) });
  if (opts.countryCode) q.set('countrycode', opts.countryCode);
  if (opts.tag) q.set('tag', opts.tag.toLowerCase());
  if (opts.name) q.set('name', opts.name);
  const list = await radioBrowser(`/json/stations/search?${q}`);
  // Skip HLS-only streams, which the built-in player can't play.
  return list.filter((s) => !s.hls && (s.url_resolved || s.url)).map(stationInfo);
}

// ---------- Flight radar and space & sky (in their own files) ----------
const { flights: flightsImpl } = require('./flights');
const { sky: skyImpl } = require('./space');

const flights = (opts, secrets) => flightsImpl(opts, secrets, { resolvePlace, getJson });
const sky = (opts, secrets) => skyImpl(opts, secrets, { resolvePlace, getJson });

// ---------- Sports, radar, crypto, gas, photos and Spotify (in their own files) ----------
const extras = require('./extras');
const photosImpl = require('./photos');
const spotifyImpl = require('./spotify');
const haImpl = require('./homeassistant');
const calendarImpl = require('./calendar');
const networkImpl = require('./network');
const portainerImpl = require('./portainer');
const verseImpl = require('./verse');
const f1Impl = require('./f1');
const lyricsImpl = require('./lyrics');

const helpers = { resolvePlace, getJson };
const sports = (opts, secrets) => extras.sports(opts, secrets, helpers);
const radar = (opts, secrets) => extras.radar(opts, secrets, helpers);
const crypto = (opts, secrets) => extras.crypto(opts, secrets, helpers);
const gas = (opts) => extras.gas(opts);
const photos = async (opts) => photosImpl.listPhotos(opts.folder);
const spotify = (opts) => spotifyImpl.nowPlaying(opts);
// What's playing on Spotify plus its lyrics, for karaoke mode and the Lyrics widget.
// A lyrics problem never hides the song: it comes back as lyrics.error instead.
const lyrics = async () => {
  const np = await spotifyImpl.nowPlaying({});
  if (!np.title || np.episode) return np;
  let words;
  try { words = await lyricsImpl.forSong(np); } catch (err) { words = { found: false, error: err.message }; }
  return { ...np, lyrics: words };
};
const homeassistant = (opts) => haImpl.homeassistant(opts);
const calendar = (opts) => calendarImpl.calendar(opts);
const network = (opts) => networkImpl.network(opts);
const server = () => portainerImpl.server();
const verse = (opts) => verseImpl.verse(opts);
const f1 = (opts, secrets) => f1Impl.f1(opts, secrets, helpers);
const sportsTeams = (league) => extras.sportsTeams(league, helpers);
const cryptoSearch = (q) => extras.cryptoSearch(q, helpers);

module.exports = {
  weather, stocks, solarwinds, lofi, worldradio, flights, sky, sports, radar, crypto, gas, photos, spotify, lyrics, homeassistant,
  calendar, network, server, verse, f1,
  searchPlaces, sportsTeams, cryptoSearch,
};
