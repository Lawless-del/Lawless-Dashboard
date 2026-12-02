// Space & sky: sunrise/sunset (Open-Meteo), moon phase (calculated here), ISS passes over you
// (calculated from the ISS orbit published by CelesTrak), and NASA's Astronomy Picture of the Day.
// No account needed. NASA's shared DEMO_KEY is used unless secrets.nasa.apiKey is set.

const sat = require('satellite.js');

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const julian = (ms) => ms / DAY_MS + 2440587.5;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// Sun's altitude above the horizon in degrees (accurate to well under a degree).
function sunAltitude(ms, lat, lon) {
  const d = julian(ms) - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15 * RAD;
  const ha = gmst + lon * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha)) / RAD;
}

// ---------- Moon ----------
const SYNODIC = 29.530588853;
function moon(ms = Date.now()) {
  const age = (((julian(ms) - 2451550.1) % SYNODIC) + SYNODIC) % SYNODIC;
  const phase = age / SYNODIC; // 0 new, .5 full
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  const name = names[Math.floor((phase * 8) + 0.5) % 8];
  const daysTo = (target) => ((target - phase + 1) % 1) * SYNODIC;
  return {
    phase, illumination, name, ageDays: age,
    nextFull: ms + daysTo(0.5) * DAY_MS,
    nextNew: ms + daysTo(0) * DAY_MS,
  };
}

// ---------- ISS ----------
let tle = null; // { lines, at }
async function issTle() {
  if (tle && Date.now() - tle.at < 12 * 3600e3) return tle.lines;
  const res = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE');
  if (!res.ok) throw new Error(`CelesTrak error ${res.status}`);
  const lines = (await res.text()).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const l1 = lines.find((l) => l.startsWith('1 '));
  const l2 = lines.find((l) => l.startsWith('2 '));
  if (!l1 || !l2) throw new Error('Could not read the ISS orbit');
  tle = { lines: [l1, l2], at: Date.now() };
  return tle.lines;
}

function issPasses([l1, l2], place, { hours = 72, minElevation = 10, max = 4 } = {}) {
  const satrec = sat.twoline2satrec(l1, l2);
  const observer = { latitude: place.lat * RAD, longitude: place.lon * RAD, height: 0.2 };
  const look = (ms) => {
    const date = new Date(ms);
    const pv = sat.propagate(satrec, date);
    if (!pv.position) return null;
    const ecf = sat.eciToEcf(pv.position, sat.gstime(date));
    const a = sat.ecfToLookAngles(observer, ecf);
    return { el: a.elevation / RAD, az: a.azimuth / RAD };
  };

  const now = Date.now();
  const passes = [];
  let cur = null;
  for (let t = now; t < now + hours * 3600e3 && passes.length < max; t += 20000) {
    const a = look(t);
    if (!a) continue;
    if (a.el >= minElevation) {
      if (!cur) cur = { start: t, startAz: a.az, maxEl: a.el, maxAt: t, maxAz: a.az };
      if (a.el > cur.maxEl) Object.assign(cur, { maxEl: a.el, maxAt: t, maxAz: a.az });
      cur.end = t; cur.endAz = a.az;
    } else if (cur) {
      passes.push(cur);
      cur = null;
    }
  }
  if (cur) passes.push(cur);

  // Current position over the Earth
  const date = new Date(now);
  const pv = sat.propagate(satrec, date);
  const geo = sat.eciToGeodetic(pv.position, sat.gstime(date));

  return {
    now: { lat: sat.degreesLat(geo.latitude), lon: sat.degreesLong(geo.longitude), altKm: geo.height },
    passes: passes.map((p) => ({
      start: p.start, end: p.end, maxAt: p.maxAt,
      maxElevation: Math.round(p.maxEl),
      from: compass(p.startAz), to: compass(p.endAz),
      minutes: Math.max(1, Math.round((p.end - p.start) / 60000)),
      // Easiest to see when it's dark where you are but the ISS is still in sunlight.
      dark: sunAltitude(p.maxAt, place.lat, place.lon) < -6,
    })),
  };
}

// ---------- NASA Astronomy Picture of the Day ----------
let apodCache = null; // { day, data }
async function apod(key, getJson) {
  const day = new Date().toISOString().slice(0, 10);
  if (apodCache && apodCache.day === day && Date.now() - apodCache.at < 3 * 3600e3) return apodCache.data;
  const { json } = await getJson(`https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(key || 'DEMO_KEY')}&thumbs=true`);
  const data = {
    title: json.title,
    date: json.date,
    image: json.media_type === 'image' ? json.url : json.thumbnail_url || null,
    hd: json.hdurl || null,
    isVideo: json.media_type !== 'image',
    link: `https://apod.nasa.gov/apod/ap${(json.date || '').replace(/-/g, '').slice(2)}.html`,
    copyright: (json.copyright || '').replace(/\s+/g, ' ').trim() || null,
  };
  apodCache = { day, at: Date.now(), data };
  return data;
}

// ---------- Sun times ----------
async function sunTimes(place, getJson) {
  const q = new URLSearchParams({
    latitude: place.lat, longitude: place.lon, daily: 'sunrise,sunset,daylight_duration', timezone: 'auto', forecast_days: '2',
  });
  const { json } = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`);
  const off = (json.utc_offset_seconds || 0) * 1000;
  const toMs = (local) => Date.parse(`${local}:00Z`) - off;
  const d = json.daily;
  return {
    sunrise: toMs(d.sunrise[0]), sunset: toMs(d.sunset[0]),
    nextSunrise: toMs(d.sunrise[1]),
    daylightMinutes: Math.round(d.daylight_duration[0] / 60),
    tomorrowDiffMinutes: Math.round((d.daylight_duration[1] - d.daylight_duration[0]) / 60 * 10) / 10,
    timeZone: json.timezone,
  };
}

async function sky(opts, secrets, { resolvePlace, getJson }) {
  const place = await resolvePlace(opts);
  const errors = {};
  const safe = async (name, fn) => { try { return await fn(); } catch (e) { errors[name] = e.message; return null; } };
  const [sun, iss, pic] = await Promise.all([
    safe('sun', () => sunTimes(place, getJson)),
    safe('iss', async () => issPasses(await issTle(), place, { minElevation: opts.minElevation || 10 })),
    opts.showPicture === false ? null : safe('apod', () => apod(secrets.nasa?.apiKey, getJson)),
  ]);
  return { place: opts.label || place.name, sun, moon: moon(), iss, apod: pic, errors };
}

module.exports = { sky, moon, sunAltitude, issPasses };
