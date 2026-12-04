// Voice control: the main-process side. It manages the on/off setting, the speech model file, and a hidden
// "listener" window that opens the microphone and runs Vosk (offline speech recognition on this PC).
// The listener is kept apart from the dashboard: it only gets the list of phrases to listen for and only
// sends back the words it heard. The dashboard page itself never gets the microphone.
// No audio is recorded, saved or sent anywhere. The only download is the speech model itself (about 40 MB),
// once, the first time voice control is turned on; it's checked against a known SHA-256 before use.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MODEL_URL = 'https://raw.githubusercontent.com/ccoreilly/vosk-browser/gh-pages/models/vosk-model-small-en-us-0.15.tar.gz';
const MODEL_SHA256 = 'f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8';
const MODEL_FILE = 'vosk-model-small-en-us-0.15.tar.gz';

let configRef = null;
let notify = () => {};
let dl = null; // { progress, error }
let listener = null; // hidden BrowserWindow while voice control is on
let grammarJson = '[]';
let toDashboard = () => {};

function dir() { return path.join(path.dirname(configRef.path()), 'voice-model'); }
function modelPath() { return path.join(dir(), MODEL_FILE); }
function hasModel() { try { return fs.statSync(modelPath()).size > 1e6; } catch { return false; } }
function enabled() { return configRef.load().voice?.enabled === true; }

function status() {
  return {
    enabled: enabled(),
    model: hasModel() ? 'ready' : dl && !dl.error ? 'downloading' : dl?.error ? 'error' : 'missing',
    progress: dl?.progress || 0,
    error: dl?.error || '',
  };
}

async function download() {
  if (hasModel() || (dl && !dl.error)) return;
  dl = { progress: 0, error: '' };
  notify(status());
  const tmp = `${modelPath()}.part`;
  try {
    fs.mkdirSync(dir(), { recursive: true });
    const res = await fetch(MODEL_URL, { signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const total = Number(res.headers.get('content-length')) || 41e6;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(tmp);
    let got = 0;
    let lastNote = 0;
    for await (const chunk of res.body) {
      hash.update(chunk);
      got += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      dl.progress = Math.min(99, Math.round((got / total) * 100));
      if (Date.now() - lastNote > 500) { lastNote = Date.now(); notify(status()); }
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
    if (hash.digest('hex') !== MODEL_SHA256) throw new Error("The speech model didn't download correctly. Try again.");
    fs.renameSync(tmp, modelPath());
    dl = null;
    sync();
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* nothing to clean */ }
    dl = { progress: 0, error: e.cause?.code ? `Can't download the speech model (${e.cause.code})` : e.message };
  }
  notify(status());
}

function setEnabled(on) {
  configRef.savePatch({ voice: { enabled: !!on } });
  if (on && !hasModel()) download();
  sync();
  notify(status());
  return status();
}

// Open the listener when voice control is on and the model is ready; close it (and the mic) otherwise.
let askingMac = false;
function sync() {
  const want = enabled() && hasModel();
  // macOS asks the person once before any app can use the microphone. Ask first, then open the listener.
  if (want && !listener && process.platform === 'darwin') {
    const { systemPreferences } = require('electron');
    if (systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') {
      if (!askingMac) {
        askingMac = true;
        systemPreferences.askForMediaAccess('microphone').catch(() => false).then(() => { askingMac = false; sync(); });
      }
      return;
    }
  }
  if (want && !listener) {
    const { BrowserWindow } = require('electron');
    listener = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true, focusable: false,
      webPreferences: { preload: path.join(__dirname, 'voice-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    listener.webContents.on('will-navigate', (e) => e.preventDefault());
    listener.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    listener.on('closed', () => { listener = null; });
    listener.loadFile(path.join(__dirname, '..', 'renderer', 'voice-listener.html'));
  } else if (!want && listener) {
    listener.destroy();
    listener = null;
    toDashboard('voice:state', { state: 'off' });
  }
}
const isListener = (wc) => !!listener && !listener.isDestroyed() && wc === listener.webContents;
let grammarWaiters = [];
function setGrammar(json) {
  try { if (Array.isArray(JSON.parse(json))) grammarJson = json; } catch { return; }
  grammarWaiters.forEach((r) => r(grammarJson));
  grammarWaiters = [];
}
// The listener can start before the dashboard page has sent its phrase list; wait for it (up to 20 s).
function waitGrammar() {
  if (grammarJson !== '[]') return Promise.resolve(grammarJson);
  return new Promise((resolve) => {
    grammarWaiters.push(resolve);
    setTimeout(() => resolve(grammarJson), 20000);
  });
}

// ldvoice://model/model.tar.gz -> the downloaded model (read-only, nothing else is served).
function handler(net) {
  const { pathToFileURL } = require('url');
  return (request) => {
    const u = new URL(request.url);
    if (u.host !== 'model' || u.pathname !== '/model.tar.gz' || !hasModel()) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(modelPath()).toString()).then((r) => new Response(r.body, {
      status: 200,
      headers: { 'Content-Type': 'application/gzip', 'Access-Control-Allow-Origin': '*' },
    }));
  };
}

// Messages from the listener window: what it heard, and whether it's running.
function initIpc(ipcMain) {
  ipcMain.handle('voiceListener:grammar', (e) => (isListener(e.sender) ? waitGrammar() : null));
  ipcMain.on('voiceListener:heard', (e, m) => {
    if (!isListener(e.sender) || !m || typeof m.text !== 'string') return;
    // Each word with how sure the recognizer is (0-1) and when it was said (seconds), checked and trimmed.
    const num = (v) => (Number.isFinite(v) ? v : 0);
    const words = (Array.isArray(m.words) ? m.words : []).slice(0, 40)
      .filter((w) => w && typeof w.word === 'string')
      .map((w) => ({ word: w.word.slice(0, 40), conf: num(w.conf), start: num(w.start), end: num(w.end) }));
    toDashboard('voice:heard', { text: m.text.slice(0, 200), final: !!m.final, words });
  });
  ipcMain.on('voiceListener:state', (e, m) => {
    if (!isListener(e.sender) || !m || typeof m.state !== 'string') return;
    toDashboard('voice:state', { state: m.state.slice(0, 20), message: String(m.message || '').slice(0, 300) });
  });
}

function init(config, onChange, send) {
  configRef = config;
  notify = onChange || (() => {});
  toDashboard = send || (() => {});
  if (enabled() && !hasModel()) download();
  sync();
}

module.exports = { init, initIpc, status, setEnabled, download, handler, enabled, isListener, setGrammar };
