// Formula 1: next race (with session times), last race results, and driver and constructor standings.
// Data comes from the free Jolpica F1 API (the community successor to Ergast), no key needed.
// It allows a few hundred requests an hour, so results are cached here and shared by every F1 widget.
const BASE = process.env.F1_API_BASE || 'https://api.jolpi.ca/ergast/f1';
const cache = new Map(); // path -> { at, data }

async function api(path, getJson, maxAgeMs) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.data;
  try {
    const { json } = await getJson(`${BASE}/${path}`);
    cache.set(path, { at: Date.now(), data: json.MRData });
    return json.MRData;
  } catch (e) {
    if (hit) return hit.data; // keep showing the last good data if the API is down for a bit
    throw e;
  }
}

const when = (s) => (s?.date ? Date.parse(`${s.date}T${s.time || '00:00:00Z'}`) : null);
const driverName = (d) => ({
  code: d.code || d.familyName.slice(0, 3).toUpperCase(),
  name: `${d.givenName} ${d.familyName}`,
  last: d.familyName,
  number: d.permanentNumber || '',
});

function race(r) {
  if (!r) return null;
  const sessions = [
    ['Practice 1', r.FirstPractice], ['Practice 2', r.SecondPractice], ['Practice 3', r.ThirdPractice],
    ['Sprint Qualifying', r.SprintQualifying || r.SprintShootout], ['Sprint', r.Sprint], ['Qualifying', r.Qualifying],
    ['Race', { date: r.date, time: r.time }],
  ].filter(([, s]) => s?.date).map(([name, s]) => ({ name, at: when(s) })).sort((a, b) => a.at - b.at);
  return {
    season: r.season,
    round: Number(r.round),
    name: r.raceName,
    circuit: r.Circuit?.circuitName || '',
    place: [r.Circuit?.Location?.locality, r.Circuit?.Location?.country].filter(Boolean).join(', '),
    country: r.Circuit?.Location?.country || '',
    at: when(r),
    sessions,
  };
}

async function f1(opts, secrets, { getJson }) {
  const HOUR = 3600e3;
  // Next race. After the last race of the year, look at next year's calendar.
  let nextRace = null;
  let seasonOver = false;
  const next = await api('current/next.json', getJson, HOUR);
  nextRace = race(next.RaceTable?.Races?.[0]);
  if (!nextRace) {
    seasonOver = true;
    const year = Number(next.RaceTable?.season) || new Date().getFullYear();
    const sched = await api(`${year + 1}.json`, getJson, 6 * HOUR).catch(() => null);
    nextRace = race(sched?.RaceTable?.Races?.[0]);
  }

  const [last, drivers, teams] = await Promise.all([
    api('current/last/results.json', getJson, 10 * 60e3),
    api('current/driverStandings.json', getJson, 30 * 60e3),
    api('current/constructorStandings.json', getJson, 30 * 60e3),
  ]);

  const lr = last.RaceTable?.Races?.[0];
  const ds = drivers.StandingsTable?.StandingsLists?.[0];
  const cs = teams.StandingsTable?.StandingsLists?.[0];
  return {
    season: ds?.season || lr?.season || nextRace?.season || '',
    seasonOver,
    next: nextRace,
    last: lr ? {
      ...race(lr),
      results: (lr.Results || []).slice(0, 20).map((x) => ({
        pos: Number(x.position),
        ...driverName(x.Driver),
        team: x.Constructor?.name || '',
        teamId: x.Constructor?.constructorId || '',
        time: x.Time?.time || x.status || '',
        points: Number(x.points) || 0,
        fastest: x.FastestLap?.rank === '1',
      })),
    } : null,
    drivers: (ds?.DriverStandings || []).map((x) => ({
      pos: Number(x.position || x.positionText) || null,
      ...driverName(x.Driver),
      team: x.Constructors?.[x.Constructors.length - 1]?.name || '',
      teamId: x.Constructors?.[x.Constructors.length - 1]?.constructorId || '',
      points: Number(x.points) || 0,
      wins: Number(x.wins) || 0,
    })),
    teams: (cs?.ConstructorStandings || []).map((x) => ({
      pos: Number(x.position || x.positionText) || null,
      name: x.Constructor?.name || '',
      teamId: x.Constructor?.constructorId || '',
      points: Number(x.points) || 0,
      wins: Number(x.wins) || 0,
    })),
    standingsRound: Number(ds?.round) || null,
  };
}

module.exports = { f1, _test: { race } };
