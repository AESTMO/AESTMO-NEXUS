/* Settings screen (Samay upload, logins), the unattended tablet, and updates. */
(() => {
const $ = i => document.getElementById(i), A = window.ATT, F = window.FB, two = n => String(n).padStart(2, '0');
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const mins = t => { const x = /^(\d+):(\d\d)$/.exec(t || ''); return x ? +x[1] * 60 + +x[2] : null; }, hm = n => Math.floor(n / 60) + ':' + two(n % 60);
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/* ---- reading a Samay export ---- */
const good = (y, m, d) => y > 2000 && m > 0 && m < 13 && d > 0 && d < 32 ? y + '-' + two(m) + '-' + two(d) : '';
function toDate(v) {
  if (typeof v === 'number') { if (v < 36526 || v > 73050) return ''; const p = XLSX.SSF.parse_date_code(v); return good(p.y, p.m, p.d); }
  const s = String(v ?? '').trim(); let x;
  if (x = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)) return good(+x[1], +x[2], +x[3]);
  if (x = /(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d|:)/.exec(s)) return good(x[3].length < 4 ? 2000 + +x[3] : +x[3], +x[2], +x[1]);
  if (x = /(\d{1,2})[-/. ]([a-z]{3})[a-z]*[-/., ]+(\d{4}|\d{2})/i.exec(s)) return good(x[3].length < 4 ? 2000 + +x[3] : +x[3], MON.indexOf(x[2].toLowerCase()) + 1, +x[1]);
  return '';
}
function toMins(v) {
  if (typeof v === 'number') { const f = v % 1; return v >= 0 && f > 0 ? Math.round(f * 1440) % 1440 : null; }
  const x = /(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap])?\.?m?/i.exec(String(v ?? '')); if (!x) return null;
  let h = +x[1]; if (x[3]) h = h % 12 + (/p/i.test(x[3]) ? 12 : 0); const n = h * 60 + +x[2]; return h > 23 || +x[2] > 59 || !n ? null : n;
}
const COL = { name: /^(employee|emp|staff|user|full)?[ ._]*name$|^(employee|staff)$/, date: /date/, in: /^(actual |first )?(in|arrival|in punch|punch in)([ ._-]*(time|punch))?$/, out: /^(actual |last )?(out|departure|out punch|punch out)([ ._-]*(time|punch))?$/, punch: /^(punch|log|attendance|swipe)?[ ._-]*(date)?[ ._-]*(time|punch(es)?|records?)$/, st: /^(attendance )?status$/ };
function readRows(R, day) {
  let H = -1, K = {};
  for (let i = 0; i < Math.min(R.length, 40) && H < 0; i++) { const k = {}; R[i].forEach((c, j) => { const t = String(c ?? '').toLowerCase().replace(/[\s\n]+/g, ' ').trim(); if (!t) return; for (const n in COL) if (k[n] == null && COL[n].test(t)) k[n] = j; }); if (k.name != null && (k.in != null || k.punch != null)) { H = i; K = k; } }
  if (H < 0) throw Error('This file does not have a name column and an In time or Punch column that I can read. In Samay, choose a daily or punch report and export it as Excel or CSV.');
  let d0 = day; for (let i = 0; i < H && !day; i++) for (const c of R[i]) d0 = d0 || toDate(typeof c === 'string' ? c : '');
  const out = {}; let noDate = 0;
  for (let i = H + 1; i < R.length; i++) {
    const r = R[i], n = String(r[K.name] ?? '').replace(/\s+/g, ' ').trim(); if (!n || COL.name.test(n.toLowerCase())) continue;
    const d = (K.date != null && toDate(r[K.date])) || (K.punch != null && toDate(r[K.punch])) || d0, a = [];
    for (const k of ['in', 'out']) if (K[k] != null) { const t = toMins(r[K[k]]); if (t != null) a.push(t); }
    if (K.in == null && K.punch != null) { const v = r[K.punch]; if (typeof v === 'number') a.push(toMins(v)); else for (const t of String(v ?? '').match(/\d{1,2}:\d\d(:\d\d)?(\s*[ap]m)?/gi) || []) a.push(toMins(t)); }
    const T = a.filter(t => t != null), abs = K.st != null && /^(a|ab|abs|absent)$/i.test(String(r[K.st] ?? '').trim()); if (!T.length && !abs) continue;
    if (!d) { noDate++; continue; }
    const o = (out[n] ??= {})[d] ??= { in: null, out: null, a: false }; if (!T.length) { o.a = true; continue; }
    const lo = Math.min(...T, o.in ?? 9999), hi = Math.max(...T, o.out ?? -1, o.in ?? -1); o.in = lo; o.out = hi > lo ? hi : null; o.a = false;
  }
  if (noDate && !Object.keys(out).length) throw Error('The file has times but no date. Choose the date above and pick the file again.');
  if (!Object.keys(out).length) throw Error('No attendance was found in this file.');
  return out;
}
A.readRows = readRows;
/* earliest in and latest out win; a second punch within 30 minutes is the same arrival; "absent" never replaces a time */
function merge(ci, co, n) {
  if (n.a) return ci ? null : ['A', ''];
  const T = [mins(ci), mins(co), n.in, n.out].filter(t => t != null), lo = Math.min(...T), hi = Math.max(...T), r = [hm(lo), hi - lo >= 30 ? hm(hi) : ''];
  return r[0] === ci && r[1] === (co || '') ? null : r;
}
A.merge = merge;
let got = null, map = {};
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
async function pick(f) {
  got = null; $('im').replaceChildren(el('p', 'hint', 'Reading the file…'));
  try {
    if (!window.XLSX) await new Promise((ok, no) => { const s = el('script'); s.src = '../vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(Error('The Excel reader did not load. Check the internet.')); document.head.append(s); });
    const txt = /\.(csv|txt)$/i.test(f.name), W = txt ? XLSX.read(await f.text(), { type: 'string', raw: true }) : XLSX.read(await f.arrayBuffer(), { cellDates: false });
    let last; for (const n of W.SheetNames) { try { const o = readRows(XLSX.utils.sheet_to_json(W.Sheets[n], { header: 1, raw: true, defval: '' }), $('imd').value); got = { ...got, ...o }; } catch (e) { last ??= e; } }
    if (!got) throw last || Error('The file is empty.');
    try { map = (await A.db.doc('settings/samay').get()).data()?.map || {}; } catch (e) { map = {}; }
    preview();
  } catch (e) { $('im').replaceChildren(el('p', 'bad', e.message || 'This file could not be read.')); }
  $('imf').value = '';
}
function preview() {
  const S = A.staff.filter(s => !s.left), N = Object.keys(got).sort(), D = [...new Set(N.flatMap(n => Object.keys(got[n])))].sort(), B = el('div');
  B.append(el('p', '', N.length + ' people, ' + D.length + (D.length === 1 ? ' day (' + D[0] + ')' : ' days (' + D[0] + ' to ' + D.at(-1) + ')') + '. Check who is who, then save.'));
  for (const n of N) { const r = el('div', 'li'), s = el('select'), t = Object.keys(got[n]).length; s.dataset.n = n; s.setAttribute('aria-label', 'Staff for ' + n); s.append(new Option('Skip', ''), ...S.map(x => new Option(x.name, x.id)));
    const hit = S.filter(x => norm(x.name) === norm(n)); s.value = map[norm(n)] ?? (hit.length === 1 ? hit[0].id : ''); if (s.selectedIndex < 0) s.value = ''; r.append(el('span', '', ''), el('span', '', n + ' (' + t + (t === 1 ? ' day)' : ' days)')), s); B.append(r); }
  const b = el('button', 'p', 'Save attendance'); b.onclick = () => save(b); const w = el('div', 'fx'); w.append(b); B.append(w, el('p', 'hint', 'The earliest In and the latest Out are kept, so face scans already saved are not lost.')); $('im').replaceChildren(B);
}
async function save(b) {
  const P = {}, used = {}; for (const s of $('im').querySelectorAll('select')) { map[norm(s.dataset.n)] = s.value; if (s.value) { if (used[s.value]) return A.note('Two names are set to the same person: ' + s.dataset.n + ' and ' + used[s.value] + '.'); used[s.value] = s.dataset.n; for (const d in got[s.dataset.n]) ((P[d.slice(0, 7)] ??= {})[s.value] ??= {})[+d.slice(8)] = got[s.dataset.n][d]; } }
  if (!Object.keys(used).length) return A.note('Choose at least one person first.');
  b.disabled = true; let n = 0;
  try { for (const m in P) { const now = (await A.db.doc('months/' + m).get()).data(), o = { cells: {}, out: {} }; for (const s in P[m]) for (const d in P[m][s]) { const r = merge(now.cells[s]?.[d] || '', now.out[s]?.[d] || '', P[m][s][d]); if (r) { (o.cells[s] ??= {})[d] = r[0]; (o.out[s] ??= {})[d] = r[1]; n++; } } if (Object.keys(o.cells).length) await A.db.doc('months/' + m).update(o); }
    await A.db.doc('settings/samay').set({ map }); got = null; $('im').replaceChildren(el('p', 'good', n ? n + ' entries saved.' : 'Everything in this file was already saved.')); }
  catch (e) { b.disabled = false; A.note('Not saved. Check the internet and try again.'); }
}
/* ---- logins ---- */
const ROLE = { admin: 'Owner / admin', kiosk: 'Scan tablet', staff: 'Staff' }; let users = null;
function logins() {
  const L = users || []; $('ul').replaceChildren(...L.map(u => { const r = el('div', 'li'), b = el('button', '', u.active ? 'Stop' : 'Allow'), s = A.staff.find(x => x.id === u.sid); b.hidden = u.id === A.me.uid; b.onclick = () => F.updateDoc(F.doc(A.fs, 'users/' + u.id), { active: !u.active }).catch(() => A.note('Not saved.')); r.append(el('span'), el('span', '', u.login + (s ? ' (' + s.name + ')' : '')), el('span', 'tag ' + (u.active ? 'P' : 'A'), u.active ? ROLE[u.role] : 'Stopped'), b); return r; }));
  const c = $('us').value; $('us').replaceChildren(new Option('Choose the person', ''), ...A.staff.filter(s => !s.left).map(s => new Option(s.name, s.id))); $('us').value = c; if ($('us').selectedIndex < 0) $('us').value = '';
}
A.more = () => { $('mw').textContent = 'Signed in as ' + A.me.login + ' (' + ROLE[A.me.role] + ')'; if (A.role === 'admin') logins(); };
window.addEventListener('att-in', () => {
  $('so').onclick = $('so2').onclick = () => { if ($('so').dataset.y || A.role !== 'kiosk') return A.out(); $('so').dataset.y = $('so2').dataset.y = 1; $('so').textContent = $('so2').textContent = 'Tap again to sign out'; setTimeout(() => { delete $('so').dataset.y; $('so').textContent = $('so2').textContent = 'Sign out'; }, 4000); };
  $('so2').hidden = A.role === 'admin';
  if (A.role === 'admin') {
    F.onSnapshot(F.collection(A.fs, 'users'), q => { users = q.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => a.login < b.login ? -1 : 1); if (!$('more').hidden) logins(); }, () => {});
    $('imf').onchange = e => e.target.files[0] && pick(e.target.files[0]);
    $('ur').onchange = () => $('us').hidden = $('ur').value !== 'staff';
    $('uf').onsubmit = async e => { e.preventDefault(); const role = $('ur').value, sid = role === 'staff' ? $('us').value : ''; if (role === 'staff' && !sid) return A.note('Choose which person this login is for.'); if ($('up').value.length < 8) return A.note('Use a password of at least 8 characters.');
      $('ub').disabled = true; try { await A.makeLogin($('ui').value, $('up').value, { role, sid }); A.note('Login created.'); $('ui').value = $('up').value = ''; } catch (x) { A.note(x.code === 'id' ? 'Login ID: letters and numbers only, no spaces.' : A.why(x)); } $('ub').disabled = false; };
  }
  /* the scanning tablet starts its own camera and comes back by itself */
  if (A.role === 'kiosk') { try { window.AestmoApp?.keepOn?.(true); } catch (e) {} let last = 0; setInterval(() => { const c = $('cam'); if (!c.hidden && !c.disabled && !document.hidden && Date.now() - last > 45000) { last = Date.now(); c.click(); } }, 3000); document.addEventListener('visibilitychange', () => last = 0); }
});
/* ---- updates: never reload under someone; the tablet does it at night ---- */
let mine = 0; async function ver() { try { const v = (await (await fetch('version.json', { cache: 'no-store' })).json()).build; if (!mine) mine = v; else if (v > mine) { const h = new Date().getHours(); if (A.role === 'kiosk') { if (h >= 2 && h < 5) location.reload(); } else $('upd').hidden = false; } } catch (e) {} }
ver(); setInterval(ver, 20 * 60000); $('upd').onclick = () => location.reload();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
