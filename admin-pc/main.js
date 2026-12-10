// Nexus Admin for Windows: the admin panel (nexus.aestmo.com/admin) in its own window.
// The panel itself lives on the website, so it is always the newest version - this app never needs an update for panel changes.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');
const URL_ADMIN = 'https://nexus.aestmo.com/admin/';
let win = null;

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } else if (app.isReady()) create(); });
  app.whenReady().then(create);
  app.on('window-all-closed', () => app.quit());
}

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#0b1730', title: 'Nexus Admin', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'persist:nexus-admin' } });
  win.once('ready-to-show', () => { win.show(); win.maximize(); });
  setTimeout(() => { try { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); } catch (e) {} }, 5000);
  // only the admin panel stays inside this window; every other link (Open Nexus, downloads pages) opens in the normal browser
  const inside = (u) => { try { const x = new URL(u); return x.origin === 'https://nexus.aestmo.com' && x.pathname.startsWith('/admin'); } catch (e) { return false; } };
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!inside(url) && !url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('did-fail-load', (e, code, desc, url, main) => { if (main && code !== -3) win.loadFile(path.join(__dirname, 'offline.html')); });
  win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) { e.preventDefault(); win.loadURL(URL_ADMIN); } });
  win.on('closed', () => { win = null; });
  win.loadURL(URL_ADMIN);
}
