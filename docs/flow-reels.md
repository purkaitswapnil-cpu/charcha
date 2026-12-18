# Google Flow Reel Automation (Nisha & Sashi)

Self-hosted daily and ad-hoc reel pipeline for **Nisha & Sashi** in Hindi, using Google Flow browser automation, Winniee's ~2.4k resin jewellery renders, Telegram approvals, and Charcha's Instagram Graph API publisher. Runs 100% independently on your Windows laptop or Oracle server.

## How it works

1. **Daily script + AI critic (`FLOW_DAILY_TIME`, default 09:00 IST):** Gemini 2.5 Flash writes a 3–4 scene Hindi reel script continuing Nisha & Sashi's serial story (`data/flow/story-bible.json`). Every `FLOW_PROMO_EVERY` reels, it picks a fresh Winniee resin jewellery render from `data/new/index.json` (or `https://charcha.129-225-106-30.sslip.io/new/index.json`). A second Gemini critic pass scores Hindi dialogue naturalness, character voice, serial progression, and product fit, auto-refining once if any score is below 7/10.
2. **Telegram approval:** The bot sends you the draft script, AI Review scores, and selected jewellery photo with **Approve & Make Reel**, **Edit Script**, **Regenerate**, and **Skip** buttons.
3. **Ad-hoc reels anytime:** Message the bot `/reel <idea>` or `/promo <jewellery keyword>` (for example `/promo rose earrings`) to generate and approve an on-demand reel.
4. **Google Flow + ffmpeg + Visual QC:** On approval, Playwright drives your logged-in Google Flow profile, downloads clips, and stitches a 9:16 `reel.mp4` + `cover.jpg` with ffmpeg. Before auto-posting, Gemini 2.5 Flash vision inspects 3 extracted keyframes (comparing against the Winniee jewellery render on promo reels) — if it spots distortion, it holds auto-posting and sends a **Post Anyway** button to Telegram.
5. **Instagram auto-post & serial memory:** Logs the episode into `data/flow/story-bible.json`, sends the finished MP4 to Telegram, and (when `FLOW_AUTO_POST=1` and Instagram credentials are set) publishes it directly as an Instagram Reel.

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

## Customizing characters or Flow UI selectors

- **Character bible & brand rules:** Edit `data/flow/characters.json` (created automatically on first run with Nisha & Sashi in Hindi).
- **Google Flow UI changes:** If Google updates Flow's DOM, run with `FLOW_HEADLESS=0 npm run flow` to watch it live, inspect any `debug-scene-*.png` screenshot in `out/flow/<job-id>/`, and update CSS selectors in `data/flow/selectors.json` without editing code.
