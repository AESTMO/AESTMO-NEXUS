// Aestmo Support for Windows: the live support inbox (support.aestmo.com) in its own window.
// The inbox itself runs on the server, so every PC sees the same chats live and gets new features without reinstalling.
const { app, BrowserWindow, shell, Menu, Tray, nativeImage, ipcMain, Notification } = require('electron');
const path = require('path');
const URL_APP = 'https://support.aestmo.com/';
const ORIGIN = new URL(URL_APP).origin;
let win = null, tray = null, quitting = false, unread = 0;

app.setAppUserModelId('com.aestmo.support');   // needed for Windows notifications

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on('second-instance', showWin);
  app.whenReady().then(() => { create(); makeTray(); });
  ipcMain.on('aestmo-show', showWin);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => {});        // keep running in the tray
}

function showWin() {
  if (!win || win.isDestroyed()) return create();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 380, minHeight: 500, show: false,
    backgroundColor: '#0f172a', title: 'Aestmo Brand Support', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'persist:aestmo-support', preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(['notifications', 'media', 'clipboard-sanitized-write'].includes(perm)));
  win.once('ready-to-show', () => { win.show(); win.maximize(); });
  setTimeout(() => { try { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); } catch (e) {} }, 5000);

  const inside = (u) => { try { return new URL(u).origin === ORIGIN; } catch (e) { return false; } };
  // media (photos, files) and links open in the normal browser, except our own media which opens in a new app window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (inside(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png') } };
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!inside(url) && !url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  // server restarting (502/503) -> show the waiting page instead of a blank window
  win.webContents.on('did-navigate', (e, url, code) => { if (code >= 500 && inside(url)) win.loadFile(path.join(__dirname, 'offline.html')); });
  win.webContents.on('did-fail-load', (e, code, desc, url, main) => { if (main && code !== -3) win.loadFile(path.join(__dirname, 'offline.html')); });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) { e.preventDefault(); win.loadURL(URL_APP); }
    if (input.key === 'F12' && input.control && input.shift) win.webContents.openDevTools({ mode: 'detach' });
  });
  // the page title is "(3) Aestmo Support" when 3 chats are unread
  win.on('page-title-updated', (e, title) => {
    const m = /^\((\d+)\)/.exec(title); const n = m ? +m[1] : 0;
    if (n > unread && !win.isFocused()) win.flashFrame(true);
    unread = n;
    if (tray) tray.setToolTip(n ? `Aestmo Brand Support - ${n} unread chat${n > 1 ? 's' : ''}` : 'Aestmo Brand Support');
  });
  win.on('focus', () => win.flashFrame(false));
  // closing the window keeps the app in the tray so new-message alerts still come
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
  win.loadURL(URL_APP);
}

function makeTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('Aestmo Brand Support');
  const build = () => Menu.buildFromTemplate([
    { label: 'Open Aestmo Brand Support', click: showWin },
    { label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(build());
  tray.on('click', showWin);
}
