# Charcha: Flow reel quality update

Based on purkaitswapnil-cpu/charcha at ed77c697fb036edc0f95d2ac76e1db502f8fcd90. No credentials, generated reels, local settings or third-party sessions included.

## Install

Use the supplied source as a separate working copy **or** apply the patch, not both. To patch a clean checkout at the base commit, copy `charcha.patch` into the repo root, then run:

```
git apply --check charcha.patch
git apply charcha.patch
```

Stop if the check fails. Keep your existing `.env` and local data. Use Node 22+, Python 3.10+, FFmpeg 6+ with ffprobe on PATH, and your existing Flow/Chrome setup as described in the main README. Run:

```
python -m pip install -r requirements.txt
npm test
npm run flow:studio
```

## First creative review

Open **Faceless Ads & Quality**. Shortlist a piece with a clear product image and styled photo. Select the three Flow checkboxes for both setup shots, the product reveal and a new soundtrack. Leave the track selector on auto; selecting an existing track deliberately overrides generation. Check your own credit limits before rendering. This uses your signed-in services and may cost credits. No new paid services are enabled by installing this update.

Suggested settings for a manually supervised draft, only after confirming provider access and budget:

```
FLOW_USE_FLOW_STORY=1
FLOW_USE_FLOW_REVEAL=1
FLOW_MUSIC_ENABLED=1
FLOW_MUSIC_REUSE=0
FLOW_MUSIC_INSTRUMENTAL=1
FLOW_CREDIT_GATE=strict
FLOW_FACELESS_VIDEO_QC=1
FLOW_FACELESS_MIN_QC=90
FLOW_AUTO_POST=0
FLOW_FACELESS_AUTOPUBLISH=0
```

Use your configured Hindi voice, not the preview tone. Gemini script writing and creative review require the existing Gemini setup. Without the key the offline template is for layout review; don't use that single story repeatedly. Check Flow is set to **9:16 and one output**. The driver can select visible labelled controls or optional `portraitOption` and `singleOutputOption` selectors, but hidden settings still require manual setup. Strict credit checks stop when the cost or balance is unreadable; check the visible labels and configured selectors. The driver rejects nonportrait footage after download; a rejected generation can still consume credits.

Review the spoken opener with the sound on, then the first two seconds muted. Compare reveal geometry with the product photo. Check that the voice is clear, that the reveal lands on an accent and the ending answers the opener. Technical checks and creative review are separate; neither is a human rating. Use the **Redo** controls or Telegram confirmation to change one Flow shot or the music on a new draft. A retake references the original media: keep the parent folder. It does not auto-publish. Use `npm run flow:resume -- JOB_ID` for a paused job; use `npm run flow:faceless -- --fresh` for a new script, especially with old drafts that don't meet the four-beat rules.

`timing.json` in a render folder records cuts, voice starts and running time in seconds. Accent detection uses changes in audio energy, not a guaranteed musical downbeat. Review very slow motion, caption fit, product accuracy and voice quality by eye and ear. A 90-point threshold is not a prediction of audience retention.
