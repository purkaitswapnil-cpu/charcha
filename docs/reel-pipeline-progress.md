# Reel pipeline: progress

Where the build stands, so it can be picked up at any point (the owner asked: build the whole structure, spend no
credits yet, and carry on after a usage limit).

## Done

- [x] Settings library: 24 places, 9 shot kinds, 11 product kinds (`lib/reels/settings.mjs`)
- [x] Formats: world, anywhere, tryon, gift, detail; hooks and call to action from the design's description (`lib/reels/formats.mjs`)
- [x] Jobs: plan, tasks, record, ingest (newest download), review, sheet, free preview, cut in 3 hook versions (`lib/reels/jobs.mjs`)
- [x] Editor: clips from any file, reversed shots, muted music (`lib/reels/clips.mjs` edit())
- [x] Detail screen against the product photo (`lib/reels/fidelity.mjs`): catches a wrong piece; small changes still need eyes
- [x] Flow helper, tested: settings, ingredient, prompt, open, download work; Generate needs a real click (`web/reels/flow-helper.js`)
- [x] CLI: settings, formats, job … (`lib/reels/cli.mjs`)
- [x] Studio page and API (`web/reels/studio.html`, `lib/reels/api.mjs`, server.mjs): plan, shots, review buttons, preview, cut
- [x] Guide (`docs/reel-pipeline.md`)
- [x] Prompts keep every metal part's colour (a gold charm came back as a pearl in 3 of 6 photos)

- [x] Hand-off without Save: `cf.send()` → Charcha's `/api/reels/receive`, only from flow.google.com (owner approved)
- [x] Clips too: `send()` catches Flow's own 1080p download in the page (the pane saved downloads nowhere)
- [x] Real clips get longer holds and a chosen moment per shot (`edit.clip: { from, beats, speed }`)

## Dry run: job `b04-0970-world-beach-mxf3lq1e` (marigold moon, one place many angles, beach), 0 credits

- 9 photos made free in Flow, sent straight into the job, reviewed: 3 redone (the gold bead had turned into a
  white pearl; the prompts now keep every metal part's colour), all 9 approved
- free preview cut: `out/reels/b04-0970/b04-0970-world-beach-mxf3lq1e-preview.mp4` (11.3 s)

## First real reel: same job, 90 credits (owner's go)

- 9 Veo 3.1 Lite clips, 1080p, two generating at a time, each sent into the job by `cf.send()`
- 8 approved; s06 (held) marked redo: Veo turned the corner mark into a bright sparkle that drifts (10 credits to
  redo, needs the owner's OK); s01 covers the same shot
- cut: 3 hook versions, 22.5 s each, 1080×1920, without music (the owner adds music and voice), sound effects at
  −15 LUFS: `out/reels/b04-0970/b04-0970-world-beach-mxf3lq1e-hook{1,2,3}-nomusic.mp4`

## Automatic (owner: "fully automated", from next week without Claude)

- [x] Clip judge: the bright-mark flaw (both kinds: long thin sparkle, solid white diamond) — flags exactly the 2
  flawed clips out of 22 made so far; best stretch per clip; the opener is the strongest clip (`lib/reels/judge.mjs`)
- [x] Cut uses the judge: automatic cut of the beach job, 18.8 s, opens on the hand lifting the earring
- [x] Run: project → upload → photos (3 tries) → clips (2 tries, credit cap) → cut (`lib/reels/agent.mjs`), simulated
  end to end with real files
- [x] Chrome extension *Charcha for Flow* (`extension/`): real clicks through Chrome's debugger, upload without a
  file dialog, files caught in the page. Tested in Flow by hand: settings (Nano Banana 3, 2K, 9:16), ingredient,
  prompt, generate, rename, photo sent (2K, 5.8 MB), upload, new project
- [x] Reel studio: Make it, credit limit, live progress, Resume / Stop / Change the limit
- [x] `Make Reels.cmd`, guide `docs/reels-automatic.md`
- [ ] Charcha must accept the extension's requests from flow.google.com (`/api/reels/agent/*`): needs the owner's OK
- [ ] First automatic reel end to end (needs the extension loaded in the owner's Chrome, and credits)

## Next
- [ ] "anywhere" format: keep the piece in the same spot on screen across places (match cuts)
- [ ] Better detail check (a small image-embedding model would need a download: ask first)
- [ ] Formats from the reel study (24 of 1,000 reels studied; needs the owner signed in to Instagram in the browser pane)
- [ ] Try uploading the product photo into Flow without drag-and-drop
