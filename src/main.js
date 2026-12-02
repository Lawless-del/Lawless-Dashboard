// Lawless Dashboard - Electron main process.
// Loads config.json, opens a fullscreen window on the chosen monitor, and does
// all network calls here (so API keys never reach the page and CORS is not an issue).

const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const sources = require('./sources');

let win = null;

function createWindow() {
  const cfg = config.load();
  const displays = screen.getAllDisplays();
  const target = displays[cfg.display?.monitor ?? 0] || screen.getPrimaryDisplay();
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
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Keyboard controls: F11 fullscreen, F5 / Ctrl+R reload, Ctrl+Q quit. (E and Esc are handled by the layout editor.)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) win.reload();
    else if (input.control && input.key.toLowerCase() === 'q') app.quit();
    else if (input.key === 'F12') win.webContents.toggleDevTools();
    else if (input.control && input.key === ',') shell.openPath(config.path()); // open config.json in your editor
  });

  // Never let the page navigate away; open links in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // Reload the page whenever config.json is saved.
  config.watch(() => win && !win.isDestroyed() && win.webContents.send('config:changed'));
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

// Generic data fetch: data:get('weather', options) -> sources.weather(options, secrets)
ipcMain.handle('data:get', async (_e, source, options) => {
  const fn = sources[source];
  if (!fn) throw new Error(`Unknown data source "${source}"`);
  return fn(options || {}, config.load().secrets || {});
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
