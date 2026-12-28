#!/bin/bash
# On the server, as root, with the owner at the keyboard: takes the Instagram key (it doesn't show, and it never touches the
# laptop's disk), says whose it is, and switches posting on after a yes.
set -euo pipefail
NAME=winniee-poster; ETC=/etc/$NAME
echo
echo "Paste the Instagram access token, then press Enter. Nothing shows while you paste."
read -rsp "Token: " T; echo
T=$(printf %s "$T" | tr -d '[:space:]')
[[ $T =~ ^[A-Za-z0-9_-]{40,}$ ]] || { echo "That doesn't look like a token. Nothing was changed."; exit 1; }
OLD=$(mktemp); cp -p "$ETC/key" "$OLD"; trap 'rm -f "$OLD"' EXIT
back() { cat "$OLD" > "$ETC/key"; echo "$1 Nothing was changed."; exit 1; }
printf "IG_ACCESS_TOKEN='%s'\n" "$T" > "$ETC/key"
WHO=$(/opt/$NAME/run check 2>&1) || back "Instagram said no: $WHO."
read -r ID USER TYPE <<< "$WHO"
[[ $ID =~ ^[0-9]+$ && $USER =~ ^[A-Za-z0-9._]+$ ]] || back "Instagram's answer couldn't be read."
[ "$TYPE" != PERSONAL ] || back "@$USER is a personal account. Switch it to professional in the Instagram app first."
echo
read -rp "This key posts to @$USER. Is that Winniee's account? (yes/no) " A
[ "$A" = yes ] || back "Not switched on."
printf "IG_ACCESS_TOKEN='%s'\nIG_USER_ID='%s'\nIG_USERNAME='%s'\n" "$T" "$ID" "$USER" > "$ETC/key"
systemctl enable $NAME >/dev/null 2>&1; systemctl restart $NAME; sleep 2
systemctl is-active --quiet $NAME || { journalctl -u $NAME -n 15 --no-pager -o cat; echo "It didn't start."; exit 1; }
echo "On. It posts to @$USER, only what you approve."
