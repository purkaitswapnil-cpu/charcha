#!/usr/bin/env bash
# Deploy the 24/7 Faceless & Google Flow/Flow Music daemon + Chrome CDP to your Oracle server (ubuntu@129.225.106.30).
# Usage:
#   bash ops/deploy-flow-oracle.sh              # deploy code, install deps/Chrome/edge-tts, start 24/7 services
#   bash ops/deploy-flow-oracle.sh remote-login # open temporary secure browser screen (http://127.0.0.1:6080/vnc.html) to sign into Google ONCE directly on Oracle
#   bash ops/deploy-flow-oracle.sh check        # run preflight check on Oracle server
#   bash ops/deploy-flow-oracle.sh status       # check both Chrome CDP and Flow daemon services
#   bash ops/deploy-flow-oracle.sh logs         # tail recent daemon logs
set -euo pipefail

SSH_KEY="${FLOW_SSH_KEY:-$HOME/.ssh/avid_oracle}"
HOST="${FLOW_SSH_HOST:-ubuntu@129.225.106.30}"
REMOTE_DIR="/opt/charcha-flow"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$HOST")
SCP=(scp -i "$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new)

cmd="${1:-deploy}"

case "$cmd" in
  status)
    "${SSH[@]}" "sudo systemctl status charcha-chrome charcha-flow --no-pager"
    exit 0
    ;;
  logs)
    "${SSH[@]}" "sudo journalctl -u charcha-flow -n 80 --no-pager"
    exit 0
    ;;
  check)
    "${SSH[@]}" "export PATH=/opt/node/bin:\$PATH; set -a; [ -f /etc/charcha/flow.env ] && . /etc/charcha/flow.env; set +a; cd $REMOTE_DIR && npm run flow:check"
    exit 0
    ;;
  remote-login)
    echo "Opening temporary secure Google login tunnel to Oracle Chrome (:99)..."
    echo "Open in your browser:  http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale"
    echo "Sign into Google in both Flow and Flow Music tabs, then press Ctrl+C here to close VNC."
    ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -L 6080:127.0.0.1:6080 "$HOST" \
      "x11vnc -display :99 -localhost -nopw -forever -shared -rfbport 5900 >/tmp/charcha-vnc.log 2>&1 & VNC_PID=\$!; \
       trap 'kill \$VNC_PID 2>/dev/null || true' EXIT INT TERM; \
       websockify --web=/usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900"
    exit 0
    ;;
  deploy)
    ;;
  *)
    echo "Usage: bash ops/deploy-flow-oracle.sh [deploy | remote-login | check | status | logs]"
    exit 1
    ;;
esac

echo "Preparing $REMOTE_DIR on $HOST..."
"${SSH[@]}" "sudo mkdir -p $REMOTE_DIR /etc/charcha && sudo chown -R ubuntu:ubuntu $REMOTE_DIR"

echo "Uploading Charcha code..."
tar --exclude='.git' --exclude='node_modules' --exclude='out' --exclude='data/flow' --exclude='data/new' --exclude='data/models' -czf - . \
  | "${SSH[@]}" "tar -xzf - -C $REMOTE_DIR && chmod +x $REMOTE_DIR/ops/start-oracle-chrome.sh"

if [ -f ".env" ]; then
  echo "Uploading .env -> /etc/charcha/flow.env..."
  "${SCP[@]}" .env "$HOST:/tmp/charcha-flow.env"
  "${SSH[@]}" "sudo mv /tmp/charcha-flow.env /etc/charcha/flow.env && sudo chmod 600 /etc/charcha/flow.env"
else
  echo "No local .env found — keeping existing /etc/charcha/flow.env on server."
fi

echo "Installing ffmpeg, Python Pillow, edge-tts, Xvfb, noVNC, Chrome/Chromium, and Playwright on $HOST..."
"${SSH[@]}" "set -e
export PATH=/opt/node/bin:\$HOME/.local/bin:\$PATH
sudo apt-get update -qq
sudo apt-get install -y -qq ffmpeg python3-pip python3-pil python3-brotli xvfb x11vnc novnc websockify curl ca-certificates
python3 -m pip install --break-system-packages -q edge-tts fonttools || python3 -m pip install -q edge-tts fonttools

ARCH=\$(uname -m)
if [ \"\$ARCH\" = \"x86_64\" ] && ! command -v google-chrome-stable >/dev/null 2>&1; then
  curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb
  sudo apt-get install -y -qq /tmp/chrome.deb || (sudo apt-get -f install -y -qq && sudo apt-get install -y -qq /tmp/chrome.deb)
  rm -f /tmp/chrome.deb
elif [ \"\$ARCH\" != \"x86_64\" ] && ! command -v chromium-browser >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
  sudo apt-get install -y -qq chromium-browser || sudo apt-get install -y -qq chromium || true
fi

cd $REMOTE_DIR
if [ ! -d node_modules/playwright ]; then
  npm install --no-save playwright
  npx playwright install chromium
  npx playwright install-deps chromium || true
fi

sudo cp $REMOTE_DIR/ops/charcha-chrome.service /etc/systemd/system/charcha-chrome.service
sudo cp $REMOTE_DIR/ops/charcha-flow.service /etc/systemd/system/charcha-flow.service
sudo systemctl daemon-reload
sudo systemctl enable --now charcha-chrome
sleep 3
sudo systemctl enable --now charcha-flow
sudo systemctl restart charcha-flow
sudo systemctl status charcha-chrome charcha-flow --no-pager | head -n 30"

echo "Done! Both charcha-chrome (CDP :9222) and charcha-flow are running 24/7 on $HOST."
