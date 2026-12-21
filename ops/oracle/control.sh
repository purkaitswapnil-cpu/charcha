#!/bin/bash
set -euo pipefail
cd /opt/charcha-oracle
units=(charcha-oracle-{chrome,studio,gallery})
worker=charcha-oracle-worker
check() {
 sudo systemd-run --quiet --wait --pipe --collect --uid=ubuntu --working-directory="$PWD" \
  -p EnvironmentFile=/etc/charcha-oracle.env \
  --setenv=CHARCHA_DATA=/var/lib/charcha-oracle/data --setenv=CHARCHA_OUT=/var/lib/charcha-oracle/out \
  --setenv=FLOW_CDP_URL=http://127.0.0.1:9222 --setenv=PYTHONPATH="$PWD/python" \
  --setenv=PATH="$PWD/node/bin:$PWD/python/bin:/usr/local/bin:/usr/bin:/bin" \
  "$PWD/node/bin/node" "$PWD/ops/oracle/ready.mjs" "$1"
}
case "$1" in
  login) exec bash ops/oracle/login.sh ;;
  status)
    for name in "${units[@]}" "$worker"; do echo "$name: $(systemctl is-active "$name" || true)"; done
    df -h /var/lib/charcha-oracle
    curl -fsS http://127.0.0.1:4848/flow.html -o /dev/null
    curl -fsS http://127.0.0.1:4850/reels.json -o /dev/null
    check status ;;
  activate)
    if systemctl is-active --quiet "$worker"; then echo 'Already running.'; exit 1; fi
    if systemctl is-active --quiet charcha-flow; then echo 'Legacy worker active'; exit 1; fi
    check activate
    sudo systemctl enable --now "$worker"
    sleep 4
    systemctl is-active "$worker" ;;
  stop) sudo systemctl disable --now "$worker" ;;
  publish) sudo bash ops/oracle/site.sh "$2" ;;
  rollback)
    sudo bash ops/oracle/site.sh "$2" off
    for name in "$worker" "${units[@]}"; do
      if [[ -f /etc/systemd/system/$name.service ]]; then sudo systemctl disable --now "$name"; fi
    done
    echo 'Oracle services stopped. Server data and archives retained. Reconcile decisions and spending before restarting the laptop bot.' ;;
  restart) sudo systemctl restart "${units[@]}"; sleep 6; bash ops/oracle/control.sh status ;;
  *) exit 2 ;;
esac
