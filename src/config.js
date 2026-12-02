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

function watch(onChange) {
  let timer = null;
  fs.watch(path.dirname(resolvePath()), (_evt, file) => {
    if (file !== path.basename(resolvePath())) return;
    clearTimeout(timer);
    timer = setTimeout(() => { cached = null; onChange(); }, 300);
  });
}

module.exports = { load, watch, path: resolvePath };
