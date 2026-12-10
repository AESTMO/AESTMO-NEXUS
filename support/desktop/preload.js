// Small bridge so a click on a Windows notification can bring the app window back from the tray.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aestmoDesktop', { show: () => ipcRenderer.send('aestmo-show'), version: '1.2.0' });
