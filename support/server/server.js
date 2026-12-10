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
function getSession(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : (req.query.t || '');
  return sessions.get(t);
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

async function serializeChat(c) {
  const id = c.id._serialized;
  let last = null;
  if (c.lastMessage) last = { body: c.lastMessage.body || (c.lastMessage.hasMedia ? '📎 Media' : ''), fromMe: !!c.lastMessage.fromMe, type: c.lastMessage.type };
  return {
    id,
    name: c.name || (c.id.user ? '+' + c.id.user : id),
    number: c.id.user || '',
    isGroup: !!c.isGroup,
    unreadCount: c.unreadCount || 0,
    timestamp: c.timestamp || 0,
    last,
    meta: meta[id] || { status: 'open' }
  };
}

let io;
function emitStatus() {
  io && io.emit('status', { state: waState, qr: waQr, me: waMe, demo: DEMO });
}

async function startWhatsApp() {
  if (DEMO) { wa = require('./demo')(); hookEvents(wa); waState = 'ready'; waMe = { name: 'Aestmo (Demo)', number: '919999999999' }; emitStatus(); return; }

  const { Client, LocalAuth } = require('whatsapp-web.js');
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

async function callGemini(body) {
  const models = (config.ai && config.ai.models) || ['gemini-2.5-flash'];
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
      if (text) return text;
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
  const name = chat.name && !/^\+?\d[\d\s]+$/.test(chat.name) ? chat.name : '';
  const qr = quickReplies.map(q => `- ${q.title}: ${q.text}`).join('\n');
  const system = `You are a customer support assistant for Aestmo. You write WhatsApp replies that a staff member will check and send.
About the business and policies:
${config.ai.instructions || ''}

Our usual replies (use the same facts and tone):
${qr}

Rules:
- Reply in the SAME language and script the customer uses (English, Hindi, or Hinglish in Roman letters).
- Short, polite, friendly, like a real WhatsApp message (1-3 sentences). At most one emoji.
- Never invent order status, tracking numbers, dates, prices or promises that are not in the chat or the policies above. If information is missing, ask the customer for it (e.g. Order ID, photo).
- Answer the customer's latest unanswered message.
- Return 3 different options: [0] the best complete reply, [1] a shorter one, [2] a different approach (e.g. asking for details or apologising more).`;
  const user = `Customer: ${name || 'unknown name'} (+${(chat.id && chat.id.user) || ''})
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
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Enter your name' });
  let admin = false;
  if (password === config.adminPassword) admin = true;
  else if (password !== config.appPassword) { addFail(req.ip); return res.status(401).json({ error: 'Wrong password' }); }
  const token = newToken();
  sessions.set(token, { name: String(name).trim().slice(0, 40), admin });
  persistSessions();
  res.json({ token, name: String(name).trim(), admin });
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
app.get('/api/status', (req, res) => res.json({ state: waState, qr: waQr, me: waMe, demo: DEMO, staff: req.staff, labels: config.labels }));

app.get('/api/chats', async (req, res) => {
  if (!requireReady(res)) return;
  try {
    const chats = await wa.getChats();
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
  const { text, media } = req.body || {};
  try {
    let sent;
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
  const { status, label, note, assignedTo } = req.body || {};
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

app.get('/api/quick-replies', (req, res) => res.json(quickReplies));
app.post('/api/quick-replies', (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Bad data' });
  quickReplies = req.body.filter(q => q && q.title && q.text).map(q => ({ title: String(q.title).slice(0, 40), text: String(q.text).slice(0, 2000) }));
  saveJson('quick-replies.json', quickReplies);
  io.emit('quickReplies', quickReplies);
  res.json(quickReplies);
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
  socket.emit('status', { state: waState, qr: waQr, me: waMe, demo: DEMO });
});

// never die silently: log it, and let the service manager restart us cleanly
process.on('unhandledRejection', (e) => console.log('Unhandled:', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => { console.log('Crash:', e && e.stack ? e.stack : e); process.exit(1); });

const PORT = process.env.PORT || config.port || 3000;
const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  Aestmo Support is running' + (DEMO ? ' (DEMO MODE)' : ''));
  console.log(`  On this PC:        http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Other PCs / phones: http://${ip}:${PORT}`));
  console.log('\n  Keep this window open. Closing it stops the app.\n');
  startWhatsApp();
});
