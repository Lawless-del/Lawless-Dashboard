// Home Assistant: smart-home status (lights, thermostat, doors, locks, sensors) and simple controls.
// The address and long-lived access token are entered in Settings › Home Assistant and kept in
// config.json under secrets.homeassistant (on this PC only). The token is never sent to the page.

let configRef = null;

const cleanUrl = (u) => String(u || '').trim().replace(/\/+$/, '');

async function request(base, token, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'timed out' : (err.cause?.code || err.cause?.message || err.message);
    throw new Error(`Can't reach Home Assistant at ${base} (${why})`);
  }
  if (res.status === 401) throw new Error('Home Assistant rejected the access token. Make a new one and save it in Settings.');
  if (!res.ok) throw new Error(`Home Assistant error ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

function creds() {
  const s = configRef.load().secrets?.homeassistant || {};
  return s.url && s.token ? { url: s.url, token: s.token } : null;
}

// Settings: check the address and token, then save them.
async function save(url, token) {
  const base = cleanUrl(url);
  if (!/^https?:\/\/[^\s/]+/i.test(base)) throw new Error('Enter the address like http://homeassistant.local:8123');
  const tok = String(token || '').trim() || creds()?.token;
  if (!tok) throw new Error('Paste a long-lived access token');
  const r = await request(base, tok, '/api/');
  if (!/running/i.test(r.message || '')) throw new Error("That address answered, but it doesn't look like Home Assistant");
  const cfg = await request(base, tok, '/api/config').catch(() => ({}));
  configRef.saveSecrets('homeassistant', { url: base, token: tok, name: cfg.location_name || '' });
  return status();
}

function clear() {
  configRef.saveSecrets('homeassistant', { url: null, token: null, name: null });
  return status();
}

function status() {
  const s = configRef.load().secrets?.homeassistant || {};
  return { connected: !!(s.url && s.token), url: s.url || '', name: s.name || '' };
}

const DOOR_CLASSES = ['door', 'garage_door', 'window', 'opening', 'lock'];

// What's worth showing when no entities have been picked: lights, thermostats, locks, doors, garage doors.
function autoPick(states) {
  const score = (e) => {
    const d = e.entity_id.split('.')[0];
    if (d === 'climate') return 0;
    if (d === 'lock') return 1;
    if (d === 'cover' && e.attributes.device_class === 'garage') return 2;
    if (d === 'binary_sensor' && DOOR_CLASSES.includes(e.attributes.device_class)) return 3;
    if (d === 'light') return 4;
    return 99;
  };
  return states.filter((e) => score(e) < 99).sort((a, b) => score(a) - score(b)).slice(0, 12).map((e) => e.entity_id);
}

function simplify(e) {
  const a = e.attributes || {};
  const domain = e.entity_id.split('.')[0];
  return {
    id: e.entity_id,
    domain,
    name: a.friendly_name || e.entity_id,
    state: e.state,
    deviceClass: a.device_class || null,
    unit: a.unit_of_measurement || null,
    brightness: a.brightness != null ? Math.round((a.brightness / 255) * 100) : null,
    current: a.current_temperature ?? null,
    target: a.temperature ?? null,
    targetLow: a.target_temp_low ?? null,
    targetHigh: a.target_temp_high ?? null,
    action: a.hvac_action || null,
    step: a.target_temp_step || (a.temperature_unit === '°C' ? 0.5 : 1),
    changed: e.last_changed,
    updated: e.last_updated,
  };
}

// Only these controls can be used from the dashboard. Locks, alarms and garage doors are shown, not changed.
const TOGGLE = ['light', 'switch', 'fan', 'input_boolean'];

async function homeassistant(opts) {
  const c = creds();
  if (!c) return { notConfigured: true };
  if (opts.action) {
    const { entity, temperature, turn } = opts.action;
    const domain = String(entity || '').split('.')[0];
    if (TOGGLE.includes(domain)) {
      // Ask for the exact state the tile now shows (on or off), so two quick taps can't end up out of step.
      const service = turn === 'on' || turn === 'off' ? `turn_${turn}` : 'toggle';
      await request(c.url, c.token, `/api/services/${domain}/${service}`, { method: 'POST', body: { entity_id: entity } });
    } else if (domain === 'climate' && Number.isFinite(temperature)) {
      await request(c.url, c.token, '/api/services/climate/set_temperature', { method: 'POST', body: { entity_id: entity, temperature } });
    } else {
      throw new Error("That can't be changed from the dashboard");
    }
  }
  const [states, cfg] = await Promise.all([
    request(c.url, c.token, '/api/states'),
    request(c.url, c.token, '/api/config').catch(() => ({})),
  ]);
  const byId = new Map(states.map((e) => [e.entity_id, e]));
  const ids = opts.entities?.length ? opts.entities : autoPick(states);
  return {
    name: cfg.location_name || '',
    tempUnit: cfg.unit_system?.temperature || '°F',
    auto: !opts.entities?.length,
    entities: ids.map((id) => byId.get(id)).filter(Boolean).map(simplify),
    missing: ids.filter((id) => !byId.has(id)),
  };
}

// Entity list for the Settings picker.
async function entities() {
  const c = creds();
  if (!c) throw new Error('Connect Home Assistant first');
  const states = await request(c.url, c.token, '/api/states');
  const useful = ['light', 'switch', 'fan', 'climate', 'lock', 'cover', 'binary_sensor', 'sensor', 'input_boolean', 'media_player', 'alarm_control_panel', 'person', 'weather', 'vacuum'];
  return states.filter((e) => useful.includes(e.entity_id.split('.')[0]))
    .map((e) => ({ id: e.entity_id, name: e.attributes?.friendly_name || e.entity_id, domain: e.entity_id.split('.')[0], state: e.state }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// For the Server widget: Home Assistant's version and when it last started, and the host's CPU and
// memory from the System Monitor integration (if it's set up). null when Home Assistant isn't connected.
let statesCache = { at: 0, list: null };
async function statesCached(c) {
  if (statesCache.list && Date.now() - statesCache.at < 20e3) return statesCache.list;
  statesCache = { at: Date.now(), list: await request(c.url, c.token, '/api/states') };
  return statesCache.list;
}

async function info() {
  const c = creds();
  if (!c) return null;
  const cfg = await request(c.url, c.token, '/api/config');
  const states = await statesCached(c).catch(() => []);
  const up = states.find((e) => /^sensor\..*(uptime|last_boot|last_restart)/.test(e.entity_id) && !Number.isNaN(Date.parse(e.state)));
  return { version: cfg.version || '', name: cfg.location_name || '', since: up ? Date.parse(up.state) : null };
}

async function hostStats() {
  const c = creds();
  if (!c) return null;
  const states = await statesCached(c);
  const num = (re) => {
    const e = states.find((x) => re.test(x.entity_id) && x.attributes?.unit_of_measurement === '%' && !Number.isNaN(Number(x.state)));
    return e ? Number(e.state) : null;
  };
  const cpu = num(/^sensor\.(system_monitor_)?processor_use/);
  const memPercent = num(/^sensor\.(system_monitor_)?memory_(use_percent|usage)/);
  return cpu == null && memPercent == null ? null : { cpu, memPercent };
}

// Voice control: "turn on the lamp" / "turn off the lamp". Uses the lamp picked in Settings › Voice control
// if there is one. Otherwise it looks for lights and switches with "lamp" in their name, preferring the ones
// shown on the Home widget (preferIds), and switches all of those.
const LAMP_DOMAINS = ['light', 'switch'];
async function lamp(on, preferIds = []) {
  const c = creds();
  if (!c) throw new Error("Home Assistant isn't connected");
  const states = await request(c.url, c.token, '/api/states');
  const nameOf = (e) => e.attributes?.friendly_name || e.entity_id;
  const picked = configRef.load().voice?.lamp;
  let targets;
  if (picked) {
    const e = states.find((x) => x.entity_id === picked);
    if (!e) throw new Error(`The lamp picked in Settings (${picked}) isn't in Home Assistant anymore`);
    targets = [e];
  } else {
    const lamps = states.filter((e) => LAMP_DOMAINS.includes(e.entity_id.split('.')[0]) && /lamp/i.test(`${nameOf(e)} ${e.entity_id}`));
    const shown = lamps.filter((e) => preferIds.includes(e.entity_id));
    targets = shown.length ? shown : lamps;
  }
  if (!targets.length) throw new Error('No lamp found. Pick it under Settings › Voice control');
  const byDomain = {};
  for (const e of targets) (byDomain[e.entity_id.split('.')[0]] ||= []).push(e.entity_id);
  for (const [domain, ids] of Object.entries(byDomain)) {
    if (!TOGGLE.includes(domain)) throw new Error("That can't be changed from the dashboard");
    await request(c.url, c.token, `/api/services/${domain}/${on ? 'turn_on' : 'turn_off'}`, { method: 'POST', body: { entity_id: ids } });
  }
  return { names: targets.map(nameOf) };
}

// For other modules (to-do lists): call the Home Assistant API with the saved address and token.
async function api(path, opts) {
  const c = creds();
  if (!c) throw new Error('Home Assistant isn\'t connected');
  return request(c.url, c.token, path, opts);
}

function init(config) { configRef = config; }

module.exports = { init, save, clear, status, homeassistant, entities, info, hostStats, api, lamp };
