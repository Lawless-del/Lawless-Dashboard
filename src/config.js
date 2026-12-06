// Finds, creates and watches config.json.
// Lookup order: DASHBOARD_CONFIG env var, config.json next to the app (dev),
// then the user data folder (packaged .exe). Created from config.example.json if missing.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const appRoot = path.join(__dirname, '..');
const example = path.join(appRoot, 'config.example.json');
let cached = null;
let cachedPath = null;

function resolvePath() {
  if (cachedPath) return cachedPath;
  if (process.env.DASHBOARD_CONFIG) return (cachedPath = process.env.DASHBOARD_CONFIG);
  const local = path.join(appRoot, 'config.json');
  // Packaged apps live inside a read-only archive, so use the user data folder there.
  cachedPath = app.isPackaged ? path.join(app.getPath('userData'), 'config.json') : local;
  return cachedPath;
}

function load() {
  if (cached) return cached;
  const p = resolvePath();
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.copyFileSync(example, p);
  }
  try {
    cached = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    // Keep running with the example so a typo doesn't leave a blank TV.
    console.error(`config.json has an error: ${err.message}`);
    cached = JSON.parse(fs.readFileSync(example, 'utf8'));
    cached.configError = `config.json could not be read: ${err.message}`;
  }
  return cached;
}

let ignoreChangesUntil = 0;

function watch(onChange) {
  let timer = null;
  fs.watch(path.dirname(resolvePath()), (_evt, file) => {
    if (file !== path.basename(resolvePath())) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      cached = null;
      // Our own layout saves shouldn't reload the screen.
      if (Date.now() < ignoreChangesUntil) return;
      onChange();
    }, 300);
  });
}

// Saves changes made on screen (layout editor, settings menu) back into config.json,
// keeping everything else in the file (keys, comments, secrets) as it was.
// patch: { display: {...}, grid: { columns, rows }, widgets: [{ index, position?, enabled? }], add: { type, options, position } }
const ALLOWED_DISPLAY = ['theme', 'preset', 'accent', 'accent2', 'background', 'scale', 'animatedBackground', 'performance', 'monitor', 'monitorId', 'touchMode', 'night', 'pack'];
const LOCATION_WIDGETS = ['weather', 'flights', 'sky', 'radar', 'gas'];

// Night mode schedule: { enabled, start: "HH:MM", end: "HH:MM", dim: 0.15-1 }
function cleanNight(n) {
  const hhmm = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  n = n && typeof n === 'object' ? n : {};
  const dim = Number(n.dim);
  return {
    enabled: n.enabled === true,
    start: hhmm(n.start, '22:00'),
    end: hhmm(n.end, '06:00'),
    dim: Number.isFinite(dim) ? Math.min(1, Math.max(0.15, dim)) : 0.5,
  };
}

function savePatch(patch) {
  const p = resolvePath();
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (patch.display) {
    raw.display = raw.display || {};
    for (const k of ALLOWED_DISPLAY) {
      if (!(k in patch.display)) continue;
      if (patch.display[k] == null) delete raw.display[k];
      else if (k === 'night') raw.display.night = cleanNight(patch.display.night);
      else if (k === 'pack') { if (/^[a-z0-9_-]{1,24}$/i.test(String(patch.display.pack))) raw.display.pack = patch.display.pack; }
      else raw.display[k] = patch.display[k];
    }
  }
  for (const { index, position, enabled, options } of patch.widgets || []) {
    const w = raw.widgets?.[index];
    if (!w) continue;
    // Widget options set in Settings (teams, coins, photo folder...). null removes an option.
    if (options && typeof options === 'object') {
      w.options = w.options || {};
      for (const [k, v] of Object.entries(options)) {
        if (!/^[a-z][a-z0-9_]*$/i.test(k)) continue;
        if (v == null) delete w.options[k]; else w.options[k] = v;
      }
    }
    if (position) {
      // Whole cells, with fractions down to eighths (e.g. colSpan 2.5).
      const eighth = (v) => Math.round(Number(v) * 8) / 8;
      w.position = {
        col: eighth(position.col), row: eighth(position.row),
        colSpan: eighth(position.colSpan), rowSpan: eighth(position.rowSpan),
      };
    }
    if (enabled === true) delete w.enabled;
    else if (enabled === false) w.enabled = false;
  }
  // One location for every place-based widget (set in Settings).
  if (patch.location) {
    const l = patch.location;
    raw.location = { name: String(l.name || '').slice(0, 120) };
    if (Number.isFinite(l.latitude) && Number.isFinite(l.longitude)) {
      raw.location.latitude = Math.round(l.latitude * 1e4) / 1e4;
      raw.location.longitude = Math.round(l.longitude * 1e4) / 1e4;
    }
    // Widgets with their own place would ignore it, so they now follow this one.
    for (const w of raw.widgets || []) {
      if (!LOCATION_WIDGETS.includes(w.type) || !w.options) continue;
      for (const k of ['location', 'latitude', 'longitude', 'label']) delete w.options[k];
    }
  }
  if (patch.units === 'imperial' || patch.units === 'metric') {
    raw.units = patch.units;
    for (const w of raw.widgets || []) if (LOCATION_WIDGETS.includes(w.type) && w.options) delete w.options.units;
  }
  if (patch.updates && typeof patch.updates.enabled === 'boolean') {
    raw.updates = raw.updates || {};
    if (patch.updates.enabled) delete raw.updates.enabled; else raw.updates.enabled = false;
  }
  if (patch.voice && typeof patch.voice.enabled === 'boolean') {
    raw.voice = raw.voice || {};
    if (patch.voice.enabled) raw.voice.enabled = true; else delete raw.voice.enabled;
  }
  // The Windows voice that reads the weather briefing (null = automatic).
  if (patch.voice && 'speaker' in patch.voice) {
    raw.voice = raw.voice || {};
    if (typeof patch.voice.speaker === 'string' && patch.voice.speaker) raw.voice.speaker = patch.voice.speaker.slice(0, 120); else delete raw.voice.speaker;
  }
  // The Home Assistant lamp that "turn on the lamp" switches (null = find it by name).
  if (patch.voice && 'lamp' in patch.voice) {
    raw.voice = raw.voice || {};
    if (typeof patch.voice.lamp === 'string' && /^(light|switch)\.[\w-]+$/.test(patch.voice.lamp)) raw.voice.lamp = patch.voice.lamp; else delete raw.voice.lamp;
  }
  if (patch.remote && typeof patch.remote.enabled === 'boolean') {
    raw.remote = raw.remote || {};
    if (patch.remote.enabled) raw.remote.enabled = true; else delete raw.remote.enabled;
  }
  if (patch.grid) {
    raw.grid = raw.grid || {};
    for (const k of ['columns', 'rows']) {
      const v = Math.round(Number(patch.grid[k]));
      if (v >= 1 && v <= 12) raw.grid[k] = v;
    }
    if ([1, 2, 4, 8].includes(Number(patch.grid.snap))) raw.grid.snap = Number(patch.grid.snap);
  }
  // Add a widget that wasn't in config.json yet (from the settings menu). Returns its index.
  let added = null;
  if (patch.add?.type && /^[a-z0-9_-]+$/i.test(patch.add.type)) {
    raw.widgets = raw.widgets || [];
    raw.widgets.push({ type: patch.add.type, position: patch.add.position, options: patch.add.options || {} });
    added = raw.widgets.length - 1;
  }
  ignoreChangesUntil = Date.now() + 1500;
  fs.writeFileSync(p, `${JSON.stringify(raw, null, 2)}\n`);
  cached = null;
  return { added };
}

// Saves keys and sign-in tokens under secrets.<name> (main process only; the page can't call this).
// null removes a value.
function saveSecrets(name, values) {
  const p = resolvePath();
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  raw.secrets = raw.secrets || {};
  const s = raw.secrets[name] = raw.secrets[name] || {};
  for (const [k, v] of Object.entries(values)) {
    if (v == null) delete s[k]; else s[k] = v;
  }
  ignoreChangesUntil = Date.now() + 1500;
  fs.writeFileSync(p, `${JSON.stringify(raw, null, 2)}\n`);
  cached = null;
}

module.exports = { load, watch, savePatch, saveSecrets, path: resolvePath };
