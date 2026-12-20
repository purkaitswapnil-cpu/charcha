#!/usr/bin/env bash
set -euo pipefail

PROFILE_DIR="/opt/charcha-flow/data/flow/chrome-cdp-profile"
mkdir -p "$PROFILE_DIR"

# Find real Google Chrome (x86_64) or Chromium (arm64 / Playwright)
CHROME_BIN=""
for candidate in \
  /usr/bin/google-chrome-stable \
  /usr/bin/google-chrome \
  /usr/bin/chromium-browser \
  /usr/bin/chromium \
  /snap/bin/chromium; do
  if [ -x "$candidate" ]; then
    CHROME_BIN="$candidate"
    break
  fi
done

if [ -z "$CHROME_BIN" ]; then
  CHROME_BIN="$(find /home/ubuntu/.cache/ms-playwright /root/.cache/ms-playwright -name chrome -type f 2>/dev/null | head -n 1 || true)"
fi

if [ -z "$CHROME_BIN" ]; then
  echo "No Chrome or Chromium binary found on server." >&2
  exit 1
fi

# Clean stale singleton locks if container/VM rebooted cleanly
rm -f "$PROFILE_DIR/SingletonLock" "$PROFILE_DIR/SingletonCookie" "$PROFILE_DIR/SingletonSocket"

exec xvfb-run -a -s "-screen 0 1366x900x24" -n 99 \
  "$CHROME_BIN" \
  --remote-debugging-port=9222 \
  --remote-debugging-address=127.0.0.1 \
  --user-data-dir="$PROFILE_DIR" \
  --no-first-run \
  --no-default-browser-check \
  --disable-blink-features=AutomationControlled \
  --disable-dev-shm-usage \
  --window-size=1366,900 \
  "https://flow.google.com/" "https://www.flowmusic.app/"
