#!/bin/bash
set -euo pipefail
state=/var/lib/charcha-oracle
umask 077
export DISPLAY=:99 XAUTHORITY=$state/.Xauthority
if [[ -e /tmp/.X99-lock ]]; then echo 'Display 99 occupied'; exit 1; fi
touch "$XAUTHORITY"
xauth add "$DISPLAY" . "$(mcookie)"
Xvfb "$DISPLAY" -screen 0 1366x900x24 -nolisten tcp -auth "$XAUTHORITY" &
xpid=$!
sleep 2
kill -0 "$xpid"
chrome=$(node -p 'require("playwright").chromium.executablePath()')
exec "$chrome" --user-data-dir="$state/google-profile" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --no-first-run --disable-dev-shm-usage 'https://flow.google.com/' 'https://www.flowmusic.app/'
