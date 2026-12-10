# Making reels automatically

Pick a product, a place and a way to tell it, press **Make it**, and Charcha and Google Flow make the reel on their
own: start photos, clips, checks, remakes and the cut, in three versions. Nobody has to watch.

## Once, to set it up

1. **The Charcha extension in Chrome.** Open `chrome://extensions`, switch on **Developer mode** (top right), press
   **Load unpacked** and choose the `extension` folder inside Charcha. It's called *Charcha for Flow*.
2. **Google Flow signed in** in that Chrome, with the Google AI Pro account.

## Each time

1. Double-click **Make Reels.cmd** in the Charcha folder. It starts Charcha if needed and opens the Reel studio and
   Google Flow in Chrome.
2. In the Reel studio: pick the **product**, the **place** (or places), the **way to tell it**, and press **Make it**.
   The box next to it is the most credits it may spend (empty: about a quarter more than planned, for remakes).
3. Leave the Flow tab alone. Chrome shows a bar saying *Charcha for Flow started debugging this browser*: that's
   the extension making the clicks Flow needs. A small green note in the corner of the Flow page says what it's doing.
4. The Reel studio follows along. When it says **Done**, the three reels are at the top of the job, and in
   `out/reels/<product>/`.

A 9-shot reel takes about 45–60 minutes: photos take seconds each, every clip a few minutes, then Flow makes its
1080p file, then the cut takes about 4 minutes.

## What it does, step by step

| Step | Where | Cost | Checked by | If it's wrong |
| --- | --- | --- | --- | --- |
| A Flow project for the reel | Flow | free | | |
| Upload the product photo | Flow | free | | |
| A start photo per shot (Nano Banana 3, 2K, 9:16) | Flow | free | the piece is compared with the product photo | made again, up to 3 times; then that shot is left out |
| A clip per shot (Veo 3.1 Lite, 8 s, sent as 1080p) | Flow | 10 credits | the bright-mark flaw, the piece's colour fading | made once more; then that shot is left out |
| The cut, 3 versions with different opening lines | the laptop | free | | |

The cut opens on the strongest clip (the most movement with the piece in view), uses each clip's best stretch,
whips between shots on the beat, ends on the gift reveal with *Comment WORD*, and adds sound effects. There's no
music: add your music and voice over it.

## Credits

Each clip is 10 credits. Photos are free, and Flow shows no charge for the 1080p file.

| Way to tell it | Clips | Credits | Length |
| --- | --- | --- | --- |
| One place, many angles | 9 | ~90–110 | ~20 s |
| Gift | 6 | ~60–70 | ~15 s |
| Detail (calm) | 5 | ~50–60 | ~12 s |
| Anywhere / Try-on, 3 places | 5 | ~50–60 | ~12 s |

2,500 credits a month is about 22–27 reels of the 9-clip kind. It never spends past the limit you set: a shot that
would pass it is left out, and **Change the limit** lets more in.

## When it stops

The Reel studio says why, in plain words, with a **Resume** button.

- **Flow said "unusual activity"** (or out of credits, or signed out): Flow refused. Wait (an hour, or until the
  next day for credits), sign in again if asked, then press Resume. It never tries to get around Flow's checks.
- **Flow is asking for an agreement**: look at the Flow tab, read it, accept it yourself if you want to, then Resume.
- **A clip was started but the page lost track of it** (the Flow tab was closed or reloaded mid-clip): the clip may
  be in the reel's Flow project already. Press Resume to make it again (10 more credits), or leave that shot out.
- **Charcha isn't running**: double-click Make Reels.cmd again. The job carries on where it was.

## Good to know

- Flow's marks stay. Every reel needs Instagram's **AI label** when you post it.
- The faint sparkle and "Veo" mark are never removed. A clip where Veo made the mark bright is left out instead.
- Only one reel is made at a time. Start the next when the first is done (or queue them: they're made in order).
- Making reels by hand still works: **Plan only** in the Reel studio, then the steps in `docs/reel-pipeline.md`.

## If Flow changes its page

The extension finds Flow's buttons by their names (*Start generation*, *Settings trigger*, *Select model family*,
*Add media menu*, *Add ingredients to the prompt box*, *Editable text*, the *Download* menu). If Google renames
one, the step fails with the name it couldn't find, and the run pauses after three tries. The names are all in
`extension/page.js`; change the one that moved, then press **Reload** on the extension in `chrome://extensions`.

## Where things are

| | |
| --- | --- |
| The run (what's next, remakes, the limit) | `lib/reels/agent.mjs` |
| Shots, prompts, places, ways to tell it | `lib/reels/settings.mjs`, `lib/reels/formats.mjs` |
| Clip checks and best moments | `lib/reels/judge.mjs` |
| Photo check | `lib/reels/fidelity.mjs` |
| The cut | `lib/reels/jobs.mjs` (cut, orderFor, recipeFor), `lib/reels/clips.mjs` (edit) |
| The extension | `extension/` (page.js does the Flow steps; worker.js the real clicks) |
| A job's files | `data/reels/jobs/<job>/` (job.json, photos/, clips/) |
| The reels | `out/reels/<product>/` |
