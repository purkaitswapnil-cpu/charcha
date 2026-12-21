#!/bin/bash
# Dedicated hostname only. Keep existing virtual hosts and certificates intact.
set -euo pipefail
site=$1
[[ $site =~ ^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$ && $site != *..* ]]
conf=/etc/nginx/sites-available/charcha-reels
link=/etc/nginx/sites-enabled/charcha-reels
cert=/etc/letsencrypt/live/$site
if [[ ${2:-} = off ]]; then
 if [[ $(readlink "$link" || true) = "$conf" ]] && grep -Fxq "# Charcha $site" "$conf"; then
  unlink "$link"; nginx -t && systemctl reload nginx
 fi
 exit
fi
curl -fsS http://127.0.0.1:4850/reels.json -o /dev/null
if [[ -e $conf || -L $link || -e $cert ]]; then echo 'Existing site or certificate. Inspect before proceeding.'; exit 1; fi
existing=$(nginx -T 2>/dev/null)
if grep -Fqi "$site" <<<"$existing"; then echo 'Hostname already assigned'; exit 1; fi
mkdir -p /var/www/charcha-acme
cat >"$conf" <<NGINX
# Charcha $site
server {
 listen 80;
 server_name $site;
 location ^~ /.well-known/acme-challenge/ { root /var/www/charcha-acme; }
 location / { return 301 https://$site\$request_uri; }
}
NGINX
ln -s "$conf" "$link"
trap 'unlink "$link"; nginx -t && systemctl reload nginx' ERR
nginx -t
systemctl enable --now nginx
systemctl reload nginx
certbot certonly --webroot -w /var/www/charcha-acme --agree-tos --register-unsafely-without-email --non-interactive -d "$site" --deploy-hook 'systemctl reload nginx'
cat >>"$conf" <<NGINX
server {
 listen 443 ssl;
 server_name $site;
 ssl_certificate $cert/fullchain.pem;
 ssl_certificate_key $cert/privkey.pem;
 location / {
  proxy_pass http://127.0.0.1:4850;
  proxy_set_header Host \$host;
  proxy_set_header Range \$http_range;
  proxy_cache off;
  proxy_buffering off;
 }
}
NGINX
nginx -t
systemctl reload nginx
systemctl enable --now certbot.timer
curl -fsS --resolve "$site:443:127.0.0.1" "https://$site/reels.json" -o /dev/null
trap - ERR
