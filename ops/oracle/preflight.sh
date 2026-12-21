set -euo pipefail
site=$1
required=$2
[[ $(id -un) = ubuntu && $(uname -m) =~ ^(x86_64|aarch64)$ ]]
source /etc/os-release
printf 'VM: %s | %s | %s\n' "$(hostname)" "$PRETTY_NAME" "$(uname -m)"
[[ $ID = ubuntu && $VERSION_ID =~ ^(22.04|24.04)$ ]] || { echo 'Requires Ubuntu 22.04 or 24.04'; exit 1; }
sudo -n true
command -v systemctl >/dev/null
for p in /opt /var/lib /home/ubuntu; do
 free=$(df -PB1 "$p" | awk 'END{print $4}')
 echo "$p: $free bytes free, $required required including installation reserve"
 ((free >= required)) || { echo 'Insufficient storage. Stop and arrange private archiving before deployment.'; exit 1; }
done
for p in /opt/charcha-oracle /var/lib/charcha-oracle /etc/charcha-oracle.env /etc/nginx/sites-{available,enabled}/charcha-reels /etc/systemd/system/charcha-oracle-*.service; do
 if sudo test -e "$p"; then echo "Occupied: $p. No existing installation will be replaced."; exit 1; fi
done
if systemctl is-active --quiet charcha-flow || systemctl is-enabled --quiet charcha-flow 2>/dev/null || sudo test -d /opt/charcha-flow/data/flow/jobs; then
 echo 'Existing Oracle worker or library detected. Reconcile existing work before switching.'; exit 1
fi
if [[ -e /tmp/.X99-lock ]] || ss -ltnH | grep -Eq ':(4848|4850|9222|5900|6080) '; then echo 'A private service port or display is occupied.'; exit 1; fi
if ss -ltnH | grep -Eq ':(80|443) ' && ! systemctl is-active --quiet nginx; then echo 'Existing non-nginx web server: preserve it; arrange a dedicated reverse proxy first.'; exit 1; fi
if command -v nginx >/dev/null; then
 sudo nginx -t
 conf=$(sudo nginx -T 2>/dev/null)
 if grep -Fqi "$site" <<<"$conf" || ! grep -q 'include /etc/nginx/sites-enabled/' <<<"$conf"; then echo 'Hostname in use or custom nginx layout. Stop for review.'; exit 1; fi
fi
getent ahostsv4 "$site" | awk 'NR==1{print}' || { echo 'Gallery DNS missing'; exit 1; }
echo 'Preflight complete. No changes made.'
