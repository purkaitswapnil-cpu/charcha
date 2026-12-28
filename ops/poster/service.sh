#!/bin/bash
# On the server, as root: installs or updates the poster. Called by setup.mjs. Safe to run again: the key, the list and
# what has been posted stay. usage: service.sh <folder with the new files> <hostname> <website list addresses>
set -euo pipefail
NEW=$1; HOST=$2; FEEDS=$3
NAME=winniee-poster; APP=/opt/$NAME; DATA=/var/lib/$NAME; ETC=/etc/$NAME; CADDY=/etc/caddy/Caddyfile; PORT=8791
[[ $HOST =~ ^[a-z0-9.-]+$ ]] || { echo "Bad hostname"; exit 1; }
[[ $FEEDS =~ ^[A-Za-z0-9.,:/_-]*$ ]] || { echo "Bad website address"; exit 1; }

NODE=/opt/node/bin/node; [ -x "$NODE" ] || NODE=$(command -v node || true)
[ -n "$NODE" ] && [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "Node 22 isn't on the server."; exit 1; }
[ -f "$CADDY" ] && command -v caddy >/dev/null || { echo "Caddy isn't on the server, so there is no public address for the files."; exit 1; }

id "$NAME" >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin "$NAME"
# The web server may pass through to public/, where each post sits in a folder with a long random name. Everything else is private.
install -d -o "$NAME" -g "$NAME" -m 711 "$DATA"
install -d -o "$NAME" -g "$NAME" -m 711 "$DATA/public"
install -d -m 755 "$APP"; install -d -o root -g "$NAME" -m 750 "$ETC"
rm -rf "$APP/next"; cp -r "$NEW" "$APP/next"; chown -R root:root "$APP/next"; chmod -R u=rwX,go=rX "$APP/next"
rm -rf "$APP/old"; [ -d "$APP/app" ] && mv "$APP/app" "$APP/old"; mv "$APP/next" "$APP/app"

# Settings that aren't secret. The key and Telegram are in the other two files.
cat > "$ETC/env" <<ENV
CHARCHA_DATA=$DATA
POSTER_HOST=$HOST
PORT=$PORT
SITE_FEEDS=$FEEDS
NODE_ENV=production
ENV
for f in key telegram; do [ -f "$ETC/$f" ] || : > "$ETC/$f"; done
chown root:"$NAME" "$ETC"/*; chmod 640 "$ETC"/*

cat > "$APP/run" <<RUN
#!/bin/bash
# Runs one of the poster's commands as its own user, with its settings.
set -a; . $ETC/env; . $ETC/key; . $ETC/telegram; set +a
exec setpriv --reuid=$NAME --regid=$NAME --clear-groups $NODE --max-old-space-size=128 $APP/app/lib/poster/main.mjs "\$@"
RUN
chmod 755 "$APP/run"

cat > /etc/systemd/system/$NAME.service <<UNIT
[Unit]
Description=Winniee: posts what the owner approved to Instagram, at its time
After=network-online.target
Wants=network-online.target
[Service]
User=$NAME
EnvironmentFile=$ETC/env
EnvironmentFile=$ETC/key
EnvironmentFile=$ETC/telegram
WorkingDirectory=$APP/app
ExecStart=$NODE --max-old-space-size=128 lib/poster/main.mjs daemon
Restart=always
RestartSec=5
UMask=0022
MemoryMax=300M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload

if ! grep -qF "$HOST {" "$CADDY"; then
  cp "$CADDY" "$CADDY.before-poster"
  cat >> "$CADDY" <<SITE

$HOST {
	handle_path /f/* {
		root * $DATA/public
		file_server
	}
	handle {
		reverse_proxy 127.0.0.1:$PORT
	}
}
SITE
  if ! caddy validate --config "$CADDY" --adapter caddyfile >/dev/null 2>&1 || ! systemctl reload caddy; then
    cp "$CADDY.before-poster" "$CADDY"; systemctl reload caddy || true
    echo "Caddy refused the new address. It is as it was."; exit 1
  fi
fi
# Already has its key: carry on with the new files.
if [ -s "$ETC/key" ]; then systemctl restart $NAME; fi
echo "Installed."
