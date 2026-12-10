/* Aestmo Nexus desktop: local replacements for the things that only exist inside Claude
   (shared database, downloads, user identity). Everything is stored on this PC. */
(function () {
  'use strict';
  // ---- Android app (WebView): files go to the phone's Downloads through the app, printing goes to Android's print screen ----
  function appSave(name, bytes) {
    return new Promise(function (res, rej) {
      try {
        var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), CH = 384 * 1024, i = 0;
        if (!AestmoApp.begin(String(name || 'file'), '')) { rej(new Error('Could not save the file')); return; }
        (function step() {
          try {
            var end = Math.min(i + CH, u8.length), part = u8.subarray(i, end), bin = '', k = 0;
            for (; k < part.length; k += 0x8000) bin += String.fromCharCode.apply(null, part.subarray(k, k + 0x8000));
            if (part.length && !AestmoApp.chunk(btoa(bin))) { rej(new Error('Could not save the file')); return; }
            i = end; if (i < u8.length) setTimeout(step, 0); else res(AestmoApp.end() || name);
          } catch (e) { rej(e); }
        })();
      } catch (e) { rej(e); }
    });
  }
  if (/AestmoNexusApp/.test(navigator.userAgent) || navigator.standalone === true) { try { document.documentElement.classList.add('nxapp'); } catch (e) {} }
  function appReady() { try { if (window.AestmoApp && AestmoApp.ready) AestmoApp.ready(); } catch (e) {} }
  // phone app: the screens update by themselves like the web; when the installed app itself is older than the newest one, offer the new APK
  function appUpdateCheck() {
    try {
      if (!window.AestmoApp) return;
      var cur = 2; try { cur = AestmoApp.version ? +AestmoApp.version() : (AestmoApp.ready ? 3 : 2); } catch (e) {}
      fetch('app-version.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
        if (!v || !(+v.code > cur) || !v.url || document.getElementById('nxAppUpd')) return;
        var skip = 0; try { skip = +(sessionStorage.getItem('nxAppUpdLater') || 0); } catch (e) {} if (skip) return;
        var ov = document.createElement('div'); ov.id = 'nxAppUpd';
        ov.style.cssText = 'position:fixed;inset:0;z-index:2147483002;background:rgba(4,8,16,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:18px;font-family:Inter,system-ui,sans-serif';
        ov.innerHTML = '<div style="background:#151b28;color:#fff;border:1px solid rgba(74,144,226,.6);border-radius:26px;padding:30px 22px 22px;max-width:420px;width:100%;text-align:center;box-shadow:0 30px 90px rgba(0,0,0,.6)">'
          + '<div style="width:64px;height:64px;border-radius:18px;background:#fff;margin:0 auto 16px;display:flex;align-items:center;justify-content:center"><div class="logo-emb" style="width:50px;height:50px"></div></div>'
          + '<div style="font:800 24px/1.2 Inter,system-ui">App update is ready</div>'
          + '<div style="margin:10px 0 18px;font:500 14px/1.5 Inter,system-ui;color:#aab3c5">A newer Aestmo Nexus app is available. Download it and tap the file to install. Your login and data stay.</div>'
          + '<a id="nxAppUpdGo" href="' + String(v.url).replace(/"/g, '') + '" style="display:block;border-radius:14px;padding:16px;font:800 17px Inter,system-ui;text-decoration:none;color:#fff;background:linear-gradient(120deg,#3b82d6,#2a6fb8 55%,#1c4f8a)">Download update</a>'
          + '<button id="nxAppUpdNo" type="button" style="display:block;width:100%;margin-top:10px;border-radius:14px;padding:14px;font:700 15px Inter,system-ui;background:transparent;color:#fff;border:1px solid #34405a">Later</button></div>';
        document.body.appendChild(ov);
        document.getElementById('nxAppUpdNo').onclick = function () { try { sessionStorage.setItem('nxAppUpdLater', '1'); } catch (e) {} ov.remove(); };
        document.getElementById('nxAppUpdGo').onclick = function () { setTimeout(function () { ov.remove(); }, 400); };
      }).catch(function () {});
    } catch (e) {}
  }
  if (window.AestmoApp) { setTimeout(appUpdateCheck, 9000); setInterval(appUpdateCheck, 6 * 60 * 60 * 1000); }
  if (window.AestmoApp) {
    try { if (AestmoApp.print) window.print = function () { AestmoApp.print(); }; } catch (e) {}
    // any "download" link made by the page (blob / data address) is saved through the app as well
    var appLink = function (a) {
      try {
        if (!a || !a.hasAttribute || !a.hasAttribute('download')) return false; var h = a.href || ''; if (!/^(blob:|data:)/.test(h)) return false;
        var nm = a.getAttribute('download') || 'file';
        fetch(h).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return appSave(nm, new Uint8Array(b)); }).catch(function () {});
        return true;
      } catch (e) { return false; }
    };
    var aClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (appLink(this)) return; return aClick.apply(this, arguments); };
    document.addEventListener('click', function (e) { var a = e.target && e.target.closest && e.target.closest('a[download]'); if (a && appLink(a)) e.preventDefault(); }, true);
  }
  var WEB = !window.nxNative;               // true when opened in a normal browser (the web version), false inside the Windows app
  var N = window.nxNative || {
    dbLoad: function () { return '{}'; }, dbSave: function () { return Promise.resolve(); }, dbSaveSync: function () {},
    getFolder: function () { return Promise.resolve('your Downloads folder'); }, pickFolder: function () { return Promise.resolve(''); }, openFolder: function () { return Promise.resolve(); },
    list: function () { return Promise.resolve([]); }, read: function () { return Promise.resolve(null); }, onSaved: function () {},
    write: function (name, bytes) {
      if (window.AestmoApp && AestmoApp.begin) return appSave(name, bytes);   // Android app: save into the phone's Downloads
      var a = document.createElement('a'), u = URL.createObjectURL(new Blob([bytes])); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 20000); return Promise.resolve(name);
    }
  };
  // app account: lets every staff device open straight to the Nexus login (no cloud screen). It only opens this app's own cloud data.
  var AUTO = { email: 'app@aestmo-nexus.app', password: 'K8YePAyGt4xmGLKZMJwebaUu' };
  var CLOUD_EMAIL = (function () { try { return localStorage.getItem('nxCloudEmail') || ''; } catch (e) { return ''; } })();   // the shared cloud account's email (typed once per device)
  // print pages open in their own window (like the online Nexus) instead of the print dialog over the app
  try { sessionStorage.setItem('aestmo_print_blocked', '1'); } catch (e) {}
  var DOCS = {}, IDX = {}, LEASE = {}, subs = [], timer = 0, dirty = false;
  try { DOCS = JSON.parse(N.dbLoad() || '{}') || {}; } catch (e) { DOCS = {}; }
  function colOf(p) { return p.slice(0, p.lastIndexOf('/')); }
  function idOf(p) { return p.slice(p.lastIndexOf('/') + 1); }
  Object.keys(DOCS).forEach(function (p) { var c = colOf(p); (IDX[c] = IDX[c] || {})[idOf(p)] = 1; });
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function flush() { clearTimeout(timer); if (!dirty) return; dirty = false; try { N.dbSave(JSON.stringify(DOCS)); } catch (e) {} }
  function flushSync() { clearTimeout(timer); if (!dirty) return; dirty = false; try { N.dbSaveSync(JSON.stringify(DOCS)); } catch (e) {} }
  function sched() { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 300); if (LS.ok) { clearTimeout(LS.tm); LS.tm = setTimeout(lsFlush, 400); } }
  // ---- this device's own copy of the data (web / phone: in the browser's IndexedDB; the PC app keeps its own file) ----
  // With it, the app opens from the local copy and asks the cloud only for what changed since the last time ("delta sync").
  var LOCALONLY = /^(presence|locks)\//, RTS = [];   // RTS: lists of records touched while a full check against the cloud is running
  var LS = { ok: false, db: null, q: {}, tm: 0, chain: Promise.resolve(), n: 0 };
  function lsMark(p) { if (LS.ok && !LOCALONLY.test(p)) LS.q[p] = 1; }
  function lsWrite() {
    return new Promise(function (res) {
      var keys = Object.keys(LS.q); if (!keys.length) { res(true); return; } LS.q = {};
      var back = function () { keys.forEach(function (p) { LS.q[p] = 1; }); res(false); };
      try {
        var tx = LS.db.transaction('docs', 'readwrite'), st = tx.objectStore('docs');
        keys.forEach(function (p) { if (DOCS[p] === undefined) st.delete(p); else st.put(JSON.stringify(DOCS[p]), p); });
        tx.oncomplete = function () { res(true); }; tx.onerror = back; tx.onabort = back;
      } catch (e) { back(); }
    });
  }
  // resolves true once everything changed so far is safely stored on this device
  function lsFlush() {
    if (!WEB) { clearTimeout(timer); dirty = false; var pr; try { pr = N.dbSave(JSON.stringify(DOCS)); } catch (e) { return Promise.resolve(false); } return Promise.resolve(pr).then(function () { return true; }, function () { return false; }); }
    if (!LS.ok) return Promise.resolve(false);
    clearTimeout(LS.tm); LS.chain = LS.chain.then(lsWrite, lsWrite); return LS.chain;
  }
  function lsClear() { return new Promise(function (res) { if (!LS.ok) { res(false); return; } try { LS.q = {}; var tx = LS.db.transaction('docs', 'readwrite'); tx.objectStore('docs').clear(); tx.oncomplete = function () { res(true); }; tx.onerror = tx.onabort = function () { res(false); }; } catch (e) { res(false); } }); }
  function lsOpen() {
    return new Promise(function (res) {
      var fin = false, done = function (v) { if (!fin) { fin = true; res(v); } };
      try {
        var rq = indexedDB.open('nxLocal', 1);
        rq.onupgradeneeded = function () { try { rq.result.createObjectStore('docs'); } catch (e) {} };
        rq.onerror = rq.onblocked = function () { done(false); };
        rq.onsuccess = function () {
          try {
            LS.db = rq.result; var tx = LS.db.transaction('docs', 'readonly'), st = tx.objectStore('docs'), kq = st.getAllKeys(), vq = st.getAll();
            tx.oncomplete = function () {
              var K = kq.result || [], V = vq.result || [];
              for (var i = 0; i < K.length; i++) { var p = K[i]; if (PEND[p] || DOCS[p] !== undefined) continue; try { DOCS[p] = JSON.parse(V[i]); var c = colOf(p); (IDX[c] = IDX[c] || {})[idOf(p)] = 1; LS.n++; } catch (e) {} }
              LS.ok = true; done(true);
            };
            tx.onerror = tx.onabort = function () { done(false); };
          } catch (e) { done(false); }
        };
      } catch (e) { done(false); }
      setTimeout(function () { done(false); }, 8000);
    });
  }
  // which way this device syncs: 'legacy' = listen to everything (old way), 'delta' = only what changed. Set for everyone in the
  // admin panel (App settings); "?sync=delta" / "?sync=legacy" on the address forces it for this device, "?sync=auto" removes that.
  var SYNC = (function () { var f = '', c = ''; try { var m = /[?&]sync=(delta|legacy|auto)\b/.exec(location.search || ''); if (m) { if (m[1] === 'auto') localStorage.removeItem('nxSyncForce'); else localStorage.setItem('nxSyncForce', m[1]); } f = localStorage.getItem('nxSyncForce') || ''; c = localStorage.getItem('nxSyncCfg') || ''; } catch (e) {} return { want: f || c || 'legacy', forced: f, mode: 'legacy' }; })();
  function syncCfg(v) { try { var w = v && (v.sync === 'delta' || v.sync === 'legacy') ? v.sync : ''; if (w) localStorage.setItem('nxSyncCfg', w); else localStorage.removeItem('nxSyncCfg'); } catch (e) {} }
  var MK = 'nxSyncMeta', M = null;
  function metaLoad() { try { var m = JSON.parse(localStorage.getItem(MK) || 'null'); if (m && m.t) { m.deep = m.deep || {}; m.dl = m.dl || {}; return m; } } catch (e) {} return null; }
  function metaSave() { try { if (M) localStorage.setItem(MK, JSON.stringify(M)); } catch (e) {} }
  // history collections: on a device that syncs the new way they are fetched the first time a screen asks for them
  var LAZY = ['activity', 'ledger', 'saleslog', 'workreports'], DEEP = null;
  function deepNeed(col) { return !!(DEEP && DEEP.lazy[col] && !DEEP.have[col]); }
  function deepLoad(col) { return DEEP && DEEP.load ? DEEP.load(col) : Promise.resolve(); }
  function fetchOne(p) { return DEEP && DEEP.one ? DEEP.one(p) : Promise.resolve(); }
  // ---- deletions: besides removing the record in the cloud, the device notes it in a small "dels" list.
  // A device that only asks for changes cannot see that a record disappeared - the list tells it.
  var DELQ = [], delTm = 0, DLA = {};
  function delLog(p) { if (LOCALONLY.test(p) || /^(dels|usage)\//.test(p)) return; DELQ.push([p, Date.now()]); clearTimeout(delTm); delTm = setTimeout(delFlush, 2000); }
  function delUnlog(p) { if (DELQ.length) DELQ = DELQ.filter(function (e) { return e[0] !== p; }); }
  function delFlush() {
    clearTimeout(delTm); if (!DELQ.length) return; var day = useDay(), base = 'dels/' + day + '_' + OWNER, id = base, n = 1;
    while (DOCS[id] && (DOCS[id].list || []).length >= 2000) id = base + '_' + (++n);
    var cur = DOCS[id] || {}, v = { day: day, by: OWNER, ts: Date.now(), list: (cur.list || []).concat(DELQ) }; DELQ = []; writeDoc(id, v);
  }
  window.addEventListener('pagehide', delFlush);
  function delsApply(p, v) {
    var k = idOf(p), L = (v && v.list) || [], done = (M && M.dl[k]) || DLA[k] || 0; if (done > L.length) done = 0;
    // only a device that syncs the new way needs the list (the old way is told about every removal directly)
    if (SYNC.mode === 'delta' && v && v.by !== OWNER) for (var i = done; i < L.length; i++) { var q = L[i] && L[i][0]; if (!q || DOCS[q] === undefined || PEND[q] || CL.q[q] || LOCALONLY.test(q) || /^dels\//.test(q)) continue; dropDoc(q); }
    DLA[k] = L.length; if (M && M.dl[k] !== L.length) { M.dl[k] = L.length; metaSave(); }
  }
  // old "dels" lists: each device clears its own after 3 weeks (a device away longer than 2 weeks starts from a fresh copy anyway)
  function delsExpire(localOnly) { var cut = Date.now() - 21 * 864e5; Object.keys(IDX.dels || {}).forEach(function (id) { var p = 'dels/' + id, v = DOCS[p]; if (!v || (v.ts || 0) > cut) return; if (v.by === OWNER) { dropDoc(p); cloudPush(p, undefined); } else if (localOnly) dropDoc(p); if (M) delete M.dl[id]; }); }
  // records this device removed because the cloud no longer had them: kept for a while, in case one was removed by mistake
  function trash(p) { try { var T = JSON.parse(localStorage.getItem('nxTrash') || '[]'); T.push({ p: p, d: DOCS[p], t: Date.now() }); T = T.filter(function (x) { return Date.now() - x.t < 30 * 864e5; }).slice(-150); var j = JSON.stringify(T); while (j.length > 400000 && T.length > 1) { T.shift(); j = JSON.stringify(T); } localStorage.setItem('nxTrash', j); } catch (e) {} }
  var nt = 0, touched = {};
  function notify(col) { touched[col] = 1; if (nt) return; nt = setTimeout(function () { nt = 0; var t = touched; touched = {}; subs.slice().forEach(function (s) { if (t[s.col] || (s.path && t[colOf(s.path)])) s.fire(); }); }, 15); }
  function getField(o, f) { return String(f).split('.').reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function setField(o, f, v) { var k = String(f).split('.'), c = o; for (var i = 0; i < k.length - 1; i++) { if (typeof c[k[i]] !== 'object' || c[k[i]] === null) c[k[i]] = {}; c = c[k[i]]; } c[k[k.length - 1]] = v; }
  function snap(p) { var v = DOCS[p]; return { id: idOf(p), exists: v !== undefined, ref: docRef(p), data: function () { return clone(v); } }; }
  function writeDoc(p, v, remote) { DOCS[p] = clone(v); var c = colOf(p); (IDX[c] = IDX[c] || {})[idOf(p)] = 1; notify(c); lsMark(p); sched(); for (var ri = 0; ri < RTS.length; ri++) RTS[ri][p] = 1; if (!remote) { delUnlog(p); cloudPush(p, DOCS[p]); } if (p === 'meta/appsettings') syncCfg(v); }
  // remove a record from this device only (the cloud is not told)
  function dropDoc(p) { if (DOCS[p] === undefined) return; delete DOCS[p]; var c = colOf(p); if (IDX[c]) delete IDX[c][idOf(p)]; notify(c); lsMark(p); sched(); for (var ri = 0; ri < RTS.length; ri++) RTS[ri][p] = 1; }
  function docRef(p) {
    return {
      id: idOf(p), path: p,
      get: function () { if (DOCS[p] === undefined && deepNeed(colOf(p))) return fetchOne(p).then(function () { return snap(p); }); return Promise.resolve(snap(p)); },
      set: function (v) { writeDoc(p, v); return Promise.resolve(); },
      update: function (patch) { var cur = clone(DOCS[p]) || {}; Object.keys(patch || {}).forEach(function (k) { setField(cur, k, clone(patch[k])); }); writeDoc(p, cur); return Promise.resolve(); },
      delete: function () { if (DOCS[p] !== undefined) { dropDoc(p); delLog(p); cloudPush(p, undefined); } return Promise.resolve(); },
      acquire: function (o) { o = o || {}; var L = LEASE[p], now = Date.now(); if (L && L.exp > now && L.holder !== o.holder) return Promise.resolve({ acquired: false }); LEASE[p] = { holder: o.holder, exp: now + (o.ttlMs || 10000) }; return Promise.resolve({ acquired: true, release: function () { delete LEASE[p]; return Promise.resolve(); } }); },
      onSnapshot: function (cb, err) { if (DOCS[p] === undefined && deepNeed(colOf(p))) fetchOne(p); var s = { col: colOf(p), path: p, fire: function () { try { cb(snap(p)); } catch (e) {} } }; subs.push(s); setTimeout(s.fire, 0); return function () { var i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; }
    };
  }
  function query(col, F, O, L) {
    function run() {
      var ids = Object.keys(IDX[col] || {}), out = ids.map(function (id) { return snap(col + '/' + id); });
      F.forEach(function (f) { out = out.filter(function (s) { var a = getField(s.data(), f[0]), b = f[2]; switch (f[1]) { case '<': return a < b; case '<=': return a <= b; case '>': return a > b; case '>=': return a >= b; case '!=': return a !== b; case 'in': return Array.isArray(b) && b.indexOf(a) >= 0; default: return a === b; } }); });
      if (O) out.sort(function (x, y) { var a = getField(x.data(), O[0]), b = getField(y.data(), O[0]); var r = a < b ? -1 : a > b ? 1 : 0; return O[1] === 'desc' ? -r : r; });
      if (L) out = out.slice(0, L);
      return { docs: out, empty: !out.length, size: out.length, forEach: function (fn) { out.forEach(fn); } };
    }
    return {
      where: function (f, op, v) { return query(col, F.concat([[f, op, v]]), O, L); },
      orderBy: function (f, d) { return query(col, F, [f, d || 'asc'], L); },
      limit: function (n) { return query(col, F, O, n); },
      get: function () { var g = deepNeed(col) ? deepLoad(col) : (GATE && GATE[col]); return g ? g.then(function () { return run(); }) : Promise.resolve(run()); },
      add: function (v) { var id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); writeDoc(col + '/' + id, v); return Promise.resolve(docRef(col + '/' + id)); },
      doc: function (id) { return docRef(col + '/' + id); },
      onSnapshot: function (cb, err) { if (deepNeed(col)) deepLoad(col); var s = { col: col, fire: function () { try { cb(run()); } catch (e) { if (err) try { err(e); } catch (x) {} } } }; subs.push(s); setTimeout(s.fire, 0); return function () { var i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; }
    };
  }
  var DB = { doc: function (p) { return docRef(String(p).replace(/^\/+|\/+$/g, '')); }, collection: function (c) { return query(String(c).replace(/^\/+|\/+$/g, ''), [], null, 0); } };

  // ---- cloud sync (Firebase Firestore): every PC shares one live copy; works offline and catches up later ----
  var CL = { db: null, ready: false, q: {}, status: 'off' }, GATE = null;
  function pk(p) { return p.split('/').map(encodeURIComponent).join('~'); }
  function setStatus(st, msg) { CL.status = st; var b = document.getElementById('nxCloud'); if (!b) return; var m = { on: ['#16a34a', '☁ Synced'], wait: ['#d97706', '☁ Connecting…'], off: ['#dc2626', '☁ Offline'], none: ['#6b7280', '☁ Local only'] }[st] || ['#6b7280', st]; b.style.borderColor = m[0]; b.textContent = m[1] + (msg ? ' · ' + msg : ''); }
  // presence (heartbeat every minute) and locks stay on this PC only: syncing them would use up the free daily quota
  // Changes that have not reached the cloud yet are remembered on this device: closing the app while it is still
  // "Connecting…" (or offline) used to lose them, and the older cloud copy then came back (deleted entries reappeared).
  var PEND = {}, PK = 'nxCloudPend', pendT = 0;
  try { PEND = JSON.parse(localStorage.getItem(PK) || '{}') || {}; } catch (e) { PEND = {}; }
  Object.keys(PEND).forEach(function (p) { var it = PEND[p]; if (!it || !it.t || Date.now() - it.t > 7 * 864e5) { delete PEND[p]; return; }
    CL.q[p] = { v: it.x ? undefined : it.v };
    if (it.x) { if (DOCS[p] !== undefined) { delete DOCS[p]; var c0 = colOf(p); if (IDX[c0]) delete IDX[c0][idOf(p)]; } } else { DOCS[p] = clone(it.v); var c1 = colOf(p); (IDX[c1] = IDX[c1] || {})[idOf(p)] = 1; } });
  function pendSave() { clearTimeout(pendT); pendT = setTimeout(function () { try { var k = Object.keys(PEND); if (k.length > 300) { localStorage.setItem(PK + 'K', JSON.stringify(k.map(function (p) { return [p, PEND[p].x ? 1 : 0]; }))); return; } localStorage.setItem(PK, JSON.stringify(PEND)); localStorage.removeItem(PK + 'K'); } catch (e) {} }, 250); }
  // too many unsent changes to store whole: only their names were kept - send them again from this device's own copy
  function pendNames() { try { var K = JSON.parse(localStorage.getItem(PK + 'K') || '[]'); localStorage.removeItem(PK + 'K'); K.forEach(function (e) { var p = e[0]; if (PEND[p] || CL.q[p]) return; if (e[1]) { if (DOCS[p] === undefined) cloudPush(p, undefined); } else if (DOCS[p] !== undefined) cloudPush(p, DOCS[p]); }); } catch (e) {} }
  function cloudPush(p, v) { if (/^(presence|locks)\//.test(p)) return; CL.q[p] = { v: v }; PEND[p] = v === undefined ? { x: 1, t: Date.now() } : { v: v, t: Date.now() }; pendSave(); cloudFlush(); }
  // ---- usage counter: how many cloud reads and writes THIS device made today (shown in the admin panel) ----
  var USE = { d: '', r: 0, w: 0, s: 0, sr: 0, sw: 0 }, UK = 'nxUse';
  function useDay() { var n = new Date(); return n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2); }
  try { var u0 = JSON.parse(localStorage.getItem(UK) || 'null'); if (u0 && u0.d === useDay()) USE = u0; } catch (e) {}
  function useAdd(r, w) { try { var d = useDay(); if (USE.d !== d) USE = { d: d, r: 0, w: 0, s: 0, sr: 0, sw: 0 }; USE.r += r || 0; USE.w += w || 0; var t = Date.now(); if (t - (useAdd.t || 0) > 5000) { useAdd.t = t; localStorage.setItem(UK, JSON.stringify(USE)); } } catch (e) {} }
  function useSave(force) { try {
    if (!CL.ready || !USE.d) return; var now = Date.now(), delta = (USE.r - USE.sr) + (USE.w - USE.sw);
    // once an hour: every report is a write that all other devices then read, and the free daily limit is already tight
    var gap = 60 * 60 * 1000;
    if (!delta && !force) return; if (!force && now - USE.s < gap) return; if (force && now - USE.s < gap) return;
    var id = ''; try { id = localStorage.getItem('nxPcId') || ''; } catch (e) {} if (!id) return;
    var uid = '', nm = ''; try { uid = (window.nxWhoId && window.nxWhoId()) || ''; nm = (uid && window.nxNameImpl && window.nxNameImpl(uid)) || ''; } catch (e) {}
    USE.s = now; USE.sr = USE.r; USE.sw = USE.w + 1; USE.w += 1;   // this save is itself one write
    try { localStorage.setItem(UK, JSON.stringify(USE)); } catch (e) {}
    cloudPush('usage/' + USE.d + '_' + id, { day: USE.d, id: id, r: USE.r, w: USE.w, uid: uid, name: nm, dev: (window.nxDev ? window.nxDev() : (WEB ? 'Web' : 'PC app')), build: window.NX_BUILD || 0, ts: now });
  } catch (e) {} }
  setInterval(function () { useSave(false); }, 120000);
  window.addEventListener('pagehide', function () { useSave(true); });
  function cloudFlush() {
    if (!CL.db || !CL.ready) return; var F = window.nxFirebase, all = Object.keys(CL.q), keys = all.slice(0, 250);
    if (all.length > 250) setTimeout(cloudFlush, 400);
    keys.forEach(function (p) {
      var item = CL.q[p]; delete CL.q[p];
      var ref = F.doc(CL.db, F.col, pk(p)), pr;
      try { pr = item.v === undefined ? F.deleteDoc(ref) : F.setDoc(ref, { p: p, d: JSON.stringify(item.v), t: Date.now() }); } catch (e) { CL.q[p] = item; return; }
      pr.then(function () { if (!/^usage\//.test(p)) useAdd(0, 1); if (!CL.q[p] && PEND[p]) { delete PEND[p]; pendSave(); } });   // the cloud has it now
      pr.catch(function (e) { if (!CL.q[p]) CL.q[p] = item; setStatus('off', 'will retry'); setTimeout(cloudFlush, 15000); });
    });
  }
  function cloudApply(p, d, removed) {
    if (PEND[p]) return;   // this device has a newer change for this record that is still on its way up
    if (removed) { dropDoc(p); return; }
    var v; try { v = JSON.parse(d); } catch (e) { return; }
    if (JSON.stringify(DOCS[p]) !== d) writeDoc(p, v, true);
    if (p.slice(0, 5) === 'dels/') delsApply(p, v);
  }
  // ---- full-screen message / sign-in box ----
  var OV = null, OVWANT = null;
  function showOv(html, plain) {
    OVWANT = html;
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { if (OVWANT === html) showOv(html, plain); }); return; }
    if (!OV) { OV = document.createElement('div'); OV.id = 'nxOv'; OV.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#0b1220;color:#fff;display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif'; document.body.appendChild(OV); }
    OV.innerHTML = '<div style="background:#111a2e;border:1px solid #243049;border-radius:18px;padding:26px;max-width:380px;width:92%;text-align:center">' + html + '</div>'; OV.style.display = 'flex';
  }
  function hideOv() { OVWANT = null; if (OV) OV.style.display = 'none'; }
  function showLogin(F, auth) {
    appReady();
    var ds = !WEB ? '<button id="nxSkip" type="button" style="margin-top:10px;background:transparent;color:#9ca3af;border:0;font:700 13px Inter,system-ui;cursor:pointer">Skip — work on this PC only</button>' : '';
    showOv('<div style="font:800 20px Inter,system-ui;margin-bottom:4px">Aestmo Nexus</div><div style="color:#9ca3af;font:500 13px Inter,system-ui;margin-bottom:14px">Enter the cloud email and password (only needed once on this device)</div>'
      + '<input id="nxEm" type="email" autocomplete="username" placeholder="Cloud email" value="' + esc(CLOUD_EMAIL) + '" style="width:100%;padding:12px;margin-bottom:8px;border-radius:10px;border:1px solid #34405a;background:#0b1220;color:#fff;font:600 15px Inter,system-ui;box-sizing:border-box">'
      + '<input id="nxPw" type="password" autocomplete="current-password" placeholder="Cloud password" style="width:100%;padding:12px;border-radius:10px;border:1px solid #34405a;background:#0b1220;color:#fff;font:600 15px Inter,system-ui;box-sizing:border-box">'
      + '<div id="nxPwErr" style="color:#f87171;font:600 12.5px Inter,system-ui;min-height:18px;margin-top:8px"></div>'
      + '<button id="nxPwGo" type="button" style="width:100%;margin-top:6px;padding:12px;border:0;border-radius:10px;background:linear-gradient(135deg,#ff8a1f,#ff5e0e);color:#1a0d00;font:800 15px Inter,system-ui;cursor:pointer">Sign in</button>' + ds);
    var pw = document.getElementById('nxPw'), er = document.getElementById('nxPwErr'), go = document.getElementById('nxPwGo');
    function submit() {
      var em = document.getElementById('nxEm'), email = (em.value || '').trim(); if (!email || !pw.value) return; go.disabled = true; er.textContent = '';
      CLOUD_EMAIL = email; try { localStorage.setItem('nxCloudEmail', email); } catch (x) {}
      F.signInWithEmailAndPassword(auth, email, pw.value).catch(function (e) {
        go.disabled = false; var c = (e && e.code) || '';
        er.textContent = /invalid|wrong|credential|user-not-found/.test(c) ? 'Wrong email or password' : /network/.test(c) ? 'No internet' : /operation-not-allowed/.test(c) ? 'Cloud login is not switched on yet' : 'Could not sign in (' + c + ')';
      });
    }
    go.onclick = submit; pw.onkeydown = function (e) { if (e.key === 'Enter') submit(); }; setTimeout(function () { pw.focus(); }, 50);
    var sk = document.getElementById('nxSkip'); if (sk) sk.onclick = function () { hideOv(); setStatus('off', 'not signed in'); };
  }
  // ---- delta sync: open from this device's own copy, then ask the cloud only for what changed since the last time ----
  function deltaStart(F, openReady, onErr) {
    SYNC.mode = 'delta';
    var now = Date.now(), MARGIN = 2 * 3600e3, STALE = 14 * 864e5, FULLMS = now < Date.UTC(2026, 11, 20) ? 864e5 : 7 * 864e5;
    var col = F.collection(CL.db, F.col), lazy = {}, OPT = { includeMetadataChanges: true };
    LAZY.forEach(function (c) { lazy[c] = 1; });
    // "core" = everything except the history collections
    var CORE = [], lo = null; LAZY.forEach(function (c) { CORE.push([lo, c + '/']); lo = c + '0'; }); CORE.push([lo, null]);
    var rq = function (r) { return r[0] === null ? F.query(col, F.where('p', '<', r[1])) : r[1] === null ? F.query(col, F.where('p', '>=', r[0])) : F.query(col, F.where('p', '>=', r[0]), F.where('p', '<', r[1])); };
    // read something from the cloud one time (the answer must come from the server, not from a cache)
    var once = function (target, ok, fail, ms) {
      var fin = false, un = null, tm = setTimeout(function () { end(null); }, ms || 120000);
      function end(snap, err) { if (fin) return; fin = true; clearTimeout(tm); setTimeout(function () { try { if (un) un(); } catch (e) {} }, 0); if (snap) { try { ok(snap); } catch (e) { console.error(e); } } else if (fail) fail(err); }
      try { un = F.onSnapshot(target, OPT, function (snap) { if (!snap.metadata.fromCache) end(snap); }, function (e) { end(null, e); }); } catch (e) { end(null, e); }
    };
    var nLocal = function () { var n = 0; for (var p in DOCS) if (!LOCALONLY.test(p)) n++; return n; };
    var status = function () { setStatus('on', nLocal() + ' docs'); };
    var held = function (p) { return !!(PEND[p] || CL.q[p]) || LOCALONLY.test(p); };   // this device's own unsent change, or a record that never goes to the cloud
    // apply a batch of cloud records: the "dels" lists first, so a record deleted and made again ends up present
    var applyAll = function (X) { X.filter(function (x) { return x.p.slice(0, 5) === 'dels/'; }).concat(X.filter(function (x) { return x.p.slice(0, 5) !== 'dels/'; })).forEach(function (x) { cloudApply(x.p, x.d, false); }); };
    var gather = function (snap, X, have) { snap.forEach(function (d) { var x = d.data() || {}; if (!x.p) return; if (have) have[x.p] = 1; X.push(x); }); useAdd(snap.size, 0); };
    var seeded = function () { try { return localStorage.getItem('nxCloudSeeded') === '1'; } catch (e) { return true; } };
    var setDeep = function () { LAZY.forEach(function (c) { DEEP.have[c] = !!(M && M.deep[c]); }); };
    var one = {};
    DEEP = { lazy: lazy, have: {}, p: {},
      load: function (c) {
        if (!lazy[c] || DEEP.have[c]) return Promise.resolve(); if (DEEP.p[c]) return DEEP.p[c];
        return DEEP.p[c] = new Promise(function (res) {
          var T = {}; RTS.push(T);
          once(rq([c + '/', c + '0']), function (snap) {
            var X = [], have = {}; gather(snap, X, have); applyAll(X);
            Object.keys(IDX[c] || {}).forEach(function (id) { var p = c + '/' + id; if (!have[p] && !held(p) && !T[p]) dropDoc(p); });
            RTS.splice(RTS.indexOf(T), 1); DEEP.have[c] = true; if (M) M.deep[c] = 1; lsFlush().then(function () { metaSave(); }); res();
          }, function () { RTS.splice(RTS.indexOf(T), 1); delete DEEP.p[c]; res(); }, 90000);
        });
      },
      one: function (p) {
        if (one[p]) return one[p];
        return one[p] = new Promise(function (res) {
          once(F.doc(CL.db, F.col, pk(p)), function (sn) { /* asked once per session: anything newer arrives by itself */ var ex = typeof sn.exists === 'function' ? sn.exists() : sn.exists; useAdd(1, 0); if (ex) { var x = sn.data() || {}; if (x.p) cloudApply(x.p, x.d, false); } res(); }, function () { delete one[p]; res(); }, 8000);
        });
      } };
    // a record left the "changed since" list: ask the cloud whether it is really gone (the "dels" list normally said so already)
    var verify = function (p) { setTimeout(function () { if (DOCS[p] === undefined || held(p)) return; once(F.doc(CL.db, F.col, pk(p)), function (sn) { var ex = typeof sn.exists === 'function' ? sn.exists() : sn.exists; useAdd(1, 0); if (!ex) { if (!held(p)) dropDoc(p); } else { var x = sn.data() || {}; if (x.p) cloudApply(x.p, x.d, false); } }, null, 20000); }, 6000); };
    var listening = false;
    var listen = function (T0) {
      if (listening) return; listening = true;
      F.onSnapshot(F.query(col, F.where('t', '>', T0)), OPT, function (snap) {
        var at = Date.now(), X = [], nr = 0;
        snap.docChanges().forEach(function (ch) { if (ch.doc.metadata.hasPendingWrites) return; var x = ch.doc.data() || {}; if (!x.p) return; nr++; if (ch.type === 'removed') verify(x.p); else X.push(x); });
        applyAll(X);
        if (!snap.metadata.fromCache) { if (nr) useAdd(nr, 0); lsFlush().then(function (ok) { if (ok && M) { if (at > M.t) M.t = at; M.seen = Date.now(); metaSave(); } }); status(); }
      }, onErr);
    };
    // screens that were already waiting for a history collection before the sync started
    var kick = function () { subs.forEach(function (s) { if (deepNeed(s.col)) deepLoad(s.col); }); };
    // full check of everything this device holds against the cloud (once a day at first, then once a week): repairs anything the
    // "changed since" way could have missed, e.g. a deletion made by a device that still runs an older version
    var recBusy = false;
    var reconcile = function (done) {
      if (recBusy || !M) return; recBusy = true; var T = {}; RTS.push(T);
      var ranges = CORE.slice(); LAZY.forEach(function (c) { if (M.deep[c]) ranges.push([c + '/', c + '0']); });
      var snaps = [], left = ranges.length, failed = false;
      var end = function (ok) { var i = RTS.indexOf(T); if (i >= 0) RTS.splice(i, 1); recBusy = false; if (done) done(ok); };
      var fin = function () {
        if (failed) { end(false); return; }
        var X = [], have = {}; snaps.forEach(function (sn) { gather(sn, X, have); }); applyAll(X);
        var sd = seeded();
        Object.keys(DOCS).forEach(function (p) { if (have[p] || held(p) || T[p]) return; var c = colOf(p); if (lazy[c] && !M.deep[c]) return; if (!sd) { cloudPush(p, DOCS[p]); return; } trash(p); dropDoc(p); });
        try { localStorage.setItem('nxCloudSeeded', '1'); } catch (e) {}
        lsFlush().then(function (ok) { if (ok) { M.full = Date.now(); metaSave(); } end(ok); }); status();
      };
      ranges.forEach(function (r) { once(rq(r), function (sn) { snaps.push(sn); if (!--left) fin(); }, function () { failed = true; if (!--left) fin(); }, 180000); });
    };
    SYNC.full = function () { return new Promise(function (res) { if (recBusy || !M) { res(false); return; } reconcile(res); }); };

    M = metaLoad(); var n0 = nLocal();
    if (M && n0 > 0 && now - (M.seen || 0) < STALE) {              // the usual start: open at once, then catch up
      setDeep(); delsExpire(true); openReady(); status(); listen(M.t - MARGIN); kick();
      if (now - (M.full || 0) > FULLMS || !seeded()) setTimeout(function () { reconcile(); }, 15000);
      return;
    }
    if (!WEB && n0 > 0) {                                           // PC app coming from the old way: it already has a full copy
      M = { t: now, seen: 0, full: 0, deep: {}, dl: {} }; LAZY.forEach(function (c) { M.deep[c] = 1; });
      setDeep(); openReady(); listen(now - MARGIN); setTimeout(function () { reconcile(); }, 3000);
      return;
    }
    // first time on this device (or away for more than two weeks): fetch the working data once
    M = null; setDeep();
    var bar = function (k) { if (!WEB || CL.gotData) return; var pc = Math.min(100, Math.round(k * 100 / CORE.length)); showOv('<div style="font:800 17px Inter,system-ui">Loading your data…</div><div style="margin:14px 0 8px;height:8px;border-radius:6px;background:#243049;overflow:hidden"><div style="height:100%;width:' + Math.max(6, pc) + '%;background:linear-gradient(90deg,#ff8a1f,#ff5e0e);transition:width .4s"></div></div><div style="color:#9ca3af;font:500 13px Inter,system-ui">' + pc + '% · first time on this device can take a minute</div>', true); };
    var fresh = function () {
      var start = Date.now(), snaps = [], left = CORE.length, failed = false; bar(0);
      var fin = function () {
        if (failed) {   // no answer from the cloud: work with what this device has (if anything) and try again shortly
          setStatus('off', 'will retry'); if (n0 > 0 && !CL.gotData) openReady(); setTimeout(fresh, n0 > 0 ? 30000 : 10000); return;
        }
        var X = [], have = {}; snaps.forEach(function (sn) { gather(sn, X, have); });
        M = { t: start, seen: Date.now(), full: Date.now(), deep: {}, dl: {} }; setDeep();
        Object.keys(DOCS).forEach(function (p) { if (!have[p] && !held(p)) dropDoc(p); });   // an old copy of this device: the cloud is right
        applyAll(X);
        try { localStorage.setItem('nxCloudSeeded', '1'); } catch (e) {}
        lsFlush().then(function () { metaSave(); }); openReady(); status(); listen(start - MARGIN); kick();
      };
      CORE.forEach(function (r) { once(rq(r), function (sn) { snaps.push(sn); bar(snaps.length); if (!--left) fin(); }, function () { failed = true; if (!--left) fin(); }, 180000); });
    };
    fresh();
  }
  function cloudStart() {
    var F = window.nxFirebase; if (!F) { setStatus('none'); return; }
    try {
      setStatus('wait');
      var app = F.initializeApp(F.cfg);
      CL.db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentSingleTabManager() }) });
      var auth = F.getAuth(app);
      F.onAuthStateChanged(auth, function (u) {
        if (u && u.isAnonymous) { try { F.signOut(auth); } catch (e) {} return; }
        if (!u) {
          CL.listening = false; setStatus('wait', 'sign in');
          if (!CL.autoTried) { CL.autoTried = true; if (WEB) showOv('<div style="font:800 17px Inter,system-ui">Aestmo Nexus</div><div style="margin-top:8px;color:#9ca3af;font:500 13px Inter,system-ui">Loading…</div>');
            F.signInWithEmailAndPassword(auth, AUTO.email, AUTO.password).catch(function () { showLogin(F, auth); }); return; }
          showLogin(F, auth); return;
        }
        hideOv(); if (WEB && !CL.gotData) showOv('<div style="font:800 17px Inter,system-ui">Loading your data…</div><div style="margin-top:8px;color:#9ca3af;font:500 13px Inter,system-ui">First time on this device can take a minute.</div>', true);
        if (CL.listening) return; CL.listening = true;
        var applySnap = function (snap) { try { if (!snap.metadata.fromCache) { var nr = 0; snap.docChanges().forEach(function (c) { if (!c.doc.metadata.hasPendingWrites) nr++; }); if (nr) useAdd(nr, 0); } } catch (e) {} snap.docChanges().forEach(function (ch) { if (ch.doc.metadata.hasPendingWrites) return; var x = ch.doc.data() || {}; if (x.p) cloudApply(x.p, x.d, ch.type === 'removed'); }); };
        var seedCheck = function (have) {
          if (CL.migrated) return; CL.migrated = true; var done = false; try { done = localStorage.getItem('nxCloudSeeded') === '1'; } catch (e) {}
          if (!done) { Object.keys(DOCS).forEach(function (p) { if (!have[p]) cloudPush(p, DOCS[p]); }); try { localStorage.setItem('nxCloudSeeded', '1'); } catch (e) {} }
        };
        var onErr = function (e) { setStatus('off', (e && e.code) || 'error'); };
        var openReady = function () { appReady(); CL.gotData = true; if (CL.resolveReady) { CL.resolveReady(); CL.resolveReady = null; } if (WEB) hideOv(); };
        var legacyStart = function () {
        if (WEB && F.query && F.where) {   // PC app keeps the single listener: its cache resumes instantly and it has its own saved copy
          // Fast start: load the working data first, then the big history/log collections in the background.
          var DEF = ['activity', 'ledger', 'printhist', 'saleslog', 'workreports'];
          var R = [[null, 'activity/']]; for (var k = 0; k < DEF.length; k++) R.push([DEF[k] + '0', k + 1 < DEF.length ? DEF[k + 1] + '/' : null]);
          var D = DEF.map(function (c) { return [c + '/', c + '0']; });
          var BLOCK = { 1: 1, 2: 1, 4: 1 }, NEED = 3;
          var have = {}, sizes = {}, total = 0, coreDone = 0, coreOk = {}, defDone = 0, defOk = {}, finished = false;
          var bar = function () { if (!WEB || CL.gotData) return; var pc = Math.min(100, Math.round(coreDone * 100 / NEED)); showOv('<div style="font:800 17px Inter,system-ui">Loading your data…</div><div style="margin:14px 0 8px;height:8px;border-radius:6px;background:#243049;overflow:hidden"><div style="height:100%;width:' + Math.max(6, pc) + '%;background:linear-gradient(90deg,#ff8a1f,#ff5e0e);transition:width .4s"></div></div><div style="color:#9ca3af;font:500 13px Inter,system-ui">' + pc + '% · first time on this device can take a minute</div>', true); };
          var sumSizes = function () { total = 0; for (var z in sizes) total += sizes[z]; };
          var cacheHit = false, seenOnce = false; try { seenOnce = localStorage.getItem('nxCoreOnce') === '1' || localStorage.getItem('nxCloudSeeded') !== null; } catch (e) {}   // nxCloudSeeded: set by every earlier version after its first full sync
          var maybeFinish = function () { if (finished || coreDone < NEED || defDone < D.length) return; finished = true; try { localStorage.setItem('nxCoreOnce', '1'); } catch (e) {} setStatus('on', total + ' docs'); seedCheck(have); };
          var gates = {}; if (WEB) DEF.forEach(function (c) { gates[c] = new Promise(function (r) { gates[c + '_r'] = r; }); setTimeout(function () { if (gates[c + '_r']) gates[c + '_r'](); }, 90000); });
          GATE = gates;
          var startDef = function () {
            if (CL.defStarted) return; CL.defStarted = true; setStatus('wait', 'loading history');
            D.forEach(function (r, ix) {
              F.onSnapshot(F.query(F.collection(CL.db, F.col), F.where('p', '>=', r[0]), F.where('p', '<', r[1])), function (snap) {
                applySnap(snap);
                if (!snap.metadata.fromCache || snap.size > 0) {
                  if (!defOk[ix]) { defOk[ix] = 1; defDone++; }
                  if (gates[DEF[ix] + '_r']) { gates[DEF[ix] + '_r'](); gates[DEF[ix] + '_r'] = null; }
                }
                if (!snap.metadata.fromCache) { sizes['d' + ix] = snap.size; sumSizes(); snap.forEach(function (d) { var x = d.data(); if (x && x.p) have[x.p] = 1; }); }
                maybeFinish();
              }, function (e) { if (!defOk[ix]) { defOk[ix] = 1; defDone++; } if (gates[DEF[ix] + '_r']) { gates[DEF[ix] + '_r'](); gates[DEF[ix] + '_r'] = null; } onErr(e); });
            });
          };
          bar();
          R.forEach(function (r, ix) {
            var q = F.collection(CL.db, F.col), qq = r[0] === null ? F.query(q, F.where('p', '<', r[1])) : r[1] === null ? F.query(q, F.where('p', '>=', r[0])) : F.query(q, F.where('p', '>=', r[0]), F.where('p', '<', r[1]));
            F.onSnapshot(qq, function (snap) {
              applySnap(snap);
              if (snap.metadata.fromCache && snap.size > 0) cacheHit = true;
              if (BLOCK[ix] && (!snap.metadata.fromCache || snap.size > 0)) { if (!coreOk[ix]) { coreOk[ix] = 1; coreDone++; bar(); } if (coreDone >= NEED) { openReady(); startDef(); } }
              if (!snap.metadata.fromCache) { sizes['c' + ix] = snap.size; sumSizes(); snap.forEach(function (d) { var x = d.data(); if (x && x.p) have[x.p] = 1; }); }
              maybeFinish();
            }, onErr);
          });
          setTimeout(function () { if (!CL.gotData && cacheHit && seenOnce) { coreDone = R.length; openReady(); startDef(); } }, 3000);
          setTimeout(function () { if (!CL.gotData && !navigator.onLine) { coreDone = R.length; openReady(); startDef(); } }, 8000);
        } else {
        F.onSnapshot(F.collection(CL.db, F.col), function (snap) {
          applySnap(snap);
          if (!snap.metadata.fromCache || snap.size > 0) openReady();
          if (!snap.metadata.fromCache) { setStatus('on', snap.size + ' docs'); var have2 = {}; snap.forEach(function (d) { var x = d.data(); if (x && x.p) have2[x.p] = 1; }); seedCheck(have2); }
        }, onErr);
        }
          setTimeout(function () { delsExpire(false); }, 60000);
        };
        var go = function (delta) {
          if (delta) { try { deltaStart(F, openReady, onErr); } catch (e) { console.error('delta sync failed to start', e); delta = false; } }
          if (!delta) { SYNC.mode = 'legacy'; M = null; DEEP = null; try { localStorage.removeItem(MK); } catch (e) {} legacyStart(); }
          CL.ready = true; cloudFlush(); pendNames();
        };
        if (SYNC.want === 'delta' && F.query && F.where) { if (WEB) lsOpen().then(go); else go(true); } else go(false);
      });
      window.addEventListener('online', function () { cloudFlush(); }); window.addEventListener('offline', function () { setStatus('off', 'no internet'); });
    } catch (e) { console.error('cloud sync failed', e); setStatus('off', 'error'); }
  }
  window.nxCloud = { status: function () { return CL.status; }, push: cloudPush, pending: function () { return Object.keys(CL.q).length; } };

  var OWNER = (function () { try { var k = localStorage.getItem('nxPcId'); if (!k) { k = 'pc-' + Math.random().toString(36).slice(2, 8); localStorage.setItem('nxPcId', k); } return k; } catch (e) { return 'desktop-owner'; } })();
  var USER = { id: function () { return Promise.resolve(OWNER); }, me: function () { return { id: OWNER, name: 'Owner' }; }, isOwner: function () { return true; }, canEdit: function () { return true; }, can: function () { return true; }, profiles: function () { return Promise.resolve({}); } };

  // ---- saving files straight to disk ----
  var tEl, tTm;
  function toast(html) {
    if (!document.body) return; if (!tEl) { tEl = document.createElement('div'); tEl.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#111827;color:#fff;padding:11px 16px;border-radius:12px;font:600 13px Inter,system-ui,sans-serif;z-index:2147483000;box-shadow:0 8px 28px rgba(0,0,0,.35);max-width:90vw;display:none;align-items:center;gap:12px'; document.body.appendChild(tEl); }
    tEl.innerHTML = html; tEl.style.display = 'flex'; clearTimeout(tTm); tTm = setTimeout(function () { tEl.style.display = 'none'; }, 6000);
    var b = tEl.querySelector('[data-open]'); if (b) b.onclick = function () { N.openFolder(); };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function savedMsg(p) { if (WEB) { toast('<span>Downloaded <b>' + esc(p) + '</b></span>'); return; } toast('<span>Saved to <b>' + esc(p) + '</b></span><button data-open style="background:#f97316;color:#fff;border:0;border-radius:8px;padding:6px 10px;font:700 12px Inter,system-ui;cursor:pointer">Open folder</button>'); }
  async function toBytes(d) {
    if (d == null) return new Uint8Array(0);
    if (typeof d === 'string') return new TextEncoder().encode(d);
    if (d instanceof Uint8Array) return d;
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
    if (typeof d.arrayBuffer === 'function') return new Uint8Array(await d.arrayBuffer());
    return new TextEncoder().encode(JSON.stringify(d));
  }
  var DL = { save: async function (o) { var b = await toBytes(o.data); var p = await N.write(o.filename || 'file', b); savedMsg(p); return { path: p }; } };
  N.onSaved(savedMsg);

  window.claude = window.claude || {};
  var READY = WEB ? new Promise(function (r) { CL.resolveReady = r; }) : Promise.resolve();
  // PC app only: the Reviews "Fetch all" reads product pages through the app's own browser window (same two calls the Claude app offers)
  var MCP = (N.rvNav && N.rvText) ? { callTool: function (server, tool, args) {
    args = args || {}; var tab = args.tabId == null ? 0 : args.tabId;
    if (tool === 'navigate') return N.rvNav(tab, String(args.url || '')).then(function (r) { if (r && r.error) throw new Error(r.error); return { content: [{ type: 'text', text: 'ok' }] }; });
    if (tool === 'get_page_text') return N.rvText(tab, args.max_chars || 9000).then(function (t) { return { content: [{ type: 'text', text: String(t || '') }] }; });
    return Promise.reject(new Error('not available'));
  } } : null;
  window.claude.use = function (name) { return name === 'db' ? READY.then(function () { return DB; }) : Promise.resolve(name === 'user' ? USER : name === 'downloads' ? DL : name === 'mcp' ? MCP : null); };
  // ---- import a "Full backup" file taken in the online Nexus ----
  async function importBackup(file) {
    var buf = await file.arrayBuffer(), txt;
    if (/\.gz$/i.test(file.name) || (new Uint8Array(buf)[0] === 0x1f && new Uint8Array(buf)[1] === 0x8b)) {
      txt = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } else txt = new TextDecoder().decode(buf);
    var lines = txt.split('\n').filter(Boolean), n = 0, same = 0, man = null, skip = /^(presence|locks)\//;
    for (var i = 0; i < lines.length; i++) {
      var o; try { o = JSON.parse(lines[i]); } catch (e) { continue; }
      if (o.manifest) { man = o; continue; }
      if (!o.p || skip.test(o.p) || o.d === undefined) continue;
      n++;
      // already the same here (and so in the cloud): nothing to write or upload
      if (DOCS[o.p] !== undefined && JSON.stringify(DOCS[o.p]) === JSON.stringify(o.d)) same++;
      else { DOCS[o.p] = o.d; var c = colOf(o.p); (IDX[c] = IDX[c] || {})[idOf(o.p)] = 1; touched[c] = 1; CL.q[o.p] = { v: o.d }; lsMark(o.p); }
      if (n % 500 === 0) { toast('Importing… ' + n + ' / ' + lines.length); await new Promise(function (r) { setTimeout(r, 0); }); }
    }
    notify('__all'); Object.keys(touched).forEach(function (c) { notify(c); }); dirty = true; flush(); if (LS.ok) lsFlush(); cloudFlush();
    return { n: n, man: man, same: same };
  }
  function importUi() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.gz,.json,.nxbak'; inp.style.display = 'none'; document.body.appendChild(inp);
    var b = document.createElement('button'); b.type = 'button'; b.id = 'nxImportBtn'; b.textContent = '📥 Import backup'; b.title = 'Bring in the Full backup file from the online Nexus';
    b.style.cssText = 'position:fixed;left:112px;bottom:46px;z-index:2147482000;background:#111827;color:#fff;border:2px solid #f97316;border-radius:10px;padding:6px 10px;font:700 12px Inter,system-ui,sans-serif;cursor:pointer;opacity:.9';
    document.body.appendChild(b);
    b.onclick = function () { inp.value = ''; inp.click(); };
    inp.onchange = async function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      if (!confirm('Import "' + f.name + '"?\n\nThis fills this app (and the cloud) with the backup data. Records with the same name are replaced.')) return;
      try { var r = await importBackup(f); try { localStorage.setItem('nxCloudSeeded', '0'); } catch (e) {}
        for (var w = 0; w < 240 && window.nxCloud.pending() > 0 && CL.ready; w++) { toast('Uploading to cloud… ' + window.nxCloud.pending() + ' left'); await new Promise(function (r2) { setTimeout(r2, 500); }); }
        toast('<span>Imported <b>' + r.n.toLocaleString() + '</b> records' + (r.same ? ' (' + r.same.toLocaleString() + ' were already here)' : '') + (r.man ? ' (backup had ' + r.man.total.toLocaleString() + ')' : '') + (CL.ready ? '. Reloading…' : '. Will upload when online. Reloading…') + '</span>'); setTimeout(function () { location.reload(); }, 2500); }
      catch (e) { toast('Import failed: ' + esc(e && e.message || e)); }
    };
  }
  window.nxImportBackup = importBackup;
  // every record of the app, for the admin panel's backup download (waits for the history collections that load in the background)
  window.nxDeep = function (col) { return !deepNeed(col); };   // is this history collection on this device already?
  window.nxCloudSync = { info: function () { var n = 0, by = {}; for (var p in DOCS) { if (LOCALONLY.test(p)) continue; n++; var c = colOf(p); by[c] = (by[c] || 0) + 1; } return { mode: SYNC.mode, want: SYNC.want, forced: SYNC.forced, status: CL.status, docs: n, by: by, meta: M, deep: DEEP ? DEEP.have : 'all', pending: Object.keys(CL.q).length, reads: USE.r, writes: USE.w, local: WEB ? (LS.ok ? 'IndexedDB' : 'none') : 'file' }; },
    trash: function () { try { return JSON.parse(localStorage.getItem('nxTrash') || '[]'); } catch (e) { return []; } },
    full: function () { return SYNC.full ? SYNC.full() : Promise.resolve(false); } };
  window.nxAllDocs = async function () { try { if (DEEP) await Promise.all(LAZY.map(deepLoad)); } catch (e) {} try { if (GATE) await Promise.all(Object.keys(GATE).filter(function (k) { return GATE[k] && typeof GATE[k].then === 'function'; }).map(function (k) { return GATE[k]; })); } catch (e) {} return DOCS; };

  window.nxDesktop = { folder: N.getFolder, pickFolder: N.pickFolder, openFolder: N.openFolder, list: N.list, read: N.read, write: N.write };

  // ---- small "Save folder" button (change / open the folder where files are saved) ----
  function folderUi() {
    var b = document.createElement('button'); b.id = 'nxFolderBtn'; b.type = 'button'; b.title = 'Where files are saved';
    b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147482000;background:#111827;color:#fff;border:2px solid #f97316;border-radius:10px;padding:6px 10px;font:700 12px Inter,system-ui,sans-serif;cursor:pointer;opacity:.9';
    b.textContent = '📁 Save folder';
    var box = document.createElement('div'); box.id = 'nxFolderBox'; box.style.cssText = 'position:fixed;left:10px;bottom:48px;z-index:2147482001;background:#fff;color:#111;border-radius:14px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.35);font:500 13px Inter,system-ui,sans-serif;width:min(440px,92vw);display:none';
    box.innerHTML = '<div style="font-weight:800;margin-bottom:6px">Files are saved here</div><div id="nxFP" style="word-break:break-all;background:#f3f4f6;border-radius:8px;padding:8px;margin-bottom:10px"></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button id="nxFC" type="button" style="background:#f97316;color:#fff;border:0;border-radius:8px;padding:8px 12px;font:700 13px Inter,system-ui;cursor:pointer">Change folder</button><button id="nxFO" type="button" style="background:#e5e7eb;color:#111;border:0;border-radius:8px;padding:8px 12px;font:700 13px Inter,system-ui;cursor:pointer">Open folder</button><button id="nxFX" type="button" style="background:transparent;color:#555;border:0;padding:8px;font:700 13px Inter,system-ui;cursor:pointer">Close</button></div>';
    if (!WEB) { document.body.appendChild(b); document.body.appendChild(box); }
    var cb = document.createElement('div'); cb.id = 'nxCloud'; cb.style.cssText = 'position:fixed;left:112px;bottom:10px;z-index:2147482000;background:#111827;color:#fff;border:2px solid #6b7280;border-radius:10px;padding:6px 10px;font:700 12px Inter,system-ui,sans-serif;opacity:.9'; document.body.appendChild(cb); setStatus(CL.status);
    b.onclick = async function () { box.querySelector('#nxFP').textContent = await N.getFolder(); box.style.display = box.style.display === 'none' ? 'block' : 'none'; };
    box.querySelector('#nxFC').onclick = async function () { var p = await N.pickFolder(); if (p) box.querySelector('#nxFP').textContent = p; };
    box.querySelector('#nxFO').onclick = function () { N.openFolder(); };
    box.querySelector('#nxFX').onclick = function () { box.style.display = 'none'; };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', folderUi); else folderUi();
  cloudStart();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', importUi); else importUi();
  // ---- the 3 helper buttons are hidden for staff; they show only while the Admin panel is open (or Ctrl+Shift+D as a fallback) ----
  (function () {
    var force = false, ids = ['nxFolderBtn', 'nxCloud', 'nxImportBtn'];
    function tick() {
      var m = document.getElementById('admModal'), open = !!(m && m.style.display === 'flex');
      var show = open || force;
      ids.forEach(function (id) { var e = document.getElementById(id); if (e) e.style.display = show ? '' : 'none'; });
      if (!show) { var bx = document.getElementById('nxFolderBox'); if (bx) bx.style.display = 'none'; }
    }
    document.addEventListener('keydown', function (e) { if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) { force = !force; tick(); } });
    setInterval(tick, 300); tick();
  })();

  // ---- ask "Close anyway?" only if scanned entries / loaded packet files could be lost ----
  function atRisk() {
    try {
      if (document.querySelector('#scList [data-x]')) return true;
      var f = document.getElementById('cpFileI'); if (f && /packets/i.test(f.textContent) && !/restored/i.test(f.textContent)) return true;
    } catch (e) {}
    return false;
  }
  window.addEventListener('beforeunload', function (e) { flushSync(); if (atRisk()) { e.preventDefault(); e.returnValue = ''; return ''; } });
  window.addEventListener('pagehide', flushSync);
  setInterval(flush, 5000);
  window.nxDesktopFlush = flushSync;
})();

// ---- auto-update banner: a new version is downloaded; the person picks "update now" or "after 5 minutes" ----
(function () {
  var N = window.nxNative; if (!N || !N.onUpdateReady) return;
  var timer = null, left = 0, bar = null;
  function css(el, t) { el.style.cssText = t; return el; }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function label() { if (!bar) return; bar.textContent = timer ? ('🔄 Updating in ' + Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2) + ' — click to change') : '🔄 New update ready — click'; }
  function later() {
    stop(); left = 300;
    timer = setInterval(function () { left--; label(); if (left <= 0) { stop(); N.updRestart(); } }, 1000); label();
  }
  var open = false, build = '';
  function ask() {
    if (open) return; open = true;
    var ov = css(document.createElement('div'), 'position:fixed;inset:0;z-index:2147483001;background:rgba(4,8,16,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif');
    var bx = css(document.createElement('div'), 'background:#151b28;color:#fff;border:1px solid rgba(255,138,31,.55);border-radius:26px;padding:38px 40px 34px;max-width:560px;width:92%;text-align:center;box-shadow:0 30px 90px rgba(0,0,0,.6)');
    bx.innerHTML = '<div style="width:68px;height:68px;border-radius:18px;background:#fff;margin:0 auto 20px;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 22px rgba(0,0,0,.45)"><div class="logo-emb" style="width:54px;height:54px"></div></div>'
      + '<div style="font:800 32px/1.15 Inter,system-ui;letter-spacing:-.01em">Update' + (build ? ' ' + build : '') + ' is ready</div>'
      + '<div style="margin-top:10px;font:700 16px Inter,system-ui;color:#ffa32b">A newer Aestmo Nexus is downloaded</div>'
      + '<div style="margin:14px auto 22px;max-width:440px;font:500 14.5px/1.5 Inter,system-ui;color:#aab3c5">Installing takes a few seconds. The app closes and opens again by itself. Your saved data is kept &mdash; finish anything not saved or downloaded yet first.</div>';
    function mk(t, st, fn) { var b = css(document.createElement('button'), 'display:block;width:100%;margin-top:10px;border-radius:14px;padding:18px;font:800 18px Inter,system-ui;cursor:pointer;' + st); b.type = 'button'; b.textContent = t; b.onclick = function () { open = false; ov.remove(); fn(); }; bx.appendChild(b); }
    var ghost = 'background:transparent;color:#fff;border:1px solid #34405a;font-weight:700;font-size:16.5px;padding:15px';
    mk('Install now', 'border:0;background:linear-gradient(90deg,#ffa726,#ff5a12);color:#1a0d00', function () { stop(); N.updRestart(); });
    mk(timer ? 'Restart the 5 minute timer' : 'Install after 5 minutes', ghost, later);
    if (timer) mk('Cancel the timer', ghost, function () { stop(); label(); });
    else mk('Later, when I close the app', ghost, function () {});
    ov.appendChild(bx); document.body.appendChild(ov);
  }
  function show() {
    if (bar) return;
    bar = css(document.createElement('button'), 'position:fixed;right:14px;bottom:14px;z-index:2147483000;background:#16a34a;color:#fff;border:0;border-radius:12px;padding:10px 14px;font:800 13px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.3)');
    bar.id = 'nxUpd'; bar.type = 'button'; bar.onclick = ask; document.body.appendChild(bar); label();
    try { N.updState().then(function (st) { ask(); }, ask); } catch (e) { ask(); }   // show the big pop-up by itself, once
  }
  N.onUpdateReady(show);
  var go = function () { N.updState().then(function (s) { if (s && s.ready) show(); }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
