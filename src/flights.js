// Live aircraft near you from the OpenSky Network (free, community-run ADS-B network).
// Works with no account (about 400 requests a day). Add free OpenSky API client credentials
// in secrets.opensky for 4,000 a day and faster updates.

let token = null; // { value, expires }

async function openskyToken(cfg) {
  if (!cfg?.clientId || !cfg?.clientSecret) return null;
  if (token && Date.now() < token.expires - 60_000) return token.value;
  const res = await fetch('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: cfg.clientId, client_secret: cfg.clientSecret }),
  });
  if (!res.ok) throw new Error(`OpenSky sign-in failed (${res.status}). Check secrets.opensky in config.json.`);
  const j = await res.json();
  token = { value: j.access_token, expires: Date.now() + (j.expires_in || 1800) * 1000 };
  return token.value;
}

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

function distanceKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1, lon1, lat2, lon2) {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

async function flights(opts, secrets, { resolvePlace }) {
  const place = await resolvePlace(opts);
  const radiusKm = Math.min(Math.max(Number(opts.radiusKm) || 60, 10), 250);
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.cos(toRad(place.lat)));
  const q = new URLSearchParams({
    lamin: (place.lat - dLat).toFixed(4), lamax: (place.lat + dLat).toFixed(4),
    lomin: (place.lon - dLon).toFixed(4), lomax: (place.lon + dLon).toFixed(4),
  });

  const bearer = await openskyToken(secrets.opensky);
  const res = await fetch(`https://opensky-network.org/api/states/all?${q}`, {
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
  }).catch((err) => { throw new Error(`Can't reach opensky-network.org (${err.cause?.code || err.message})`); });
  if (res.status === 429) {
    throw new Error('OpenSky daily limit reached. It resets at midnight UTC, or add free OpenSky credentials in config.json.');
  }
  if (!res.ok) throw new Error(`OpenSky error ${res.status}`);
  const json = await res.json();

  const imperial = (opts.units || 'imperial') === 'imperial';
  const planes = (json.states || [])
    .filter((s) => s[5] != null && s[6] != null && (opts.showGround || !s[8]))
    .map((s) => {
      const lat = s[6];
      const lon = s[5];
      const altM = s[7] ?? s[13];
      return {
        id: s[0],
        callsign: (s[1] || '').trim() || s[0].toUpperCase(),
        country: s[2],
        lat, lon,
        onGround: s[8],
        altitude: altM == null ? null : Math.round(imperial ? altM * 3.28084 : altM),
        speedMs: s[9] || 0,
        speed: s[9] == null ? null : Math.round(imperial ? s[9] * 1.94384 : s[9] * 3.6),
        track: s[10] ?? 0,
        climb: s[11] || 0,
        positionTime: s[3] || json.time,
        distanceKm: distanceKm(place.lat, place.lon, lat, lon),
        bearing: bearingDeg(place.lat, place.lon, lat, lon),
      };
    })
    .filter((p) => p.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    place: opts.label || place.name,
    home: { lat: place.lat, lon: place.lon },
    radiusKm,
    time: json.time,
    planes,
    units: imperial ? { alt: 'ft', speed: 'kt', dist: 'mi', distPerKm: 0.621371 } : { alt: 'm', speed: 'km/h', dist: 'km', distPerKm: 1 },
    signedIn: !!bearer,
  };
}

module.exports = { flights };
