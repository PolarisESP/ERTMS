const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getLanIps: () => ipcRenderer.invoke('get-lan-ips'),
  toggleAlwaysOnTop: (enable) => ipcRenderer.invoke('toggle-always-on-top', enable),
  setOpacity: (opacity) => ipcRenderer.invoke('set-opacity', opacity),
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  onAlwaysOnTopChanged: (callback) => ipcRenderer.on('always-on-top-changed', (_event, value) => callback(value)),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: (customUrl) => ipcRenderer.invoke('check-for-updates', customUrl),
  applyUpdate: (explicitType) => ipcRenderer.invoke('apply-update', explicitType),
  onUpdateStatus: (callback) => {
    const subscription = (_event, data) => callback(data);
    ipcRenderer.on('update-status', subscription);
    return () => ipcRenderer.removeListener('update-status', subscription);
  }
});
