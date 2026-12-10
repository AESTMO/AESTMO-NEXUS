# Aestmo Support

WhatsApp customer-support inbox. One live server (support.aestmo.com) holds the WhatsApp login; every PC uses the Windows app or the website.

- `server/` – Node.js server (WhatsApp Web link, chats, replies, notes, quick replies). Install/update on an Ubuntu VPS:
  `curl -fsSL https://raw.githubusercontent.com/AESTMO/AESTMO-NEXUS/main/support/server/install.sh | bash`
- `desktop/` – Windows app (opens support.aestmo.com in its own window, tray, alerts). Built by GitHub Actions into the `support-pc-v1` release.
- Try locally without WhatsApp: `cd server && npm install && node server.js --demo`
