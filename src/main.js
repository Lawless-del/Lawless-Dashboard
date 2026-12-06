// Lawless Dashboard - Electron main process.
// Loads config.json, opens a fullscreen window on the chosen monitor, and does
// all network calls here (so API keys never reach the page and CORS is not an issue).

const { app, BrowserWindow, ipcMain, screen, shell, dialog, protocol, net } = require('electron');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const sources = require('./sources');
const spotify = require('./spotify');
const photos = require('./photos');
const homeassistant = require('./homeassistant');
const calendar = require('./calendar');
const portainer = require('./portainer');
const network = require('./network');
const updater = require('./updater');
const remote = require('./remote');
const todo = require('./todo');
const notepad = require('./notepad');
const voice = require('./voice');

spotify.init(config);
homeassistant.init(config);
calendar.init(config);
portainer.init(config, homeassistant);
todo.init(config, homeassistant, (list) => {
  if (win && !win.isDestroyed()) win.webContents.send('todo:changed', list);
});
notepad.init(config, (evt) => {
  if (win && !win.isDestroyed()) win.webContents.send('notepad:changed', evt);
});
// Photo frame pictures are served as ldphoto://img/<path> (see photos.js).
protocol.registerSchemesAsPrivileged([
  { scheme: 'ldphoto', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // The offline speech model for voice control (see voice.js).
  { scheme: 'ldvoice', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

// Linux: Chromium only reads text aloud through speech-dispatcher when asked to (used by the weather briefing).
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-speech-dispatcher');

let win = null;

// ---- Monitors ----
// display.monitorId (saved from Settings) wins; display.monitor is the screen number (0 = first).
function chosenDisplay(cfg) {
  const displays = screen.getAllDisplays();
  return displays.find((d) => d.id === cfg.display?.monitorId)
    || displays[cfg.display?.monitor ?? 0]
    || screen.getPrimaryDisplay();
}

function listDisplays() {
  const primary = screen.getPrimaryDisplay().id;
  const current = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()).id : null;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id,
    number: i + 1,
    label: d.label || '',
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
    primary: d.id === primary,
    current: d.id === current,
  }));
}

function moveToDisplay(d) {
  if (!win || win.isDestroyed()) return;
  const full = win.isFullScreen();
  let done = false;
  const place = () => {
    if (done || win.isDestroyed()) return;
    done = true;
    win.setBounds(d.bounds);
    if (full) setTimeout(() => !win.isDestroyed() && win.setFullScreen(true), 150);
  };
  if (full) {
    // Leave fullscreen first (Windows won't move a fullscreen window), then go fullscreen on the new screen.
    win.once('leave-full-screen', () => setTimeout(place, 100));
    setTimeout(place, 800); // in case the event never comes
    win.setFullScreen(false);
  } else place();
}

// Shows a big number on every screen for a couple of seconds, so you can tell them apart.
function identifyDisplays() {
  screen.getAllDisplays().forEach((d, i) => {
    const w = new BrowserWindow({
      x: d.bounds.x + Math.round(d.bounds.width / 2) - 160, y: d.bounds.y + Math.round(d.bounds.height / 2) - 160,
      width: 320, height: 320, frame: false, transparent: true, alwaysOnTop: true, focusable: false,
      skipTaskbar: true, resizable: false, webPreferences: { sandbox: true },
    });
    const html = `<body style="margin:0;display:grid;place-items:center;height:100vh;background:rgba(10,14,26,.85);border-radius:40px;
      font:700 200px 'Segoe UI',system-ui,sans-serif;color:#6ee7ff">${i + 1}</body>`;
    w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    setTimeout(() => !w.isDestroyed() && w.close(), 2500);
  });
}

function createWindow() {
  const cfg = config.load();
  const target = chosenDisplay(cfg);
  const { x, y, width, height } = target.bounds;

  win = new BrowserWindow({
    x, y, width, height,
    fullscreen: cfg.display?.fullscreen !== false,
    autoHideMenuBar: true,
    backgroundColor: cfg.display?.background || '#0b0f14',
    title: 'Lawless Dashboard',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required', // lets the lofi player start on its own
    },
  });
  win.setMenuBarVisibility(false);
  // Closing the dashboard quits the app, including the hidden voice listener window.
  win.on('closed', () => { win = null; app.quit(); });
  // Touch screens: no pinch-zoom of the whole dashboard and no long-press menus.
  win.webContents.on('did-finish-load', () => win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {}));
  win.webContents.on('context-menu', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Keyboard controls: F11 fullscreen, F5 / Ctrl+R reload, Ctrl+Q quit. (E and Esc are handled by the layout editor.)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    // Ctrl on Windows and Linux, Cmd on a Mac.
    const mod = input.control || (process.platform === 'darwin' && input.meta);
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (input.key === 'F5' || (mod && input.key.toLowerCase() === 'r')) win.reload();
    else if (mod && input.key.toLowerCase() === 'q') app.quit();
    else if (input.key === 'F12') win.webContents.toggleDevTools();
    else if (mod && input.key === ',') shell.openPath(config.path()); // open config.json in your editor
    else return;
    event.preventDefault(); // so the Mac menu doesn't handle the same key a second time
  });

  // Never let the page navigate away; open links in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Reload the page whenever config.json is saved.
  config.watch(() => win && !win.isDestroyed() && win.webContents.send('config:changed'));

  // Monitors plugged in or unplugged: update Settings, and go back to the chosen
  // monitor if it has just been reconnected.
  const onDisplays = () => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('displays:changed');
    const want = config.load().display?.monitorId;
    const d = screen.getAllDisplays().find((x) => x.id === want);
    if (d && screen.getDisplayMatching(win.getBounds()).id !== d.id) moveToDisplay(d);
  };
  screen.on('display-added', onDisplays);
  screen.on('display-removed', onDisplays);
}

// ---- IPC: the page asks, the main process answers ----

// Config without the secrets block, so keys are never exposed to the page.
ipcMain.handle('config:get', () => {
  const { secrets, ...publicCfg } = config.load();
  return { ...publicCfg, configPath: config.path() };
});

// List widget scripts so new widgets are picked up just by dropping a file in renderer/widgets.
ipcMain.handle('config:save', (_e, patch) => config.savePatch(patch));
ipcMain.handle('config:open', () => shell.openPath(config.path()));

ipcMain.handle('widgets:list', () => {
  const dir = path.join(__dirname, '..', 'renderer', 'widgets');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
});

// Widgets that use a place. They follow the location set in Settings unless they have their own.
const LOCATION_SOURCES = new Set(['weather', 'flights', 'sky', 'radar', 'gas']);
// Sources the page may call directly (sportsTeams, cryptoSearch and searchPlaces have their own channels).
const DATA_SOURCES = new Set(['weather', 'stocks', 'solarwinds', 'lofi', 'worldradio', 'flights', 'sky', 'sports', 'radar', 'crypto', 'gas', 'photos', 'spotify', 'lyrics', 'homeassistant', 'calendar', 'network', 'server', 'verse', 'f1']);

// Generic data fetch: data:get('weather', options) -> sources.weather(options, secrets)
ipcMain.handle('data:get', async (_e, source, options) => {
  const fn = DATA_SOURCES.has(source) && sources[source];
  if (!fn) throw new Error(`Unknown data source "${source}"`);
  const cfg = config.load();
  const opts = { ...(options || {}) };
  if (LOCATION_SOURCES.has(source)) {
    const loc = cfg.location || {};
    if (!opts.location && opts.latitude == null) {
      if (loc.latitude != null) {
        opts.latitude = loc.latitude;
        opts.longitude = loc.longitude;
        opts.label = opts.label || loc.name;
      } else if (loc.name) opts.location = loc.name;
    }
    if (!opts.units && cfg.units) opts.units = cfg.units;
  }
  return fn(opts, cfg.secrets || {});
});

// Settings menu: find places by name, and pick the monitor.
ipcMain.handle('location:search', (_e, q) => sources.searchPlaces(String(q || '')));
ipcMain.handle('displays:list', () => listDisplays());
ipcMain.handle('displays:identify', () => identifyDisplays());
ipcMain.handle('displays:move', (_e, id) => {
  const displays = screen.getAllDisplays();
  const i = displays.findIndex((d) => d.id === id);
  if (i < 0) throw new Error('That screen is no longer connected');
  config.savePatch({ display: { monitorId: id, monitor: i } });
  moveToDisplay(displays[i]);
  return true;
});

// Widget options in Settings: sports teams, coin search, photo folder, Spotify sign-in.
ipcMain.handle('sports:teams', (_e, league) => sources.sportsTeams(String(league || '')));
ipcMain.handle('crypto:search', (_e, q) => sources.cryptoSearch(String(q || '')));
ipcMain.handle('photos:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a photo folder', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('spotify:status', () => spotify.status());
ipcMain.handle('spotify:setClientId', (_e, id) => spotify.setClientId(id));
ipcMain.handle('spotify:connect', async () => {
  const r = await spotify.connect((url) => shell.openExternal(url));
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
  return r;
});
ipcMain.handle('spotify:disconnect', () => spotify.disconnect());
ipcMain.handle('ha:status', () => homeassistant.status());
ipcMain.handle('ha:save', (_e, url, token) => homeassistant.save(url, token));
ipcMain.handle('ha:clear', () => homeassistant.clear());
ipcMain.handle('ha:entities', () => homeassistant.entities());
ipcMain.handle('ha:lamp', (_e, on, preferIds) => homeassistant.lamp(!!on, Array.isArray(preferIds) ? preferIds.map(String) : []));
ipcMain.handle('calendar:status', () => calendar.status());
ipcMain.handle('calendar:add', (_e, name, url, color) => calendar.addFeed(name, url, color));
ipcMain.handle('calendar:remove', (_e, index) => calendar.removeFeed(index));
ipcMain.handle('portainer:status', () => portainer.status());
ipcMain.handle('portainer:save', (_e, url, token, env) => portainer.save(url, token, env));
ipcMain.handle('portainer:clear', () => portainer.clear());
ipcMain.handle('network:speedtest', () => network.runSpeedTest());

// Window controls for touch screens (no keyboard for F11 or Ctrl+Q)
ipcMain.handle('window:fullscreen', (_e, on) => {
  if (!win || win.isDestroyed()) return false;
  win.setFullScreen(typeof on === 'boolean' ? on : !win.isFullScreen());
  return win.isFullScreen();
});
ipcMain.handle('window:isFullscreen', () => !!win && !win.isDestroyed() && win.isFullScreen());
ipcMain.handle('app:quit', () => app.quit());
// Whether Chromium can use the graphics chip. When it can't (an old or blocked driver, or a Remote Desktop
// session), every frame is drawn by the CPU and animation gets choppy; Settings says so.
ipcMain.handle('app:gpu', () => {
  const s = app.getGPUFeatureStatus();
  return { compositing: !/disabled|software/.test(s.gpu_compositing || ''), canvas: !/disabled|software/.test(s['2d_canvas'] || '') };
});

// Updates (see updater.js)
ipcMain.handle('update:status', () => updater.status());
ipcMain.handle('update:check', () => updater.check({ manual: true }));
ipcMain.handle('update:setEnabled', (_e, on) => updater.setEnabled(on));

// Chores and to-do lists (see todo.js)
ipcMain.handle('todo:lists', () => todo.lists());
ipcMain.handle('todo:get', (_e, id) => todo.get(id));
ipcMain.handle('todo:change', (_e, c) => todo.change(c && typeof c === 'object' ? c : {}));

// Notepad drawing (see notepad.js)
ipcMain.handle('notepad:get', () => notepad.get());
ipcMain.handle('notepad:change', (_e, c) => notepad.change(c && typeof c === 'object' ? c : {}));

// Voice control (see voice.js and renderer/voice.js)
ipcMain.handle('voice:status', () => voice.status());
ipcMain.handle('voice:setEnabled', (_e, on) => voice.setEnabled(!!on));
ipcMain.handle('voice:retry', () => { voice.download(); return voice.status(); });
ipcMain.handle('voice:grammar', (_e, json) => { voice.setGrammar(String(json || '')); });
voice.initIpc(ipcMain);

// Phone remote (see remote.js). The phone's requests reach the page only as the checked actions below.
ipcMain.handle('remote:status', () => remote.status());
ipcMain.handle('remote:setEnabled', (_e, on) => remote.setEnabled(!!on));
ipcMain.handle('remote:pair', () => remote.startPairing());
ipcMain.handle('remote:stopPair', () => remote.stopPairing());
ipcMain.handle('remote:forget', (_e, id) => remote.forget(typeof id === 'string' ? id : null));

const pageReady = () => win && !win.isDestroyed() && !win.webContents.isLoading();
const remoteBridge = {
  async state() {
    if (!pageReady()) return { loading: true };
    return (await win.webContents.executeJavaScript('window.Remote ? window.Remote.state() : { loading: true }')) || { loading: true };
  },
  async act(action) {
    if (!pageReady()) throw new Error('The dashboard is still loading');
    // action was rebuilt from a fixed list of fields in remote.js, so this is plain data.
    return win.webContents.executeJavaScript(`window.Remote && window.Remote.act(${JSON.stringify(action)})`);
  },
  notify(s) { if (win && !win.isDestroyed()) win.webContents.send('remote:changed', s); },
};

app.whenReady().then(() => {
  protocol.handle('ldphoto', photos.handler(net));
  protocol.handle('ldvoice', voice.handler(net));
  // The microphone is only allowed while voice control is on, and only for audio.
  const { session } = require('electron');
  // Only the hidden voice listener window gets it, never the dashboard page.
  const micOk = (wc, types) => voice.enabled() && voice.isListener(wc) && (!types || types.every((t) => t === 'audio'));
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(permission === 'media' ? micOk(wc, details?.mediaTypes) : true);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, _origin, details) => (permission === 'media' ? micOk(wc, details?.mediaType ? [details.mediaType] : null) : true));
  const toPage = (channel, data) => win && !win.isDestroyed() && win.webContents.send(channel, data);
  voice.init(config, (s) => toPage('voice:changed', s), toPage);
  createWindow();
  updater.init(config, (s) => win && !win.isDestroyed() && win.webContents.send('update:changed', s));
  remote.init(config, remoteBridge);
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => notepad.flush());
