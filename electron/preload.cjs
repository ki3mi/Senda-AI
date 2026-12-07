const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('education', {
  request: (action, payload) => ipcRenderer.invoke('education:request', action, payload),
  onChanged(callback) {
    const listener = () => callback();
    ipcRenderer.on('education:changed', listener);
    return () => ipcRenderer.removeListener('education:changed', listener);
  },
});
