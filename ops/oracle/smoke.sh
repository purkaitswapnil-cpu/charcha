#!/bin/bash
# Local acceptance test for the packaged Node CLI. SSH and SCP are stand-ins;
# no contact with Oracle or live credentials. Run from the Charcha source root.
set -euo pipefail
python3 ops/oracle/package.py
work=$(mktemp -d)
trap 'kill ${studio:-} ${gallery:-} 2>/dev/null || true; rm -rf "$work"' EXIT
unzip -qq ../generated-artifacts/charcha-oracle.zip -d "$work"
cd "$work"
export HOME=$work PATH="$work:$PATH" ORACLE_IP=127.0.0.1 ORACLE_SITE=localhost.localdomain
cat > ssh <<'SH'
#!/bin/bash
set -eu
case "${!#}" in
  'bash -s -- '*) grep -q 'Preflight complete' ;;
  'umask 077;'*) : ;;
  'cd charcha-stage-'*) grep -q '^FLOW_FACELESS_PIPELINE=hybrid$' ;;
  *) exit 5 ;;
esac
SH
cat > scp <<'SH'
#!/bin/bash
set -eu
for file; do
 case "$file" in
 */runtime.tgz) tar -xzf "$file" -C vm ;;
 */library.tgz) tar -xzf "$file" -C vm ;;
 esac
done
SH
chmod +x ssh scp
mkdir -p vm lib/flow
touch lib/flow/daemon.mjs
printf 'GEMINI_API_KEY=fixture\nTELEGRAM_BOT_TOKEN=fixture\nTELEGRAM_CHAT_ID=fixture\n' > .env
# Resolve only loopback, without depending on a localhost.localdomain entry.
printf 'const d=require("node:dns/promises");d.lookup=async()=>[{address:"127.0.0.1"}];require("node:module").syncBuiltinESMExports();' > fixture.cjs
node -r ./fixture.cjs OracleKit/ops/oracle/windows.mjs check
printf '127.0.0.1\n' | node -r ./fixture.cjs OracleKit/ops/oracle/windows.mjs install
cd vm
test ! -e .env && test -f ops/oracle/worker.service || exit 1
for f in ops/oracle/*.sh; do bash -n "$f"; done
node ops/oracle/library.mjs library
node --input-type=module -e "import './lib/flow/daemon.mjs'; import './ops/oracle/ready.mjs'"
PORT=4980 node server.mjs & studio=$!
GALLERY_PORT=4981 node gallery/server.mjs & gallery=$!
sleep 2
curl -fsS http://127.0.0.1:4980/flow.html -o /dev/null
test "$(curl -fsS http://127.0.0.1:4981/reels.json)" = '[]'
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4981/flow.html)" = 404
echo 'Package smoke checks passed.'
