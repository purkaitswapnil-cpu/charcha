#!/bin/bash
set -euo pipefail
umask 077
export DISPLAY=:99 XAUTHORITY=/var/lib/charcha-oracle/.Xauthority
private=$(mktemp -d)
trap 'kill ${vnc:-} ${web:-} 2>/dev/null || true; rm -rf "$private"' EXIT
trap 'exit 1' HUP TERM INT
echo 'Choose a temporary VNC password here (NOT your Google password). Use it in the localhost browser only.'
x11vnc -storepasswd "$private/pass"
x11vnc -localhost -no6 -display :99 -auth "$XAUTHORITY" -rfbauth "$private/pass" -rfbport 5900 -forever -quiet &
vnc=$!
websockify --web=/usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900 &
web=$!
sleep 2
kill -0 $vnc $web
echo 'Open http://127.0.0.1:6080/vnc.html and connect. Sign in directly, then press Ctrl+C here.'
wait -n
