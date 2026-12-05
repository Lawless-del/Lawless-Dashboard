// Phone remote: a small web page on your home network for changing the dashboard from a phone.
//
// Safety:
// - Off until it's turned on in Settings › Phone remote.
// - Only answers devices on the local network (private addresses), never the internet.
// - A phone has to pair first, with a 6-digit PIN (or QR code) shown on the dashboard for 5 minutes.
//   Five wrong PINs close pairing. Each paired phone gets its own random key; only a hash of it is saved.
// - The page can only do a short list of things (turn widgets on/off, theme, text size, night mode,
//   chores and to-do lists, the notepad drawing).
//   It never sees config.json, API keys or tokens.
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const todo = require('./todo');
const notepad = require('./notepad');

const DEFAULT_PORT = 8790;
const PAIR_MS = 5 * 60 * 1000;
const MAX_TRIES = 5;
const MAX_DEVICES = 10;
const PAGE_DIR = path.join(__dirname, 'remote-page');
const PAGE_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
};

let configRef = null;
let bridge = null; // { state(): Promise<object>, act(action): Promise<object>, notify(status) }
let server = null;
let error = '';
let pairing = null; // { pin, until, tries }

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function settings() {
  const r = configRef.load().remote || {};
  const port = Number(r.port);
  return { enabled: r.enabled === true, port: port >= 1024 && port <= 65535 ? port : DEFAULT_PORT };
}
function devices() {
  const d = configRef.load().secrets?.remote?.devices;
  return Array.isArray(d) ? d : [];
}
function saveDevices(list) { configRef.saveSecrets('remote', { devices: list }); }

// ---- Who may talk to it ----
function isPrivate(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  if (a === '::1') return true;
  if (/^(fe8|fe9|fea|feb|fc|fd)/i.test(a)) return true; // IPv6 link-local and unique local
  const m = a.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const [x, y] = [Number(m[1]), Number(m[2])];
  return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 169 && y === 254);
}
// The page must be opened by IP address or this PC's name, which stops other websites from reaching it by DNS tricks.
function okHost(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  const name = os.hostname().toLowerCase();
  return h === 'localhost' || h === name || h === `${name}.local` || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':');
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal && isPrivate(n.address)) out.push(n.address);
  }
  // Home networks (192.168.x.x) first.
  return out.sort((a, b) => (b.startsWith('192.168.') - a.startsWith('192.168.')));
}
function urls() {
  const { port } = settings();
  return lanAddresses().map((ip) => `http://${ip}:${port}/`);
}

// ---- Server ----
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('Bad JSON')); }
    });
    req.on('error', reject);
  });
}

function authed(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer ([a-f0-9]{64})$/);
  if (!m) return null;
  const h = sha(m[1]);
  const list = devices();
  const d = list.find((x) => x.hash && x.hash.length === h.length && crypto.timingSafeEqual(Buffer.from(x.hash), Buffer.from(h)));
  if (d && Date.now() - (d.lastSeen || 0) > 60 * 60 * 1000) {
    d.lastSeen = Date.now();
    saveDevices(list);
  }
  return d || null;
}

function phoneName(ua) {
  ua = String(ua || '');
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Mac OS/.test(ua)) return 'Mac';
  return 'Phone';
}

function pairingOpen() { return !!pairing && Date.now() < pairing.until; }

async function pair(req, res) {
  const body = await readBody(req);
  if (!pairingOpen()) return send(res, 403, { error: 'Pairing is closed. On the dashboard, open Settings › Phone remote and press Pair a phone.' });
  const pin = String(body.pin || '').replace(/\D/g, '');
  const ok = pin.length === 6 && crypto.timingSafeEqual(Buffer.from(pin), Buffer.from(pairing.pin));
  if (!ok) {
    pairing.tries += 1;
    if (pairing.tries >= MAX_TRIES) { pairing = null; notify(); return send(res, 403, { error: 'Too many wrong PINs. Pairing is closed; start it again on the dashboard.' }); }
    return send(res, 403, { error: `Wrong PIN. ${MAX_TRIES - pairing.tries} tries left.` });
  }
  const key = crypto.randomBytes(32).toString('hex');
  const list = devices();
  list.push({ id: crypto.randomBytes(6).toString('hex'), name: phoneName(req.headers['user-agent']), hash: sha(key), added: Date.now(), lastSeen: Date.now() });
  while (list.length > MAX_DEVICES) list.shift();
  saveDevices(list);
  pairing = null; // one phone per PIN
  notify();
  return send(res, 200, { key });
}

const ACTIONS = {
  widget: (b) => (Number.isInteger(b.index) && b.index >= 0 && typeof b.on === 'boolean' ? { kind: 'widget', index: b.index, on: b.on } : null),
  theme: (b) => (typeof b.preset === 'string' && /^[a-z0-9_-]{1,32}$/i.test(b.preset) ? { kind: 'theme', preset: b.preset } : null),
  pack: (b) => (typeof b.value === 'string' && /^[a-z0-9_-]{1,24}$/i.test(b.value) ? { kind: 'pack', value: b.value } : null),
  scale: (b) => (Number.isFinite(b.value) && b.value >= 0.7 && b.value <= 1.7 ? { kind: 'scale', value: Math.round(b.value * 20) / 20 } : null),
  night: (b) => (typeof b.enabled === 'boolean' ? { kind: 'night', enabled: b.enabled } : null),
  nightNow: () => ({ kind: 'nightNow' }),
  wake: () => ({ kind: 'wake' }),
  briefing: () => ({ kind: 'briefing' }),
  karaoke: () => ({ kind: 'karaoke' }),
  reload: () => ({ kind: 'reload' }),
};

async function handle(req, res) {
  if (!isPrivate(req.socket.remoteAddress) || !okHost(req.headers.host)) return send(res, 403, { error: 'Local network only' });
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && PAGE_FILES[url.pathname]) {
    const [file, type] = PAGE_FILES[url.pathname];
    return send(res, 200, fs.readFileSync(path.join(PAGE_DIR, file)), type);
  }
  if (req.method === 'GET' && url.pathname === '/favicon.ico') return send(res, 204, '');
  if (req.method === 'POST' && url.pathname === '/api/pair') return pair(req, res);
  if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
  // Everything else needs a paired phone. The key goes in a header (not a cookie), so other pages can't use it.
  const device = authed(req);
  if (!device) return send(res, 401, { error: 'Not paired' });
  if (req.method === 'POST' && url.pathname === '/api/unpair') { forget(device.id); return send(res, 200, { ok: true }); }
  if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, await bridge.state());
  // Chores and to-do lists: read and change them directly (todo.js checks every field).
  if (req.method === 'GET' && url.pathname === '/api/lists') return send(res, 200, await todo.lists());
  if (req.method === 'GET' && url.pathname === '/api/list') return send(res, 200, await todo.get(url.searchParams.get('id') || ''));
  if (req.method === 'POST' && url.pathname === '/api/todo') {
    const b = await readBody(req);
    const ops = ['add', 'update', 'remove', 'clearDone', 'move', 'createList', 'renameList', 'deleteList'];
    if (!ops.includes(b.op)) return send(res, 400, { error: 'Unknown change' });
    const pick = { op: b.op };
    for (const k of ['list', 'item', 'text', 'name', 'repeat']) if (typeof b[k] === 'string') pick[k] = b[k];
    if (typeof b.done === 'boolean') pick.done = b.done;
    if (b.repeat === null) pick.repeat = null;
    if (Number.isInteger(b.to)) pick.to = b.to;
    return send(res, 200, await todo.change(pick));
  }
  // Notepad: the phone sends each stroke a few points at a time while the finger moves, so it shows up live.
  if (req.method === 'GET' && url.pathname === '/api/notepad') {
    const p = notepad.get();
    if (url.searchParams.get('rev') === String(p.rev)) return send(res, 200, { rev: p.rev, same: true });
    return send(res, 200, p);
  }
  if (req.method === 'POST' && url.pathname === '/api/notepad') {
    const b = await readBody(req, 16384);
    if (!['draw', 'undo', 'clear'].includes(b.op)) return send(res, 400, { error: 'Unknown change' });
    const pick = { op: b.op };
    if (b.op === 'draw') Object.assign(pick, { id: b.id, color: b.color, size: b.size, pts: b.pts });
    return send(res, 200, notepad.change(pick));
  }
  if (req.method === 'POST' && url.pathname === '/api/action') {
    const b = await readBody(req);
    const make = Object.prototype.hasOwnProperty.call(ACTIONS, b.kind) ? ACTIONS[b.kind] : null;
    const action = make && make(b);
    if (!action) return send(res, 400, { error: 'Unknown action' });
    await bridge.act(action);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

function start() {
  if (server) return;
  const { port } = settings();
  error = '';
  server = http.createServer((req, res) => {
    handle(req, res).catch((e) => { if (!res.headersSent) send(res, 400, { error: e.message || 'Error' }); });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.on('error', (e) => {
    error = e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Set remote.port in config.json to another number.` : e.message;
    server = null;
    notify();
  });
  server.listen(port, '0.0.0.0', () => notify());
}
function stop() {
  pairing = null;
  if (server) { server.close(); server.closeAllConnections?.(); server = null; }
  notify();
}

function status() {
  const s = settings();
  return {
    enabled: s.enabled,
    running: !!server && server.listening,
    port: s.port,
    urls: urls(),
    error,
    devices: devices().map(({ id, name, added, lastSeen }) => ({ id, name, added, lastSeen })),
    pairing: pairingOpen() ? { pin: pairing.pin, until: pairing.until } : null,
  };
}
function notify() { try { bridge?.notify(status()); } catch { /* window gone */ } }

function setEnabled(on) {
  configRef.savePatch({ remote: { enabled: !!on } });
  if (on) start(); else stop();
  return status();
}

// Shows a PIN and QR code on the dashboard for 5 minutes.
async function startPairing() {
  if (!server) throw new Error('Turn on the phone remote first.');
  pairing = { pin: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), until: Date.now() + PAIR_MS, tries: 0 };
  setTimeout(() => { if (pairing && Date.now() >= pairing.until) { pairing = null; notify(); } }, PAIR_MS + 500);
  const url = urls()[0] || `http://localhost:${settings().port}/`;
  // The PIN rides in the #fragment, which the phone's browser never sends over the network.
  const qr = await QRCode.toDataURL(`${url}#pin=${pairing.pin}`, { margin: 1, width: 360, errorCorrectionLevel: 'M' });
  notify();
  return { ...status(), qr };
}
function stopPairing() { pairing = null; notify(); return status(); }

function forget(id) {
  saveDevices(id ? devices().filter((d) => d.id !== id) : []);
  notify();
  return status();
}

function init(config, b) {
  configRef = config;
  bridge = b;
  if (settings().enabled) start();
}

module.exports = { init, status, setEnabled, startPairing, stopPairing, forget, _test: { isPrivate, okHost, ACTIONS } };
