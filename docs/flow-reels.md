# Google Flow Reel Automation (Nisha & Sashi)

Self-hosted daily and ad-hoc reel pipeline for **Nisha & Sashi** in Hindi, using Google Flow browser automation, Winniee's ~2.4k resin jewellery renders, Telegram approvals, and Charcha's Instagram Graph API publisher. Runs 100% independently on your Windows laptop or Oracle server.

## How it works

1. **Daily script + AI critic (`FLOW_DAILY_TIME`, default 09:00 IST):** Gemini 2.5 Flash writes a 3–4 scene Hindi reel script continuing Nisha & Sashi's serial story (`data/flow/story-bible.json`). Every `FLOW_PROMO_EVERY` reels, it picks a fresh Winniee resin jewellery render from `data/new/index.json` (or `https://charcha.129-225-106-30.sslip.io/new/index.json`). A second Gemini critic pass scores Hindi dialogue naturalness, character voice, serial progression, and product fit, auto-refining once if any score is below 7/10.
2. **Telegram approval:** The bot sends you the draft script, AI Review scores, and selected jewellery photo with **Approve & Make Reel**, **Edit Script**, **Regenerate**, and **Skip** buttons.
3. **Ad-hoc reels anytime:** Message the bot `/reel <idea>` or `/promo <jewellery keyword>` (for example `/promo rose earrings`) to generate and approve an on-demand reel.
4. **Credit gate:** Before every paid click the driver checks one output, displayed price, remaining Google credits and Charcha's local caps. It stops on ambiguous or missing information. Set Flow to one output first. For the English UI the expected labels are like `1 output`, `10 credits`, `1,000 credits remaining`. If necessary, set `outputCount`, `generationCost` and `creditBalance` to CSS selector strings in `data/flow/selectors.json`. The matched labels must still be readable. Live labels need verification before relying on this driver.
5. **Final review:** Gemini receives a reduced-resolution copy of the full video with its audio plus the product reference if available. A missing, invalid, failed or sub-90 review holds publishing. Recheck uses Gemini quota, not Flow. Each scene retry requires a fresh tap and reuses other saved scenes. Verify Flow history before resuming a failed download; a missing local file does not prove generation failed.
6. **Final decision:** In Telegram approve the latest reviewed take to save it or, with publishing enabled, approve and publish. No draft approval alone posts a reel. Only final approval updates canon. Use one bot instance per workspace.

## Local films and spend controls

Run `npm run flow:studio`, choose **Faceless Ads & Quality** (for standalone Winniee shortlist reels with Hindi voiceover, MP4 export, and your 10-reel first-rating tracker) or **Product films** (8-second silent/chime studies).

### Faceless standalone ads (zero Replit runtime)

- **Shortlist to MP4:** `POST /api/flow/faceless` or Telegram `/faceless [keyword]` picks from your ❤️ Shortlist, runs the standalone faceless ad script + critic (no Nisha/Sashi characters or manufacturing polls), synthesizes Hindi voiceover locally, composites original catalogue jewellery renders, and renders a 720×1280 H.264/AAC MP4 with deterministic technical QC (`ffprobe`, `blackdetect`, `volumedetect`).
- **Free Hindi voices:** Set `FLOW_TTS_PROVIDER=piper` with `FLOW_PIPER_MODEL=/path/to/hi_IN-priyamvada-medium.onnx` (100% offline, MIT-licensed) or `FLOW_TTS_PROVIDER=edge` (`hi-IN-SwaraNeural`). Paid Gemini TTS / Nano Banana image API calls stay paused unless you explicitly set `FLOW_ALLOW_PAID_API=1`.
- **Pause-and-notify & optional Modal fallback:** If Google Flow, Gemini, Nano Banana, or TTS cannot run unattended, Charcha marks the job `paused`, records the exact reason, and notifies Telegram without switching to a paid fallback. If you want an optional open-weights fallback using Modal's monthly credits, deploy `tools/modal_fallback.py` (`python -m pip install modal && python -m modal setup && python -m modal deploy tools/modal_fallback.py`) and add `MODAL_IMAGE_URL` and `MODAL_LLM_URL` to `.env`.
- **Dual review & gated publishing:** Watch and download MP4s in Charcha Studio (`GET /api/flow/reel-video?id=<jobId>&download=1`) or Telegram. Instagram publishing stays blocked until you explicitly approve the finished reel and confirm publish.
- **10-Reel First-Rating Ledger (`data/flow/ratings.jsonl`):** Log your 0–100 rating in Studio or via `/rate <jobId> <score> <approve|revise|reject> [note]`, and check `/scores`. Only your first human rating per distinct reel counts toward the 10-reel window (baseline 72/100 → target 90+, max 2 below 90). AI pre-check scores never enter `ratings.jsonl`.

### Daily Winniee drafts on Modal

The separate Modal draft service uses the existing `winniee-charcha-secrets` secret for Gemini and Telegram. It creates one CPU-only draft per day from an explicitly approved product shortlist, uses Leda Hindi TTS and catalogue photos, and sends each draft to Telegram for approval and a human first rating. Instagram publishing and paid image/video APIs are not included. With no Pexels key, story scenes use catalogue crops instead of stock footage.

1. Before deploying, set Modal's out-of-pocket spend limit to **$0**. The Starter plan includes monthly compute credits, but usage beyond included credits can be billed.
2. Add `MODAL_ZERO_SPEND_CONFIRMED=yes` and `GEMINI_UNBILLED_CONFIRMED=yes` to the existing Modal secret. The second flag is only valid while the Google project used by `GEMINI_API_KEY` has no billing account. Do not replace or recreate the existing secret.
3. Run **Deploy Winniee Cloud.cmd** once from the Charcha folder. It signs in locally with the Modal CLI, deploys the functions, syncs the Charcha shortlist and first-rating ledger, connects the existing Telegram bot, and prints a credential-presence preflight. It does not start daily generation.
4. In Telegram, run `/shortlist <approved-product-id> ...` with fresh catalogue IDs, then `/resume`. The schedule is 10:00 India time. `/pause` disables it; `/scores` shows human ratings. It pauses if an earlier draft has no rating, a provider fails, the shortlist is exhausted, a spend guard is absent, or the ten-rating window is reached.
5. Run **Start Winniee Cloud Review.cmd** to open Charcha Studio and sync cloud drafts and ratings every 15 minutes. Closing the local sync window stops this bridge; Telegram review and the cloud schedule remain independent.

Keep both zero-spend settings in place. The cloud app checks for them but cannot independently verify Google or Modal billing. If the hard out-of-pocket cap is unavailable or the preflight fails, leave `/resume` off.

Run `npm run flow:studio`, choose **Animate · 0 credits** or **Product films**. Requires Python 3, Pillow 11+ with WebP and WOFF2 support, FFmpeg and the bundled web fonts. Local rendering uses catalogue artwork (downloaded if needed), procedural backgrounds and synthesized audio. It does not use Google Flow. Automatic style selection rotates the last two looks; set an explicit style to override. Missing styled or model views fall back to the selected design. A hook adds its duration. Preview-only films stay local; opt into Gemini review and Telegram separately. Keep the bot running for button actions.

Optional `.env` settings: `FLOW_DAILY_LOCAL=1` selects a daily standalone film from the shortlist; default is serial scripts. `FLOW_DAY_CAP=50`, `FLOW_MONTH_CAP=500`, `FLOW_SCENE_CAP=10`, `FLOW_RESERVE=100`. The scheduler switches to local when the remaining local budget cannot cover one maximum-price scene. Calendar limits use the configured time zone. Attempts are recorded before clicking in `data/flow/credit-attempts.jsonl`; this conservative estimate excludes external use, refunds and Gemini API costs. It is not a Google balance. Configure only one spending machine.

## One-time setup (easiest way)

Double-click **Setup Flow Bot.cmd** (or run `npm run flow:setup`). It asks for your Gemini API key, Telegram bot token, and Google Flow project URL, **automatically detects your Telegram chat ID** when you send one message to your bot, saves `.env`, runs the preflight check, and opens Google Flow so you can sign in once.

To run locally on Windows afterwards, double-click **Start Flow Bot.cmd** (or run `npm run flow`).

## Manual setup

1. Copy `.env.example` to `.env` and fill in:
   - `GEMINI_API_KEY` (free key from Google AI Studio)
   - `TELEGRAM_BOT_TOKEN` (from `@BotFather`) and `TELEGRAM_CHAT_ID`
   - `FLOW_PROJECT_URL` (the exact URL of your Google Flow project where Nisha & Sashi are saved)
   - Optional for Instagram auto-posting: `IG_ACCESS_TOKEN`, `PAGES_DIR`, `PAGES_URL`, and `FLOW_AUTO_POST=1`
2. Verify dependencies and catalog access:
   ```bash
   npm run flow:check
   ```
3. Sign into your Google AI Pro account once in the persistent browser profile:
   ```bash
   npm run flow:login
   ```
   Sign in, open your Nisha & Sashi project, then close the browser window. The session is saved under `data/flow/browser-profile/` (gitignored).
4. Start the always-on bot & daily scheduler locally:
   ```bash
   npm run flow
   ```
   `npm run flow` is a 24/7 daemon — you do not run it manually each day.

## Running 24/7 on your Oracle server

To keep the bot and daily scheduler live 24/7 even when your laptop is off:

1. Run `npm run flow:login` once on your laptop to save your Google Flow session in `data/flow/browser-profile/`.
2. Deploy and start the 24/7 `systemd` service on your Oracle server (`129.225.106.30`):
   ```bash
   bash ops/deploy-flow-oracle.sh
   ```
3. Useful management commands:
   - `bash ops/deploy-flow-oracle.sh status` — check service status
   - `bash ops/deploy-flow-oracle.sh logs` — view recent logs
   - `bash ops/deploy-flow-oracle.sh sync-login` — refresh the Google Flow login session if Google ever asks you to sign in again

## Using your signed-in Chrome account for Google Flow + Google Flow Music (recommended)

Google Flow (`https://flow.google.com/`) and Google Flow Music (`https://www.flowmusic.app/`) spend credits from your signed-in Google account. The most reliable way to automate both without Google flagging a fresh Playwright browser is **Chrome CDP mode**:

1. Double-click **Start Chrome for Flow.cmd** (launches your real Chrome with `--remote-debugging-port=9222` and opens both `flow.google.com` and `flowmusic.app`).
2. Sign into your Google account once in both tabs and verify your credits are visible.
3. Set `FLOW_CDP_URL=http://127.0.0.1:9222` in `.env` (and optionally `FLOW_MUSIC_ENABLED=1`, `FLOW_USE_FLOW_REVEAL=1`).
4. Run `npm run flow:check` to confirm Chrome CDP, Flow Video, and Flow Music are connected.
5. Generate tracks anytime via `npm run flow:music -- "Warm Indian acoustic guitar instrumental, 88 BPM"`, Telegram `/music <prompt>`, or Flow Studio (**Faceless Ads & Quality**). Every generated track is cached in `data/flow/music-library/` so future reels can reuse tracks at 0 extra credits when `FLOW_MUSIC_REUSE=1`.

> Note on Oracle Linux deployment: Chrome cookies encrypted on Windows (DPAPI) cannot be decrypted when copied directly to Ubuntu Linux. For 24/7 headless Linux runs, sign in directly on Linux (e.g., via X11/VNC) rather than copying a Windows `browser-profile/` folder.

## Hands-off daily Faceless Reels Autopilot

To run faceless Winniee reels automatically every day (shortlist → Gemini script+critic → free Hindi TTS → batched Google Flow story/reveal clips → Google Flow Music → FFmpeg 720×1280 render → Technical QC → Gemini Video QC → optional Instagram auto-publish + Telegram report):

1. Set these flags in `.env`:
   - `FLOW_DAILY_MODE=faceless`
   - `FLOW_CDP_URL=http://127.0.0.1:9222`
   - `FLOW_TTS_PROVIDER=auto` (uses Piper if installed, else `edge-tts`)
   - `FLOW_USE_FLOW_STORY=1` and/or `FLOW_USE_FLOW_REVEAL=1` (Google Flow credits)
   - `FLOW_MUSIC_ENABLED=1` and `FLOW_MUSIC_REUSE=1` (Google Flow Music credits + zero-credit cache reuse)
   - `FLOW_FACELESS_VIDEO_QC=1` and `FLOW_FACELESS_MIN_QC=90`
   - Optional full hands-off Instagram publishing: `FLOW_FACELESS_AUTOPUBLISH=1` + `FLOW_AUTO_POST=1` + `IG_ACCESS_TOKEN`, `PAGES_DIR`, `PAGES_URL`
2. Double-click **Start Faceless Autopilot.cmd** (starts Chrome CDP on `:9222` + starts the 24/7 bot), or trigger one reel immediately with `npm run flow:faceless`.
3. Control anytime from Telegram: `/faceless [keyword]`, `/music [prompt]`, `/daily`, `/pause`, `/resume`, `/status`, `/scores`.

## Customizing characters or Flow UI selectors

- **Character bible & brand rules:** Edit `data/flow/characters.json` (created automatically on first run with Nisha & Sashi in Hindi).
- **Google Flow UI changes:** If Google updates Flow's DOM, inspect any `debug-scene-*.png` screenshot in `out/flow/<job-id>/` and update CSS selectors in `data/flow/selectors.json` (or `data/flow/music-selectors.json` for Flow Music) without editing code.

