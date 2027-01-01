/* Masters, leave, reports and devices. Each page is drawn into #hr; data lives in settings/masters, leaves, allot, punch and devices. */
(() => {
const $ = i => document.getElementById(i), A = window.ATT, F = window.FB, two = n => String(n).padStart(2, '0');
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x != null)); return e; };
const day = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), today = () => day(new Date()), D = s => new Date(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)), plus = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return day(d); };
const nice = s => s ? D(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '', uid = () => Math.random().toString(36).slice(2, 9), admin = () => A.role === 'admin';
const mins = t => { const x = /^(\d+):(\d\d)$/.exec(t || ''); return x ? +x[1] * 60 + +x[2] : null; }, pad = t => t ? t.padStart(5, '0') : '', un = t => t.replace(/^0(?=\d:)/, '');
let M = {}, LV = [], page = 'lv-list', gen = 0, when = today(), year = new Date().getFullYear();
const ref = p => F.doc(A.fs, p), by = (k, id) => (M[k] || []).find(x => x.id === id), name = id => A.staff.find(s => s.id === id)?.name || 'Removed person', people = () => A.staff.filter(s => !s.left).sort((a, b) => (a.no || 0) - (b.no || 0));
const keep = async (p, ok) => { try { await A.send(p); if (ok) A.note(ok); return true; } catch (e) { A.note('Not saved. Check the internet and your access.'); return false; } };
const setM = (k, v, ok) => keep(F.setDoc(ref('settings/masters'), { [k]: v }, { merge: true }), ok);

/* what the other screens ask: is this a day off, and when is this person late */
const leaveOn = (sid, d) => LV.find(l => l.sid === sid && l.st === 'ok' && l.from <= d && l.to >= d);
A.offDay = (sid, d) => { const l = D(d).getDay() && leaveOn(sid, d); if (l) return (l.half ? 'Half leave' : by('leave', l.type)?.name || 'Leave'); return (M.holiday || []).some(h => h.date === d) ? 'Holiday' : ''; };
A.lateAt = sid => { const s = A.staff.find(x => x.id === sid); return s?.shift && by('shift', s.shift)?.late || ''; };
A.lateOn = () => (M.shift || []).some(s => s.late);
const workdays = (a, b) => { let n = 0; for (let d = a, i = 0; d <= b && i < 400; d = plus(d, 1), i++) if (D(d).getDay() && !(M.holiday || []).some(h => h.date === d)) n++; return n; };

/* ---- small building blocks ---- */
const btn = (t, f, c) => { const b = el('button', c, t); b.type = 'button'; b.onclick = f; return b; };
const inp = (l, type, v, o = {}) => { const i = type === 'select' ? el('select') : el('input'); if (type === 'select') i.append(...o.list.map(([a, b]) => new Option(b, a))); else i.type = type; i.value = v ?? ''; if (o.req) i.required = true; if (o.max) i.maxLength = o.max; if (type === 'number') { i.min = 0; i.step = .5; } const w = el('label', 'fd', l, i); w.i = i; return w; };
const opts = (k, none = 'None') => [['', none], ...(M[k] || []).map(x => [x.id, x.name])], ppl = (none) => [...(none ? [['', none]] : []), ...people().map(s => [s.id, s.name])];
const grid = (H, R, empty) => { if (!R.length) return el('p', 'empty', empty || 'Nothing here yet.'); const t = el('table', 'gt'), h = el('tr', '', ...H.map(x => el('th', '', x))); t.append(el('thead', '', h), el('tbody', '', ...R.map(r => el('tr', '', ...r.map((c, i) => { const d = el('td', '', c?.nodeType ? c : String(c ?? '')); d.dataset.l = H[i]; return d; }))))); return el('div', 'gw', t); };
const form = (fields, label, f) => { const e = el('form', 'ff', ...fields, el('button', 'p', label)); e.onsubmit = async x => { x.preventDefault(); const b = e.querySelector('button.p'); b.disabled = true; await f(); b.disabled = false; }; return e; };
const sure = (b, t, f) => { b.onclick = () => { if (b.dataset.y) return f(); b.dataset.y = 1; const o = b.textContent; b.textContent = t; setTimeout(() => { delete b.dataset.y; b.textContent = o; }, 4000); }; return b; };
async function excel(file, H, R) {
  try { if (!window.XLSX) await new Promise((ok, no) => { const s = el('script'); s.src = '../vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    const w = XLSX.utils.book_new(), s = XLSX.utils.aoa_to_sheet([H, ...R]); s['!cols'] = H.map((h, i) => ({ wch: Math.min(34, Math.max(String(h).length, ...R.map(r => String(r[i] ?? '').length)) + 2) })); XLSX.utils.book_append_sheet(w, s, 'Report'); await A.saveFile({ filename: file + '.xlsx', data: new Uint8Array(XLSX.write(w, { type: 'array', bookType: 'xlsx' })) });
  } catch (e) { A.note('The file was not downloaded. Check the internet.'); } }
const exp = (f, H, R) => { const b = btn('Download Excel', () => excel(f, H, R)); b.disabled = !R.length; return b; };
const months = async L => { const o = {}; for (const k of new Set(L.map(d => d.slice(0, 7)))) o[k] = (await A.db.doc('months/' + k).get()).data(); return (sid, d) => [o[d.slice(0, 7)]?.cells?.[sid]?.[+d.slice(8)] || '', o[d.slice(0, 7)]?.out?.[sid]?.[+d.slice(8)] || '']; };
function status(sid, d, v) { if (mins(v) != null) { const l = A.lateAt(sid) || A.late || ''; return l && mins(v) > mins(l) ? 'Late' : 'Present'; } return A.offDay(sid, d) || (!D(d).getDay() && v !== 'A' ? 'Sunday' : v === 'A' ? 'Absent' : d > today() ? '' : 'Not marked'); }
const span = (a, b) => { const x = mins(a), y = mins(b); if (x == null || y == null) return ''; const n = (y - x + 1440) % 1440; return Math.floor(n / 60) + 'h ' + two(n % 60) + 'm'; };
const tag = t => el('span', 'tag ' + ({ Present: 'P', Approved: 'P', Late: 'L', Waiting: 'L', Absent: 'A', Rejected: 'A' }[t] || ''), t);

/* ---- masters ---- */
function simple(k, one) {
  const L = M[k] || [], n = inp(one + ' name', 'text', '', { req: 1, max: 60 }), used = id => A.staff.filter(s => s[k] === id).length;
  return [form([n], 'Add', async () => { const v = n.i.value.trim(); if (!v) return; if (L.some(x => x.name.toLowerCase() === v.toLowerCase())) return A.note('"' + v + '" is already in the list.'); if (await setM(k, [...L, { id: uid(), name: v }])) draw(); }),
    grid([one, 'People', ''], L.map(x => { const i = el('input'); i.value = x.name; i.maxLength = 60; i.setAttribute('aria-label', one + ' name'); i.onchange = () => i.value.trim() ? setM(k, L.map(y => y.id === x.id ? { ...y, name: i.value.trim() } : y), 'Saved') : i.value = x.name; return [i, used(x.id), sure(btn('Delete'), 'Tap again', () => used(x.id) ? A.note('Move the ' + used(x.id) + ' people to another one first.') : setM(k, L.filter(y => y.id !== x.id)))]; }), 'None added yet.')];
}
function rows(k, H, fields, show, sort) {   // list with its own form: shifts, holidays, leave types
  const L = [...(M[k] || [])].sort(sort || (() => 0)), ed = rows.id && L.find(x => x.id === rows.id), f = fields(ed || {}), clear = () => { rows.id = null; };
  const fm = form(Object.values(f), ed ? 'Save' : 'Add', async () => { const v = { id: ed?.id || uid() }; for (const q in f) v[q] = f[q].i.type === 'number' ? +f[q].i.value || 0 : f[q].i.type === 'time' ? un(f[q].i.value) : f[q].i.value.trim(); clear(); await setM(k, ed ? L.map(x => x.id === ed.id ? v : x) : [...L, v], 'Saved'); draw(); });
  if (ed) fm.append(btn('Cancel', () => { clear(); draw(); }));
  return [fm, grid([...H, ''], L.map(x => [...show(x), el('span', 'bt', btn('Edit', () => { rows.id = x.id; draw(); $('hr').scrollTop = 0; }), sure(btn('Delete'), 'Tap again', () => { const u = k === 'shift' ? A.staff.filter(s => s.shift === x.id).length : k === 'leave' ? LV.filter(l => l.type === x.id).length : 0; u ? A.note('This is in use, so it cannot be deleted.') : setM(k, L.filter(y => y.id !== x.id)); }))]), 'None added yet.')];
}
const MAST = { branch: 'Branch', dept: 'Department', desg: 'Designation', section: 'Section', category: 'Category', grade: 'Grade' };
const EMP = { code: ['Employee code', 'text'], name: ['Name', 'text'], phone: ['Mobile', 'tel'], dob: ['Date of birth', 'date'], join: ['Joining date', 'date'], branch: 0, dept: 0, desg: 0, section: 0, category: 0, grade: 0, shift: 0 };
function employees() {
  const ed = A.staff.find(s => s.id === employees.id);
  if (ed) { const f = {}; for (const k in EMP) f[k] = EMP[k] ? inp(EMP[k][0], EMP[k][1], ed[k], { max: 60, req: k === 'name' }) : inp(MAST[k] || 'Shift', 'select', ed[k] || '', { list: opts(k) });
    const fm = form(Object.values(f), 'Save', async () => { const v = {}; for (const k in f) v[k] = f[k].i.value.trim(); if (await keep(F.updateDoc(ref('staff/' + ed.id), v), 'Saved')) { employees.id = null; draw(); } }); fm.append(btn('Cancel', () => { employees.id = null; draw(); })); return [el('h3', '', ed.name), fm]; }
  const H = ['Code', 'Name', 'Department', 'Designation', 'Shift', 'Mobile', ''], L = people();
  return [el('p', 'hint', 'New people are added in Staff. Fill in their details here.'), grid(H, L.map(s => [s.code, s.name, by('dept', s.dept)?.name, by('desg', s.desg)?.name, by('shift', s.shift)?.name, s.phone, btn('Edit', () => { employees.id = s.id; draw(); })]), 'No staff yet.')];
}
/* ---- leave ---- */
const ST = { wait: 'Waiting', ok: 'Approved', no: 'Rejected' }, cnt = l => l.half ? .5 : workdays(l.from, l.to);
function applyForm() {
  if (!(M.leave || []).length) return [el('p', 'empty', admin() ? 'Add leave types first, such as Casual leave or Sick leave.' : 'The owner has not added leave types yet.'), admin() ? btn('Add leave types', () => A.open('m-leave'), 'p') : null];
  const w = admin() ? inp('Person', 'select', '', { list: ppl('Choose'), req: 1 }) : null, t = inp('Leave type', 'select', M.leave[0].id, { list: M.leave.map(x => [x.id, x.name]) }), a = inp('From', 'date', today(), { req: 1 }), b = inp('To', 'date', today(), { req: 1 }), h = inp('Length', 'select', '', { list: [['', 'Full day'], ['1', 'Half day']] }), r = inp('Reason', 'text', '', { max: 200 }), q = el('p', 'hint');
  const say = () => { const x = a.i.value, y = h.i.value ? x : b.i.value; b.hidden = !!h.i.value; q.textContent = x && y && y >= x ? (h.i.value ? 'Half day' : workdays(x, y) + ' working days. Sundays and holidays are not counted.') : 'The To date is before the From date.'; }; for (const i of [a, b, h]) i.i.onchange = say; say();
  return [form([w, t, h, a, b, r].filter(Boolean), admin() ? 'Save leave' : 'Send request', async () => {
    const sid = admin() ? w.i.value : A.me.sid, from = a.i.value, to = h.i.value ? from : b.i.value; if (!sid) return A.note('Choose the person.'); if (to < from) return A.note('The To date is before the From date.'); if (D(to) - D(from) > 366 * 864e5) return A.note('That is longer than a year. Check the dates.');
    if (LV.some(l => l.sid === sid && l.st !== 'no' && l.from <= to && l.to >= from)) return A.note('There is already a leave on these dates.');
    if (await keep(F.addDoc(F.collection(A.fs, 'leaves'), { sid, type: t.i.value, from, to, half: !!h.i.value, why: r.i.value.trim(), st: admin() ? 'ok' : 'wait', at: Date.now() }), admin() ? 'Leave saved and approved.' : 'Request sent.')) A.open('lv-list'); }), q];
}
function leaveList() {
  const L = [...LV].sort((a, b) => (b.st === 'wait') - (a.st === 'wait') || (a.from < b.from ? 1 : -1)), H = ['Name', 'Leave', 'Dates', 'Days', 'Reason', 'Status'], T = l => [name(l.sid), by('leave', l.type)?.name || 'Leave', nice(l.from) + (l.to !== l.from ? ' to ' + nice(l.to) : ''), cnt(l), l.why, ST[l.st]];
  const go = (l, st) => keep(F.updateDoc(ref('leaves/' + l.id), { st }), ST[st] + ': ' + name(l.sid));
  return [el('div', 'fx', btn('New leave', () => A.open('lv-new'), 'p'), exp('leave-applications', H, L.map(T))), grid([...H, ''], L.map(l => { const r = T(l); r[5] = tag(r[5]); return [...r, el('span', 'bt', admin() && l.st !== 'ok' ? btn('Approve', () => go(l, 'ok'), l.st === 'wait' ? 'p' : '') : null, admin() && l.st !== 'no' ? btn('Reject', () => go(l, 'no')) : null, l.st === 'wait' || admin() ? sure(btn('Delete'), 'Tap again', () => keep(F.deleteDoc(ref('leaves/' + l.id)))) : null)]; }), 'No leave applications yet.')];
}
const yearNav = () => el('div', 'nav', btn('‹', () => { year--; draw(); }), el('b', '', String(year)), btn('›', () => { year++; draw(); }));
const allots = async () => { const o = {}, c = F.collection(A.fs, 'allot'), q = await F.getDocs(admin() ? F.query(c, F.where('year', '==', year)) : F.query(c, F.where('sid', '==', A.me.sid || '-'), F.where('year', '==', year))); q.docs.forEach(d => o[d.data().sid] = d.data().t || {}); return o; };
const usedDays = (sid, t) => LV.filter(l => l.sid === sid && l.type === t && l.st === 'ok' && l.from.startsWith(year)).reduce((a, l) => a + cnt(l), 0);
async function allot() {
  const T = M.leave || [], O = await allots(), L = people(); if (!T.length) return [el('p', 'empty', 'Add leave types first.'), btn('Add leave types', () => A.open('m-leave'), 'p')];
  const I = {}, R = L.map(s => [s.name, ...T.map(t => { const i = el('input'); i.type = 'number'; i.min = 0; i.step = .5; i.value = O[s.id]?.[t.id] ?? ''; i.setAttribute('aria-label', t.name + ' for ' + s.name); I[s.id + '|' + t.id] = i; return i; })]);
  const fill = k => { for (const s of L) for (const t of T) I[s.id + '|' + t.id].value = Math.round((t.days || 0) * k * 2) / 2; A.note('Filled in. Press Save to keep it.'); };
  return [el('div', 'fx', yearNav(), btn('Fill full year', () => fill(1)), btn('Fill up to this month', () => fill(year < new Date().getFullYear() ? 1 : year > new Date().getFullYear() ? 0 : (new Date().getMonth() + 1) / 12)), btn('Save', async () => { const b = F.writeBatch(A.fs); for (const s of L) { const t = {}; for (const x of T) t[x.id] = +I[s.id + '|' + x.id].value || 0; b.set(ref('allot/' + year + '_' + s.id), { sid: s.id, year, t }); } await keep(b.commit(), 'Leave days saved.'); }, 'p')), grid(['Name', ...T.map(t => t.name)], R, 'No staff yet.')];
}
async function balance() {
  const T = M.leave || [], O = await allots(), L = admin() ? people() : A.staff, H = ['Name', ...T.flatMap(t => [t.name + ' given', 'Used', 'Left'])], R = L.map(s => [s.name, ...T.flatMap(t => { const g = O[s.id]?.[t.id] || 0, u = usedDays(s.id, t.id); return [g, u, g - u]; })]);
  return [el('div', 'fx', yearNav(), exp('leave-balance-' + year, H, R)), T.length ? grid(H, R, 'No staff yet.') : el('p', 'empty', 'No leave types yet.')];
}
/* ---- reports ---- */
const dateNav = n => { const i = el('input'); i.type = 'date'; i.value = when; i.setAttribute('aria-label', 'Date'); i.onchange = () => { if (i.value) { when = i.value; draw(); } }; return el('div', 'nav', btn('‹', () => { when = plus(when, -n); draw(); }), i, btn('›', () => { when = plus(when, n); draw(); }), btn('Today', () => { when = today(); draw(); })); };
async function repDaily() {
  const g = await months([when]), H = ['Code', 'Name', 'Department', 'Shift', 'In', 'Out', 'Hours', 'Status'], R = people().map(s => { const [v, o] = g(s.id, when); return [s.code || '', s.name, by('dept', s.dept)?.name || '', by('shift', s.shift)?.name || '', v === 'A' ? '' : v, o, span(v, o), status(s.id, when, v)]; });
  return [el('div', 'fx', dateNav(1), exp('daily-attendance-' + when, H, R)), grid(H, R.map(r => [...r.slice(0, 7), tag(r[7])]), 'No staff yet.')];
}
async function repWeek() {
  const a = plus(when, -((D(when).getDay() + 6) % 7)), W = [0, 1, 2, 3, 4, 5, 6].map(i => plus(a, i)), g = await months(W), H = ['Name', ...W.map(d => D(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })), 'Present', 'Hours'];
  const R = people().map(s => { let p = 0, m = 0; const c = W.map(d => { const [v, o] = g(s.id, d); if (mins(v) != null) { p++; if (mins(o) != null) m += (mins(o) - mins(v) + 1440) % 1440; return v + (o ? ' - ' + o : ''); } const t = status(s.id, d, v); return t === 'Not marked' ? '' : t; }); return [s.name, ...c, p, m ? Math.floor(m / 60) + 'h ' + two(m % 60) + 'm' : '']; });
  return [el('div', 'fx', dateNav(7), exp('weekly-attendance-' + a, H, R)), grid(H, R, 'No staff yet.')];
}
async function repPunch() {
  const q = await F.getDocs(F.query(F.collection(A.fs, 'punch'), F.where('d', '==', when))), H = ['Time', 'Name', 'In or out', 'Device'], R = q.docs.map(d => d.data()).sort((a, b) => a.at - b.at).map(p => [p.t, name(p.sid), p.k, p.dev || '']);
  return [el('div', 'fx', dateNav(1), exp('daily-punch-' + when, H, R)), el('p', 'hint', 'Every face scan that was counted. Times typed by hand or uploaded from Samay are in the daily report.'), grid(H, R, 'No face scans on this day.')];
}
function repEmp() {
  const H = ['Code', 'Name', 'Mobile', 'Date of birth', 'Joining date', ...Object.values(MAST), 'Shift'], R = people().map(s => [s.code || '', s.name, s.phone || '', nice(s.dob), nice(s.join), ...Object.keys(MAST).map(k => by(k, s[k])?.name || ''), by('shift', s.shift)?.name || '']);
  return [el('div', 'fx', exp('employee-report', H, R)), grid(H, R, 'No staff yet.')];
}
/* ---- devices, password ---- */
async function devices() {
  const q = await F.getDocs(F.collection(A.fs, 'devices')), L = q.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => b.at - a.at);
  return [el('p', 'hint', 'Phones, tablets and PCs where an owner or scan login is used. The time updates about once an hour.'), grid(['Name', 'Login', 'Last used', ''], L.map(x => { const i = el('input'); i.value = x.name; i.maxLength = 40; i.setAttribute('aria-label', 'Device name'); i.onchange = () => keep(F.updateDoc(ref('devices/' + x.id), { name: i.value.trim() || 'Device' }), 'Saved'); return [i, x.login, new Date(x.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + (x.id === me ? ' (this device)' : ''), sure(btn('Remove'), 'Tap again', async () => { await keep(F.deleteDoc(ref('devices/' + x.id))); draw(); })]; }), 'No devices yet.')];
}
function password() {
  const o = inp('Current password', 'password', '', { req: 1 }), n = inp('New password', 'password', '', { req: 1 }), r = inp('New password again', 'password', '', { req: 1 }); o.i.autocomplete = 'current-password'; n.i.autocomplete = r.i.autocomplete = 'new-password';
  return [form([o, n, r], 'Change password', async () => { if (n.i.value.length < 8) return A.note('Use at least 8 characters.'); if (n.i.value !== r.i.value) return A.note('The two new passwords are not the same.'); try { const u = A.auth().currentUser; await F.reauthenticateWithCredential(u, F.EmailAuthProvider.credential(u.email, o.i.value)); await F.updatePassword(u, n.i.value); o.i.value = n.i.value = r.i.value = ''; A.note('Password changed.'); } catch (e) { A.note(/credential|wrong-password/.test(e?.code) ? 'The current password is wrong.' : A.why(e)); } })];
}
function company() { const c = M.company || {}, f = { name: inp('Company name', 'text', c.name || 'Aestmo', { max: 80, req: 1 }), addr: inp('Address', 'text', c.addr, { max: 200 }), phone: inp('Phone', 'tel', c.phone, { max: 20 }), email: inp('Email', 'email', c.email, { max: 80 }) }; return [form(Object.values(f), 'Save', () => setM('company', Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.i.value.trim()])), 'Saved'))]; }

const P = {
  'm-company': ['Company', company], ...Object.fromEntries(Object.entries(MAST).map(([k, t]) => ['m-' + k, [t, () => simple(k, t)]])),
  'm-shift': ['Shift', () => rows('shift', ['Shift', 'Starts', 'Ends', 'Late after'], x => ({ name: inp('Shift name', 'text', x.name, { req: 1, max: 40 }), in: inp('Starts', 'time', pad(x.in)), out: inp('Ends', 'time', pad(x.out)), late: inp('Late after', 'time', pad(x.late)) }), x => [x.name, x.in, x.out, x.late])],
  'm-holiday': ['Holiday', () => rows('holiday', ['Date', 'Holiday'], x => ({ date: inp('Date', 'date', x.date, { req: 1 }), name: inp('Holiday name', 'text', x.name, { req: 1, max: 60 }) }), x => [nice(x.date), x.name], (a, b) => a.date < b.date ? -1 : 1)],
  'm-emp': ['Employee details', employees],
  'lv-list': ['Leave applications', leaveList], 'lv-new': ['New leave', applyForm], 'lv-bal': ['Leave balance', balance], 'lv-allot': ['Give leave days', allot],
  'm-leave': ['Leave types', () => rows('leave', ['Leave type', 'Days a year'], x => ({ name: inp('Leave type', 'text', x.name, { req: 1, max: 40 }), days: inp('Days a year', 'number', x.days) }), x => [x.name, x.days])],
  'r-daily': ['Daily attendance report', repDaily], 'r-week': ['Weekly attendance report', repWeek], 'r-punch': ['Daily punch report', repPunch], 'r-emp': ['Employee report', repEmp],
  'd-list': ['Devices', devices], 'd-pass': ['Change password', password]
};
const G = [['Master', ['m-company', 'm-branch', 'm-dept', 'm-desg', 'm-section', 'm-category', 'm-grade', 'm-shift', 'm-holiday', 'm-emp']], ['Leave', ['lv-list', 'lv-new', 'lv-bal', 'lv-allot', 'm-leave']], ['Reports', ['r-daily', 'r-week', 'r-punch', 'r-emp']], ['System', ['d-list', 'd-pass']]], OWN = ['lv-list', 'lv-new', 'lv-bal', 'd-pass'];
const menu = () => G.map(([t, L]) => [t, L.filter(p => admin() || OWN.includes(p))]).filter(x => x[1].length);
async function draw() {
  const g = ++gen, [t, f] = P[page]; $('ht').textContent = t; for (const b of document.querySelectorAll('[data-p]')) b.dataset.p === page && !$('hr').hidden ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  let R; try { R = f(); if (R.then) { if (draw.p !== page) $('hb').replaceChildren(el('p', 'empty', 'Loading…')); R = await R; } } catch (e) { console.error(e); R = [el('p', 'bad', 'This page could not be loaded. Check the internet and open it again.')]; }
  if (g === gen) { draw.p = page; $('hb').replaceChildren(...R.filter(Boolean)); }
}
/* live updates redraw the page, but never under someone who is typing */
const soft = () => { if (!$('hr').hidden && !['lv-allot', 'lv-new', 'd-pass', 'm-company'].includes(page) && !rows.id && !employees.id && !($('hb').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.value)) draw(); };
A.staffCh = () => soft();
A.open = p => { rows.id = employees.id = null; page = p; draw.p = ''; A.show('hr'); $('hr').scrollTop = 0; };
A.hr = () => { if (draw.p !== page || draw.v) { draw.v = 0; draw(); } };
A.leftHr = () => { draw.p = ''; for (const b of document.querySelectorAll('[data-p]')) b.removeAttribute('aria-current'); };
A.homeX = () => { const d = today().slice(5), B = people().filter(s => s.dob?.slice(5) === d), W = LV.filter(l => l.st === 'wait').length, O = people().filter(s => leaveOn(s.id, today())), h = (M.holiday || []).find(x => x.date === today()); $('hx').replaceChildren(...[h && el('span', '', 'Holiday today: ' + h.name), B.length && el('span', '', 'Birthday today: ' + B.map(s => s.name).join(', ')), W && btn(W + (W === 1 ? ' leave request' : ' leave requests') + ' waiting', () => A.open('lv-list')), O.length && el('span', '', 'On leave today: ' + O.map(s => s.name).join(', '))].filter(Boolean)); };
/* every counted scan, and which device it came from */
let me = ''; try { me = localStorage.getItem('attDev') || ''; if (!me) localStorage.setItem('attDev', me = 'd' + uid() + uid()); } catch (e) { me = 'd' + uid(); }
let myName = '';
A.punch = (sid, k, t) => A.send(F.addDoc(F.collection(A.fs, 'punch'), { sid, k, t, d: today(), at: Date.now(), dev: myName })).catch(() => {});
async function beat() { try { const r = ref('devices/' + me), s = await F.getDoc(r), ua = navigator.userAgent; myName = s.data()?.name || (/AestmoAttendanceApp/.test(ua) ? 'Android app' : /Electron/.test(ua) ? 'Windows app' : /Mobi/.test(ua) ? 'Phone browser' : 'PC browser') + ' ' + me.slice(1, 4); if (!s.exists() || Date.now() - s.data().at > 55 * 60000 || s.data().login !== A.me.login) await F.setDoc(r, { name: myName, login: A.me.login, at: Date.now() }); } catch (e) {} }
window.addEventListener('att-in', () => {
  const E = () => {}, go = () => { A.again(); soft(); };
  F.onSnapshot(ref('settings/masters'), s => { M = s.data() || {}; go(); }, E);
  if (A.role !== 'kiosk') { const c = F.collection(A.fs, 'leaves'); F.onSnapshot(admin() ? c : F.query(c, F.where('sid', '==', A.me.sid || '-')), q => { LV = q.docs.map(d => ({ ...d.data(), id: d.id })); go(); }, E); }
  if (A.role !== 'staff') { beat(); setInterval(beat, 60 * 60000); }
  const mk = L => L.map(p => { const b = btn(P[p][0], () => A.open(p)); b.dataset.p = p; return b; });
  if (A.role !== 'kiosk') { $('xt').replaceChildren(...menu().map(([t, L]) => { const d = el('details', '', el('summary', '', t), ...mk(L)); d.name = 'grp'; return d; })); $('mg').replaceChildren(...menu().flatMap(([t, L]) => [el('h3', '', t), el('div', 'tiles', ...mk(L))])); }
});
})();
