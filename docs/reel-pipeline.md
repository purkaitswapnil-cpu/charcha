# Reel pipeline: choose a place and a product, get the reel

You pick a **product** (any of the 2,430 new designs), one or more **settings** (a beach, a mountain, inside a
flight, Diwali night… 24 so far, anything can be added) and a **format** (one place many angles, anywhere,
try-on, gift, detail). The pipeline plans the shots, makes them in Google Flow on your AI Pro plan, checks every
one against the real piece, and cuts the reel on the beat with words and sound, in three versions with different
hooks. No credits are spent until you have seen a free preview.

## The steps of a job

| Step | What happens | Costs |
| --- | --- | --- |
| 1. Plan | `job new` turns product + settings + format into shots: for each, a start-photo prompt, a move for the video model, its role (hook, montage, hero, end) and how it is cut. Hooks and the call to action come from the design's own description. | free |
| 2. Upload | The product photo goes into Flow once (Flow needs it as an ingredient). | free |
| 3. Photos | One start photo per shot, made in Flow's image model (Nano Banana 2.1) from the product photo. | free |
| 4. Review | Each photo is screened against the product (`lib/reels/fidelity.mjs`): an obvious mismatch is rejected; the rest go on a review sheet for eyes. Anything off is remade (free). | free |
| 5. Preview | The approved photos are moved in 3D on the laptop and cut exactly like the reel will be. You look at it. | free |
| 6. Go | You approve the credits (about 10 per shot with Veo 3.1 Lite). | — |
| 7. Clips | One 8-second Veo 3.1 Lite clip per shot, from its approved photo, downloaded at 1080p. | ~10 credits each |
| 8. Review | Each clip is checked (piece tracking, jumps, close-ups) and looked at. Bad ones are redone. | redo costs |
| 9. Cut | Three reels, one per hook, on the beat, with words and Earshot sounds, music muted or a track under it. | free |

## Commands

```
node lib/reels/cli.mjs settings                     # the places
node lib/reels/cli.mjs formats                      # the ways to tell a reel
node lib/reels/cli.mjs job new --product b04-0970 --setting beach --format world
node lib/reels/cli.mjs job new --product b04-0970 --setting beach,diwali,monsoon,rooftop --format anywhere
node lib/reels/cli.mjs job list
node lib/reels/cli.mjs job show <job>               # shots, states, what's next
node lib/reels/cli.mjs job tasks <job>              # the next Flow steps with their prompts
node lib/reels/cli.mjs job asset <job> --name <the product's name in Flow>
node lib/reels/cli.mjs job record <job> --shot s01 --what photo --data '{"state":"asked","title":"…"}'
node lib/reels/cli.mjs job ingest <job> --shot s01 --what photo --file newest   # takes the newest download
node lib/reels/cli.mjs job sheet <job>              # the review sheet
node lib/reels/cli.mjs job review <job> --shot s01 --what photo [--redo --note "…" --prompt "…"]
node lib/reels/cli.mjs job preview <job>            # the free preview
node lib/reels/cli.mjs job go <job>                 # approve the clips' credits
node lib/reels/cli.mjs job cut <job> [--mute] [--stand]   # the reels (--stand: photos stand in for missing clips)
```

The Studio page shows the same: `http://localhost:4848/reels/studio.html` (Charcha running).

## Driving Flow (the operator's part)

Flow has no API on the AI Pro plan, so the Flow steps are done in the browser pane, one at a time, at a person's
pace (Flow refuses generations that come too fast: "We noticed some unusual activity"). `web/reels/flow-helper.js`
is loaded into the Flow page (paste its text into the page's console or run it with the browser tool) and gives:

| Helper | Does |
| --- | --- |
| `cf.settings({ mode: 'image' })` / `cf.settings({ mode: 'video', type: 'frames', model: 'Veo 3.1 - Lite' })` | sets the generator |
| `cf.ingredient(name)` | adds a project asset as an ingredient (image mode) |
| `cf.start(name)` | sets a video's first frame |
| `cf.prompt(text)` | writes the prompt |
| `cf.ready()` | is Generate ready, with how much is in the box |
| (a real click on **Start generation**) | Flow only starts on a real click |
| `cf.newest()` | the newest tile and whether it's done |
| `cf.openAt(i)` then `cf.send({ job, shot, what })` | hands the full-size photo or clip straight into the job: no Save dialog |

`send()` posts to Charcha's one address that accepts Flow (`/api/reels/receive`, only from flow.google.com, only
into an existing job's shot; approved by the owner). Charcha must be running. Flow's page won't load scripts from
elsewhere, so the helper is pasted in.

Photos are read from the page. Clips can't be (Google's storage won't hand them to a page script), so for a clip
`send()` picks **Download → 1080p** in Flow's own menu and catches the file Flow builds in the page, before the
browser would save it, and posts that. The first 1080p download of a clip makes Flow upscale it (a minute or two,
one at a time); the file goes into the job by itself when Flow finishes. Nothing is re-encoded.

Uploading the product photo is still a person's drag-and-drop (the browser pane can't send files); a batch of
products can be dropped in at once.

## Known limits

- **Watermarks**: Flow puts a faint sparkle on every image and Veo adds "Veo" text in the corner; in India they
  can't be switched off. Don't remove them; the reel also needs Instagram's AI label. Veo sometimes turns the faint
  sparkle into a bright one: the motion prompts ask it not to, and clips where it does are redone or cut around.
- **Spins**: the models get a piece spinning wrong. Moves are made by the world and the camera; the piece sways.
- **Detail check**: the screen catches obvious mismatches (wrong colours, wrong piece) but a background in the
  piece's own colours can fool it, so photos are always looked at on the review sheet.
- **Credits**: 2,500 a month at ~90–140 per reel is ~20 reels a month.
