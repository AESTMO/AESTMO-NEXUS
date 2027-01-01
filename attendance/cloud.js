/* Aestmo Attendance: login, roles and cloud data. The page talks to window.claude; here that is this app's own Firebase. */
(() => {
const F = window.FB, $ = i => document.getElementById(i), MAIL = '@att.aestmo.com', wait = t => new Promise(r => setTimeout(r, t));
const A = window.ATT = { me: null, role: '', staff: [] };
let app, auth, fs, go, started = false;
const begin = new Promise(r => go = r);
const C = (...p) => F.collection(fs, ...p), D = p => F.doc(fs, p);

/* writes are kept on this device first, so a weak connection never loses a scan; a refusal still comes back as an error */
const send = p => { p.catch(e => { if (e?.code === 'permission-denied') A.note('The last change was refused by the cloud. Sign in again.'); }); return Promise.race([p, wait(3500)]); };
const meta = s => ({ fromCache: s.metadata.fromCache && navigator.onLine && !A.slow });
const own = () => A.role === 'staff';
const mq = k => own() ? F.query(C('att'), F.where('sid', '==', A.me.sid || '-'), F.where('m', '==', k)) : F.query(C('att'), F.where('m', '==', k));
const month = q => { const o = { cells: {}, out: {} }; q.docs.forEach(d => { const v = d.data(); o.cells[v.sid] = v.cells || {}; o.out[v.sid] = v.out || {}; }); return o; };
const wrap = d => ({ id: d.id, exists: d.exists(), data: () => d.data(), metadata: meta(d) });
/* the cloud refuses a list inside a list, so the six face readings are stored as a map and turned back into a list here */
const pack = (p, o) => p.startsWith('faces/') && Array.isArray(o.s) ? { ...o, s: Object.fromEntries(o.s.map((x, i) => ['n' + i, x])) } : o;
const unpack = d => ({ id: d.id, data: () => { const v = d.data(); return v && v.s && !Array.isArray(v.s) ? { ...v, s: Object.keys(v.s).sort().map(k => v.s[k]) } : v; } });
const live = { includeMetadataChanges: true };
function mdoc(k) {
  return {
    get: async () => { const q = await F.getDocs(mq(k)); return { exists: true, data: () => month(q), metadata: {} }; },
    set: async () => {},
    update: o => { const S = new Set([...Object.keys(o.cells || {}), ...Object.keys(o.out || {})]), b = F.writeBatch(fs);
      for (const s of S) { const v = { m: k, sid: s }; if (o.cells?.[s]) v.cells = o.cells[s]; if (o.out?.[s]) v.out = o.out[s]; b.set(D('att/' + k + '_' + s), v, { merge: true }); }
      return send(b.commit()); },
    onSnapshot: (f, e) => { let last; return F.onSnapshot(mq(k), live, q => { const m = meta(q); last = q; f({ exists: !q.empty || !m.fromCache, data: () => month(q), metadata: m }); if (m.fromCache) setTimeout(() => { if (last === q) { A.slow = true; f({ exists: true, data: () => month(q), metadata: { fromCache: false } }); } }, 7000); }, e); }
  };
}
const db = A.db = {
  doc: p => p.startsWith('months/') ? mdoc(p.slice(7)) : {
    get: async () => wrap(await F.getDoc(D(p))), set: async o => send(F.setDoc(D(p), pack(p, o))), update: o => send(F.updateDoc(D(p), o)), delete: () => send(F.deleteDoc(D(p))),
    onSnapshot: (f, e) => F.onSnapshot(D(p), live, d => f(wrap(d)), e || (() => {})) },
  collection: c => ({
    add: o => send(F.addDoc(C(c), o)),
    onSnapshot: (f, e) => {
      const out = (L, m) => { if (c === 'staff') { A.staff = L.map(d => ({ ...d.data(), id: d.id })); setTimeout(() => A.staffCh?.()); } f({ empty: !L.length, docs: L, metadata: m }); };
      if (own()) { if (c !== 'staff' || !A.me.sid) { out([], { fromCache: false }); return () => {}; } return F.onSnapshot(D('staff/' + A.me.sid), live, d => out(d.exists() ? [d] : [], meta(d)), e); }
      return F.onSnapshot(C(c), live, q => out(c === 'faces' ? q.docs.map(unpack) : q.docs, meta(q)), e); } })
};
A.send = send; A.auth = () => auth;
async function saveFile({ filename, data }) {
  const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
  if (window.AestmoApp?.begin) { if (!AestmoApp.begin(filename, '')) throw Error('save'); for (let i = 0; i < u8.length; i += 98304) { let s = ''; for (const b of u8.subarray(i, i + 98304)) s += String.fromCharCode(b); if (!AestmoApp.chunk(btoa(s))) throw Error('save'); } AestmoApp.end(); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8])); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
A.saveFile = saveFile;
window.claude = {
  use: async n => n === 'db' ? db : n === 'user' ? { canEdit: async () => !own() } : n === 'downloads' ? { save: saveFile } : null,
  hot: { snapshot() {}, ready: f => begin.then(() => f()) }
};

/* ---- login ---- */
const box = (t, p, fields, btn) => { $('lg').hidden = false; $('lt').textContent = t; $('lp').textContent = p; $('lf').hidden = !btn; $('l2w').hidden = !fields; $('lb').textContent = btn || ''; $('lid').focus(); };
const err = t => { $('le').textContent = t; $('le').hidden = !t; };
const WHY = { 'auth/invalid-credential': 'Login ID or password is wrong.', 'auth/invalid-login-credentials': 'Login ID or password is wrong.', 'auth/wrong-password': 'Login ID or password is wrong.', 'auth/user-not-found': 'Login ID or password is wrong.', 'auth/too-many-requests': 'Too many wrong tries. Wait a few minutes and try again.', 'auth/network-request-failed': 'No internet. Connect and try again.', 'auth/weak-password': 'Use a longer password.', 'auth/email-already-in-use': 'This login ID is already used. Choose another.' };
A.why = e => WHY[e?.code] || 'That did not work. Check the internet and try again.';
A.mail = id => { id = id.trim().toLowerCase(); return /^[a-z0-9._-]{2,40}$/.test(id) ? id + MAIL : null; };
let first = false;
async function ask() {
  box('Sign in', 'Use the login ID and password the owner gave you.', false, 'Sign in');
  try { const s = await F.getDoc(D('meta/setup')); first = !s.exists() && !s.metadata.fromCache; } catch (e) { first = false; }
  if (first && !auth.currentUser) box('Create the owner login', 'This is the first start. Choose your own login ID and a password of at least 8 characters. Keep it safe: it opens everything.', true, 'Create owner login');
}
async function enter(u) {
  let d; try { d = await F.getDoc(D('users/' + u.uid)); } catch (e) { d = null; }
  if (!d) { box('Could not open', 'Connect to the internet and open the app again.', false, ''); return; }
  const v = d.data();
  if (!v || !v.active) { await F.signOut(auth); await ask(); err(v ? 'This login has been stopped. Ask the owner.' : 'This login has no access yet. Ask the owner.'); return; }
  A.me = { ...v, uid: u.uid }; A.role = v.role; document.body.classList.add('r-' + v.role); $('lg').hidden = true; started = true;
  try { const ok = { admin: null, kiosk: ['scan'], staff: ['day', 'month', 'report', 'more'] }[v.role]; if (ok && !ok.includes(sessionStorage.getItem('v'))) sessionStorage.setItem('v', ok[0]); } catch (e) {}
  F.onSnapshot(D('users/' + u.uid), s => { const n = s.data(); if (!s.metadata.fromCache && (!n || !n.active || n.role !== v.role)) A.out(); }, () => {});
  go(); window.dispatchEvent(new Event('att-in'));
}
A.out = async () => { try { await F.signOut(auth); await F.terminate(fs); await F.clearIndexedDbPersistence(fs); } catch (e) {} try { sessionStorage.clear(); } catch (e) {} location.reload(); };
A.makeLogin = async (id, pass, v) => {
  const mail = A.mail(id); if (!mail) throw { code: 'id' };
  const a2 = F.initializeApp(window.ATT_CFG, 'mk' + Date.now()), au = F.initializeAuth(a2, { persistence: F.inMemoryPersistence });
  try { const c = await F.createUserWithEmailAndPassword(au, mail, pass); await F.setDoc(D('users/' + c.user.uid), { login: id.trim().toLowerCase(), active: true, ...v }); } finally { F.deleteApp(a2).catch(() => {}); }
};
A.note = t => { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(A.nt); A.nt = setTimeout(() => e.hidden = true, 6000); };

window.addEventListener('DOMContentLoaded', () => {
  try { window.AestmoApp?.ready?.(); } catch (e) {}
  const net = () => $('net').hidden = navigator.onLine; addEventListener('online', net); addEventListener('offline', net); net();
  if (!window.ATT_CFG) { box('Almost ready', 'The cloud database is not connected yet.', false, ''); return; }
  app = F.initializeApp(window.ATT_CFG); auth = F.getAuth(app);
  fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); A.fs = fs;
  $('lf').onsubmit = async e => {
    e.preventDefault(); err(''); const id = $('lid').value, pw = $('lpw').value, mail = A.mail(id);
    if (!mail) return err('Use letters and numbers only, no spaces.');
    if (first && pw.length < 8) return err('Use at least 8 characters.');
    if (first && pw !== $('lp2').value) return err('The two passwords are not the same.');
    $('lb').disabled = true;
    try {
      if (first) { A.making = true; const c = await F.createUserWithEmailAndPassword(auth, mail, pw), b = F.writeBatch(fs);
        b.set(D('meta/setup'), { by: c.user.uid, at: Date.now() }); b.set(D('users/' + c.user.uid), { login: id.trim().toLowerCase(), name: 'Owner', role: 'admin', sid: '', active: true }); await b.commit(); A.making = false; await enter(c.user); }
      else await F.signInWithEmailAndPassword(auth, mail, pw);
      $('lpw').value = $('lp2').value = '';
    } catch (x) { A.making = false; err(A.why(x)); }
    $('lb').disabled = false;
  };
  F.onAuthStateChanged(auth, u => { if (started || A.making) return; u ? enter(u) : ask(); });
});
})();
