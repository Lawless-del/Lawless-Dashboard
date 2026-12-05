// Spotify now playing. Sign-in uses Spotify's PKCE flow, so only a Client ID is needed (no secret).
// The Client ID and the sign-in token are kept in config.json under secrets.spotify (on this PC only)
// and never sent to the page.

const crypto = require('crypto');
const http = require('http');

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state';

let access = null; // { token, expires }
let pendingServer = null;

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenRequest(params) {
  let res;
  try {
    res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });
  } catch (err) {
    throw new Error(`Can't reach accounts.spotify.com (${err.cause?.code || err.message})`);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.error || `Spotify sign-in failed (${res.status})`);
  return json;
}

// Opens Spotify's sign-in page in the browser and waits for it to come back to 127.0.0.1:8888.
// config: the config module; openExternal: shell.openExternal
function connect(config, openExternal) {
  const clientId = config.load().secrets?.spotify?.clientId;
  if (!clientId) return Promise.reject(new Error('Add your Spotify Client ID first'));
  if (pendingServer) { try { pendingServer.close(); } catch { /* already closed */ } }

  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(12));

  return new Promise((resolve, reject) => {
    let timer = null;
    const page = (msg) => `<!doctype html><meta charset="utf-8"><title>Lawless Dashboard</title>
      <body style="font:20px 'Segoe UI',sans-serif;background:#0b0f14;color:#e8eef7;display:grid;place-items:center;height:90vh">
      <div style="text-align:center"><div style="font-size:48px">${msg.icon}</div><p>${msg.text}</p></div></body>`;
    const finish = (err, result) => {
      clearTimeout(timer);
      setTimeout(() => { try { server.close(); } catch { /* closed */ } }, 500);
      pendingServer = null;
      if (err) reject(err); else resolve(result);
    };
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, REDIRECT_URI);
      if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const send = (ok, text) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page({ icon: ok ? '✅' : '⚠️', text })); };
      if (url.searchParams.get('state') !== state) { send(false, 'This sign-in link is out of date. Press Connect again in the dashboard.'); return; }
      if (url.searchParams.get('error')) {
        send(false, 'Spotify sign-in was cancelled. You can close this tab.');
        finish(new Error(url.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled' : url.searchParams.get('error')));
        return;
      }
      try {
        const tok = await tokenRequest({
          grant_type: 'authorization_code',
          code: url.searchParams.get('code'),
          redirect_uri: REDIRECT_URI,
          client_id: clientId,
          code_verifier: verifier,
        });
        access = { token: tok.access_token, expires: Date.now() + (tok.expires_in - 60) * 1000 };
        const me = await api('/me').catch(() => null);
        config.saveSecrets('spotify', { refreshToken: tok.refresh_token, user: me?.display_name || me?.id || '' });
        send(true, 'Spotify is connected. You can close this tab and go back to the dashboard.');
        finish(null, { connected: true, user: me?.display_name || me?.id || '' });
      } catch (err) {
        send(false, `Spotify sign-in failed: ${String(err.message).replace(/</g, '&lt;')}`);
        finish(err);
      }
    });
    server.on('error', (err) => finish(new Error(err.code === 'EADDRINUSE'
      ? `Port ${PORT} is busy. Close the app using it and try again.` : err.message)));
    server.listen(PORT, '127.0.0.1', () => {
      pendingServer = server;
      const q = new URLSearchParams({
        response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: REDIRECT_URI,
        code_challenge_method: 'S256', code_challenge: challenge, state,
      });
      openExternal(`https://accounts.spotify.com/authorize?${q}`);
      timer = setTimeout(() => finish(new Error('Timed out waiting for Spotify sign-in')), 5 * 60e3);
    });
  });
}

let configRef = null;

async function accessToken() {
  if (access && Date.now() < access.expires) return access.token;
  const s = configRef.load().secrets?.spotify || {};
  if (!s.clientId || !s.refreshToken) return null;
  try {
    const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: s.refreshToken, client_id: s.clientId });
    access = { token: tok.access_token, expires: Date.now() + (tok.expires_in - 60) * 1000 };
    if (tok.refresh_token && tok.refresh_token !== s.refreshToken) configRef.saveSecrets('spotify', { refreshToken: tok.refresh_token });
    return access.token;
  } catch (err) {
    if (/invalid_grant|revoked/i.test(err.message)) {
      configRef.saveSecrets('spotify', { refreshToken: null });
      throw new Error('Spotify sign-in expired. Connect again in Settings › Spotify.');
    }
    throw err;
  }
}

async function api(pathname, method = 'GET') {
  const token = await accessToken();
  if (!token) return null;
  let res;
  try {
    res = await fetch(`https://api.spotify.com/v1${pathname}`, { method, headers: { Authorization: `Bearer ${token}` } });
  } catch (err) {
    throw new Error(`Can't reach api.spotify.com (${err.cause?.code || err.message})`);
  }
  if (res.status === 204 || res.status === 202) return {};
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (res.status === 401) { access = null; throw new Error('Spotify sign-in needs refreshing, trying again shortly'); }
  if (res.status === 403 && method !== 'GET') throw new Error('Spotify only allows playback controls with Premium');
  if (res.status === 404 && method !== 'GET') throw new Error('Nothing is playing on Spotify right now');
  if (res.status === 429) throw new Error('Spotify asked us to slow down, trying again shortly');
  if (!res.ok) throw new Error(json.error?.message || `Spotify error ${res.status}`);
  return json;
}

const ACTIONS = { play: ['/me/player/play', 'PUT'], pause: ['/me/player/pause', 'PUT'], next: ['/me/player/next', 'POST'], previous: ['/me/player/previous', 'POST'] };

// Data source for the widget. options.action = play | pause | next | previous runs that first.
// The Spotify widget and karaoke mode both ask every few seconds; one answer serves both for a moment.
let recent = null; // { at, promise }
const SHARE_MS = 1500;

async function nowPlaying(opts = {}) {
  const s = configRef.load().secrets?.spotify || {};
  if (!s.clientId) return { notConfigured: 'clientId' };
  if (!s.refreshToken) return { notConfigured: 'connect' };
  if (opts.action && ACTIONS[opts.action]) { recent = null; await api(...ACTIONS[opts.action]); }
  else if (recent && Date.now() - recent.at < SHARE_MS) return recent.promise;
  const promise = readPlayer();
  recent = { at: Date.now(), promise };
  promise.catch(() => { recent = null; });
  return promise;
}

async function readPlayer() {
  const p = await api('/me/player?additional_types=episode');
  if (!p || !p.item) return { idle: true, device: p?.device?.name || null };
  const it = p.item;
  const episode = it.type === 'episode';
  return {
    playing: !!p.is_playing,
    progress: p.progress_ms || 0,
    duration: it.duration_ms || 0,
    at: Date.now(),
    id: it.id || it.uri || null,
    episode,
    title: it.name,
    artist: episode ? it.show?.name : (it.artists || []).map((a) => a.name).join(', '),
    album: episode ? (it.show?.publisher || '') : it.album?.name,
    art: (episode ? it.images : it.album?.images)?.[0]?.url || null,
    device: p.device?.name || null,
    url: it.external_urls?.spotify || null,
  };
}

function status() {
  const s = configRef.load().secrets?.spotify || {};
  return {
    clientId: s.clientId ? `${s.clientId.slice(0, 4)}…${s.clientId.slice(-4)}` : '',
    connected: !!s.refreshToken,
    user: s.user || '',
    redirectUri: REDIRECT_URI,
  };
}

function setClientId(id) {
  const clean = String(id || '').trim();
  if (clean && !/^[a-f0-9]{32}$/i.test(clean)) throw new Error("That doesn't look like a Spotify Client ID (32 letters and numbers)");
  access = null;
  configRef.saveSecrets('spotify', { clientId: clean || null, refreshToken: null, user: null });
  return status();
}

function disconnect() {
  access = null;
  configRef.saveSecrets('spotify', { refreshToken: null, user: null });
  return status();
}

function init(config) { configRef = config; }

module.exports = { init, connect: (openExternal) => connect(configRef, openExternal), nowPlaying, status, setClientId, disconnect, REDIRECT_URI };
