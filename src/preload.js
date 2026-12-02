// The only bridge between the page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dashboard', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  listWidgets: () => ipcRenderer.invoke('widgets:list'),
  getData: (source, options) => ipcRenderer.invoke('data:get', source, options),
  onConfigChanged: (cb) => ipcRenderer.on('config:changed', cb),
});
