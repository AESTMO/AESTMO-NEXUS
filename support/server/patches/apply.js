// WhatsApp Web changed its login page in Nov 2026 and whatsapp-web.js 1.34.8 can no longer show the QR code.
// This copies in the upstream fix (wwebjs commit 38eb45b "fix: Socket") until a new version is on npm.
const fs = require('fs'), path = require('path');
try {
  const target = path.join(__dirname, '..', 'node_modules', 'whatsapp-web.js', 'src', 'Client.js');
  const pkg = require(path.join(__dirname, '..', 'node_modules', 'whatsapp-web.js', 'package.json'));
  if (pkg.version === '1.34.8' && fs.existsSync(target)) {
    fs.copyFileSync(path.join(__dirname, 'whatsapp-web.js-Client.js'), target);
    console.log('Applied WhatsApp login fix (wwebjs 38eb45b)');
  }
} catch (e) { console.log('Patch skipped:', e.message); }
