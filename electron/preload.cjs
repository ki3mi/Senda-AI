const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('education', {
  request: (action, payload) => ipcRenderer.invoke('education:request', action, payload),
});
