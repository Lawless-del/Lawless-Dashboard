// Auto-update from GitHub Releases.
// The portable .exe checks for a newer release when it starts (and every 6 hours while it runs),
// downloads the new portable .exe next to itself, then closes, swaps the files (with a small helper) and restarts. Updates found while
// running are installed overnight (3 to 5 AM) so the TV isn't interrupted, or right away from Settings.
// On Linux the AppImage updates itself the same way (Linux lets a running file be replaced, so no helper is needed).
// Other builds (the Windows zip, the Linux .deb, the Mac app, or running from source) only show that an update is available.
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

const LINUX = process.platform === 'linux';
// The file that updates itself: the Windows portable .exe, or the Linux AppImage. Null for every other build.
const portableExe = () => (LINUX ? process.env.APPIMAGE : process.env.PORTABLE_EXECUTABLE_FILE) || null;
// The release file that replaces it.
const assetPattern = () => (LINUX ? (process.arch === 'arm64' ? /(arm64|aarch64)\.AppImage$/i : /(x64|x86_64)\.AppImage$/i) : /portable\.exe$/i);
const updateExt = () => (LINUX ? 'AppImage' : 'exe');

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

// Swap the running .exe for the new one and start it.
// The portable .exe is a small launcher that unpacks the app and waits for it, so while the dashboard runs
// Windows keeps the file locked (EBUSY). So a small PowerShell helper does the swap: it waits for the app
// and its launcher to close, replaces the file (retrying for a minute in case antivirus still has it open),
// and starts the new version. If the file still can't be replaced, it starts the downloaded copy instead.
const HELPER = `param([string]$Exe, [string]$New, [string]$Pids)
foreach ($p in ($Pids -split ',' | Where-Object { $_ })) { try { Wait-Process -Id $p -Timeout 30 -ErrorAction Stop } catch {} }
$ok = $false
for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
  try { Move-Item -LiteralPath $New -Destination $Exe -Force -ErrorAction Stop; $ok = $true } catch { Start-Sleep -Seconds 1 }
}
if ($ok) { Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -LiteralPath $Exe) }
else { Start-Process -FilePath $New -WorkingDirectory (Split-Path -LiteralPath $New) }
Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
`;

// Linux: the running AppImage can simply be replaced (the old one keeps running from its open copy until it exits),
// then the new one is started and this one exits.
function installAppImage(exe, file) {
  fs.chmodSync(file, 0o755);
  fs.renameSync(file, exe);
  const env = { ...process.env };
  for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete env[k]; // the new AppImage sets its own
  spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe), env }).unref();
}

function install() {
  const exe = portableExe();
  const file = state.ready;
  if (!exe || !file || !fs.existsSync(file)) return false;
  if (LINUX) {
    try {
      installAppImage(exe, file);
    } catch (err) {
      update({ status: 'error', error: `Couldn't install the update (${err.code || err.message}). The new version was saved as ${path.basename(file)}.` });
      return false;
    }
    update({ status: 'restarting' });
    // Exit right away so the phone remote's port is free before the new copy starts (it takes a few seconds to open).
    setTimeout(() => app.exit(0), 300);
    return true;
  }
  try {
    const script = path.join(app.getPath('temp'), `lawless-dashboard-update-${Date.now()}.ps1`);
    fs.writeFileSync(script, HELPER);
    // The app itself and the portable launcher that started it (its parent).
    const pids = [process.pid, process.ppid].filter(Boolean).join(',');
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
      '-File', script, '-Exe', exe, '-New', file, '-Pids', pids], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (err) {
    update({ status: 'error', error: `Couldn't start the update (${err.code || err.message}). The new version was saved as ${path.basename(file)}.` });
    return false;
  }
  update({ status: 'restarting' });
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
    const asset = (rel.assets || []).find((a) => assetPattern().test(a.name));
    update({ latest, checkedAt: Date.now(), url: rel.html_url, canInstall: !!(exe && asset) });
    if (!newer(latest, app.getVersion())) { update({ status: 'current' }); return status(); }
    if (!exe || !asset) { update({ status: 'available' }); return status(); }
    if (!state.ready || !state.ready.includes(latest)) {
      update({ status: 'downloading', progress: 0 });
      const dest = path.join(path.dirname(exe), `Lawless-Dashboard-${latest}-update.${updateExt()}`);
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
        if (/^Lawless-Dashboard-.*-update\.(exe|AppImage)(\.part)?$/i.test(f) && !f.includes(app.getVersion())) fs.rm(path.join(dir, f), { force: true }, () => {});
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
