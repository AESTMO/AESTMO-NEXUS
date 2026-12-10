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
  return String((u ? u.name : staff && staff.name) || '').trim().split(/\s+/)[0] || 'Team';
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
  const nm = resolveName(id, c.name);
  return {
    id,
    name: nm.name,
    nameSource: nm.source,
    number: phoneOf(id),
    numberText: phoneOf(id) ? fmtNumber(phoneOf(id)) : 'Number hidden by WhatsApp',
    isGroup: !!c.isGroup,
    unreadCount: c.unreadCount || 0,
    timestamp: c.timestamp || 0,
    last,
    meta: meta[id] || { status: 'open' }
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

// A WhatsApp client can't be started twice: throw the old one away and make a fresh one.
let restarting = false;
async function restartWhatsApp(old) {
  if (restarting) return; restarting = true;
  console.log('Restarting WhatsApp in 5 seconds...');
  try { await old.destroy(); } catch (e) {}
  setTimeout(() => { restarting = false; waState = 'starting'; emitStatus(); startWhatsApp(); }, 5000);
}

function hookEvents(client) {
  client.on('message_create', (m) => {
    const chatId = m.fromMe ? m.to : m.from;
    if (!isCustomerChatId(chatId)) return;
    const s = serializeMsg(m);
    // New customer message re-opens a resolved chat
    if (!m.fromMe && meta[chatId] && meta[chatId].status === 'resolved') {
      meta[chatId].status = 'open'; meta[chatId].updatedAt = Date.now(); saveJson('chat-meta.json', meta);
      io.emit('meta', { chatId, meta: meta[chatId] });
    }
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

let goodModel = null;   // remember the model that worked, try it first next time
async function callGemini(body) {
  let models = (config.ai && config.ai.models) || ['gemini-2.5-flash'];
  if (goodModel) models = [goodModel, ...models.filter(m => m !== goodModel)];
  let lastErr = 'AI not available';
  for (const model of models) {
    const b = JSON.parse(JSON.stringify(body));
    if (model.startsWith('gemini-2.5-flash')) b.generationConfig.thinkingConfig = { thinkingBudget: 0 };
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
      if (text) { goodModel = model; return text; }
      lastErr = 'Empty AI answer';
    } catch (e) { lastErr = e.message; }
  }
  throw new Error(lastErr);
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
  const qr = quickReplies.map(q => `- ${q.title}: ${q.text}`).join('\n');
  const system = `You write WhatsApp replies for AESTMO BRAND SUPPORT - the official support team of the Aestmo brand itself (the company that makes the covers). We are NOT Flipkart, Amazon or Meesho customer care; customers bought our brand's products on those apps and are now talking directly to the brand. Speak as the brand team ("we at Aestmo"), warm, premium and caring, and make the customer feel the brand takes personal responsibility. A staff member will check and send your reply.
About the business and policies:
${config.ai.instructions || ''}

Our usual replies (use the same facts and tone):
${qr}

Rules:
- Reply in the SAME language and script the customer uses (English, Hindi, or Hinglish in Roman letters).
- Short, polite, friendly, like a real WhatsApp message (1-3 sentences). At most one emoji.
- Never invent order status, tracking numbers, dates, prices or promises that are not in the chat or the policies above. If information is missing, ask the customer for it (e.g. Order ID, photo).
- Answer the customer's latest unanswered message.
- Use the customer's first name when known (only if it looks like a real name).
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
      temperature: 0.6, maxOutputTokens: 800,
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { replies: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['replies'] }
    }
  });
  let replies = [];
  try { replies = JSON.parse(text).replies || []; } catch { replies = [text.trim()]; }
  return replies.map(r => String(r).trim()).filter(Boolean).slice(0, 3);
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
app.get('/api/status', (req, res) => res.json({ hasAccounts: users.length > 0, version: APP_VERSION, state: waState, qr: waQr, me: waMe, demo: DEMO, staff: req.staff, labels: config.labels }));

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
  let { text, media, sign } = req.body || {};
  try {
    let sent;
    const sg = config.signature || {};
    if (sg.enabled && sign !== false && text && text.trim()) text = signText(text.trim(), req.staff);
    if (media && media.data) {
      const { MessageMedia } = DEMO ? require('./demo').MessageMedia : require('whatsapp-web.js');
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
    m.lastReplyBy = req.staff.name; m.updatedAt = Date.now();
    meta[req.params.id] = m; saveJson('chat-meta.json', meta);
    io.emit('meta', { chatId: req.params.id, meta: m });
    res.json(serializeMsg(sent));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/media/:msgId', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    let m = msgCache.get(req.params.msgId);
    if (!m && wa.getMessageById) m = await wa.getMessageById(req.params.msgId);
    if (!m || !m.hasMedia) return res.status(404).end();
    const media = await m.downloadMedia();
    if (!media) return res.status(404).end();
    res.setHeader('Content-Type', media.mimetype);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    if (media.filename) res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(media.filename)}"`);
    res.end(Buffer.from(media.data, 'base64'));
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
  const { status, label, note, assignedTo, customName } = req.body || {};
  if (customName !== undefined) cur.customName = String(customName).trim().slice(0, 60);
  if (status !== undefined) cur.status = status;
  if (label !== undefined) cur.label = label;
  if (note !== undefined) cur.note = String(note).slice(0, 2000);
  if (assignedTo !== undefined) cur.assignedTo = assignedTo;
  cur.updatedBy = req.staff.name; cur.updatedAt = Date.now();
  meta[req.params.id] = cur; saveJson('chat-meta.json', meta);
  io.emit('meta', { chatId: req.params.id, meta: cur });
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
  if (sessions.get(t)) return next();
  next(new Error('Login required'));
});
io.on('connection', (socket) => {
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
