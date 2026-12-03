// The only bridge between the page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dashboard', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  listWidgets: () => ipcRenderer.invoke('widgets:list'),
  saveConfig: (patch) => ipcRenderer.invoke('config:save', patch),
  openConfigFile: () => ipcRenderer.invoke('config:open'),
  getData: (source, options) => ipcRenderer.invoke('data:get', source, options),
  onConfigChanged: (cb) => ipcRenderer.on('config:changed', cb),
  searchPlaces: (q) => ipcRenderer.invoke('location:search', q),
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  identifyDisplays: () => ipcRenderer.invoke('displays:identify'),
  moveToDisplay: (id) => ipcRenderer.invoke('displays:move', id),
  onDisplaysChanged: (cb) => ipcRenderer.on('displays:changed', cb),
  sportsTeams: (league) => ipcRenderer.invoke('sports:teams', league),
  searchCoins: (q) => ipcRenderer.invoke('crypto:search', q),
  pickFolder: () => ipcRenderer.invoke('photos:pick'),
  spotifyStatus: () => ipcRenderer.invoke('spotify:status'),
  spotifySetClientId: (id) => ipcRenderer.invoke('spotify:setClientId', id),
  spotifyConnect: () => ipcRenderer.invoke('spotify:connect'),
  spotifyDisconnect: () => ipcRenderer.invoke('spotify:disconnect'),
  haStatus: () => ipcRenderer.invoke('ha:status'),
  haSave: (url, token) => ipcRenderer.invoke('ha:save', url, token),
  haClear: () => ipcRenderer.invoke('ha:clear'),
  haEntities: () => ipcRenderer.invoke('ha:entities'),
});
