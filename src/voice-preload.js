// Bridge for the hidden voice listener window (renderer/voice-listener.html). It can only ask for the
// phrases to listen for and report what it heard. It has no access to config, keys or anything else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('listener', {
  grammar: () => ipcRenderer.invoke('voiceListener:grammar'),
  heard: (text, final, words) => ipcRenderer.send('voiceListener:heard', { text: String(text), final: !!final, words: Array.isArray(words) ? words : [] }),
  state: (state, message) => ipcRenderer.send('voiceListener:state', { state, message: message || '' }),
});
