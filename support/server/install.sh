#!/usr/bin/env bash
# Aestmo Support - server installer / updater for Ubuntu 22.04 / 24.04
# Run on the VPS as root:
#   curl -fsSL https://raw.githubusercontent.com/AESTMO/AESTMO-NEXUS/main/support/server/install.sh | bash
# Run the same command again later to update (your WhatsApp login, notes and passwords are kept).
set -e
DOMAIN="${DOMAIN:-support.aestmo.com}"
APP_DIR=/opt/aestmo-support
DATA_DIR=/var/lib/aestmo-support
REPO_TAR=https://codeload.github.com/AESTMO/AESTMO-NEXUS/tar.gz/refs/heads/main

if [ "$(id -u)" != "0" ]; then echo "Please run as root (sudo -i first)"; exit 1; fi
export DEBIAN_FRONTEND=noninteractive
echo "==> Aestmo Support setup for https://$DOMAIN"

FIRST=0
[ -f "$DATA_DIR/config.json" ] || FIRST=1

if [ $FIRST = 1 ] && [ -z "$STAFF_PW$ADMIN_PW" ]; then
  echo
  echo "Choose passwords for the app (you can change them later in $DATA_DIR/config.json)"
  read -r -p "  Staff password: " STAFF_PW < /dev/tty
  read -r -p "  Admin password (only you): " ADMIN_PW < /dev/tty
fi
if [ $FIRST = 1 ]; then
  if [ -z "$STAFF_PW" ] || [ -z "$ADMIN_PW" ]; then echo "Passwords cannot be empty"; exit 1; fi
fi

echo "==> Installing system packages (2-5 minutes)"
echo 'DPkg::Lock::Timeout "900";' > /etc/apt/apt.conf.d/90aestmo-lockwait
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https ufw tar

# Node.js 20
if ! command -v node >/dev/null || [ "$(node -v | cut -c2- | cut -d. -f1)" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

# Google Chrome (WhatsApp Web runs inside it, hidden)
if ! command -v google-chrome-stable >/dev/null; then
  curl -fsSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  apt-get install -y /tmp/chrome.deb fonts-noto-color-emoji
  rm -f /tmp/chrome.deb
fi

# Caddy (automatic free HTTPS certificate)
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg --yes
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

# Swap, so Chrome doesn't run out of memory on small servers
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Chrome is updated only by this installer (on restart), never in the middle of the day by automatic updates
cat > /etc/apt/apt.conf.d/51aestmo-no-chrome <<'EOC'
Unattended-Upgrade::Package-Blacklist { "google-chrome-stable"; };
EOC
apt-get install -y --only-upgrade google-chrome-stable >/dev/null 2>&1 || true
mkdir -p /etc/needrestart/conf.d && echo '$nrconf{override_rc}{qr(^aestmo-support)} = 0;' > /etc/needrestart/conf.d/aestmo.conf

echo "==> Downloading the app"
id aestmo >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin aestmo
rm -rf /tmp/as-src && mkdir -p /tmp/as-src
curl -fsSL "$REPO_TAR" | tar xz -C /tmp/as-src --strip-components=3 --wildcards '*/support/server'
mkdir -p "$APP_DIR" "$DATA_DIR"
rsync -a --delete --exclude node_modules /tmp/as-src/ "$APP_DIR/" 2>/dev/null || { apt-get install -y rsync; rsync -a --delete --exclude node_modules /tmp/as-src/ "$APP_DIR/"; }
cd "$APP_DIR"
PUPPETEER_SKIP_DOWNLOAD=1 npm install --omit=dev --no-audit --no-fund
chown -R aestmo:aestmo "$APP_DIR" "$DATA_DIR"

if [ $FIRST = 1 ]; then
  cat > "$DATA_DIR/config.json" <<EOF
{
  "port": 3000,
  "appPassword": $(node -e 'console.log(JSON.stringify(process.argv[1]))' "$STAFF_PW"),
  "adminPassword": $(node -e 'console.log(JSON.stringify(process.argv[1]))' "$ADMIN_PW"),
  "showGroups": false,
  "labels": ["Order status", "Return", "Wrong item", "Damaged", "Refund", "Exchange", "Other"]
}
EOF
  chown aestmo:aestmo "$DATA_DIR/config.json"; chmod 600 "$DATA_DIR/config.json"
fi

echo "==> Starting the app service"
cat > /etc/systemd/system/aestmo-support.service <<EOF
[Unit]
Description=Aestmo Support (WhatsApp inbox)
After=network-online.target
Wants=network-online.target

[Service]
User=aestmo
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=DATA_DIR=$DATA_DIR
Environment=CHROME_PATH=/usr/bin/google-chrome-stable
ExecStart=/usr/bin/node $APP_DIR/server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable aestmo-support >/dev/null
systemctl restart aestmo-support

cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
  encode gzip
  reverse_proxy 127.0.0.1:3000
  handle_errors {
    header Content-Type "text/html; charset=utf-8"
    header Cache-Control "no-store"
    respond "<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=4><title>Aestmo Brand Support</title><body style='margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1730;color:#fff;font:600 16px system-ui,Segoe UI,sans-serif;text-align:center'><div><div style='font-size:13px;letter-spacing:.2em;color:#d4a84b'>AESTMO BRAND SUPPORT</div><h2>Restarting, back in a moment…</h2><p style='opacity:.7'>This page refreshes by itself.</p></div>" 503
  }
}
EOF
systemctl enable caddy >/dev/null
systemctl restart caddy

ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null

IP=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
echo
echo "=============================================================="
echo " Aestmo Support is installed."
echo
echo " 1. In GoDaddy DNS for aestmo.com add:  Type A   Name support   Value $IP"
echo " 2. Wait 5-30 minutes, then open  https://$DOMAIN"
echo "    (or the Aestmo Support PC app) and sign in with the ADMIN password."
echo " 3. Scan the QR code with the support WhatsApp phone."
echo
echo " Logs:    journalctl -u aestmo-support -f"
echo " Update:  run the same install command again"
echo "=============================================================="
