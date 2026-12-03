// Data for the sports, weather radar, crypto and gas price widgets. No API keys needed.
// Each export takes (options, secrets, helpers) like the sources in sources.js.

const cache = new Map();
// Remembers a result for `ttl` ms so several widgets (or quick refreshes) share one request.
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

// ---------- Sports (ESPN's public site feed) ----------
const LEAGUES = {
  nfl: { name: 'NFL', path: 'football/nfl' },
  nba: { name: 'NBA', path: 'basketball/nba' },
  mlb: { name: 'MLB', path: 'baseball/mlb' },
  nhl: { name: 'NHL', path: 'hockey/nhl' },
  wnba: { name: 'WNBA', path: 'basketball/wnba' },
  mls: { name: 'MLS', path: 'soccer/usa.1' },
  epl: { name: 'Premier League', path: 'soccer/eng.1' },
  ncaaf: { name: 'College Football', path: 'football/college-football' },
  ncaam: { name: "Men's College Basketball", path: 'basketball/mens-college-basketball' },
  ncaaw: { name: "Women's College Basketball", path: 'basketball/womens-college-basketball' },
};
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';

const logoOf = (t) => t?.logo || t?.logos?.[0]?.href || null;
const scoreOf = (s) => (s == null ? null : typeof s === 'object' ? (s.displayValue ?? s.value ?? null) : s);

// Turns an ESPN event into { state, detail, date, home, away } from the followed team's side.
function gameInfo(ev, teamId) {
  const comp = ev?.competitions?.[0];
  if (!comp) return null;
  const status = comp.status?.type || ev.status?.type || {};
  const side = (c) => ({
    id: String(c.team?.id ?? c.id ?? ''),
    abbr: c.team?.abbreviation || '',
    name: c.team?.shortDisplayName || c.team?.displayName || '',
    logo: logoOf(c.team),
    score: scoreOf(c.score),
    winner: c.winner === true,
    homeAway: c.homeAway,
  });
  const sides = (comp.competitors || []).map(side);
  const us = sides.find((s) => s.id === String(teamId)) || sides[0];
  const them = sides.find((s) => s !== us) || null;
  return {
    id: String(ev.id),
    date: ev.date || comp.date,
    state: status.state || 'pre', // pre, in or post
    detail: status.shortDetail || status.detail || '',
    us,
    them,
    home: us?.homeAway !== 'away',
  };
}

async function sports(opts, _secrets, { getJson }) {
  const teams = (opts.teams || []).filter((t) => LEAGUES[t.league] && t.id);
  if (!teams.length) return { teams: [], notConfigured: true };

  const board = (league) => cached(`sb:${league}`, 30e3, async () =>
    (await getJson(`${ESPN}/${LEAGUES[league].path}/scoreboard`)).json.events || []);

  const one = async ({ league, id }) => {
    const base = `${ESPN}/${LEAGUES[league].path}/teams/${encodeURIComponent(id)}`;
    const [teamRes, schedRes, events] = await Promise.all([
      cached(`team:${league}:${id}`, 15 * 60e3, async () => (await getJson(base)).json.team),
      cached(`sched:${league}:${id}`, 10 * 60e3, async () => (await getJson(`${base}/schedule`)).json.events || [])
        .catch(() => []),
      board(league).catch(() => []),
    ]);
    const t = teamRes || {};
    const games = schedRes.map((e) => gameInfo(e, t.id || id)).filter(Boolean);
    // Today's scoreboard has live scores; the schedule only updates every few minutes.
    const todays = events.filter((e) => e.competitions?.[0]?.competitors?.some((c) => String(c.team?.id ?? c.id) === String(t.id || id)))
      .map((e) => gameInfo(e, t.id || id));
    const live = todays.find((g) => g.state === 'in') || null;
    const now = Date.now();
    const done = [...games, ...todays.filter((g) => g.state === 'post')]
      .filter((g) => g.state === 'post').sort((a, b) => new Date(b.date) - new Date(a.date));
    const upcoming = [...todays.filter((g) => g.state === 'pre'), ...games.filter((g) => g.state === 'pre' && new Date(g.date) > now - 6 * 3600e3)]
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    const fromTeam = (t.nextEvent || []).map((e) => gameInfo(e, t.id || id)).filter(Boolean);
    return {
      league,
      leagueName: LEAGUES[league].name,
      id: String(t.id || id),
      abbr: t.abbreviation || '',
      name: t.displayName || t.name || String(id),
      short: t.shortDisplayName || t.name || t.abbreviation || String(id),
      logo: logoOf(t),
      color: t.color ? `#${t.color}` : null,
      record: t.record?.items?.find((r) => r.type === 'total')?.summary || t.record?.items?.[0]?.summary || '',
      standing: t.standingSummary || '',
      live: live || fromTeam.find((g) => g.state === 'in') || null,
      last: done[0] || fromTeam.find((g) => g.state === 'post') || null,
      next: upcoming[0] || fromTeam.find((g) => g.state === 'pre') || null,
    };
  };

  const out = await Promise.all(teams.map((t) => one(t).catch((err) => ({ league: t.league, id: t.id, name: t.name || t.id, error: err.message }))));
  return { teams: out };
}

// Team list for the Settings picker.
async function sportsTeams(league, { getJson }) {
  if (!LEAGUES[league]) throw new Error('Unknown league');
  return cached(`teams:${league}`, 24 * 3600e3, async () => {
    const { json } = await getJson(`${ESPN}/${LEAGUES[league].path}/teams?limit=1000`);
    const list = json.sports?.[0]?.leagues?.[0]?.teams || [];
    return list.map(({ team: t }) => ({ id: String(t.id), abbr: t.abbreviation, name: t.displayName, logo: logoOf(t) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

// ---------- Weather radar (RainViewer frames, CARTO map tiles) ----------
async function radar(opts, _secrets, { resolvePlace, getJson }) {
  const place = await resolvePlace(opts);
  const maps = await cached('rainviewer', 4 * 60e3, async () => (await getJson('https://api.rainviewer.com/public/weather-maps.json')).json);
  const frames = [...(maps.radar?.past || []), ...(maps.radar?.nowcast || []).map((f) => ({ ...f, nowcast: true }))]
    .map((f) => ({ time: f.time * 1000, path: f.path, nowcast: !!f.nowcast }));
  if (!frames.length) throw new Error('No radar images available right now');
  return {
    place: opts.label || place.name,
    lat: place.lat,
    lon: place.lon,
    host: maps.host || 'https://tilecache.rainviewer.com',
    frames,
  };
}

// ---------- Crypto (CoinGecko, no key) ----------
async function crypto(opts, _secrets, { getJson }) {
  const ids = (opts.coins || ['bitcoin', 'ethereum', 'solana']).map((c) => (typeof c === 'string' ? c : c.id)).filter(Boolean);
  if (!ids.length) return { coins: [], currency: 'usd' };
  const vs = (opts.currency || 'usd').toLowerCase();
  const q = new URLSearchParams({ vs_currency: vs, ids: ids.join(','), sparkline: 'true', price_change_percentage: '24h' });
  const list = await cached(`cg:${vs}:${ids.join(',')}`, 60e3, async () => (await getJson(`https://api.coingecko.com/api/v3/coins/markets?${q}`)).json);
  const byId = new Map(list.map((c) => [c.id, c]));
  return {
    currency: vs,
    coins: ids.map((id) => byId.get(id)).filter(Boolean).map((c) => ({
      id: c.id,
      symbol: String(c.symbol || '').toUpperCase(),
      name: c.name,
      image: c.image,
      price: c.current_price,
      changePct: c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h ?? 0,
      // 7 days of hourly prices; the last 48 points are about the last two days.
      spark: (c.sparkline_in_7d?.price || []).slice(-48),
    })),
  };
}

async function cryptoSearch(q, { getJson }) {
  if (!q.trim()) return [];
  const { json } = await getJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q.trim())}`);
  return (json.coins || []).slice(0, 8).map((c) => ({ id: c.id, name: c.name, symbol: String(c.symbol || '').toUpperCase(), thumb: c.thumb, rank: c.market_cap_rank }));
}

// ---------- Gas prices (AAA state averages) ----------
const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// "Vincennes, Indiana" or "Vincennes, IN" -> "IN"
function stateFrom(name) {
  const parts = String(name || '').split(',').map((p) => p.trim());
  if (parts.length !== 2) return null; // US places are "City, State"; others also name a country
  for (const p of parts.slice(1)) {
    const up = p.toUpperCase();
    if (STATES[up]) return up;
    const hit = Object.entries(STATES).find(([, full]) => full.toLowerCase() === p.toLowerCase());
    if (hit) return hit[0];
  }
  return null;
}

const strip = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const money = (s) => { const m = /\$?\s*(\d+\.\d+)/.exec(s); return m ? Number(m[1]) : null; };

// Reads AAA's price table: rows Current / Yesterday / Week Ago / Month Ago / Year Ago,
// columns Regular / Mid-Grade / Premium / Diesel.
function parseTable(html) {
  const rows = {};
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const cells = (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(strip);
    if (cells.length < 5) continue;
    const label = cells[0].toLowerCase();
    const key = label.startsWith('current') ? 'current' : label.startsWith('yesterday') ? 'yesterday'
      : label.startsWith('week') ? 'week' : label.startsWith('month') ? 'month' : label.startsWith('year') ? 'year' : null;
    if (key && !rows[key]) rows[key] = { regular: money(cells[1]), midgrade: money(cells[2]), premium: money(cells[3]), diesel: money(cells[4]) };
  }
  return rows.current ? rows : null;
}

async function gas(opts) {
  const state = (opts.state && STATES[opts.state.toUpperCase()] ? opts.state.toUpperCase() : null)
    || stateFrom(opts.label) || stateFrom(opts.location);
  if (!state) throw new Error('Gas prices need a US location. Set one in Settings › Location.');
  const html = await cached(`aaa:${state}`, 30 * 60e3, async () => {
    let res;
    try {
      res = await fetch(`https://gasprices.aaa.com/?state=${state}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Accept: 'text/html' },
      });
    } catch (err) {
      throw new Error(`Can't reach gasprices.aaa.com (${err.cause?.code || err.message})`);
    }
    if (!res.ok) throw new Error(`${res.status} from gasprices.aaa.com`);
    return res.text();
  });
  // The first table is the state average; later ones are metro areas, each after its name in an <h3>.
  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)];
  if (!tables.length) throw new Error("Couldn't read AAA gas prices (the page layout may have changed)");
  const stateAvg = parseTable(tables[0][0]);
  if (!stateAvg) throw new Error("Couldn't read AAA gas prices (the page layout may have changed)");
  // Metro area whose name matches the city, e.g. "Evansville" for a place near it if named.
  const city = String(opts.label || opts.location || '').split(',')[0].trim().toLowerCase();
  let metro = null;
  if (city) {
    for (const t of tables.slice(1)) {
      const before = html.slice(Math.max(0, t.index - 600), t.index);
      const h = [...before.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)].pop();
      const name = h ? strip(h[1]) : '';
      if (name && name.toLowerCase().includes(city)) { metro = { name, prices: parseTable(t[0]) }; break; }
    }
  }
  return { state, stateName: STATES[state], place: opts.label || opts.location || '', prices: stateAvg, metro: metro?.prices ? metro : null };
}

module.exports = { sports, sportsTeams, LEAGUES, radar, crypto, cryptoSearch, gas, stateFrom, parseTable };
