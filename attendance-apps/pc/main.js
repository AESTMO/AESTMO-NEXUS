// Aestmo Attendance for Windows: the app lives on the website, so screens are always the newest version.
const { app, BrowserWindow, shell, Menu, session } = require('electron');
const path = require('path');
const ORIGIN = 'https://nexus.aestmo.com', HOME = ORIGIN + '/attendance/';
const inside = u => { try { const x = new URL(u); return x.origin === ORIGIN && x.pathname.startsWith('/attendance/'); } catch (e) { return false; } };
let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(create);
  app.on('window-all-closed', () => app.quit());
}
function create() {
  Menu.setApplicationMenu(null);
  const part = 'persist:attendance', ses = session.fromPartition(part);
  // only the camera, and only for our own page
  ses.setPermissionRequestHandler((wc, perm, cb, d) => cb(perm === 'media' && inside(wc.getURL()) && !(d.mediaTypes || []).includes('audio')));
  ses.setPermissionCheckHandler((wc, perm, origin) => perm === 'media' && String(origin).startsWith(ORIGIN));
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 560, show: false, backgroundColor: '#0f2f7a', title: 'Aestmo Attendance', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: part, backgroundThrottling: false } });
  win.once('ready-to-show', () => { win.show(); win.maximize(); });
  setTimeout(() => { if (win && !win.isVisible()) win.show(); }, 5000);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('did-fail-load', (e, code, desc, url, main) => { if (main && code !== -3) { win.loadFile(path.join(__dirname, 'offline.html')); setTimeout(() => win && win.loadURL(HOME), 15000); } });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F5') { e.preventDefault(); win.loadURL(HOME); } });
  win.on('closed', () => { win = null; });
  win.loadURL(HOME);
}
