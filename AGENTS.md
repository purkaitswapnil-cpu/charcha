# Charcha: notes for the coding agent

Read this first. It's the handoff from the previous agent (Claude), written for whoever carries on: Gemini in
Antigravity, or anyone else. The owner runs Winniee (jewellery, mostly resin earrings) and is not a programmer:
explain in plain words, ask before anything that spends money or credits, and do the work rather than describing it.

Charcha is a Node app on the owner's Windows laptop (`node server.mjs`, http://localhost:4848, `Start Charcha.cmd`).
`README.md` covers the app as a whole. This file covers the part in active development: **product reels**.

## The goal

The owner picks a product, a place (beach, mountain, inside a plane…) and a way to tell it, presses one button, and
gets reels that sell, made without anyone watching. Reels are made from the product photo with Google Flow on the
owner's Google AI Pro plan (2,500 Flow credits a month, no API key), then cut on the laptop.

Owner's rules, from their own words. Keep to them:

- **Real-looking only.** No cartoon props, nothing that looks pasted on. The piece must stay exactly as designed.
- **Reels must sell.** A hook in the first second, real motion, variety (many shots, many camera moves), a clear call
  to action. They rated the first real reel 50/100. Their target is the 90/100 reels they study on Instagram.
- **Credits only with the owner's OK.** Start photos are free. Clips cost 10 credits each. Every automatic job has a
  credit limit the owner sets.
- **Never remove or hide Flow's or Veo's marks.** A clip where Veo made the mark bright is dropped, never edited.
  Every reel needs Instagram's AI label when posted.
- **Never work around Flow's own checks.** If Flow says "unusual activity", stop and wait. One generation at a time.
- **Music and voice-over are the owner's job.** Reels are cut on a beat grid, without music, with sound effects.
- The 1,000-reel study (`docs/reel-study.md`, 24 done) continues later with Claude. Build on the 24 for now.

## Where it stands (10 Dec 2026)

Done and tested:

- **Planning** (`lib/reels/settings.mjs` 24 places and 9 shot kinds, `lib/reels/formats.mjs` 5 ways to tell it,
  `lib/reels/jobs.mjs` jobs): shots, photo and motion prompts, three opening lines, "Comment WORD" ending.
- **Clip judge** (`lib/reels/judge.mjs`): finds Veo's bright-mark flaw in both forms (a long thin white sparkle,
  or the mark turned solid white). Across the 22 clips made so far it flags exactly the 2 bad ones. It also picks
  each clip's best stretch and the strongest clip to open on.
- **Cut** (`jobs.mjs` `cut`, `orderFor`, `recipeFor`; `lib/reels/clips.mjs` `edit`): three versions, opening on
  the strongest clip, whips on the beat, the gift reveal reversed at the end, sound effects, −15 LUFS, 1080×1920.
  The first real reel: `out/reels/b04-0970/b04-0970-world-beach-mxf3lq1e-hook{1,2,3}-nomusic.mp4`. An automatic
  cut of the same clips: `...-autotest-hook*-nomusic.mp4`.
- **The runner** (`lib/reels/agent.mjs`): project, upload, photos (up to 3 tries), clips (up to 2 tries, never
  past the credit limit), cut. State lives in `job.auto`, so it survives reloads and restarts. Tested in a full
  simulation with real files.
- **Chrome extension "Charcha for Flow"** (`extension/`). `page.js` runs in the Flow page and does each step;
  `worker.js` makes the real clicks and typing through `chrome.debugger`; `bridge.js` connects the two.
  Tested by hand in Flow: settings (Nano Banana 3, 2K, 9:16), ingredient, prompt, Generate, rename, photo sent,
  upload with no file dialog, new project.
- **Server** (`server.mjs`, `lib/reels/api.mjs`): Flow pages may call only `/api/reels/agent/*` and
  `/api/reels/receive` (the owner approved this narrow exception; don't widen it without asking).
  Other origins get 403, as does Flow calling anything else.
- **Reel studio** (`web/reels/studio.html`, http://localhost:4848/reels/studio.html): Make it, credit limit, live
  progress, Resume / Stop / Change the limit. Also a by-hand path (Plan only).
- **Guides**: `docs/reels-automatic.md` (for the owner), `docs/reel-pipeline.md` (by hand),
  `docs/reel-pipeline-progress.md` (checklist).

Not yet tested:

1. **The extension in the owner's real Chrome.** `worker.js`'s real clicks have never run (they couldn't run in
   the test browser). A free test job is waiting: `b04-0970-tryon-beach-mxh1fgt1` (try-on, beach, credit limit 5).
   With the extension loaded and Flow open and signed in, it should make a Flow project, upload the product photo,
   make 3 free photos, then pause with "Only 0 clips came out right" because the limit is below one clip. That
   proves everything except clips, at no cost.
2. **An automatic clip.** After step 1 passes, raise that job's limit to 30 in the Reel studio (owner's OK: about
   30 credits) and press Resume.
3. Renaming the Flow project (non-fatal if it fails).

How to load the extension: `chrome://extensions` → Developer mode → Load unpacked → the `extension` folder. After
changing a file in it, press the reload arrow on the extension's card, then reload the Flow tab.

## Next, in order

1. Run the two tests above. Fix what breaks. The Flow tab shows a small note at the bottom left with each step,
   and the Reel studio's "What happened" log has every step and failure.
2. Make better reels, toward 90/100: faster energy (speed ramps, punch-ins, whip pans), more shot variety, the
   strongest moment first. Look at the reels before claiming they're better.
3. The "anywhere" format: keep the piece in the same spot on screen while the place changes every beat (match cuts).
4. The photo check (`lib/reels/fidelity.mjs`) misses small changes, like a gold bead turned into a pearl. Prompts now
   ask to keep every metal part's colour, and that has held so far.

## Things learned the hard way about Google Flow

- **Generate needs real input.** A script's `.click()` on *Start generation* does nothing. Renaming a title also
  needs real typing. That's why `worker.js` uses `chrome.debugger` (`Input.dispatchMouseEvent`, `insertText`).
- **Menus** (the model menu, *Select model family*) open on real pointer input. Radios (Image/Video, Frames,
  9:16, x1) accept a script click.
- **Flow keeps only the tiles in view on the page.** A new generation shows up as a different newest tile, not a
  longer list (`newHead()` in `page.js`).
- **Clip files can't be fetched by a page script** (Google storage refuses the cross-site read). Flow's own
  *Download → 1080p* (upscaled first, a minute or two, one at a time) builds the file in the page. `page.js` keeps
  it via `URL.createObjectURL` and sends it to Charcha. In the test browser, downloads went nowhere.
- **Uploads**: Flow's *Add media → Upload* calls `input.click()` on a file input. `page.js` hands over the product
  photo instead of opening the dialog. Flow names the tile after the file.
- **Trusted Types**: Flow's page won't load scripts from elsewhere or run `eval`. The extension's content script
  runs in the page (`"world": "MAIN"`) at `document_start`.
- **Queuing fast gets "unusual activity"**, and the generation is refunded. One at a time.
- **Models**: Nano Banana 3 is free, 2K, 9:16, and keeps the piece best. Use it for start photos (fallback
  Nano Banana 2.1). Veo 3.1 Lite: 8 s, 720p made, 10 credits, 1080p download. It sometimes brightens the corner mark.
- A Flow tab used by a person at the same time as the extension will confuse it. One Flow tab makes a reel.

## Working on the code

- Node 26, ES modules, no build step. `npm test` runs `node --test` (109 tests, all passing on 10 Dec).
- `node lib/reels/cli.mjs job list | show <id> | cut <id> [--mute]` and more (run it with no arguments for the list).
- ffmpeg comes from Python's imageio (`ffmpeg()` in `lib/paths.mjs`); there's no ffprobe (`probe()` in
  `lib/reels/clips.mjs` reads ffmpeg's own report). Images use `sharp` (`borrow('sharp')`).
- Job files: `data/reels/jobs/<job>/` (job.json, photos/, clips/, `*.judge.json`). Reels: `out/reels/<product>/`.
- After changing server code, restart Charcha (close its window, run `Start Charcha.cmd` or `Make Reels.cmd`).
- The work is on git branch `product-reels`. Commit only when the owner asks. Don't push without asking.
- Write for the owner in plain words: short sentences, no jargon, what happened and what they need to do.
