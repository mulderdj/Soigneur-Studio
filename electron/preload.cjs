// The desktop app's bridge for the page (src/platform/server.js): read and
// change the account server the app talks to (Settings > Server).

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('soigneurDesktop', {
    server: () => ipcRenderer.invoke('server:get'),
    setServer: origin => ipcRenderer.invoke('server:set', origin),
    trustRoot: fingerprint => ipcRenderer.invoke('server:trust-root', fingerprint),
});
