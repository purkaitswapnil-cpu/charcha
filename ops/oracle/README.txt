CHARCHA — WINDOWS TO ORACLE (fresh installation only)

Run from Windows CMD in the existing Charcha folder. Requires Node 22+, tar and
Windows OpenSSH. Use a private, single-owner Ubuntu 22.04 or 24.04 VM (x64 or
Arm64), ubuntu account with passwordless sudo. No server credentials in chat.
The archive adds Oracle.cmd and OracleKit only. It does not replace Windows
Charcha, change .env, or upload your browser session.

1. Verify the VM and its SSH host fingerprint independently in Oracle before
   trusting it in Windows OpenSSH. The installer requires a known host key.
   Defaults match the old guide (129.225.106.30, %USERPROFILE%\.ssh\avid_oracle).
   You can set ORACLE_IP, ORACLE_SITE (hostname only, no scheme) and FLOW_SSH_KEY
   (local path only) in CMD. Otherwise OpenSSH's normal identity selection applies
   if the default file doesn't exist. Keep these settings consistent for every step.
   Default proposed DNS: reels.<dash-separated-IP>.sslip.io. A dedicated domain
   with an A record is preferable. No AAAA record unless IPv6 is configured.
   Allow private SSH only from trusted addresses; public ingress TCP 80 & 443 only
   for the gallery. Do NOT open 4848, 4850, 5900, 6080 or 9222 to the network.

2. Oracle.cmd check
   Read-only checks: VM, access, OS, disk, DNS, existing services and local
   eligible IDs. If wrong, missing approvals, insufficient space, existing work
   or another proxy, STOP. Don't overwrite or delete anything. If storage is low,
   consider a private Google Drive archive with explicit authorization and verify
   a downloaded copy before retiring any original. Drive is not a public host.

3. Finish current work. Send /pause, stop Windows Studio, scheduled starts,
   Telegram polling and any Modal automation using this token. Do not send more
   bot commands until activation. No webhook is deleted. Then:
   Oracle.cmd install
   Confirm IP only after reviewing count. Installs dependencies, Node 22,
   Playwright Chromium, FFmpeg, fonts, Python rendering + Edge TTS, Xvfb and
   nginx/certbot. Uses new /opt/charcha-oracle and /var/lib/charcha-oracle,
   never replaces an existing install. Approved final media, decisions, ratings,
   shortlist, credit ledger and Telegram offset transfer; not unfinished jobs.
   Private backups: CharchaBackup-* in Windows home and charcha-stage-* in
   ubuntu's home. Keep these private. Never post these files or your .env.
   Selected provider settings go separately over SSH to root-only
   /etc/charcha-oracle.env. This includes existing Gemini and stock API keys,
   Telegram token/chat ID, provider choices and existing paid API permission.
   No Instagram posting, webhook takeover or new paid permission. Default Edge
   voice if no preference; if using local Piper, install Linux model separately
   or choose Edge before deployment. Hybrid needs a reachable Winniee catalog.
   Deployment is single-use. If interrupted, inspect the failed step; do not
   force a reinstall over data. Keep Windows originals until verification.

4. Oracle.cmd login
   Create a temporary VNC password at the SSH prompt. Use the printed localhost
   URL to connect. Sign in directly on Oracle in both tabs, verify the intended
   project, credits and one-output setting. Close tunnel with Ctrl+C. Repeat
   when Google requests sign-in. No cookies are transferred. If Google blocks
   a login, stop and use Google's normal verification; don't disable protections.
   Oracle.cmd studio
   With the SSH window open use http://127.0.0.1:4848/flow.html for Studio and
   http://127.0.0.1:4850/ for private review of what will become public.
   Verify approved count, playback, seeking and captions. Reject/revise anything
   you don't want public. Close this tunnel with Ctrl+C. Services stay running.

5. Oracle.cmd status
   Check controls and providers. Worker should still be inactive. Only after
   Google login and stopping all other bot consumers:
   Oracle.cmd activate
   Confirm SWITCH. Send /status from Telegram and verify one response. Daily
   generation remains PAUSED. Only send /resume when you want scheduled runs
   and understand the provider costs. /pause pauses scheduling, not the bot.
   If switching to a different bot, do not reuse the old Telegram offset; review
   the state with the worker stopped. Do not discard pending requests blindly.

6. Oracle.cmd publish
   Only after PRIVATE review. Confirm the exact hostname for nginx, public
   playback of all current and future final approvals, and Let's Encrypt terms.
   Certificate issuance is public and subject to DNS and CA rate limits. If
   issuance fails, check DNS/firewalls, nginx config and certificate state before
   retrying. Do not expose the Studio as a workaround.
   Oracle.cmd verify
   Checks HTTPS, private route isolation and byte seeking on an approved MP4.
   With no jobs running use Oracle.cmd restart to restart browser/Studio/gallery,
   then verify again. For reboot testing reboot from Oracle when idle, run status
   and verify, and confirm Telegram still answers. Test withdrawal on a disposable
   approved reel: revise it in Studio, reload its share and media links. After
   approval confirm playback. Turn off Windows and repeat from mobile data, then
   send /status. Keep the original backup until all checks pass.

7. Oracle.cmd stop disables Oracle polling. Oracle.cmd rollback unlinks this
   installation's nginx site and disables only its services. VM packages, certs,
   credentials and persistent files remain, including approvals made on Oracle.
   If installation stopped before the services existed, no worker was enabled.
   Never run two bots. Reconcile newer Oracle jobs, offset and spending with
   Windows before restarting the old bot. Keep a backup of both sides.

Optional private Modal inference: read OracleKit/docs/modal.md before enabling.
Disabled by default. If enabled, install transfers proxy credentials over SSH.
For existing VMs use the staged upgrade in that guide, not a fresh install.
