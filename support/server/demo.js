// Demo WhatsApp client with sample customer chats (used with --demo)
const { EventEmitter } = require('events');

class MessageMedia {
  constructor(mimetype, data, filename) { this.mimetype = mimetype; this.data = data; this.filename = filename; }
}

// placeholder image for demo media
const IMG = 'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMjAiIGhlaWdodD0iMjQwIj48cmVjdCB3aWR0aD0iMzIwIiBoZWlnaHQ9IjI0MCIgZmlsbD0iI2U1ZTdlYiIvPjxyZWN0IHg9IjExMCIgeT0iMzAiIHdpZHRoPSIxMDAiIGhlaWdodD0iMTgwIiByeD0iMTYiIGZpbGw9IiMxZjI5MzciLz48Y2lyY2xlIGN4PSIxMzUiIGN5PSI1NSIgcj0iMTAiIGZpbGw9IiM2YjcyODAiLz48dGV4dCB4PSIxNjAiIHk9IjIyOCIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjEzIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmaWxsPSIjMzc0MTUxIj5TYW1wbGUgY3VzdG9tZXIgcGhvdG88L3RleHQ+PC9zdmc+';

function demoClient() {
  const ev = new EventEmitter();
  const now = Math.floor(Date.now() / 1000);
  let seq = 1;
  const people = [
    ['919812345601', 'Rahul Sharma', [
      [0, 'Hello, I ordered a back cover for Redmi Note 13 Pro but I got a cover for Note 13', 3600],
      [0, 'Order ID OD432109876543210100', 3550],
      [0, '[img]', 3540],
      [1, 'Sorry for the trouble! Please share the Order ID, a photo of the cover you received and the label on the packet. We will arrange a replacement or refund.', 3400],
      [0, 'I already sent above. Please send the correct one fast', 600]
    ]],
    ['919812345602', 'Priya Verma', [
      [0, 'Hi, when will my order be dispatched? Amazon order 403-1234567-7654321', 7200],
      [1, 'Your order is usually dispatched within 24 hours. You can track it from My Orders in the app.', 7000],
      [0, 'Ok thank you 👍', 6900]
    ]],
    ['919812345603', '+91 98123 45603', [
      [0, 'Cover is damaged from the corner. Meesho order', 1800],
      [0, 'Can I get a replacement?', 1750]
    ]],
    ['919812345604', 'Ankit Kumar', [
      [0, 'Do you have this design for iPhone 15?', 86400],
      [1, 'Yes! It is available on our Flipkart and Amazon store. Search "Aestmo iPhone 15 cover".', 86000]
    ]],
    ['919812345605', 'Sneha', [
      [0, 'Refund not received yet for return', 300]
    ]]
  ];

  const chats = new Map();
  for (const [num, name, msgs] of people) {
    const id = num + '@c.us';
    const list = msgs.map(([fromMe, body, ago]) => makeMsg(id, !!fromMe, body, now - ago));
    chats.set(id, { id: { _serialized: id, user: num }, name, isGroup: false, msgs: list });
  }

  function makeMsg(chatId, fromMe, body, ts) {
    const isImg = body === '[img]';
    const m = {
      id: { _serialized: (fromMe ? 'true_' : 'false_') + chatId + '_DEMO' + (seq++) },
      from: fromMe ? '919999999999@c.us' : chatId,
      to: fromMe ? chatId : '919999999999@c.us',
      fromMe, body: isImg ? 'Photo of the cover I received' : body,
      type: isImg ? 'image' : 'chat', hasMedia: isImg, timestamp: ts, ack: fromMe ? 3 : 0,
      downloadMedia: async () => new MessageMedia('image/svg+xml', IMG, 'photo.svg'),
      _data: fromMe ? {} : { notifyName: chatId.startsWith('919812345603') ? 'Vikram Singh' : '' }
    };
    return m;
  }

  function chatObj(c) {
    const unread = (() => { let n = 0; for (let i = c.msgs.length - 1; i >= 0 && !c.msgs[i].fromMe; i--) n++; return c.seen ? 0 : n; })();
    const last = c.msgs[c.msgs.length - 1];
    return {
      id: c.id, name: c.name, isGroup: false, archived: false,
      unreadCount: unread, timestamp: last ? last.timestamp : 0, lastMessage: last,
      fetchMessages: async ({ limit }) => c.msgs.slice(-limit),
      sendSeen: async () => { c.seen = true; }
    };
  }

  ev.getChats = async () => [...chats.values()].map(chatObj);
  ev.getChatById = async (id) => { const c = chats.get(id); if (!c) throw new Error('Chat not found'); return chatObj(c); };
  ev.getMessageById = async (id) => { for (const c of chats.values()) { const m = c.msgs.find(x => x.id._serialized === id); if (m) return m; } return null; };
  ev.getProfilePicUrl = async () => null;
  ev.logout = async () => {};
  ev.sendMessage = async (chatId, content, opts) => {
    const c = chats.get(chatId);
    const isMedia = content instanceof MessageMedia;
    const m = makeMsg(chatId, true, isMedia ? ((opts && opts.caption) || '') : content, Math.floor(Date.now() / 1000));
    if (isMedia) { m.type = content.mimetype.startsWith('image') ? 'image' : 'document'; m.hasMedia = true; m.downloadMedia = async () => content; m._data = { filename: content.filename }; }
    m.ack = 1;
    c.msgs.push(m);
    setImmediate(() => ev.emit('message_create', m));
    setTimeout(() => { m.ack = 3; ev.emit('message_ack', m, 3); }, 1500);
    return m;
  };

  // scripted conversation for testing the welcome bot: DEMO_SCRIPT=1
  ev.say = (num, text) => { const id = num + '@c.us'; const c = chats.get(id); c.seen = false; const m = makeMsg(id, false, text, Math.floor(Date.now() / 1000)); c.msgs.push(m); ev.emit('message_create', m); };
  if (process.env.DEMO_SCRIPT) {
    setTimeout(() => ev.say('919812345605', 'Hello'), 3000);
    setTimeout(() => ev.say('919812345605', '1'), 6000);
    setTimeout(() => ev.say('919812345605', 'cover is damaged'), 9000);
    setTimeout(() => ev.say('919812345605', 'OD432109876543210999 flipkart'), 19000);
    setTimeout(() => ev.say('919812345605', '[img]'), 29000);
    setTimeout(() => ev.say('919812345605', 'Vivo Y28 cover, want replacement'), 42000);
  }
  // a new customer message every ~40s so you can see live updates
  const incoming = ['Hello?', 'Any update on my order?', 'Please reply', 'Thanks for the quick help!', 'Which cover fits Samsung M34?'];
  let k = 0;
  setInterval(() => {
    const ids = [...chats.keys()];
    const id = ids[k % ids.length];
    const c = chats.get(id); c.seen = false;
    const m = makeMsg(id, false, incoming[k % incoming.length], Math.floor(Date.now() / 1000));
    c.msgs.push(m); k++;
    ev.emit('message_create', m);
  }, 40000);

  return ev;
}

module.exports = demoClient;
module.exports.MessageMedia = MessageMedia;
