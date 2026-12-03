// Auto-update from GitHub Releases.
// The portable .exe checks for a newer release when it starts (and every 6 hours while it runs),
// downloads the new portable .exe next to itself, swaps the files and restarts. Updates found while
// running are installed overnight (3 to 5 AM) so the TV isn't interrupted, or right away from Settings.
// Other builds (the zip, or running from source) only show that an update is available.
// No token is used: the releases must be in a public repo (package.json "updateRepo", or updates.repo in config.json).

const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

let configRef = null;
let send = () => {};
const state = { status: 'idle', current: null, latest: null, progress: 0, error: null, checkedAt: null, canInstall: false, url: null, ready: null };

function settings() {
  const cfg = configRef.load();
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8')); } catch { /* ignore */ }
  return {
    enabled: cfg.updates?.enabled !== false,
    repo: cfg.updates?.repo || pkg.updateRepo || '',
  };
}

const portableExe = () => process.env.PORTABLE_EXECUTABLE_FILE || null;

function parse(v) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''));
  return m ? m.slice(1).map(Number) : null;
}
function newer(a, b) { // is a newer than b?
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function update(patch) {
  Object.assign(state, patch);
  send(status());
}

function status() {
  const s = settings();
  return { ...state, current: app.getVersion(), enabled: s.enabled, repo: s.repo, portable: !!portableExe() };
}

async function latestRelease(repo) {
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LawlessDashboard-Updater' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new Error(`Can't reach GitHub (${err.cause?.code || err.message})`);
  }
  if (res.status === 404) throw new Error(`No public releases found at github.com/${repo}`);
  if (res.status === 403) throw new Error('GitHub rate limit reached; trying again later');
  if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  return res.json();
}

// Downloads the new .exe next to the current one (same drive, so the swap is just a rename).
async function download(asset, dest) {
  const res = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'LawlessDashboard-Updater' }, signal: AbortSignal.timeout(15 * 60e3) });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const tmp = `${dest}.part`;
  const out = fs.createWriteStream(tmp);
  let got = 0, lastSent = 0;
  try {
    for await (const chunk of res.body) {
      got += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (total && Date.now() - lastSent > 400) { lastSent = Date.now(); update({ progress: Math.round((got / total) * 100) }); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (asset.size && got !== asset.size) { fs.rmSync(tmp, { force: true }); throw new Error('Download was incomplete'); }
  fs.renameSync(tmp, dest);
  return dest;
}

// Swap the running .exe for the new one and start it. Windows lets a running .exe be renamed, not deleted.
function install() {
  const exe = portableExe();
  const file = state.ready;
  if (!exe || !file || !fs.existsSync(file)) return false;
  const old = `${exe}.old`;
  try {
    fs.rmSync(old, { force: true });
    fs.renameSync(exe, old);
    fs.renameSync(file, exe);
  } catch (err) {
    // Put things back if the swap fails part way.
    try { if (!fs.existsSync(exe) && fs.existsSync(old)) fs.renameSync(old, exe); } catch { /* ignore */ }
    update({ status: 'error', error: `Couldn't replace the app file (${err.code || err.message}). The new version was saved as ${path.basename(file)}.` });
    return false;
  }
  update({ status: 'restarting' });
  spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) }).unref();
  setTimeout(() => app.exit(0), 300);
  return true;
}

let busy = false;
// manual: true when pressed in Settings (installs right away). atLaunch: install right away too.
async function check({ manual = false, atLaunch = false } = {}) {
  const s = settings();
  if (busy || (!s.enabled && !manual)) return status();
  if (!s.repo) { update({ status: 'error', error: 'No update repo is set' }); return status(); }
  busy = true;
  try {
    update({ status: 'checking', error: null });
    const rel = await latestRelease(s.repo);
    const latest = (rel.tag_name || rel.name || '').replace(/^v/i, '');
    const exe = portableExe();
    const asset = (rel.assets || []).find((a) => /portable\.exe$/i.test(a.name));
    update({ latest, checkedAt: Date.now(), url: rel.html_url, canInstall: !!(exe && asset) });
    if (!newer(latest, app.getVersion())) { update({ status: 'current' }); return status(); }
    if (!exe || !asset) { update({ status: 'available' }); return status(); }
    if (!state.ready || !state.ready.includes(latest)) {
      update({ status: 'downloading', progress: 0 });
      const dest = path.join(path.dirname(exe), `Lawless-Dashboard-${latest}-update.exe`);
      state.ready = await download(asset, dest);
    }
    const hour = new Date().getHours();
    if (manual || atLaunch || (hour >= 3 && hour < 5)) install();
    else update({ status: 'ready' }); // installs in the 3-5 AM window, or from Settings
  } catch (err) {
    update({ status: 'error', error: err.message });
  } finally {
    busy = false;
  }
  return status();
}

function init(config, notify) {
  configRef = config;
  send = notify;
  // Clean up after an update: the previous .exe was kept as .old until now.
  const exe = portableExe();
  if (exe) {
    for (const f of [`${exe}.old`]) setTimeout(() => fs.rm(f, { force: true }, () => {}), 5000);
    try {
      const dir = path.dirname(exe);
      for (const f of fs.readdirSync(dir)) {
        if (/^Lawless-Dashboard-.*-update\.exe(\.part)?$/i.test(f) && !f.includes(app.getVersion())) fs.rm(path.join(dir, f), { force: true }, () => {});
      }
    } catch { /* ignore */ }
  }
  setTimeout(() => check({ atLaunch: true }), 8000);
  setInterval(() => check(), 6 * 3600e3);
  // Updates downloaded during the day install overnight.
  setInterval(() => { const h = new Date().getHours(); if (state.status === 'ready' && h >= 3 && h < 5) install(); }, 10 * 60e3);
}

function setEnabled(on) {
  configRef.savePatch({ updates: { enabled: !!on } });
  return status();
}

module.exports = { init, check, status, setEnabled, install, newer };
