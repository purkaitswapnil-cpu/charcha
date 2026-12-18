#!/usr/bin/env bash
# Deploy the 24/7 Google Flow Reel daemon to your Oracle server (ubuntu@129.225.106.30).
# Run from Git Bash on your laptop inside the charcha repo:
#   bash ops/deploy-flow-oracle.sh              # deploy code, .env, browser profile, and start 24/7 service
#   bash ops/deploy-flow-oracle.sh sync-login   # re-upload data/flow/browser-profile after running npm run flow:login
#   bash ops/deploy-flow-oracle.sh status       # check 24/7 systemd service status
#   bash ops/deploy-flow-oracle.sh logs         # tail recent logs
set -euo pipefail

SSH_KEY="${FLOW_SSH_KEY:-$HOME/.ssh/avid_oracle}"
HOST="${FLOW_SSH_HOST:-ubuntu@129.225.106.30}"
REMOTE_DIR="/opt/charcha-flow"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes "$HOST")
SCP=(scp -i "$SSH_KEY" -o BatchMode=yes)

cmd="${1:-deploy}"

case "$cmd" in
  status)
    "${SSH[@]}" "sudo systemctl status charcha-flow --no-pager"
    exit 0
    ;;
  logs)
    "${SSH[@]}" "sudo journalctl -u charcha-flow -n 80 --no-pager"
    exit 0
    ;;
  sync-login)
    [ -d "data/flow/browser-profile" ] || { echo "Run 'npm run flow:login' on your laptop first."; exit 1; }
    "${SSH[@]}" "sudo systemctl stop charcha-flow || true; rm -rf $REMOTE_DIR/data/flow/browser-profile && mkdir -p $REMOTE_DIR/data/flow"
    tar -czf - -C data/flow browser-profile | "${SSH[@]}" "tar -xzf - -C $REMOTE_DIR/data/flow"
    "${SSH[@]}" "sudo systemctl start charcha-flow"
    echo "Synced logged-in Google Flow profile and restarted charcha-flow."
    exit 0
    ;;
  deploy)
    ;;
  *)
    echo "Usage: bash ops/deploy-flow-oracle.sh [deploy | sync-login | status | logs]"
    exit 1
    ;;
esac

[ -f ".env" ] || { echo "Missing .env in repo root. Copy .env.example to .env and fill in your keys first."; exit 1; }

echo "Preparing $REMOTE_DIR on $HOST..."
"${SSH[@]}" "sudo mkdir -p $REMOTE_DIR /etc/charcha && sudo chown -R ubuntu:ubuntu $REMOTE_DIR"

echo "Uploading Charcha code..."
tar --exclude='.git' --exclude='node_modules' --exclude='out' --exclude='data/flow' --exclude='data/new' --exclude='data/models' -czf - . \
  | "${SSH[@]}" "tar -xzf - -C $REMOTE_DIR"

echo "Uploading .env -> /etc/charcha/flow.env..."
"${SCP[@]}" .env "$HOST:/tmp/charcha-flow.env"
"${SSH[@]}" "sudo mv /tmp/charcha-flow.env /etc/charcha/flow.env && sudo chmod 600 /etc/charcha/flow.env"

if [ -d "data/flow/browser-profile" ]; then
  echo "Uploading logged-in Google Flow browser profile..."
  "${SSH[@]}" "mkdir -p $REMOTE_DIR/data/flow"
  tar -czf - -C data/flow browser-profile | "${SSH[@]}" "tar -xzf - -C $REMOTE_DIR/data/flow"
else
  echo "Note: data/flow/browser-profile not found locally. Run 'npm run flow:login' then 'bash ops/deploy-flow-oracle.sh sync-login'."
fi

echo "Installing Playwright/ffmpeg (if missing) and starting 24/7 systemd service..."
"${SSH[@]}" "set -e
export PATH=/opt/node/bin:\$PATH
command -v ffmpeg >/dev/null || (sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg)
cd $REMOTE_DIR
if [ ! -d node_modules/playwright ]; then
  npm install --no-save playwright
  npx playwright install chromium
  npx playwright install-deps chromium || true
fi
sudo cp $REMOTE_DIR/ops/charcha-flow.service /etc/systemd/system/charcha-flow.service
sudo systemctl daemon-reload
sudo systemctl enable --now charcha-flow
sudo systemctl restart charcha-flow
sudo systemctl status charcha-flow --no-pager | head -n 15"

echo "Done! charcha-flow is now live 24/7 on $HOST."
