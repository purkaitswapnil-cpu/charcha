#!/bin/bash
set -euo pipefail
app=/opt/charcha-oracle
state=/var/lib/charcha-oracle
stage=$PWD
umask 022
sudo mkdir "$app" "$state"
sudo chown ubuntu:ubuntu "$state"
sudo chmod 700 "$state"
sudo tar --no-same-owner -xzf runtime.tgz -C "$app"
sudo sh -c 'umask 077; set -C; cat > /etc/charcha-oracle.env'
sudo test -s /etc/charcha-oracle.env
sudo apt-get update -qq
sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y ffmpeg python3-pip xz-utils fonts-noto-core xauth xvfb x11vnc novnc websockify curl ca-certificates certbot
if ! command -v nginx >/dev/null; then
 sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y nginx
fi
cd "$app"
# Use an isolated Node installation, leaving other Oracle apps unchanged.
arch=x64; if [[ $(uname -m) = aarch64 ]]; then arch=arm64; fi
nodever=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | awk -v arch="$arch" '$2 ~ ("-linux-"arch".tar.xz$"){print $2}')
[[ $nodever =~ ^node-v22\.[0-9]+\.[0-9]+-linux-(arm64|x64).tar.xz$ ]]
url="https://nodejs.org/dist/$(cut -d- -f2 <<<"$nodever")"
(cd "$stage"; curl -fsSLO "$url/$nodever"; curl -fsSL "$url/SHASUMS256.txt" | grep -F "  $nodever" | sha256sum -c -)
sudo mkdir node
sudo tar -xJf "$stage/$nodever" -C node --strip-components=1 --no-same-owner
export PATH="$app/node/bin:$PATH"
sudo env PATH="$PATH" npm install --ignore-scripts --no-save --no-audit --no-fund playwright@latest
sudo env PATH="$PATH" node_modules/.bin/playwright install-deps chromium
PLAYWRIGHT_BROWSERS_PATH="$state/browsers" node_modules/.bin/playwright install chromium
sudo python3 -m pip install --target "$app/python" -q -r requirements.txt edge-tts
PYTHONPATH="$app/python" python3 -c 'from PIL import Image; import fontTools,edge_tts,brotli'
export CHARCHA_DATA="$state/data" CHARCHA_OUT="$state/out"
mkdir -p "$CHARCHA_DATA"
cp -n data/winniee.json "$CHARCHA_DATA/"
node ops/oracle/library.mjs "$stage/library"
for name in chrome studio gallery worker; do
 sudo install -m 644 "ops/oracle/$name.service" "/etc/systemd/system/charcha-oracle-$name.service"
done
sudo systemctl daemon-reload
sudo systemctl enable --now charcha-oracle-{chrome,studio,gallery}.service
for port in 4850/reels.json 4848/flow.html 9222/json/version; do
 curl -fsS --retry 12 --retry-connrefused --retry-delay 2 "http://127.0.0.1:$port" -o /dev/null
done
echo 'Ready privately. Worker NOT started. No public hostname activated.'
