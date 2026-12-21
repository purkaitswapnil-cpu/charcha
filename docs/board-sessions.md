# Charcha: one Qwen session per hybrid storyboard

This upgrade is for the private Modal fallback release, **not** the older public fallback or the cloud bot. Gemini stays first. Nothing in the ZIP enables a paid run. Keep jobs idle until both ends match. Back up your installation, settings, jobs and owner observations privately first. Keep the original app stopped during any rollback. Do not change DAILY_STARTS, proxy credentials, spending controls or approval settings to install this.

## Windows (offline)

From CMD in Charcha, using Git for Windows, Node 22+ and the previously installed Modal client:

```
tar -xf "%USERPROFILE%\Downloads\charcha-board-sessions.zip"
git apply --check BoardSessions/windows.patch && git apply BoardSessions/windows.patch
node tools/check-modal.mjs
node --test test/board-session.test.mjs
```

Stop if the patch check fails. This patch expects the regional URL fix and the installed status tool. No force, no reapplying on a current checkout. The tests use synthetic responses, a temporary job directory, FFmpeg and the sample pendant in data/shots; no provider requests. On a machine missing the sample, use the offline check alone. With Python 3.11+, Modal 1.7.1, FFmpeg and ffprobe: `python -B -m unittest discover -s test -p test_modal.py`. Local mounted-volume warnings in mocked tests are expected.

## Existing Oracle worker (offline)

Do not rerun the installer. Stop only the previously active worker/Studio units when idle. Preserve the service user, permissions, data, settings and storage guards. Copy the BoardSessions folder privately via verified SSH; run as the installation owner in `/opt/charcha-oracle`. The patch for the original private inference Oracle kit includes regional URLs:

```
git apply --check BoardSessions/oracle.patch && git apply BoardSessions/oracle.patch
node/bin/node tools/check-modal.mjs
```

If **already** on the regional URL fix use `oracle-regional.patch` instead. Never stack patches. Stop on mismatch. A login shell does not inherit the service settings. The admin deploys from Windows only, never put Modal SDK tokens on Oracle. Run one bot only. For new installations the current Oracle package builder includes the worker changes.

## Owner-authorized rollout only (can cost credits)

1. Confirm the provider spending cap, remaining usage and private workspace. Use the existing proxy and policy documented in docs/modal.md. Keep automatic jobs stopped and check that no inference is active. To replace the service in the same environment, deploy **once** from the updated admin checkout: `python -m modal deploy tools/modal_fallback.py`. Confirm the locked endpoint URL matches the worker. Don't start another deployment in parallel.
2. Explicit CPU staging: `python tools/stage-weights.py --model qwen --authorize-cpu-download`. Uses the existing charcha-weights Hub cache where possible, pinned revision and file-size/shard checks. The first staging is required even for previously cached weights. CPU, network, storage and image builds can cost credits. No GPU is requested by preparation. Run only when idle. Omni stays disabled; it requires separate approved staging with `--model omni` and the existing audio verification procedure before use. No automatic downloads on the GPU. Keep the volume private and never edit cached files manually.
3. Optional authenticated CPU-only readiness request: `node tools/check-modal.mjs weights`. Unlike the no-argument offline check this contacts Modal. Stop on missing weights or a policy error. A readiness check is not a reservation or a quality test.
4. Check existing usage and reservations first. Only after authorizing a live storyboard: `npm run flow:faceless -- --board` or `npm run flow:faceless -- --retry-board` for an interrupted board. A healthy Gemini path won't need Qwen. Do not simulate outages on production. Inspect the saved board before rendering. Resume only previously active services.

## Limits and recovery

One eligible Gemini failure can hand off the remaining hybrid steps (inspection with three competing ideas, draft, separate critique, one rewrite and recheck) to one private worker. The CPU endpoint verifies readiness and reserves before spawn. Up to five replies of 4096 output tokens each; one worker globally for Qwen and Omni in this deployment; no minimum workers. Original 870 s execution and 900 s ticket bounds apply. After each response the GPU waits at most 20 s for the next turn, not for external production or human approval. Close is acknowledged after worker completion. Brief private Modal queue partitions transfer ordered inputs and results with a 90 s idle expiry. Processing includes the same authorized photos and optional reference strips as before. The reservation ledger stores opaque identifiers, not images or prompts.

Previous completed steps are checkpointed locally. If admission is uncertain, the worker fails or release is not confirmed, check Modal activity and billing. Never delete or reset reservations. After an attempted submission the same storyboard can resume via Gemini, not a second paid session. Missing weights, an old endpoint or a denied budget do not require another GPU. A timeout does not prove shutdown. Stock scoring, video QC, probes and classic scripts are separate operations and still use separate reservations. Actual startup, stage, worker and wall times are **not** invoice amounts. Compare provider usage before and after an isolated run. Human approval and video QC remain mandatory.

## Private observations

Use these commands as the worker owner with the same flow data directory. Replace JOB with the storyboard job ID. Use deployment-local Node on Oracle. Avoid sensitive text in terminal history.

```
node tools/observations.mjs show JOB
node tools/observations.mjs confirm JOB "Round blue pendant with small white flowers"
node tools/observations.mjs refresh JOB
node tools/observations.mjs remove JOB
```

`show` separates draft prose from reusable facts. `confirm` adds or corrects a human-verified visual description; never add inferred species, metal composition or sales claims. Only add `--matched` when the original styled match passed and you personally verified the comparison. Refresh and remove clear that private entry; the next fresh board inspects again. They do not rewrite saved job history. Auto-cache uses only overlapping catalogue visual terms after successful review of a single photo, not generated free text. Styled sets need explicit confirmation. New product IDs, changed ordered image contents, changed catalogue facts, inspection instructions or model settings miss the cache. Creative concepts, stories and review scores are never shared between jobs. New drafts and critics still see the product photos.

## Rollback

When idle stop submissions, disable FLOW_MODAL_ENABLED, and wait for active work to end. Run `git apply -R --check BoardSessions/windows.patch && git apply -R BoardSessions/windows.patch` (substitute the exact Oracle filename on Oracle). Restore your private code backup if a check fails. Keep the ledger, data and paused jobs intact. Stop the new deployment or, only with approval, redeploy the matching previous admin source while idle. Keep inference disabled until both sides and billing controls are verified; the old service does not have the single-session protections.
