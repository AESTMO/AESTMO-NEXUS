// Aestmo Support - WhatsApp customer support inbox
// Run:  node server.js          (real WhatsApp, scan QR)
//       node server.js --demo   (sample chats, no WhatsApp needed)

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const APP_VERSION = (() => { try { return require('crypto').createHash('md5').update(fs.readFileSync(path.join(__dirname, 'server.js')) + fs.readFileSync(path.join(__dirname, 'public', 'index.html'))).digest('hex').slice(0, 8); } catch { return 'dev'; } })();
const DEMO = process.argv.includes('--demo') || process.env.DEMO === '1';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- small JSON store ----------
function loadJson(file, def) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); }
  catch { return def; }
}
const pending = {};
function saveJson(file, obj) {
  clearTimeout(pending[file]);
  pending[file] = setTimeout(() => {
    fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(obj, null, 2));
  }, 300);
}

const config = loadJson('config.json', null) || {
  port: 3000,
  appPassword: process.env.APP_PASSWORD || 'aestmo123',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  showGroups: false,
  labels: ['Order status', 'Return', 'Wrong item', 'Damaged', 'Refund', 'Exchange', 'Other']
};
if (!config.ai) config.ai = {
  enabled: true,
  models: ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.0-flash'],
  geminiApiKey: '',
  instructions: 'We are Aestmo, a brand of high quality mobile phone cases and back covers. We sell on Flipkart, Amazon and Meesho. Orders are usually dispatched within 24 hours. Returns and refunds are raised by the customer from the app they ordered on (My Orders). For a wrong or damaged item, ask for the Order ID, a photo of the product received and a photo of the packet label, then promise to arrange a replacement or refund.'
};
if (!config.inbox) config.inbox = { autoAssign: true, warnMin: 15, lateMin: 30 };
if (!config.hours) config.hours = {
  enabled: true, days: [1, 2, 3, 4, 5, 6], start: '10:00', end: '19:00', cooldownHours: 12,
  message: 'Thanks for contacting Aestmo Brand Support! 🙏 Our team is available Monday to Saturday, 10 AM to 7 PM. We have received your message and will reply {opens}.'
};
if (!config.rating) config.rating = {
  enabled: true,
  message: 'Thank you for contacting Aestmo Brand Support! 🙏\nHow was our help today? Please reply with a number from 1 to 5 ⭐ (5 = excellent).',
  thanksGood: 'Thank you so much for your feedback! 💙 Team Aestmo',
  thanksBad: 'Thank you for telling us. We are sorry we fell short - our team lead will look into it. 🙏'
};
if (!config.bot) config.bot = {
  mode: 'offline',            // 'offline' = only when no team member is online & Available, 'always' = every new conversation, 'off'
  welcome: 'Hi{name}! 👋 Welcome to *Aestmo Brand Support*.\nPlease tell us how we can help:\n\n1️⃣ Wrong item received\n2️⃣ Damaged product\n3️⃣ Return / Refund\n4️⃣ Order status\n5️⃣ Other\n\nReply with the number and share your *Order ID* and a *photo* if possible.',
  options: ['Wrong item', 'Damaged', 'Refund', 'Order status', 'Other'],
  ticketAssigned: 'Thank you! ✅ Your ticket *#{ticket}* ({issue}) has been raised and assigned to our support executive *{agent}*. They will reply to you shortly.',
  ticketWaiting: 'Thank you! ✅ We have raised your ticket *#{ticket}* ({issue}). Our customer executive will contact you shortly.',
  closedNote: 'Our team is available Monday to Saturday, 10 AM to 7 PM, so we will contact you {opens}.',
  askLanguage: true,
  langMenu: 'Welcome to *Aestmo Brand Support*\nPlease choose your language / अपनी भाषा चुनें:'
};
if (config.bot.askLanguage === undefined) { config.bot.askLanguage = true; config.bot.langMenu = 'Welcome to *Aestmo Brand Support*\nPlease choose your language / अपनी भाषा चुनें:'; }
if (config.ai && Array.isArray(config.ai.models) && config.ai.models[0] === 'gemini-2.5-flash') config.ai.models = ['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.0-flash'];
if (!config.signature) config.signature = { enabled: true, style: 'bottom', team: 'Aestmo Brand Support' };
saveJson('config.json', config);

const meta = loadJson('chat-meta.json', {});          // chatId -> {status,label,note,assignedTo,updatedBy,updatedAt}
const replyLog = loadJson('reply-log.json', {});      // msgId -> staff name
let quickReplies = loadJson('quick-replies.json', [
  { title: 'Greeting', text: 'Hi! Thank you for contacting Aestmo. How can we help you today?' },
  { title: 'Ask order ID', text: 'Please share your Order ID and a photo of the product so we can check it for you.' },
  { title: 'Wrong item', text: 'Sorry for the trouble! Please share the Order ID, a photo of the cover you received and the label on the packet. We will arrange a replacement or refund.' },
  { title: 'Return process', text: 'You can raise a return from the app you ordered on (Flipkart / Amazon / Meesho) under My Orders. Choose the reason and the pickup will be scheduled.' },
  { title: 'Dispatch time', text: 'Your order is usually dispatched within 24 hours. You can track it from My Orders in the app.' },
  { title: 'Thanks', text: 'Thank you for shopping with Aestmo! Have a great day.' }
]);
saveJson('quick-replies.json', quickReplies);

// ---------- staff sessions ----------
const sessions = new Map(); // token -> {name, admin}
function newToken() { return crypto.randomBytes(24).toString('hex'); }
// ---------- staff accounts ----------
let users = loadJson('users.json', []);   // {id, name, username, salt, hash, role:'admin'|'staff', active, createdAt, lastLogin}
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 32).toString('hex'); }
function checkPw(u, pw) { try { return crypto.timingSafeEqual(Buffer.from(hashPw(pw, u.salt), 'hex'), Buffer.from(u.hash, 'hex')); } catch { return false; } }
function saveUsers() { saveJson('users.json', users); }
function publicUser(u) { return { publicName: u.publicName || '', id: u.id, name: u.name, username: u.username, role: u.role, active: u.active !== false, createdAt: u.createdAt, lastLogin: u.lastLogin || null }; }
function publicNameOf(staff) {
  const u = staff && staff.userId && users.find(x => x.id === staff.userId);
  if (u && u.publicName) return u.publicName;
  const n = String((u ? u.name : staff && staff.name) || '').trim().split(/\s+/)[0] || 'Team';
  return n.charAt(0).toUpperCase() + n.slice(1);
}
function signText(text, staff) {
  const sg = config.signature || {};
  const who = publicNameOf(staff), team = sg.team || 'Aestmo Brand Support';
  if (sg.style === 'top') return `*${who} · ${team}*\n${text}`;
  return `${text}\n\n— ${who}, ${team}`;
}
function endSessions(filter) { let n = 0; for (const [k, v] of sessions) if (filter(v)) { sessions.delete(k); n++; } if (n) persistSessions(); }

function getSession(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : (req.query.t || '');
  const s = sessions.get(t);
  if (s && s.userId) {
    const u = users.find(x => x.id === s.userId);
    if (!u || u.active === false) { sessions.delete(t); return null; }
    s.name = u.name; s.admin = u.role === 'admin';
  }
  return s;
}
const savedSessions = loadJson('sessions.json', {});
for (const [k, v] of Object.entries(savedSessions)) sessions.set(k, v);
function persistSessions() { saveJson('sessions.json', Object.fromEntries(sessions)); }

// ---------- WhatsApp layer ----------
let waState = 'starting';   // starting | qr | connecting | ready | disconnected
let waQr = null;            // data URL
let waMe = null;            // {name, number}
let wa = null;              // whatsapp client (real or demo)
const msgCache = new Map(); // msgId -> message object (for media download)

function isCustomerChatId(id) {
  if (!id) return false;
  if (id === 'status@broadcast') return false;
  if (id.endsWith('@newsletter') || id.endsWith('@broadcast')) return false;
  if (!config.showGroups && id.endsWith('@g.us')) return false;
  return true;
}

function serializeMsg(m) {
  const id = m.id && m.id._serialized ? m.id._serialized : m.id;
  if (!m.fromMe && m._data && m._data.notifyName) rememberName(m.from, m._data.notifyName);
  msgCache.set(id, m);
  if (msgCache.size > 3000) msgCache.delete(msgCache.keys().next().value);
  return {
    id,
    chatId: m.fromMe ? m.to : m.from,
    fromMe: !!m.fromMe,
    body: m.body || '',
    type: m.type,
    hasMedia: !!m.hasMedia,
    timestamp: m.timestamp,
    ack: m.ack,
    author: m.author || null,
    sentBy: replyLog[id] || null,
    filename: (m._data && m._data.filename) || null
  };
}

// ---------- customer names ----------
// Priority: name typed by staff > name saved in the support phone > the customer's own WhatsApp name > number
const waNames = loadJson('names.json', {});        // chatId -> customer's WhatsApp profile name (pushname)
let contacts = new Map(), contactsAt = 0;
async function refreshContacts(force) {
  if (!wa || !wa.getContacts || waState !== 'ready') return;
  if (!force && Date.now() - contactsAt < 5 * 60 * 1000) return;
  contactsAt = Date.now();
  try {
    const list = await wa.getContacts();
    const m = new Map();
    for (const ct of list) if (ct && ct.id) m.set(ct.id._serialized, { name: ct.name || '', pushname: ct.pushname || '', verified: ct.verifiedName || '' });
    contacts = m;
  } catch (e) { console.log('Contacts error:', e.message); }
}
// WhatsApp now uses private "LID" ids (12345@lid) for many chats - these are NOT phone numbers.
// Look up the real number once per chat and remember it.
const chatNames = {};   // chatId -> name WhatsApp shows for the chat (saved contact)
const lidMap = loadJson('lid-phones.json', {});      // '1234@lid' -> '9198xxxxxxx' ('' = WhatsApp did not share it)
async function resolveLids(ids) {
  const todo = [...new Set(ids)].filter(id => id && id.endsWith('@lid') && !(id in lidMap));
  if (!todo.length || !wa || !wa.getContactLidAndPhone) return;
  for (let i = 0; i < todo.length; i += 25) {
    const part = todo.slice(i, i + 25);
    try {
      const res = await wa.getContactLidAndPhone(part);
      part.forEach((id, k) => { const pn = res && res[k] && res[k].pn; lidMap[id] = pn ? String(pn).split('@')[0] : ''; });
    } catch (e) { console.log('LID lookup failed:', e.message); part.forEach(id => { lidMap[id] = lidMap[id] || ''; }); }
  }
  saveJson('lid-phones.json', lidMap);
}
function phoneOf(id) {
  if (!id) return '';
  if (id.endsWith('@lid')) return lidMap[id] || '';
  return id.split('@')[0];
}

function rememberName(chatId, notifyName) {
  if (!chatId || !notifyName) return;
  const n = String(notifyName).trim().slice(0, 60);
  if (n && waNames[chatId] !== n) { waNames[chatId] = n; saveJson('names.json', waNames); }
}
function fmtNumber(user) {
  if (!user) return '';
  if (/^91\d{10}$/.test(user)) return '+91 ' + user.slice(2, 7) + ' ' + user.slice(7);
  return '+' + user;
}
function resolveName(id, chatName) {
  const mt = meta[id] || {}; const ph = phoneOf(id);
  const ct = { ...(ph ? contacts.get(ph + '@c.us') || {} : {}), ...Object.fromEntries(Object.entries(contacts.get(id) || {}).filter(([k, v]) => v)) };
  const isNum = (x) => !x || /^[+\d\s()-]+$/.test(x);
  if (mt.customName) return { name: mt.customName, source: 'staff' };
  if (ct.name && !isNum(ct.name)) return { name: ct.name, source: 'saved' };
  if (chatName && !isNum(chatName)) return { name: chatName, source: 'saved' };
  const push = ct.pushname || waNames[id] || ct.verified;
  if (push && !isNum(push)) return { name: push, source: 'whatsapp' };
  return { name: ph ? fmtNumber(ph) : 'WhatsApp customer', source: 'number' };
}

async function serializeChat(c) {
  const id = c.id._serialized;
  let last = null;
  if (c.lastMessage) last = { body: c.lastMessage.body || (c.lastMessage.hasMedia ? '📎 Media' : ''), fromMe: !!c.lastMessage.fromMe, type: c.lastMessage.type };
  if (c.lastMessage && !c.lastMessage.fromMe && c.lastMessage._data) rememberName(id, c.lastMessage._data.notifyName);
  const nm = resolveName(id, c.name); if (c.name) chatNames[id] = c.name;
  return {
    id,
    name: nm.name,
    nameSource: nm.source,
    number: phoneOf(id),
    numberText: phoneOf(id) ? fmtNumber(phoneOf(id)) : 'Number hidden by WhatsApp',
    isGroup: !!c.isGroup,
    unreadCount: c.unreadCount || 0,
    waitingSince: (() => {
      if (c.lastMessage && c.lastMessage.fromMe) { if (waitMap[id] && !['Auto-reply', 'Rating request', 'Aestmo Bot'].includes(replyLog[c.lastMessage.id && c.lastMessage.id._serialized]) && !(c.lastMessage.body && systemBodies.has(String(c.lastMessage.body).trim()))) clearWaiting(id); return waitMap[id] || null; }
      if (c.lastMessage && !waitMap[id] && c.lastMessage.timestamp) setWaiting(id, c.lastMessage.timestamp * 1000);
      return waitMap[id] || null;
    })(),
    timestamp: c.timestamp || 0,
    last,
    meta: meta[id] || { status: 'open' },
    ticket: tickets.list[id] && tickets.list[id].status !== 'resolved' ? tickets.list[id].no : null
  };
}

let io;
function emitStatus() {
  io && io.emit('status', { version: APP_VERSION, state: waState, qr: waQr, me: waMe, demo: DEMO });
}

// After a restart, Chrome can leave a lock behind ("profile in use") - clear it and any orphan Chrome first.
function cleanupChromeLocks() {
  const prof = path.join(DATA_DIR, 'wa-session', 'session');
  if (process.platform !== 'win32') { try { require('child_process').execSync(`pkill -f "${prof}" || true`, { timeout: 5000 }); } catch {} }
  for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) { try { fs.rmSync(path.join(prof, f), { force: true }); } catch {} }
}

async function startWhatsApp() {
  if (DEMO) { wa = require('./demo')(); hookEvents(wa); waState = 'ready'; waMe = { name: 'Aestmo (Demo)', number: '919999999999' }; emitStatus(); return; }

  const { Client, LocalAuth } = require('whatsapp-web.js');
  cleanupChromeLocks();
  const client = new Client({
    authTimeoutMs: 180000,
    qrMaxRetries: 0,
    authStrategy: new LocalAuth({ dataPath: path.join(DATA_DIR, 'wa-session') }),
    puppeteer: {
      headless: true,
      executablePath: process.env.CHROME_PATH || undefined,
      protocolTimeout: 300000,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    }
  });

  client.on('qr', async (qr) => {
    if (waState !== 'qr') console.log('WhatsApp QR code ready - scan it in the app');
    waState = 'qr';
    waQr = await QRCode.toDataURL(qr, { width: 300, margin: 1 });
    emitStatus();
  });
  client.on('authenticated', () => { console.log('WhatsApp QR scanned, logging in...'); waState = 'connecting'; waQr = null; emitStatus(); });
  client.on('loading_screen', (p, msg) => console.log('WhatsApp loading', p + '%', msg || ''));
  client.on('change_state', (st) => console.log('WhatsApp state:', st));
  client.on('auth_failure', (m) => { console.log('Auth failure:', m); waState = 'disconnected'; emitStatus(); restartWhatsApp(client); });
  client.on('ready', () => {
    waState = 'ready'; waQr = null;
    try { waMe = { name: client.info.pushname, number: client.info.wid.user }; } catch {}
    console.log('WhatsApp connected as', waMe && waMe.number);
    emitStatus();
  });
  client.on('disconnected', (reason) => {
    console.log('WhatsApp disconnected:', reason);
    waState = 'disconnected'; waMe = null; waQr = null; emitStatus();
    restartWhatsApp(client);
  });
  wa = client;
  hookEvents(client);
  client.initialize().catch(e => { console.log('Start error:', e.message); waState = 'disconnected'; emitStatus(); restartWhatsApp(client); });
}

// Watchdog: if WhatsApp is stuck starting/connecting for 4 minutes, start it again (e.g. after a system update)
let stateSince = Date.now(), lastState = null;
setInterval(() => {
  if (DEMO) return;
  if (waState !== lastState) { lastState = waState; stateSince = Date.now(); return; }
  if (['starting', 'connecting', 'disconnected'].includes(waState) && Date.now() - stateSince > 4 * 60 * 1000 && wa) {
    console.log('Watchdog: WhatsApp stuck on "' + waState + '" - restarting it');
    stateSince = Date.now(); restartWhatsApp(wa);
  }
}, 30000);

// A WhatsApp client can't be started twice: throw the old one away and make a fresh one.
let restarting = false;
async function restartWhatsApp(old) {
  if (restarting) return; restarting = true;
  console.log('Restarting WhatsApp in 5 seconds...');
  try { await old.destroy(); } catch (e) {}
  setTimeout(() => { restarting = false; waState = 'starting'; emitStatus(); startWhatsApp(); }, 5000);
}


// ---------- waiting timer ----------
// waitMap[chatId] = time (ms) of the first customer message that has no reply yet
const waitMap = loadJson('waiting.json', {});
function setWaiting(chatId, ts) { if (!waitMap[chatId]) { waitMap[chatId] = ts; saveJson('waiting.json', waitMap); } }
function clearWaiting(chatId) { if (waitMap[chatId]) { delete waitMap[chatId]; saveJson('waiting.json', waitMap); } }

// ---------- who is online / available ----------
const away = new Set(loadJson('away.json', []));   // userIds / names marked Away
function staffKey(st) { return st.userId || ('name:' + st.name); }
function onlineStaff() {
  const m = new Map();
  if (!io) return [];
  for (const [, sock] of io.of('/').sockets) {
    const st = sock.data && sock.data.staff; if (!st) continue;
    const k = staffKey(st); if (!m.has(k)) m.set(k, { key: k, userId: st.userId || null, name: st.name, admin: !!st.admin, away: away.has(k) });
  }
  return [...m.values()];
}
function openLoad(key) { return Object.values(meta).filter(x => x.assignedKey === key && x.status !== 'resolved').length; }
function assignChat(chatId, st, by) {
  const m = meta[chatId] || { status: 'open' };
  m.assignedKey = st.key || staffKey(st); m.assignedTo = st.name; m.assignedBy = by || 'auto'; m.assignedAt = Date.now();
  meta[chatId] = m; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId, meta: m });
  io.emit('assigned', { chatId, key: m.assignedKey, name: m.assignedTo, by: m.assignedBy });
}
function autoAssign(chatId) {
  if (!config.inbox || !config.inbox.autoAssign) return;
  const m = meta[chatId] || {};
  if (m.assignedKey && m.status !== 'resolved') return;              // already has an owner
  let pool = onlineStaff().filter(x => !x.away);
  const staffOnly = pool.filter(x => !x.admin);
  if (staffOnly.length) pool = staffOnly;                             // prefer staff, admins only if no staff online
  if (!pool.length) return;                                           // nobody online -> stays in Unassigned
  pool.sort((a, b) => openLoad(a.key) - openLoad(b.key) || Math.random() - 0.5);
  assignChat(chatId, pool[0], 'auto');
}

// ---------- working hours auto-reply ----------
function istNow() { const d = new Date(Date.now() + 5.5 * 3600 * 1000); return { day: d.getUTCDay(), mins: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
function toMins(hhmm) { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
function fmtTime(mins) { const h = Math.floor(mins / 60), m = mins % 60; return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; }
function isOpenNow() {
  const h = config.hours || {}; const n = istNow();
  return (h.days || []).includes(n.day) && n.mins >= toMins(h.start) && n.mins < toMins(h.end);
}
function nextOpenText() {
  const h = config.hours || {}; const n = istNow(); const st = toMins(h.start);
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  for (let i = 0; i < 8; i++) {
    const day = (n.day + i) % 7; if (!(h.days || []).includes(day)) continue;
    if (i === 0 && n.mins >= st) continue;
    const when = i === 0 ? 'today' : i === 1 ? 'tomorrow' : 'on ' + names[day];
    return `${when} after ${fmtTime(st)}`;
  }
  return 'as soon as we are back';
}
const lastAuto = loadJson('auto-replied.json', {});
const REPLY_TYPES = ['chat', 'image', 'video', 'audio', 'ptt', 'document', 'sticker', 'location', 'vcard'];
async function maybeAutoReply(m, chatId) {
  const h = config.hours || {};
  if (!h.enabled || !h.message || isOpenNow()) return;
  if (!REPLY_TYPES.includes(m.type)) return;
  const cool = (h.cooldownHours || 12) * 3600 * 1000;
  if (lastAuto[chatId] && Date.now() - lastAuto[chatId] < cool) return;
  try {   // never auto-reply to companies/bots (Meesho, Flipkart, banks...)
    if (wa.getContactById) { const ct = await wa.getContactById(chatId); if (ct && (ct.isEnterprise || ct.isMe)) return; }
  } catch {}
  lastAuto[chatId] = Date.now(); saveJson('auto-replied.json', lastAuto);
  try {
    const text = h.message.replace(/\{opens\}/g, nextOpenText());
    await sendSystemTr(chatId, text, 'Auto-reply');
    console.log('After-hours auto-reply sent to', chatId); dayRec().autoReplies++; saveStats();
  } catch (e) { console.log('Auto-reply failed:', e.message); }
}

// ---------- stats for the dashboard ----------
const stats = loadJson('stats.json', { days: {} });
function dayKey(ts) { return new Date((ts || Date.now()) + 5.5 * 3600 * 1000).toISOString().slice(0, 10); }
function dayRec(ts) {
  const k = dayKey(ts);
  if (!stats.days[k]) {
    stats.days[k] = { chats: {}, msgsIn: 0, replies: 0, firstReplies: 0, replyMs: 0, resolved: 0, autoReplies: 0, labels: {}, staff: {}, ratings: { sum: 0, count: 0, dist: [0, 0, 0, 0, 0, 0] } };
    const keys = Object.keys(stats.days).sort(); while (keys.length > 120) delete stats.days[keys.shift()];
  }
  return stats.days[k];
}
function staffRec(d, name) { return d.staff[name] || (d.staff[name] = { replies: 0, firstReplies: 0, replyMs: 0, resolved: 0, rSum: 0, rCount: 0 }); }
function saveStats() { saveJson('stats.json', stats); }
function statIn(chatId) { const d = dayRec(); d.msgsIn++; d.chats[chatId] = 1; saveStats(); }
function statReply(name, waitedMs) {
  const d = dayRec(); d.replies++; const s = staffRec(d, name); s.replies++;
  if (waitedMs != null && waitedMs >= 0 && waitedMs < 3 * 24 * 3600 * 1000) { d.firstReplies++; d.replyMs += waitedMs; s.firstReplies++; s.replyMs += waitedMs; }
  saveStats();
}
function statResolved(name, label) { const d = dayRec(); d.resolved++; staffRec(d, name).resolved++; const l = label || 'Not set'; d.labels[l] = (d.labels[l] || 0) + 1; saveStats(); }
function statRating(n, staffName) {
  const d = dayRec(); d.ratings.sum += n; d.ratings.count++; d.ratings.dist[n]++;
  if (staffName) { const s = staffRec(d, staffName); s.rSum += n; s.rCount++; }
  saveStats();
}

// ---------- rating after a chat is resolved ----------
const ratingAsk = loadJson('rating-ask.json', {});   // chatId -> { at, staff }
async function askRating(chatId, staffName) {
  const r = config.rating || {};
  if (!r.enabled || !r.message || !wa || waState !== 'ready') return;
  const prev = ratingAsk[chatId];
  if (prev && Date.now() - prev.at < 3 * 24 * 3600 * 1000) return;     // max once per 3 days per customer
  try {
    await sendSystemTr(chatId, r.message, 'Rating request');
    ratingAsk[chatId] = { at: Date.now(), staff: staffName, answered: false }; saveJson('rating-ask.json', ratingAsk);
  } catch (e) { console.log('Rating request failed:', e.message); }
}
function parseRating(body) {
  const t = String(body || '').trim();
  if (/^[1-5]$/.test(t)) return +t;
  if (/^[1-5]\s*(\/\s*5|star|stars|⭐+)?$/i.test(t)) return +t[0];
  const stars = (t.match(/⭐/g) || []).length;
  if (stars >= 1 && stars <= 5 && t.replace(/⭐|\s/g, '') === '') return stars;
  return 0;
}
// returns true if the message was a rating answer (then it is NOT treated as a new support request)
function handleRatingReply(m, chatId) {
  const a = ratingAsk[chatId];
  if (!a || a.answered || Date.now() - a.at > 48 * 3600 * 1000) return false;
  const n = parseRating(m.body); if (!n) return false;
  a.answered = true; a.rating = n; saveJson('rating-ask.json', ratingAsk);
  statRating(n, a.staff);
  const mt = meta[chatId] || {}; mt.rating = n; mt.ratedAt = Date.now(); meta[chatId] = mt; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId, meta: mt });
  const r = config.rating || {};
  const txt = n >= 4 ? r.thanksGood : r.thanksBad;
  if (txt) sendSystemTr(chatId, txt, 'Rating request').catch(() => {});
  return true;
}

// ---------- system messages (bot, auto-reply, rating) ----------
// Messages the app sends by itself must not count as a staff reply (the customer is still waiting for a human).
// No emojis in messages the app writes (owner's request). Keycaps 1️⃣ become "1."
function noEmoji(t) {
  return String(t || '').replace(/(\d)\uFE0F?\u20E3/g, '$1.').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/gu, '').replace(/[\uFE0F\u200D]/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').replace(/\s+([.,!?])/g, '$1').trim();
}
// strip stray symbols the AI sometimes adds: markdown, JSON escapes, labels, quotes, arrows/ticks/stars
function cleanAi(t) {
  t = String(t || '')
    .replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\*\*|__|`+|#{1,6}\s/g, '').replace(/(^|\s)[*_~](\S[^*_~\n]*\S|\S)[*_~](?=\s|$|[.,!?])/g, '$1$2')
    .replace(/^\s*(?:reply|option|suggestion|response)\s*\d*\s*[:.)-]\s*/i, '')
    .replace(/^\s*(?:\d[.)]|[-•*>])\s+/gm, '')
    .replace(/[\u2190-\u21FF\u2600-\u27BF\u2B00-\u2BFF\u25A0-\u25FF\u2700-\u27BF\uFFFD\u00A0\u200B\u200C\u2060]/g, ' ')
    .replace(/^[\s"'\u201C\u201D\u2018\u2019\[\],{}]+|[\s"'\u201C\u201D\[\],{}]+$/g, '');
  return noEmoji(t);
}
const systemBodies = new Map();   // body -> label
async function sendSystem(chatId, text, label) {
  text = noEmoji(text);
  systemBodies.set(text.trim(), label);
  setTimeout(() => systemBodies.delete(text.trim()), 60000);
  const sent = await wa.sendMessage(chatId, text);
  replyLog[sent.id._serialized] = label; saveJson('reply-log.json', replyLog);
  io.emit('sentBy', { id: sent.id._serialized, name: label });
  return sent;
}
function isSystemMsg(m, id) { return !!(replyLog[id] && ['Auto-reply', 'Rating request', 'Aestmo Bot'].includes(replyLog[id])) || (m.body && systemBodies.has(String(m.body).trim())); }

// ---------- welcome bot + tickets ----------
const tickets = loadJson('tickets.json', { next: 1001, list: {} });   // list[chatId] = current ticket {no, issue, at, assignedTo, status}
if (!tickets.items) tickets.items = Object.entries(tickets.list).map(([chatId, t]) => ({ ...t, chatId, details: [], media: [] }));  // full history
function ticketByNo(no) { return tickets.items.find(t => t.no === no); }
function saveTickets() { if (tickets.items.length > 5000) tickets.items.splice(0, tickets.items.length - 5000); saveJson('tickets.json', tickets); }
function createTicket(chatId, issue, details, media, by) {
  const no = 'T' + (tickets.next++);
  const mt = meta[chatId] || { status: 'open' };
  const t = { no, chatId, issue: issue || 'Other', lang: mt.lang || null, at: Date.now(), status: 'open', assignedTo: mt.assignedTo || null, createdBy: by || 'Aestmo Bot',
    details: (details || []).filter(Boolean).slice(0, 30), media: (media || []).slice(0, 12),
    orderIds: [...new Set((details || []).join(' ').match(/\b(OD\d{12,21}|\d{3}-\d{7}-\d{7})\b/g) || [])] };
  tickets.items.push(t);
  tickets.list[chatId] = { no, issue: t.issue, at: t.at, assignedTo: t.assignedTo, status: 'open' };
  mt.status = 'open'; mt.ticket = no; if (!mt.label) mt.label = t.issue; meta[chatId] = mt; saveJson('chat-meta.json', meta);
  saveTickets(); dayRec().tickets = (dayRec().tickets || 0) + 1; saveStats();
  io.emit('ticket', { chatId, no, issue: t.issue });
  return t;
}
function closeTicket(chatId, by) {
  const cur = tickets.list[chatId]; if (!cur || cur.status === 'resolved') return;
  cur.status = 'resolved';
  const t = ticketByNo(cur.no); if (t) { t.status = 'resolved'; t.resolvedAt = Date.now(); t.resolvedBy = by; t.assignedTo = (meta[chatId] || {}).assignedTo || t.assignedTo; }
  saveTickets(); io.emit('ticket', { chatId, no: cur.no, status: 'resolved' });
}
const botState = {};           // chatId -> { step: 'asked'|'collect', timer }
function teamAvailable() { return onlineStaff().some(x => !x.away); }
function pickIssue(text) {
  const opts = (config.bot.options || []); const t = String(text || '').toLowerCase().trim();
  const num = t.match(/^\s*([1-9])\b/) || t.match(/^([1-9])\s*[️⃣]/u);
  if (num && opts[+num[1] - 1]) return opts[+num[1] - 1];
  if (/wrong|galat|different|dusra|alag/.test(t)) return opts.find(o => /wrong/i.test(o)) || 'Wrong item';
  if (/damag|broken|toot|crack|scratch|kharab/.test(t)) return opts.find(o => /damag/i.test(o)) || 'Damaged';
  if (/refund|return|wapas|paisa|money/.test(t)) return opts.find(o => /refund|return/i.test(o)) || 'Refund';
  if (/status|where|kab|deliver|dispatch|track|order kaha/.test(t)) return opts.find(o => /status/i.test(o)) || 'Order status';
  return null;
}
async function firstName(chatId) {
  let chatName = '';
  try { await refreshContacts(); const ch = await wa.getChatById(chatId); chatName = ch && ch.name; } catch {}
  const n = String(resolveName(chatId, chatName).name || '').normalize('NFKC').replace(/[^\p{L}\p{M}\s.'-]/gu, '').trim();
  return !n || n.split(' ')[0].length < 3 || /^[+\d\s]|WhatsApp customer/.test(n) ? '' : ' ' + n.split(' ')[0];
}
async function botHandle(m, chatId) {
  const b = config.bot || {};
  if (!b.mode || b.mode === 'off' || !REPLY_TYPES.includes(m.type)) return false;
  const st = botState[chatId];
  if (!st) {
    const t = tickets.list[chatId];
    const mt = meta[chatId] || {};
    const fresh = !t || t.status === 'resolved' || mt.status === 'resolved' || Date.now() - t.at > 24 * 3600 * 1000;
    if (!fresh) return false;                                        // ongoing ticket - let the team handle it
    const needLang = !!b.askLanguage && !mt.lang;                    // language is asked at the start of every new customer, even if staff are online
    let botActive = b.mode === 'always' || (b.mode === 'offline' && !teamAvailable());
    if (mt.assignedKey && mt.status !== 'resolved' && onlineStaff().some(x => x.key === mt.assignedKey && !x.away)) botActive = false;
    if (!botActive && !needLang) return false;
    try { if (wa.getContactById) { const ct = await wa.getContactById(chatId); if (ct && (ct.isEnterprise || ct.isMe)) return false; } } catch {}
    // customer already explained in detail (order id / long text / photo) -> raise ticket soon after the welcome
    const detailed = /\b(OD\d{12,}|\d{3}-\d{7}-\d{7})\b/.test(m.body || '') || (m.body || '').split(/\s+/).length >= 8 || m.hasMedia;
    botState[chatId] = { step: 'asked', issue: pickIssue(m.body), texts: [m.body || ''], media: m.hasMedia ? [m.id._serialized] : [], detailed, langOnly: !botActive };
    if (!botActive) autoAssign(chatId);                              // staff online: give them the chat right away
    if (needLang) {
      botState[chatId].step = 'lang';
      await sendSystem(chatId, langMenu(), 'Aestmo Bot');
      return true;
    }
    await sendWelcome(chatId);
    return true;
  }
  if (st.step === 'lang') {
    let lg = parseLang(m.body);
    if (!lg && m.body && m.body.trim().length > 3) { try { lg = await detectLang(m.body); } catch {} st.texts.push(m.body); if (!st.issue) st.issue = pickIssue(m.body); }
    const mt = meta[chatId] || { status: 'open' }; mt.lang = lg || 'en'; meta[chatId] = mt; saveJson('chat-meta.json', meta);
    io.emit('meta', { chatId, meta: mt });
    if (st.langOnly) {                                               // staff are online: confirm and hand over
      endBot(chatId); autoAssign(chatId);
      await sendSystemTr(chatId, b.langThanks || 'Thank you! Our customer executive will reply to you shortly. Please share your query, Order ID and a photo if possible.', 'Aestmo Bot');
      return true;
    }
    await sendWelcome(chatId);
    return true;
  }
  if (st.step === 'ai') {
    // customer asks for another language in the middle of the chat ("Hindi", "hindi me baat karo")
    const body0 = String(m.body || '').trim();
    const wantLang = body0 && !/^\d/.test(body0) && body0.split(/\s+/).length <= 5 ? parseLang(body0) : null;
    if (wantLang && wantLang !== (meta[chatId] || {}).lang) {
      const mt = meta[chatId] || { status: 'open' }; mt.lang = wantLang; meta[chatId] = mt; saveJson('chat-meta.json', meta); io.emit('meta', { chatId, meta: mt });
      st.convo.push({ who: 'CUSTOMER', text: `(asked to continue in ${LANGS[wantLang]})` });
      clearTimeout(st.timer);
      if (!st.convo.some(x => x.who === 'CUSTOMER' && !/^\(asked to continue/.test(x.text))) {     // nothing shared yet: repeat the greeting in the new language
        const hi = (config.bot.aiGreeting || 'Hi{name}! Welcome to Aestmo Brand Support. Please tell me, what issue are you facing with your order?').replace(/\{name\}/g, await firstName(chatId));
        await sendSystemTr(chatId, hi, 'Aestmo Bot');
      } else st.timer = setTimeout(() => aiTurn(chatId).catch(e => console.log('Bot AI error:', e.message)), 1500);
      return true;
    }
    st.texts.push(m.body || ''); if (m.hasMedia) (st.media = st.media || []).push(m.id._serialized);
    st.convo.push({ who: 'CUSTOMER', text: (m.hasMedia ? '[PHOTO/FILE SENT] ' : '') + (m.body || '') });
    clearTimeout(st.timer); st.timer = setTimeout(() => aiTurn(chatId).catch(e => console.log('Bot AI error:', e.message)), m.hasMedia ? 9000 : 6000);
    return true;
  }
  if (st.step === 'asked' || st.step === 'collect') {
    st.texts.push(m.body || ''); if (m.hasMedia) (st.media = st.media || []).push(m.id._serialized); if (!st.issue) st.issue = pickIssue(m.body);
    st.step = 'collect'; scheduleTicket(chatId, 20000);              // wait for photos / more lines, then answer once
    return true;
  }
  return false;
}
async function sendWelcome(chatId) {
  const st = botState[chatId]; if (!st) return;
  if (config.bot.aiChat !== false) {                                 // talk like an executive: ask one thing at a time
    st.step = 'ai'; st.turns = 0; st.info = {};
    const first = st.texts.filter(x => x && x.trim()).join('\n');
    st.convo = [];
    const hasSubstance = st.detailed || st.issue || first.split(/\s+/).length >= 4;
    if (hasSubstance) { st.convo.push({ who: 'CUSTOMER', text: ((st.media || []).length ? '[PHOTO/FILE SENT] ' : '') + first }); return aiTurn(chatId, true); }
    const hi = (config.bot.aiGreeting || 'Hi{name}! Welcome to Aestmo Brand Support. Please tell me, what issue are you facing with your order?').replace(/\{name\}/g, await firstName(chatId));
    const sent = await sendSystemTr(chatId, hi, 'Aestmo Bot');
    st.convo.push({ who: 'AESTMO', text: hi });
    return sent;
  }
  st.step = 'asked';
  await sendSystemTr(chatId, config.bot.welcome.replace(/\{name\}/g, await firstName(chatId)), 'Aestmo Bot');
  if (st.detailed) scheduleTicket(chatId, 30000);
}
const RETURN_NOTE = 'Sorry for the trouble. Returns and refunds are handled only by the platform you ordered from. Please raise the return or refund request in the same app (Flipkart, Amazon or Meesho) from My Orders. We cannot process returns or refunds from here, but we do note every complaint to improve our service. If you would like to share what went wrong with the product, please tell me.';
const returnNote = () => (config.bot.returnNote || RETURN_NOTE);
// simple rule-based executive, used when the AI is not reachable
function ruleTurn(st) {
  const all = st.convo.filter(x => x.who === 'CUSTOMER').map(x => x.text).join('\n');
  const info = { issue: st.issue || pickIssue(all) || '' };
  info.orderId = (all.match(/\b(OD\d{12,21}|\d{3}-\d{7}-\d{7}|\d{10,20}(?:_\d)?)\b/) || [])[1] || '';
  const hasPhoto = /\[PHOTO\/FILE SENT\]/.test(all);
  const asked = st.asked = st.asked || {};
  const ask = (k, q) => { if (asked[k]) return null; asked[k] = 1; return { action: 'ask', reply: q, ...info }; };
  let r = null;
  if (/refund|return|wapas|wapis|paisa|money back/i.test(all + ' ' + info.issue) && !asked.ret) { asked.ret = 1; return { action: 'inform', reply: returnNote(), ...info }; }
  if (!info.issue && all.replace(/\[PHOTO\/FILE SENT\]/g, '').trim().split(/\s+/).length < 4) r = ask('issue', 'Sure, I will help you. Please tell me what problem you are facing - wrong item, damaged product, return or refund, or order status?');
  if (!r && !info.orderId) r = ask('order', 'Sorry for the trouble. Please share your Order ID and tell me where you ordered from - Flipkart, Amazon or Meesho.');
  if (!r && /wrong|damag/i.test(info.issue) && !hasPhoto) r = ask('photo', 'Thank you. Please send a clear photo of the product you received and the packet label.');
  if (!r) r = ask('more', 'Got it. Please tell me the phone model you ordered the cover for, and anything else you want us to know.');
  return r || { action: 'ticket', ...info };
}
async function aiTurn(chatId, first) {
  const st = botState[chatId]; if (!st || st.step !== 'ai') return;
  if (st.busy) { st.again = true; return; }
  st.busy = true; st.turns++;
  let out = null;
  try {
    if (DEMO && !config.ai.geminiApiKey) out = ruleTurn(st);
    else {
      const lang = (meta[chatId] || {}).lang || 'en';
      const langName = lang === 'hinglish' ? 'Hinglish (Hindi written in English letters)' : lang === 'en' ? 'simple English' : LANGS[lang];
      const name = (await firstName(chatId)).trim();
      const sys = `You are the first-line customer executive of "Aestmo Brand Support" on WhatsApp. Aestmo sells mobile phone back covers and cases on Flipkart, Amazon and Meesho.
No human colleague is free right now. Your job: talk to the customer politely like a real, caring support executive, understand the problem and collect the details a colleague needs, then hand over by raising a ticket.

Details to collect (skip anything the customer already gave, never ask the same thing twice):
1. What the problem is. Issue must be one of: ${(config.bot.options || []).join(' / ')}.
2. Order ID, and where they ordered (Flipkart / Amazon / Meesho). If they do not have the Order ID, ask the platform and the phone number or name used for the order, then continue.
3. The phone model the cover was ordered for; for a wrong item also what they received; for damage what the damage is.
4. For wrong or damaged items: a photo of the product and the packet label. A customer line starting with [PHOTO/FILE SENT] means they sent it. You cannot see photos - never describe them.

RETURNS AND REFUNDS - very important: Aestmo Brand Support cannot do returns or refunds. They are handled only by the platform the customer ordered from. As soon as the customer asks for a return, refund or money back, tell them once, politely and directly: "${returnNote()}" (say this in the customer's language) and use action "inform". Do not ask for Order ID or photos for a return/refund request. After that, if the customer shares a complaint about the product or service, collect the details (1-4) and raise a ticket as a complaint; if they only wanted the return/refund, do not raise a ticket.
For order status only the Order ID and platform are needed.

Rules:
- Write the reply in ${langName}. If the customer writes in a different language or asks for another language, switch to that language immediately and put its code in "lang" (en, hi, hinglish, ta, te, bn, mr, gu, kn). Never say you can only help in one language. Short and warm: 1 to 3 short sentences. Ask only ONE thing per message.${first && name ? ` Greet the customer by first name (${name}) in this first message only.` : ' Do not greet again and do not repeat the customer name.'}
- First acknowledge what they said (a short sorry if they have a problem), then ask the next thing.
- No emojis, no markdown, no symbols, no numbered menus.
- Never promise a refund, replacement, delivery date or timeline. Never invent order information, policies or stock. Do not say you are a human; if asked, say you are the Aestmo Brand Support assistant and a customer executive will take over.
- Set action "ticket" when you have everything needed, or the customer asks for a human, is angry, says they have nothing more to share, cannot give more details, or asks something you cannot answer. Use action "inform" only for the return/refund message above. Otherwise action "ask".
- This is turn ${st.turns} of at most 6. On turn 6 you must use action "ticket".

Answer ONLY with JSON: {"action":"ask" or "inform" or "ticket","reply":"your message to the customer (empty when action is ticket)","issue":"","orderId":"","platform":"","product":"","problem":"one line summary in English","wants":"","lang":""}`;
      const text = await callGemini({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: 'Conversation so far:\n' + st.convo.slice(-24).map(x => `${x.who}: ${x.text}`).join('\n') + '\n\nWrite the JSON now.' }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 700, responseMimeType: 'application/json' }
      });
      try { out = JSON.parse(text); } catch { const mm = text.match(/\{[\s\S]*\}/); out = mm ? JSON.parse(mm[0]) : null; }
      if (!out || (out.action !== 'ticket' && !String(out.reply || '').trim())) throw new Error('empty AI answer');
    }
  } catch (e) {
    console.log('Bot AI failed, using simple questions:', e.message);
    try { out = ruleTurn(st); out.rule = true; } catch { out = { action: 'ticket' }; }
  }
  if (out && out.lang && LANGS[String(out.lang).toLowerCase()] && String(out.lang).toLowerCase() !== ((meta[chatId] || {}).lang || 'en')) {
    const mt = meta[chatId] || { status: 'open' }; mt.lang = String(out.lang).toLowerCase(); meta[chatId] = mt; saveJson('chat-meta.json', meta); io.emit('meta', { chatId, meta: mt });
  }
  st.busy = false;
  if (!botState[chatId] || botState[chatId] !== st || st.step !== 'ai') return;     // a staff member took over meanwhile
  for (const k of ['issue', 'orderId', 'platform', 'product', 'problem', 'wants']) if (out[k] && String(out[k]).trim()) st.info[k] = String(out[k]).trim().slice(0, 300);
  if (st.info.issue) st.issue = (config.bot.options || []).find(o => o.toLowerCase() === st.info.issue.toLowerCase()) || pickIssue(st.info.issue) || st.issue;
  if (st.again) { st.again = false; st.turns--; return aiTurn(chatId); }            // customer wrote more while we were thinking
  if (out.action === 'ticket' || st.turns >= 6) return raiseTicket(chatId);
  let reply = cleanAi(out.reply);
  const lg = (meta[chatId] || {}).lang;
  if ((out.rule || (DEMO && !config.ai.geminiApiKey)) && lg && lg !== 'en') { try { reply = cleanAi(await translateText(reply, lg)); } catch {} }   // fixed questions are written in English
  await sendSystem(chatId, reply, 'Aestmo Bot');
  st.convo.push({ who: 'AESTMO', text: reply });
  // customer went quiet: raise the ticket with whatever we have
  clearTimeout(st.timer);
  const informed = out.action === 'inform';                                          // return/refund answered: no ticket unless they share a complaint
  st.timer = setTimeout(() => { if (botState[chatId] === st && st.step === 'ai') { if (informed) endBot(chatId); else raiseTicket(chatId).catch(e => console.log('Ticket error:', e.message)); } }, (informed ? 10 : 4) * 60 * 1000);
}
async function detectLang(text) {
  if (DEMO && !config.ai.geminiApiKey) return /[\u0900-\u097F]/.test(text) ? 'hi' : 'en';
  const r = (await callGemini({
    systemInstruction: { parts: [{ text: 'Which language is this message in? Answer with exactly one code: en, hi (Hindi in Devanagari), hinglish (Hindi in Roman letters), ta, te, bn, mr, gu, kn. If unsure answer en.' }] },
    contents: [{ role: 'user', parts: [{ text: String(text).slice(0, 500) }] }], generationConfig: { temperature: 0, maxOutputTokens: 10 }
  })).trim().toLowerCase().replace(/[^a-z]/g, '');
  return LANGS[r] ? r : 'en';
}
function scheduleTicket(chatId, ms) {
  const st = botState[chatId]; if (!st) return;
  clearTimeout(st.timer); st.timer = setTimeout(() => raiseTicket(chatId).catch(e => console.log('Ticket error:', e.message)), ms);
}
async function raiseTicket(chatId) {
  const st = botState[chatId]; if (!st || st.step === 'done') return;
  st.step = 'done';
  const b = config.bot;
  const issue = st.issue || pickIssue(st.texts.join(' ')) || 'Other';
  const mt0 = meta[chatId] || { status: 'open' }; delete mt0.assignedKey; delete mt0.assignedTo; meta[chatId] = mt0;
  clearTimeout(st.timer);
  const inf = st.info || {};
  const summary = [inf.problem && 'Problem: ' + inf.problem, inf.orderId && 'Order ID: ' + inf.orderId, inf.platform && 'Platform: ' + inf.platform, inf.product && 'Product / model: ' + inf.product, inf.wants && 'Customer wants: ' + inf.wants].filter(Boolean);
  const t = createTicket(chatId, issue, [...summary, ...st.texts.filter(x => x && x.trim() && !/^\d$/.test(x.trim()))], st.media, 'Aestmo Bot'); const no = t.no;
  autoAssign(chatId);
  const m2 = meta[chatId];
  t.assignedTo = m2.assignedTo || null; tickets.list[chatId].assignedTo = t.assignedTo; saveTickets();
  const assignedOnline = m2.assignedKey && onlineStaff().some(x => x.key === m2.assignedKey && !x.away);
  let text = (assignedOnline ? b.ticketAssigned : b.ticketWaiting).replace(/\{ticket\}/g, no).replace(/\{issue\}/g, issue).replace(/\{agent\}/g, (m2.assignedTo || '').split(' ')[0].replace(/^./, c => c.toUpperCase()));
  if (!isOpenNow() && b.closedNote) text += '\n\n' + b.closedNote.replace(/\{opens\}/g, nextOpenText());
  await sendSystemTr(chatId, text, 'Aestmo Bot');
  io.emit('meta', { chatId, meta: m2 });
  console.log('Ticket', no, 'raised for', chatId, issue);
  setTimeout(() => { if (botState[chatId] && botState[chatId].step === 'done') delete botState[chatId]; }, 10 * 60 * 1000);
}
function endBot(chatId) { const st = botState[chatId]; if (st) { clearTimeout(st.timer); delete botState[chatId]; } }

// ---------- staff tools: notes, transfer, follow-ups, ticket stages, summary, history ----------
const STAGES = {
  new: { label: 'New' },
  in_progress: { label: 'In progress', msg: 'We are working on your ticket #{ticket}. We will update you soon. 🙏' },
  waiting_customer: { label: 'Waiting for customer', msg: 'To continue with ticket #{ticket}, please share the requested details (Order ID / photos). Thank you!' },
  replacement_sent: { label: 'Replacement sent', msg: 'Good news! 🎉 Your replacement for ticket #{ticket} has been dispatched.{awb} You will receive it in a few days. Thank you for your patience!' },
  refund_raised: { label: 'Refund raised', msg: 'Your refund for ticket #{ticket} has been raised.{awb} The amount will reach your original payment method as per the platform timeline. Thank you for your patience! 🙏' },
};
function addNote(chatId, by, text, kind) {
  const mt = meta[chatId] || { status: 'open' };
  if (!Array.isArray(mt.notes)) mt.notes = mt.note ? [{ by: mt.updatedBy || 'Team', at: mt.updatedAt || Date.now(), text: mt.note }] : [];
  mt.notes.push({ by, at: Date.now(), text: String(text).slice(0, 2000), kind: kind || 'note' });
  if (mt.notes.length > 200) mt.notes.splice(0, mt.notes.length - 200);
  meta[chatId] = mt; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId, meta: mt });
  return mt;
}
// follow-up reminders: check every 30 s
setInterval(() => {
  const now = Date.now();
  for (const [chatId, mt] of Object.entries(meta)) {
    const f = mt.followUp; if (!f || f.done || f.at > now) continue;
    f.done = true; f.firedAt = now; saveJson('chat-meta.json', meta);
    const name = resolveName(chatId, chatNames[chatId] || '').name;
    io.emit('followup', { chatId, key: f.key, name, note: f.note || '' });
    io.emit('meta', { chatId, meta: mt });
  }
}, 30000);

function hookEvents(client) {
  client.on('message_create', (m) => {
    const chatId = m.fromMe ? m.to : m.from;
    if (!isCustomerChatId(chatId)) return;
    const s = serializeMsg(m);
    if (m.hasMedia) setTimeout(() => getMedia(s.id).catch(() => {}), 1500);
    if (m.fromMe) {
      if (!isSystemMsg(m, s.id) && !(m.body && config.hours && m.body === (config.hours.message || '').replace(/\{opens\}/g, nextOpenText()))) { clearWaiting(chatId); endBot(chatId); }
    } else {
      if (handleRatingReply(m, chatId)) { s.waitingSince = waitMap[chatId] || null; io.emit('message', s); return; }
      if (REPLY_TYPES.includes(m.type)) statIn(chatId);
      setWaiting(chatId, (m.timestamp || Date.now() / 1000) * 1000);
      // New customer message re-opens a resolved chat (and frees it for a new owner)
      if (meta[chatId] && meta[chatId].status === 'resolved') {
        meta[chatId].status = 'open'; meta[chatId].updatedAt = Date.now();
        delete meta[chatId].assignedKey; delete meta[chatId].assignedTo;
        saveJson('chat-meta.json', meta);
        io.emit('meta', { chatId, meta: meta[chatId] });
      }
      if (!meta[chatId]) meta[chatId] = { status: 'open' };
      (async () => {
        const handled = await botHandle(m, chatId).catch(e => { console.log('Bot error:', e.message); return false; });
        if (!handled) { autoAssign(chatId); maybeAutoReply(m, chatId); }
        else if (botState[chatId] && botState[chatId].step === 'asked' && !isOpenNow()) { lastAuto[chatId] = Date.now(); saveJson('auto-replied.json', lastAuto); }
      })();
    }
    s.waitingSince = waitMap[chatId] || null;
    io.emit('message', s);
  });
  client.on('message_ack', (m, ack) => {
    io.emit('ack', { id: m.id._serialized, ack });
  });
}

function requireReady(res) {
  if (!wa || waState !== 'ready') { res.status(503).json({ error: 'WhatsApp not connected' }); return false; }
  return true;
}


// ---------- AI suggested replies (Gemini) ----------
// On the Google Cloud server it signs in with the server's own Google account (no key needed).
// Anywhere else, put a Gemini API key in data/config.json -> ai.geminiApiKey
let gceToken = null, gceProject = null;
async function gceAuth() {
  if (gceToken && gceToken.exp > Date.now() + 60000) return gceToken.value;
  const h = { 'Metadata-Flavor': 'Google' };
  const base = 'http://metadata.google.internal/computeMetadata/v1/';
  const ctl = AbortSignal.timeout(3000);
  const t = await (await fetch(base + 'instance/service-accounts/default/token', { headers: h, signal: ctl })).json();
  if (!gceProject) gceProject = await (await fetch(base + 'project/project-id', { headers: h, signal: AbortSignal.timeout(3000) })).text();
  gceToken = { value: t.access_token, exp: Date.now() + (t.expires_in || 3000) * 1000 };
  return gceToken.value;
}

let goodModel = (config.ai && config.ai.goodModel) || null;   // remember the model that worked, try it first next time
async function callGemini(body) {
  let models = (config.ai && config.ai.models) || ['gemini-2.5-flash'];
  if (goodModel) models = [goodModel, ...models.filter(m => m !== goodModel)];
  let lastErr = 'AI not available';
  for (const model of models) {
    const b = JSON.parse(JSON.stringify(body));
    if (model.startsWith('gemini-2.5-flash')) b.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (model.startsWith('gemini-3')) b.generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };   // fast answers, no long thinking
    let url, headers = { 'Content-Type': 'application/json' };
    if (config.ai.geminiApiKey) {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.ai.geminiApiKey)}`;
    } else {
      let token;
      try { token = await gceAuth(); } catch (e) { throw new Error('AI needs the Google Cloud server, or a Gemini API key in config.json'); }
      url = `https://aiplatform.googleapis.com/v1/projects/${gceProject}/locations/global/publishers/google/models/${model}:generateContent`;
      headers.Authorization = 'Bearer ' + token;
    }
    try {
      const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(b), signal: AbortSignal.timeout(45000) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        lastErr = (d.error && d.error.message) || ('HTTP ' + r.status);
        console.log('AI', model, 'failed:', lastErr.slice(0, 200));
        if (r.status === 404 || r.status === 400) continue;   // model not available -> try next
        if (r.status === 403 && /scope|permission|disabled/i.test(lastErr)) break;
        continue;
      }
      const text = (((d.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || '').join('') || '';
      if (text) { if (goodModel !== model) { goodModel = model; config.ai.goodModel = model; saveJson('config.json', config); } return text; }
      lastErr = 'Empty AI answer';
    } catch (e) { lastErr = e.message; }
  }
  throw new Error(lastErr);
}

// ---------- languages & translation ----------
const LANGS = {
  en: 'English', hi: 'हिंदी (Hindi)', hinglish: 'Hinglish', ta: 'தமிழ் (Tamil)', te: 'తెలుగు (Telugu)',
  bn: 'বাংলা (Bengali)', mr: 'मराठी (Marathi)', gu: 'ગુજરાતી (Gujarati)', kn: 'ಕನ್ನಡ (Kannada)'
};
const LANG_ORDER = ['en', 'hi', 'hinglish', 'ta', 'te', 'bn', 'mr', 'gu', 'kn'];
const LANG_FOR_AI = { en: 'English', hi: 'Hindi (Devanagari script)', hinglish: 'Hinglish (Hindi written in Roman/English letters)', ta: 'Tamil', te: 'Telugu', bn: 'Bengali', mr: 'Marathi', gu: 'Gujarati', kn: 'Kannada' };
const trCache = loadJson('translations.json', {});
function trKey(text, to) { return to + ':' + crypto.createHash('md5').update(String(text)).digest('hex'); }
async function translateText(text, to) {
  if (!text || !to) return text;
  const k = trKey(text, to); if (trCache[k]) return trCache[k];
  if (DEMO && !config.ai.geminiApiKey) return `[${to}] ${text}`;
  const out = (await callGemini({
    systemInstruction: { parts: [{ text: `Translate WhatsApp messages for Aestmo Brand Support into ${LANG_FOR_AI[to] || to}. The input may be English, Hinglish (Hindi in Roman letters) or Hindi. Fix spelling and make it sound polite and professional. Do NOT add any emojis. Keep the meaning, a warm polite tone, emojis, line breaks, *bold* markers, numbers, Order IDs, ticket numbers like #T1001 and names exactly. Return ONLY the translated message.` }] },
    contents: [{ role: 'user', parts: [{ text: String(text) }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 1200 }
  })).trim();
  if (out) { trCache[k] = out; const keys = Object.keys(trCache); if (keys.length > 5000) delete trCache[keys[0]]; saveJson('translations.json', trCache); }
  return out || text;
}
async function translateMany(texts, to) {
  const res = texts.map(t => trCache[trKey(t, to)] || null);
  const todo = texts.map((t, i) => res[i] == null && t && t.trim() ? i : -1).filter(i => i >= 0);
  if (DEMO && !config.ai.geminiApiKey) return texts.map(t => `[${to}] ${t}`);
  if (todo.length) {
    const raw = await callGemini({
      systemInstruction: { parts: [{ text: `Translate each customer WhatsApp message into ${LANG_FOR_AI[to] || to} for a support agent. Keep Order IDs, numbers and emojis. If a message is already in that language, return it unchanged. Return a JSON object {"t": [translations in the same order]}.` }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(todo.map(i => texts[i])) }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4000, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { t: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['t'] } }
    });
    let arr = []; try { arr = JSON.parse(raw).t || []; } catch {}
    todo.forEach((i, j) => { if (arr[j]) { res[i] = arr[j]; trCache[trKey(texts[i], to)] = arr[j]; } });
    saveJson('translations.json', trCache);
  }
  return res.map((r, i) => r || texts[i]);
}
function parseLang(text) {
  const t = String(text || '').trim().toLowerCase();
  const n = t.match(/^\s*([1-9])\b/); if (n) return LANG_ORDER[+n[1] - 1] || null;
  const names = { en: /english|अंग्रेजी|eng/, hi: /hindi|हिंदी|हिन्दी/, hinglish: /hinglish/, ta: /tamil|தமிழ்/, te: /telugu|తెలుగు/, bn: /bengali|bangla|বাংলা/, mr: /marathi|मराठी/, gu: /gujarati|ગુજરાતી/, kn: /kannada|ಕನ್ನಡ/ };
  for (const [k, re] of Object.entries(names)) if (re.test(t)) return k;
  return null;
}
function langMenu() {
  return (config.bot.langMenu || 'Welcome to *Aestmo Brand Support*\nPlease choose your language / अपनी भाषा चुनें:') + '\n\n' +
    LANG_ORDER.map((k, i) => `${i + 1}️⃣ ${LANGS[k]}`).join('\n') + '\n\nReply with the number.';
}
// send an automatic message in the customer's chosen language
async function sendSystemTr(chatId, text, label) {
  const lang = (meta[chatId] || {}).lang;
  let out = text;
  if (lang && lang !== 'en') { try { out = await translateText(text, lang); } catch (e) { console.log('Translate failed:', e.message); } }
  return sendSystem(chatId, out, label);
}

function msgLine(m) {
  const who = m.fromMe ? 'AESTMO' : 'CUSTOMER';
  let body = m.body || '';
  if (m.hasMedia) body = `[${m.type === 'image' ? 'photo' : m.type === 'ptt' || m.type === 'audio' ? 'voice note' : m.type}]` + (body ? ' ' + body : '');
  if (!body) body = `[${m.type}]`;
  const t = new Date(m.timestamp * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${who} (${t}): ${body}`;
}

async function suggestReplies(chatId, staffHint) {
  if (DEMO && !config.ai.geminiApiKey) {
    await new Promise(r => setTimeout(r, 900));
    return ['Sorry for the trouble! Please share your Order ID and a photo of the cover you received, and we will arrange a replacement right away.', 'Sorry about that! Please send your Order ID and a photo so we can fix it.', 'We are really sorry for the mix-up. Could you share a photo of the packet label too? We will sort this out today.'];
  }
  const chat = await wa.getChatById(chatId);
  const msgs = (await chat.fetchMessages({ limit: 30 })).filter(m => !['e2e_notification', 'notification_template', 'revoked'].includes(m.type));
  if (!msgs.length) throw new Error('No messages in this chat yet');
  const m = meta[chatId] || {};
  const rn = resolveName(chatId, chat.name); const name = rn.source === 'number' ? '' : rn.name;
  const alreadyReplied = msgs.some(x => x.fromMe && !isSystemMsg(x, x.id._serialized));
  const qr = quickReplies.map(q => `- ${q.title}: ${q.text}`).join('\n');
  const system = `You write WhatsApp replies for AESTMO BRAND SUPPORT - the official support team of the Aestmo brand itself (the company that makes the covers). We are NOT Flipkart, Amazon or Meesho customer care; customers bought our brand's products on those apps and are now talking directly to the brand. Speak as the brand team ("we at Aestmo"), warm, premium and caring, and make the customer feel the brand takes personal responsibility. A staff member will check and send your reply.
About the business and policies:
${config.ai.instructions || ''}

Our usual replies (use the same facts and tone):
${qr}

Rules:
- Reply in the customer's language: ${m.lang ? LANG_FOR_AI[m.lang] + ' (the customer chose this language)' : 'the SAME language and script the customer uses (English, Hindi, or Hinglish in Roman letters)'}.
- Short, polite, friendly, like a real WhatsApp message (1-3 sentences). Do NOT use any emojis.
- Never invent order status, tracking numbers, dates, prices or promises that are not in the chat or the policies above. If information is missing, ask the customer for it (e.g. Order ID, photo).
- Answer the customer's latest unanswered message.
- ${alreadyReplied ? 'The team has ALREADY replied in this chat: do NOT greet again and do NOT start with "Hi" or the customer\'s name - continue the conversation naturally.' : 'This is the first reply: you may greet the customer once by first name (only if it looks like a real name).'}
- Each of the 3 replies must be a complete, separate message on its own. Never combine them.
- Never say you are Flipkart, Amazon or Meesho support. If something can only be done in their app (e.g. raising a return), explain that clearly as the brand.
- Return 3 different options: [0] the best complete reply, [1] a shorter one, [2] a different approach (e.g. asking for details or apologising more).`;
  const user = `Customer: ${name || 'unknown name'}${phoneOf(chatId) ? ' (+' + phoneOf(chatId) + ')' : ''}
Issue type set by staff: ${m.label || 'not set'}
Internal staff note: ${m.note || 'none'}
${staffHint ? 'What the staff member wants to say: ' + staffHint + '\n' : ''}
Chat (oldest first):
${msgs.map(msgLine).join('\n')}

Write the suggested replies now.`;
  const text = await callGemini({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.6, maxOutputTokens: 1500,
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { replies: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['replies'] }
    }
  });
  let replies = [];
  try { replies = JSON.parse(text).replies || []; }
  catch {
    // model ignored the JSON format: split into separate options
    const m = text.match(/"replies"\s*:\s*\[([\s\S]*)/);
    if (m) replies = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => { try { return JSON.parse('"' + x[1] + '"'); } catch { return x[1]; } });
    if (!replies.length) replies = text.split(/\n\s*\n|\n(?=\s*(?:\d[.)]|option\s*\d|[-•*])\s)/i).map(x => x.replace(/^\s*(?:\d[.)]|option\s*\d\s*[:.-]?|[-•*])\s*/i, '').trim()).filter(x => x.length > 3);
  }
  if (replies.length === 1 && /\n\s*\n/.test(replies[0])) replies = replies[0].split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
  return replies.map(r => cleanAi(r)).filter(x => x.length > 3).slice(0, 3);
}

// ---------- HTTP ----------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// slow down password guessing: max 8 wrong tries per 10 minutes per IP
const fails = new Map();
function tooManyFails(ip) {
  const f = fails.get(ip); if (!f) return false;
  if (Date.now() - f.first > 10 * 60 * 1000) { fails.delete(ip); return false; }
  return f.n >= 8;
}
function addFail(ip) { const f = fails.get(ip) || { n: 0, first: Date.now() }; f.n++; fails.set(ip, f); }
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', (req, res) => {
  const { name, password } = req.body || {};
  if (tooManyFails(req.ip)) return res.status(429).json({ error: 'Too many wrong passwords. Try again in 10 minutes.' });
  const login = String(name || '').trim();
  if (!login) return res.status(400).json({ error: 'Enter your user ID' });
  let sess = null;
  const u = users.find(x => x.username.toLowerCase() === login.toLowerCase());
  if (u && u.active !== false && checkPw(u, password)) {
    sess = { name: u.name, admin: u.role === 'admin', userId: u.id };
    u.lastLogin = Date.now(); saveUsers();
  } else if (u && u.active === false && checkPw(u, password)) {
    return res.status(403).json({ error: 'This account is switched off. Ask the admin.' });
  } else if (password === config.adminPassword) {
    sess = { name: login.slice(0, 40), admin: true, owner: true };          // owner master password always works
  } else if (!users.length && password === config.appPassword) {
    sess = { name: login.slice(0, 40), admin: false };                     // shared password only until accounts exist
  }
  if (!sess) { addFail(req.ip); return res.status(401).json({ error: users.length ? 'Wrong user ID or password' : 'Wrong password' }); }
  const token = newToken();
  sessions.set(token, sess); persistSessions();
  res.json({ token, name: sess.name, admin: sess.admin });
});

// auth for everything below
app.use('/api', (req, res, next) => {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: 'Login required' });
  req.staff = s; next();
});

app.post('/api/logout-staff', (req, res) => {
  const t = (req.headers.authorization || '').slice(7);
  sessions.delete(t); persistSessions(); res.json({ ok: true });
});

app.get('/health', (req, res) => res.json({ ok: true, whatsapp: waState }));
app.get('/api/status', (req, res) => res.json({ myKey: staffKey(req.staff), inbox: config.inbox, hasAccounts: users.length > 0, version: APP_VERSION, state: waState, qr: waQr, me: waMe, demo: DEMO, staff: req.staff, labels: config.labels }));

app.get('/api/chats', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    await refreshContacts(req.query.refresh === '1');
    const chats = await wa.getChats();
    await resolveLids(chats.map(c => c.id._serialized).filter(isCustomerChatId));
    const list = [];
    for (const c of chats) {
      if (!isCustomerChatId(c.id._serialized)) continue;
      if (c.archived && req.query.archived !== '1') continue;
      list.push(await serializeChat(c));
    }
    list.sort((a, b) => b.timestamp - a.timestamp);
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/chats/:id/messages', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    const chat = await wa.getChatById(req.params.id);
    const limit = Math.min(parseInt(req.query.limit) || 60, 500);
    const msgs = await chat.fetchMessages({ limit });
    res.json(msgs.filter(m => m.type !== 'e2e_notification' && m.type !== 'notification_template').map(serializeMsg));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/chats/:id/seen', async (req, res) => {
  if (!requireReady(res)) return;
  try { const chat = await wa.getChatById(req.params.id); await chat.sendSeen(); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/chats/:id/send', async (req, res) => {
  if (!requireReady(res)) return;
  let { text, media, sign, translateTo } = req.body || {};
  try {
    let sent;
    if (translateTo && LANGS[translateTo] && text && text.trim()) {
      const hadEmoji = /\p{Extended_Pictographic}/u.test(text);
      try { text = await translateText(text.trim(), translateTo); } catch (e) { return res.status(500).json({ error: 'Translation failed, message not sent: ' + e.message }); }
      if (!hadEmoji) text = noEmoji(text);
    }
    const sg = config.signature || {};
    // staff-name signature removed at the owner's request (Dec 2026)
    if (media && media.data) {
      const { MessageMedia } = DEMO ? require('./demo') : require('whatsapp-web.js');
      const mm = new MessageMedia(media.mimetype, media.data, media.filename);
      sent = await wa.sendMessage(req.params.id, mm, { caption: text || undefined });
    } else {
      if (!text || !text.trim()) return res.status(400).json({ error: 'Empty message' });
      sent = await wa.sendMessage(req.params.id, text);
    }
    const id = sent.id._serialized;
    replyLog[id] = req.staff.name; saveJson('reply-log.json', replyLog);
    io.emit('sentBy', { id, name: req.staff.name });
    // auto-move open -> pending (waiting for customer)
    const m = meta[req.params.id] || { status: 'open' };
    if (m.status === 'open') { m.status = 'pending'; }
    if (!m.assignedKey) { m.assignedKey = staffKey(req.staff); m.assignedTo = req.staff.name; m.assignedBy = req.staff.name; m.assignedAt = Date.now(); }
    statReply(req.staff.name, waitMap[req.params.id] ? Date.now() - waitMap[req.params.id] : null);
    endBot(req.params.id);
    clearWaiting(req.params.id);
    m.lastReplyBy = req.staff.name; m.updatedAt = Date.now();
    meta[req.params.id] = m; saveJson('chat-meta.json', meta);
    io.emit('meta', { chatId: req.params.id, meta: m });
    res.json(serializeMsg(sent));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---------- media (photos, documents, voice notes) ----------
// Saved to disk once downloaded, retried while WhatsApp is still fetching, one-at-a-time so Chrome isn't overloaded.
const MEDIA_DIR = path.join(DATA_DIR, 'media');
if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
const mediaKey = id => require('crypto').createHash('sha1').update(String(id)).digest('hex');
function mediaFromDisk(id) {
  const k = mediaKey(id);
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(MEDIA_DIR, k + '.json'), 'utf8'));
    return { ...meta, buf: fs.readFileSync(path.join(MEDIA_DIR, k + '.bin')) };
  } catch { return null; }
}
function mediaToDisk(id, media) {
  const k = mediaKey(id);
  try {
    fs.writeFileSync(path.join(MEDIA_DIR, k + '.bin'), Buffer.from(media.data, 'base64'));
    fs.writeFileSync(path.join(MEDIA_DIR, k + '.json'), JSON.stringify({ mimetype: media.mimetype, filename: media.filename || null, at: Date.now() }));
  } catch (e) { console.log('Media save failed:', e.message); }
}
// keep the media folder under ~60 days
setInterval(() => {
  try {
    const cut = Date.now() - 60 * 86400000;
    for (const f of fs.readdirSync(MEDIA_DIR)) { const p = path.join(MEDIA_DIR, f); if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p); }
  } catch {}
}, 6 * 3600000);

// slower but sturdier download inside WhatsApp Web: waits while the file is still FETCHING
async function pageDownload(msgId) {
  if (!wa || !wa.pupPage) return null;
  const r = await wa.pupPage.evaluate(async (msgId) => {
    const { Msg } = window.require('WAWebCollections');
    const msg = Msg.get(msgId) || (await Msg.getMessagesById([msgId]))?.messages?.[0];
    if (!msg || !msg.mediaData) return null;
    for (let i = 0; i < 3; i++) {
      try { await msg.downloadMedia({ downloadEvenIfExpensive: true, rmrReason: 1, isUserInitiated: true }); } catch (e) {}
      for (let w = 0; w < 30 && msg.mediaData.mediaStage === 'FETCHING'; w++) await new Promise(r => setTimeout(r, 500));
      if (msg.mediaData.mediaStage === 'RESOLVED') break;
    }
    let blob = window.require('WAWebMediaInMemoryBlobCache').InMemoryMediaBlobCache.get(msg.mediaObject?.filehash);
    if (!blob && msg.mediaObject?.mediaBlob) blob = msg.mediaObject.mediaBlob.forceToBlob();
    if (!blob) return { stage: msg.mediaData.mediaStage };
    const data = await window.WWebJS.arrayBufferToBase64Async(await blob.arrayBuffer());
    return { data, mimetype: msg.mimetype, filename: msg.filename };
  }, msgId);
  return r && r.data ? r : null;
}

let mediaBusy = 0; const mediaWaiters = []; const mediaInflight = new Map();
async function mediaSlot(fn) {
  if (mediaBusy >= 2) await new Promise(r => mediaWaiters.push(r));
  mediaBusy++;
  try { return await fn(); } finally { mediaBusy--; const n = mediaWaiters.shift(); if (n) n(); }
}
async function getMedia(msgId) {
  const disk = mediaFromDisk(msgId);
  if (disk) return disk;
  if (mediaInflight.has(msgId)) return mediaInflight.get(msgId);
  const job = mediaSlot(async () => {
    let media = null, lastErr = null;
    for (let attempt = 0; attempt < 3 && !media; attempt++) {
      try {
        let m = msgCache.get(msgId);
        if ((!m || attempt > 0) && wa.getMessageById) m = (await wa.getMessageById(msgId)) || m;
        if (!m || !m.hasMedia) return null;
        media = await m.downloadMedia().catch(e => { lastErr = e; return null; });
        if (!media && wa.pupPage) media = await pageDownload(msgId).catch(e => { lastErr = e; return null; });
      } catch (e) { lastErr = e; }
      if (!media) await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
    if (!media) { console.log('Media not available:', msgId, lastErr ? lastErr.message : 'still downloading / expired'); return null; }
    mediaToDisk(msgId, media);
    return { mimetype: media.mimetype, filename: media.filename || null, buf: Buffer.from(media.data, 'base64') };
  });
  mediaInflight.set(msgId, job);
  try { return await job; } finally { mediaInflight.delete(msgId); }
}

app.get('/api/media/:msgId', async (req, res) => {
  const disk = mediaFromDisk(req.params.msgId);
  if (!disk && !requireReady(res)) return;
  try {
    const media = disk || await getMedia(req.params.msgId);
    if (!media) return res.status(404).json({ error: 'This file is not available yet. Try again in a moment, or open it on the phone.' });
    res.setHeader('Content-Type', media.mimetype || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=604800');
    const fn = media.filename || '';
    const asDownload = req.query.dl === '1';
    res.setHeader('Content-Disposition', `${asDownload ? 'attachment' : 'inline'}${fn ? `; filename*=UTF-8''${encodeURIComponent(fn)}` : ''}`);
    res.end(media.buf);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/avatar/:id', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    const url = wa.getProfilePicUrl ? await wa.getProfilePicUrl(req.params.id) : null;
    res.json({ url: url || null });
  } catch { res.json({ url: null }); }
});

app.post('/api/chats/:id/meta', (req, res) => {
  const cur = meta[req.params.id] || { status: 'open' };
  const { status, label, note, assignedTo, customName, assignKey, lang } = req.body || {};
  if (lang !== undefined) { if (lang && LANGS[lang]) cur.lang = lang; else delete cur.lang; }
  const wasResolved = cur.status === 'resolved';
  if (assignKey !== undefined) {
    if (!assignKey) { delete cur.assignedKey; delete cur.assignedTo; }
    else {
      const u = users.find(x => x.id === assignKey);
      const on = onlineStaff().find(x => x.key === assignKey);
      cur.assignedKey = assignKey; cur.assignedTo = u ? u.name : on ? on.name : String(assignKey).replace(/^name:/, '');
      cur.assignedBy = req.staff.name; cur.assignedAt = Date.now();
      io.emit('assigned', { chatId: req.params.id, key: cur.assignedKey, name: cur.assignedTo, by: req.staff.name });
    }
  }
  if (customName !== undefined) cur.customName = String(customName).trim().slice(0, 60);
  if (status !== undefined) cur.status = status;
  if (label !== undefined) cur.label = label;
  if (note !== undefined) cur.note = String(note).slice(0, 2000);
  if (assignedTo !== undefined) cur.assignedTo = assignedTo;
  cur.updatedBy = req.staff.name; cur.updatedAt = Date.now();
  meta[req.params.id] = cur; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId: req.params.id, meta: cur });
  if (status === 'resolved' && !wasResolved) {
    clearWaiting(req.params.id);
    closeTicket(req.params.id, req.staff.name);
    statResolved(cur.assignedTo || req.staff.name, cur.label);
    if (req.body.askRating !== false) askRating(req.params.id, cur.assignedTo || req.staff.name);
  }
  res.json(cur);
});


app.post('/api/chats/:id/suggest', async (req, res) => {
  if (!requireReady(res)) return;
  if (!config.ai || config.ai.enabled === false) return res.status(400).json({ error: 'AI replies are turned off' });
  try { res.json({ replies: await suggestReplies(req.params.id, (req.body && req.body.hint) || '') }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/ai-settings', (req, res) => res.json({ enabled: config.ai.enabled !== false, instructions: config.ai.instructions || '' }));
app.post('/api/ai-settings', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin can change AI settings' });
  const { enabled, instructions } = req.body || {};
  if (enabled !== undefined) config.ai.enabled = !!enabled;
  if (instructions !== undefined) config.ai.instructions = String(instructions).slice(0, 6000);
  saveJson('config.json', config);
  res.json({ ok: true });
});


// Staff accounts (admin only)
app.get('/api/users', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  res.json(users.map(publicUser));
});
app.post('/api/users', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const { name, username, password, role, publicName } = req.body || {};
  const nm = String(name || '').trim().slice(0, 40), un = String(username || '').trim().toLowerCase().slice(0, 30);
  if (!nm || !un) return res.status(400).json({ error: 'Enter name and user ID' });
  if (!/^[a-z0-9._-]{3,30}$/.test(un)) return res.status(400).json({ error: 'User ID: 3-30 letters/numbers, no spaces' });
  if (users.some(x => x.username === un)) return res.status(400).json({ error: 'This user ID is already taken' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const salt = crypto.randomBytes(16).toString('hex');
  const u = { id: crypto.randomBytes(8).toString('hex'), name: nm, username: un, salt, hash: hashPw(password, salt), role: role === 'admin' ? 'admin' : 'staff', publicName: String(publicName || '').trim().slice(0, 30), active: true, createdAt: Date.now(), createdBy: req.staff.name };
  const first = !users.length;
  users.push(u); saveUsers();
  if (first) endSessions(v => !v.userId && !v.admin);   // shared-password logins end once real accounts exist
  res.json(publicUser(u));
});
app.post('/api/users/:id', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const u = users.find(x => x.id === req.params.id); if (!u) return res.status(404).json({ error: 'Not found' });
  const { name, role, active, password, publicName } = req.body || {};
  if (name !== undefined && String(name).trim()) u.name = String(name).trim().slice(0, 40);
  if (publicName !== undefined) u.publicName = String(publicName).trim().slice(0, 30);
  if (role !== undefined) {
    if (role !== 'admin' && u.role === 'admin' && req.staff.userId === u.id) return res.status(400).json({ error: "You can't remove your own admin role" });
    u.role = role === 'admin' ? 'admin' : 'staff';
  }
  if (active !== undefined) {
    if (!active && req.staff.userId === u.id) return res.status(400).json({ error: "You can't switch off your own account" });
    u.active = !!active; if (!u.active) endSessions(v => v.userId === u.id);
  }
  if (password !== undefined) {
    if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(password, u.salt);
    endSessions(v => v.userId === u.id && v !== req.staff);
  }
  saveUsers(); res.json(publicUser(u));
});
app.delete('/api/users/:id', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  if (req.staff.userId === req.params.id) return res.status(400).json({ error: "You can't delete your own account" });
  const i = users.findIndex(x => x.id === req.params.id); if (i < 0) return res.status(404).json({ error: 'Not found' });
  users.splice(i, 1); saveUsers(); endSessions(v => v.userId === req.params.id);
  res.json({ ok: true });
});
// Anyone with an account can change their own password
app.post('/api/my-password', (req, res) => {
  const u = users.find(x => x.id === req.staff.userId);
  if (!u) return res.status(400).json({ error: 'You signed in with the shared/owner password, so there is no personal password to change' });
  const { oldPassword, newPassword } = req.body || {};
  if (!checkPw(u, oldPassword)) return res.status(400).json({ error: 'Current password is wrong' });
  if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
  u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(newPassword, u.salt); saveUsers();
  res.json({ ok: true });
});


// executive name used in the first message ("I'm Deepak, your customer executive...")
app.post('/api/my-public-name', (req, res) => {
  const v = String((req.body && req.body.name) || '').trim().slice(0, 30);
  const u = users.find(x => x.id === req.staff.userId);
  if (!u) return res.status(400).json({ error: 'You signed in with the owner password - set the name in your account, or ask the admin to create an account for you' });
  u.publicName = v; saveUsers(); res.json({ name: publicNameOf(req.staff) });
});
app.get('/api/signature', (req, res) => res.json({ ...(config.signature || {}), myName: publicNameOf(req.staff) }));
app.post('/api/signature', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const { enabled, style, team } = req.body || {};
  if (enabled !== undefined) config.signature.enabled = !!enabled;
  if (style !== undefined) config.signature.style = style === 'top' ? 'top' : 'bottom';
  if (team !== undefined && String(team).trim()) config.signature.team = String(team).trim().slice(0, 40);
  saveJson('config.json', config); io.emit('signature', config.signature);
  res.json(config.signature);
});


// team list for the "assign to" menu + who's online
app.get('/api/team', (req, res) => {
  const on = onlineStaff();
  const list = users.filter(u => u.active !== false).map(u => ({ key: u.id, name: u.name, role: u.role, online: on.some(o => o.key === u.id), away: away.has(u.id), open: openLoad(u.id) }));
  for (const o of on) if (!o.userId) list.push({ key: o.key, name: o.name, role: o.admin ? 'admin' : 'staff', online: true, away: o.away, open: openLoad(o.key) });
  res.json({ me: staffKey(req.staff), list });
});
app.post('/api/my-status', (req, res) => {
  const k = staffKey(req.staff);
  if (req.body && req.body.away) away.add(k); else away.delete(k);
  saveJson('away.json', [...away]); io.emit('team', {});
  res.json({ away: away.has(k) });
});
app.get('/api/inbox-settings', (req, res) => res.json({ inbox: config.inbox, hours: config.hours, openNow: isOpenNow(), nextOpen: nextOpenText() }));
app.post('/api/inbox-settings', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const { inbox, hours } = req.body || {};
  if (inbox) {
    if (inbox.autoAssign !== undefined) config.inbox.autoAssign = !!inbox.autoAssign;
    if (inbox.warnMin) config.inbox.warnMin = Math.max(1, Math.min(600, +inbox.warnMin || 15));
    if (inbox.lateMin) config.inbox.lateMin = Math.max(2, Math.min(1440, +inbox.lateMin || 30));
  }
  if (hours) {
    const h = config.hours;
    if (hours.enabled !== undefined) h.enabled = !!hours.enabled;
    if (Array.isArray(hours.days)) h.days = hours.days.map(Number).filter(d => d >= 0 && d <= 6);
    if (/^\d{1,2}:\d{2}$/.test(hours.start || '')) h.start = hours.start;
    if (/^\d{1,2}:\d{2}$/.test(hours.end || '')) h.end = hours.end;
    if (hours.message !== undefined && String(hours.message).trim()) h.message = String(hours.message).slice(0, 1000);
    if (hours.cooldownHours) h.cooldownHours = Math.max(1, Math.min(72, +hours.cooldownHours || 12));
  }
  saveJson('config.json', config); io.emit('inboxSettings', { inbox: config.inbox });
  res.json({ inbox: config.inbox, hours: config.hours, openNow: isOpenNow(), nextOpen: nextOpenText() });
});


// dashboard numbers (admin)
app.get('/api/dashboard', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const n = Math.max(1, Math.min(90, +req.query.days || 7));
  const out = { days: [], totals: { chats: 0, msgsIn: 0, replies: 0, firstReplies: 0, replyMs: 0, resolved: 0, autoReplies: 0 }, staff: {}, labels: {}, ratings: { sum: 0, count: 0, dist: [0, 0, 0, 0, 0, 0] } };
  const allChats = {};
  for (let i = n - 1; i >= 0; i--) {
    const k = dayKey(Date.now() - i * 86400000); const d = stats.days[k];
    const row = { day: k, chats: d ? Object.keys(d.chats).length : 0, msgsIn: d ? d.msgsIn : 0, replies: d ? d.replies : 0, resolved: d ? d.resolved : 0, avgReplyMin: d && d.firstReplies ? Math.round(d.replyMs / d.firstReplies / 60000) : null };
    out.days.push(row);
    if (!d) continue;
    Object.assign(allChats, d.chats);
    for (const f of ['msgsIn', 'replies', 'firstReplies', 'replyMs', 'resolved', 'autoReplies', 'tickets']) out.totals[f] = (out.totals[f] || 0) + (d[f] || 0);
    for (const [l, c] of Object.entries(d.labels)) out.labels[l] = (out.labels[l] || 0) + c;
    out.ratings.sum += d.ratings.sum; out.ratings.count += d.ratings.count; d.ratings.dist.forEach((v, j) => out.ratings.dist[j] += v);
    for (const [name, s] of Object.entries(d.staff)) {
      const t = out.staff[name] || (out.staff[name] = { replies: 0, firstReplies: 0, replyMs: 0, resolved: 0, rSum: 0, rCount: 0 });
      for (const f of Object.keys(t)) t[f] += s[f] || 0;
    }
  }
  out.totals.chats = Object.keys(allChats).length;
  out.waitingNow = Object.keys(waitMap).length;
  out.openNow = Object.values(meta).filter(x => x.status !== 'resolved').length;
  res.json(out);
});
app.get('/api/rating-settings', (req, res) => res.json(config.rating));
app.post('/api/rating-settings', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const b = req.body || {};
  if (b.enabled !== undefined) config.rating.enabled = !!b.enabled;
  for (const f of ['message', 'thanksGood', 'thanksBad']) if (b[f] !== undefined && String(b[f]).trim()) config.rating[f] = String(b[f]).slice(0, 600);
  saveJson('config.json', config); res.json(config.rating);
});


app.get('/api/bot-settings', (req, res) => res.json({ ...config.bot, returnNote: returnNote() }));
app.post('/api/bot-settings', (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin' });
  const b = req.body || {};
  if (['off', 'offline', 'always'].includes(b.mode)) config.bot.mode = b.mode;
  if (b.askLanguage !== undefined) config.bot.askLanguage = !!b.askLanguage;
  if (b.aiChat !== undefined) config.bot.aiChat = !!b.aiChat;
  if (b.langMenu !== undefined && String(b.langMenu).trim()) config.bot.langMenu = String(b.langMenu).slice(0, 500);
  for (const f of ['returnNote', 'welcome', 'ticketAssigned', 'ticketWaiting', 'closedNote']) if (b[f] !== undefined) config.bot[f] = String(b[f]).slice(0, 1500);
  if (Array.isArray(b.options)) config.bot.options = b.options.map(x => String(x).trim()).filter(Boolean).slice(0, 9);
  saveJson('config.json', config); res.json(config.bot);
});


app.get('/api/langs', (req, res) => res.json(LANG_ORDER.map(k => ({ code: k, name: LANGS[k] }))));
app.post('/api/translate', async (req, res) => {
  const { texts, to } = req.body || {};
  if (!Array.isArray(texts) || !texts.length) return res.json({ t: [] });
  try { res.json({ t: await translateMany(texts.slice(0, 40).map(x => String(x || '').slice(0, 2000)), LANGS[to] ? to : 'en') }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});


// ---------- tickets ----------
function ticketView(t) {
  const rn = resolveName(t.chatId, chatNames[t.chatId] || ''); const mt = meta[t.chatId] || {};
  return { ...t, customer: rn.source === 'number' ? (phoneOf(t.chatId) ? fmtNumber(phoneOf(t.chatId)) : 'WhatsApp customer') : rn.name, number: phoneOf(t.chatId) ? fmtNumber(phoneOf(t.chatId)) : '',
    stageLabel: t.stage && STAGES[t.stage] ? STAGES[t.stage].label : 'New',
    assignedTo: mt.assignedTo || t.assignedTo || null, assignedKey: mt.assignedKey || null, chatStatus: mt.status || 'open', rating: t.status === 'resolved' ? mt.rating || null : null, waitingSince: waitMap[t.chatId] || null };
}
app.get('/api/tickets', (req, res) => {
  const st = req.query.status || 'open';
  let list = tickets.items.filter(t => st === 'all' || t.status === st);
  list = list.sort((a, b) => b.at - a.at).slice(0, 500).map(ticketView);
  res.json({ list, counts: { open: tickets.items.filter(t => t.status === 'open').length, resolved: tickets.items.filter(t => t.status === 'resolved').length, all: tickets.items.length } });
});
app.get('/api/tickets/:no', (req, res) => { const t = ticketByNo(req.params.no); if (!t) return res.status(404).json({ error: 'Ticket not found' }); res.json(ticketView(t)); });
app.post('/api/tickets/:no/resolve', (req, res) => {
  const t = ticketByNo(req.params.no); if (!t) return res.status(404).json({ error: 'Ticket not found' });
  const mt = meta[t.chatId] || {}; const was = mt.status === 'resolved';
  mt.status = 'resolved'; mt.updatedBy = req.staff.name; mt.updatedAt = Date.now(); meta[t.chatId] = mt; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId: t.chatId, meta: mt });
  if (tickets.list[t.chatId] && tickets.list[t.chatId].no === t.no) closeTicket(t.chatId, req.staff.name);
  else { t.status = 'resolved'; t.resolvedAt = Date.now(); t.resolvedBy = req.staff.name; saveTickets(); }
  if (!was) { clearWaiting(t.chatId); statResolved(mt.assignedTo || req.staff.name, mt.label); if (req.body && req.body.askRating !== false) askRating(t.chatId, mt.assignedTo || req.staff.name); }
  res.json(ticketView(t));
});
app.post('/api/tickets/:no/reopen', (req, res) => {
  const t = ticketByNo(req.params.no); if (!t) return res.status(404).json({ error: 'Ticket not found' });
  t.status = 'open'; delete t.resolvedAt; tickets.list[t.chatId] = { no: t.no, issue: t.issue, at: t.at, assignedTo: t.assignedTo, status: 'open' };
  const mt = meta[t.chatId] || {}; mt.status = 'open'; mt.ticket = t.no; meta[t.chatId] = mt; saveJson('chat-meta.json', meta);
  saveTickets(); io.emit('meta', { chatId: t.chatId, meta: mt }); io.emit('ticket', { chatId: t.chatId, no: t.no, status: 'open' });
  res.json(ticketView(t));
});
// staff can raise a ticket from any chat
app.post('/api/chats/:id/ticket', async (req, res) => {
  if (!requireReady(res)) return;
  const cur = tickets.list[req.params.id];
  if (cur && cur.status === 'open') return res.status(400).json({ error: 'This chat already has open ticket #' + cur.no });
  try {
    const chat = await wa.getChatById(req.params.id);
    const msgs = (await chat.fetchMessages({ limit: 20 })).filter(m => !m.fromMe);
    const t = createTicket(req.params.id, (req.body && req.body.issue) || (meta[req.params.id] || {}).label || 'Other', msgs.map(m => m.body).filter(Boolean).slice(-10), msgs.filter(m => m.hasMedia).map(m => m.id._serialized).slice(-8), req.staff.name);
    const mt = meta[req.params.id]; if (!mt.assignedKey) { mt.assignedKey = staffKey(req.staff); mt.assignedTo = req.staff.name; saveJson('chat-meta.json', meta); }
    io.emit('meta', { chatId: req.params.id, meta: mt });
    res.json(ticketView(t));
  } catch (e) { res.status(500).json({ error: e.message }); }
});


// team notes (history)
app.post('/api/chats/:id/notes', (req, res) => {
  const t = String((req.body && req.body.text) || '').trim(); if (!t) return res.status(400).json({ error: 'Empty note' });
  res.json(addNote(req.params.id, req.staff.name, t));
});
// transfer to a colleague with a handover note
app.post('/api/chats/:id/transfer', (req, res) => {
  const { key, note } = req.body || {}; if (!key) return res.status(400).json({ error: 'Pick a team member' });
  const u = users.find(x => x.id === key); const on = onlineStaff().find(x => x.key === key);
  const name = u ? u.name : on ? on.name : String(key).replace(/^name:/, '');
  const mt = meta[req.params.id] || { status: 'open' };
  mt.assignedKey = key; mt.assignedTo = name; mt.assignedBy = req.staff.name; mt.assignedAt = Date.now(); meta[req.params.id] = mt;
  addNote(req.params.id, req.staff.name, `Transferred to ${name}${note ? ': ' + note : ''}`, 'transfer');
  if (tickets.list[req.params.id]) { tickets.list[req.params.id].assignedTo = name; const t = ticketByNo(tickets.list[req.params.id].no); if (t) t.assignedTo = name; saveTickets(); }
  io.emit('assigned', { chatId: req.params.id, key, name, by: req.staff.name, note: note || '', transfer: true });
  res.json(meta[req.params.id]);
});
// follow-up reminder
app.post('/api/chats/:id/followup', (req, res) => {
  const { at, note } = req.body || {};
  const mt = meta[req.params.id] || { status: 'open' };
  if (!at) { delete mt.followUp; }
  else mt.followUp = { at: +at, note: String(note || '').slice(0, 300), by: req.staff.name, key: staffKey(req.staff), done: false };
  meta[req.params.id] = mt; saveJson('chat-meta.json', meta); io.emit('meta', { chatId: req.params.id, meta: mt });
  res.json(mt);
});
// ticket progress stage (optionally tells the customer, in their language)
app.post('/api/tickets/:no/stage', async (req, res) => {
  const t = ticketByNo(req.params.no); if (!t) return res.status(404).json({ error: 'Ticket not found' });
  const { stage, awb, notify } = req.body || {}; if (!STAGES[stage]) return res.status(400).json({ error: 'Unknown stage' });
  t.stage = stage; t.stageAt = Date.now(); t.stageBy = req.staff.name; if (awb) t.awb = String(awb).slice(0, 60);
  saveTickets();
  addNote(t.chatId, req.staff.name, `Ticket #${t.no}: ${STAGES[stage].label}${awb ? ' (AWB / ref: ' + awb + ')' : ''}`, 'stage');
  let sent = false;
  if (notify !== false && STAGES[stage].msg && wa && waState === 'ready') {
    try {
      const text = STAGES[stage].msg.replace(/\{ticket\}/g, t.no).replace(/\{awb\}/g, awb ? ` Tracking / reference: *${awb}*.` : '');
      await sendSystemTr(t.chatId, text, 'Ticket update'); sent = true;
      const mt = meta[t.chatId] || {}; if (stage === 'waiting_customer' || stage === 'replacement_sent' || stage === 'refund_raised') { mt.status = 'pending'; meta[t.chatId] = mt; saveJson('chat-meta.json', meta); io.emit('meta', { chatId: t.chatId, meta: mt }); }
    } catch (e) { console.log('Stage message failed:', e.message); }
  }
  io.emit('ticket', { chatId: t.chatId, no: t.no, stage });
  res.json({ ...ticketView(t), sent });
});
// AI summary of a chat
app.post('/api/chats/:id/summary', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    let text;
    if (DEMO && !config.ai.geminiApiKey) text = '• Customer received a cracked cover (Order OD432109876543210999) and wants a replacement.\n• Photo shared. Next step: arrange replacement and share AWB.';
    else {
      const chat = await wa.getChatById(req.params.id);
      const msgs = (await chat.fetchMessages({ limit: 40 })).filter(m => !['e2e_notification', 'notification_template', 'revoked'].includes(m.type));
      text = (await callGemini({
        systemInstruction: { parts: [{ text: 'Summarise this customer support WhatsApp chat for a support agent of Aestmo (phone covers brand) in English. Max 3 short bullet points starting with "• ": what the customer wants, key facts (Order ID, product/model, what was promised), and the next step. No intro text.' }] },
        contents: [{ role: 'user', parts: [{ text: msgs.map(msgLine).join('\n') }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 400 }
      })).trim();
    }
    const mt = meta[req.params.id] || { status: 'open' }; mt.summary = { text, at: Date.now() }; meta[req.params.id] = mt; saveJson('chat-meta.json', meta);
    res.json(mt.summary);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// customer history: all their tickets
app.get('/api/chats/:id/history', (req, res) => {
  res.json(tickets.items.filter(t => t.chatId === req.params.id).sort((a, b) => b.at - a.at).slice(0, 30).map(t => ({ no: t.no, issue: t.issue, at: t.at, status: t.status, stage: t.stage || null, rating: t.status === 'resolved' ? (meta[t.chatId] || {}).rating || null : null })));
});
// my day
app.get('/api/my-stats', (req, res) => {
  const d = stats.days[dayKey()] || { staff: {} }; const s = (d.staff || {})[req.staff.name] || {};
  const key = staffKey(req.staff);
  const mine = Object.entries(meta).filter(([, m]) => m.assignedKey === key && m.status !== 'resolved').map(([id]) => id);
  res.json({ replies: s.replies || 0, avgReplyMin: s.firstReplies ? Math.round(s.replyMs / s.firstReplies / 60000) : null, resolved: s.resolved || 0, rating: s.rCount ? +(s.rSum / s.rCount).toFixed(1) : null,
    openChats: mine.length, waiting: mine.filter(id => waitMap[id]).length, openTickets: tickets.items.filter(t => t.status === 'open' && (meta[t.chatId] || {}).assignedKey === key).length,
    followUps: Object.values(meta).filter(m => m.followUp && !m.followUp.done && m.followUp.key === key).length });
});
app.get('/api/stages', (req, res) => res.json(Object.entries(STAGES).map(([k, v]) => ({ key: k, label: v.label, notifies: !!v.msg }))));

app.get('/api/quick-replies', (req, res) => res.json(quickReplies));
app.post('/api/quick-replies', (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Bad data' });
  quickReplies = req.body.filter(q => q && q.title && q.text).map(q => ({ title: String(q.title).slice(0, 40), text: String(q.text).slice(0, 2000) }));
  saveJson('quick-replies.json', quickReplies);
  io.emit('quickReplies', quickReplies);
  res.json(quickReplies);
});

let updating = false;
// Admin: download the newest version from GitHub and restart (WhatsApp stays logged in)
app.post('/api/admin/update', async (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin can update' });
  if (process.platform === 'win32') return res.status(400).json({ error: 'Update from GitHub works on the cloud server only' });
  const { execSync } = require('child_process');
  if (updating) return res.status(409).json({ error: 'An update is already running - please wait a minute' });
  updating = true;
  try {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'as-upd-'));
    execSync(`curl -fsSL https://codeload.github.com/AESTMO/AESTMO-NEXUS/tar.gz/refs/heads/main | tar xz -C "${tmp}" --strip-components=3 --wildcards '*/support/server'`, { timeout: 120000 });
    if (!fs.existsSync(path.join(tmp, 'server.js'))) throw new Error('Download incomplete');
    const same = ['server.js', 'demo.js', 'package.json', 'public/index.html'].every(f => { try { return fs.readFileSync(path.join(tmp, f), 'utf8') === fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch { return false; } });
    if (same) { execSync(`rm -rf "${tmp}"`); updating = false; return res.json({ ok: true, already: true }); }
    const oldPkg = fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8');
    execSync(`cp -r "${tmp}"/. "${__dirname}"/ && rm -rf "${tmp}"`);
    if (fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8') !== oldPkg) execSync('npm install --omit=dev --no-audit --no-fund', { cwd: __dirname, env: { ...process.env, PUPPETEER_SKIP_DOWNLOAD: '1' }, timeout: 300000 });
    res.json({ ok: true });
    console.log('Updated by', req.staff.name, '- restarting');
    io.emit('serverRestart', {});
    setTimeout(async () => { try { if (wa && wa.pupBrowser) await wa.pupBrowser.close(); } catch {} process.exit(0); }, 1500);
  } catch (e) { updating = false; res.status(500).json({ error: 'Update failed: ' + e.message }); }
});

app.post('/api/wa-logout', async (req, res) => {
  if (!req.staff.admin) return res.status(403).json({ error: 'Only admin can log out WhatsApp' });
  const old = wa;
  try { if (old) await old.logout(); } catch {}
  waState = 'disconnected'; waMe = null; emitStatus();
  if (!DEMO) restartWhatsApp(old);
  res.json({ ok: true });
});

const server = http.createServer(app);
io = new Server(server);
io.use((socket, next) => {
  const t = socket.handshake.auth && socket.handshake.auth.token;
  const st = sessions.get(t);
  if (st) { socket.data.staff = st; return next(); }
  next(new Error('Login required'));
});
io.on('connection', (socket) => {
  io.emit('team', {});
  // someone came online: hand them waiting chats that nobody owns yet (oldest first)
  setTimeout(() => {
    if (!config.inbox || !config.inbox.autoAssign) return;
    Object.keys(waitMap).sort((a, b) => waitMap[a] - waitMap[b]).forEach(id => { const mt = meta[id]; if (mt && !mt.assignedKey && mt.status !== 'resolved' && !(botState[id] && botState[id].step !== 'done')) autoAssign(id); });
  }, 3000);
  socket.on('disconnect', () => io.emit('team', {}));
  socket.emit('status', { version: APP_VERSION, state: waState, qr: waQr, me: waMe, demo: DEMO });
});

// never die silently: log it, and let the service manager restart us cleanly
process.on('unhandledRejection', (e) => console.log('Unhandled:', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => { console.log('Crash:', e && e.stack ? e.stack : e); process.exit(1); });

const PORT = process.env.PORT || config.port || 3000;
const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  Aestmo Brand Support is running' + (DEMO ? ' (DEMO MODE)' : ''));
  console.log(`  On this PC:        http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Other PCs / phones: http://${ip}:${PORT}`));
  console.log('\n  Keep this window open. Closing it stops the app.\n');
  startWhatsApp();
});
