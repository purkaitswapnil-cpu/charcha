# Charcha: optional private inference on Modal

For the current single-session release, follow **docs/board-sessions.md** first. CPU staging is required before inference. Its upgrade, staging and rollback steps supersede the legacy patch instructions below.

**Off by default.** No Ollama, laptop server or Python SDK is needed on the worker. When Oracle runs the bot, Windows can be off. This isn't a deployment. Neither GPU startup nor model quality has been verified here. Do not deploy, build remote images, or run live checks without owner authorization and confirmed billing controls.

## Install code offline

- Windows: finish or pause all jobs and stop Studio/bot. Make a private backup of Charcha including settings and checkpoints. Use Node 22+ and Git for Windows. Extract the incremental ZIP into Charcha. From CMD in that folder use **one** command pair:
  - One-hour Gemini patch only: `git apply --check modal-hour.patch && git apply modal-hour.patch`
  - Already applied optional local open weights: `git apply --check modal-local.patch && git apply modal-local.patch`
- If the check fails stop; don't force it, stack both patches or overwrite local changes. Neither patch changes `.env`, data or saved renders. A current checkout already contains both changes; don't patch it again.
- Run `node tools/check-modal.mjs` (no arguments). This tests synthetic routing and checks local setting presence without connecting to any provider. **Not** an authentication, remote budget, audio or quality test. `node --test test/modal.test.mjs` also mocks all network calls. With Python 3.11+, Modal SDK and FFmpeg/ffprobe installed, `python -B -m unittest discover -s test -p test_modal.py` tests the local gate with an in-memory store and synthetic tracks, no GPU.
- Oracle, new VM: use the accompanying Oracle kit, `Oracle.cmd help` then the existing check/install/login/studio instructions. Prefer installation with Modal off. If enabled in Windows `.env`, install sends the selected proxy settings only through SSH stdin into `/etc/charcha-oracle.env`; never include keys in a ZIP, Telegram message, command line or browser. Reference sharing is not transferred. Do not run two bots. Do not activate, publish or migrate data just to test the fallback.
- Existing Oracle: do **not** rerun fresh install. Wait for idle, note active units, stop the worker and Studio. Back up `/opt/charcha-oracle/lib/flow` and `/etc/charcha-oracle.env` privately. Transfer `OracleKit/runtime.tgz` by verified SSH into a private staging directory, unpack there and compare with the installed version. On the matching Oracle release only, copy `lib/flow/{modal,open-weights,scriptwriter,reviewer,standalone,visuals}.mjs`, `tools/check-modal.mjs` and `docs/modal.md` to the corresponding directories below `/opt/charcha-oracle` (create tools/docs if needed). Preserve ownership, storage guards and local edits. Leave state, gallery, services, browser and libraries alone. For the offline check run `cd /opt/charcha-oracle && node/bin/node tools/check-modal.mjs` (doesn't inherit systemd settings in a shell).

## Owner setup, only after approval

1. In a dedicated private Modal workspace verify an enforced provider spending limit and its reset period, overage behavior and remaining credit. **If unavailable, uncertain, or only an alert, keep it off.** Credits aren't a cap. The confirmations below are owner attestations, not live billing API queries. Recheck before enabling, after any billing change and at renewal. Stop any previous `winniee-charcha-fallback` deployment separately, revoke old tokens and remove legacy `MODAL_LLM_URL`, `MODAL_IMAGE_URL`, `MODAL_VIDEO_URL` and `MODAL_API_KEY` settings. Updating files doesn't remove old endpoints. Do not use the separate cloud bot deployment commands.
2. On an authorized admin machine, from Charcha: `python -m pip install -r tools/requirements-modal.txt`, `python -m modal setup`, `python -m modal dict create charcha-starts` **once**. Use the same environment for every client and deployment. Keep admin tokens off workers. Create a Modal proxy auth token for the worker in the workspace and a Modal Secret named `charcha-policy` with these entries:

   ```text
   INFERENCE_ENABLED=1
   PROVIDER_LIMIT_CONFIRMED=yes
   DAILY_STARTS=1
   ALLOW_AV_PROBE=0
   ENABLE_OMNI=0
   OMNI_AV_VERIFIED=no
   ```

   Choose a whole number 1–99 you can afford; 1 is a conservative test allowance, not enough for all stages of a reel. Each GPU submission reserves one slot atomically in the shared Modal Dict for that UTC day **before** spawn. All workers, models and tests share it. Failed starts, queues, timeouts and malformed replies consume slots too. No refunds, no automatic increases. Missing policy, invalid limit, missing Dict or reservation errors block GPU submission. Never delete, clear or recreate the ledger during the day. If damaged, disable and reconcile before the next UTC day. This caps submissions, **not dollars or hardware restarts**: queue delays, downloads, GPU time, CPU, persistent volumes, provider retries, storage and network may cost money, even after a client disconnects. Check usage before retrying.
3. Review model licences, private media processing and pinned NVIDIA remote code. Deploy **one** copy with `python -m modal deploy tools/modal_fallback.py`. No public inference server: only the proxy-authenticated CPU endpoint can be called by workers; the GPU function uses private Modal calls. Keep the URL supplied by Modal for `inference`. Ensure the proxy rejects requests without credentials before enabling a worker. Do not overlap deployments with active calls. One H200 function, min 0 / max 1 across both models, one input per container. Weights persist on `charcha-weights` (allow well over 130 GB for both). Prepare weights separately on CPU before GPU use. GPU execution bounded at 870s plus startup; client stops polling within 940s. The original hour of Gemini backoff is separate. Check provider activity; a client timeout doesn't cancel a running job.
4. With background jobs stopped, configure the following privately in Windows `.env` or via `sudoedit /etc/charcha-oracle.env` (root only, mode 600). Use actual values, not brackets. Leave publishing flags off. Don't enable paid APIs for this.

   ```text
   FLOW_MODAL_ENABLED=1
   FLOW_MODAL_LIMIT_CONFIRMED=yes
   FLOW_MODAL_URL=<exact https://...modal.run endpoint>
   FLOW_MODAL_KEY=<Modal-Key from proxy token>
   FLOW_MODAL_SECRET=<Modal-Secret from proxy token>
   FLOW_MODAL_OMNI=0
   FLOW_MODAL_AV_VERIFIED=no
   ```

   Setting `FLOW_MODAL_ENABLED=1` opts into sending the original prompt, catalogue, script, photos, stock frames and, only for enabled review, the full review proxy to Modal. Reference strips remain opt-in (`FLOW_SHARE_REFERENCES=1` also shares them with the fallback). Avoid private examples unless approved. Modal mode replaces the optional local fallback, not Gemini. Unavailable or disabled models never substitute a text-only answer for media.

## Live checks (separate authorization and reservation for each)

Use a stopped Windows worker with private `.env` for these CLI checks, not real production jobs. Use only images and speech you can share. Do not put sensitive information in fixtures. The offline command above never starts these checks.

- `node tools/check-modal.mjs photos first.jpg second.jpg --authorize-one-start` — two distinct JPEGs. Check colour, count and hardware in the correct order and natural Hindi in Devanagari. Incorrect? Keep disabled.
- To test Omni only, set `ALLOW_AV_PROBE=1` in the server policy and redeploy while idle. Keep both production Omni switches off. `node tools/check-modal.mjs av challenge.mp4 --authorize-one-start` — a short H.264/AAC reel under 11 MB with a unique spoken Hindi sentence not shown on screen, no subtitles, and distinct first and last actions. Compare the exact spoken words and both timed visual events independently. Use a second, separately authorized clip with identical visuals but different speech to check sound. Do not trust plausible text or a score as proof. Revoke probe mode and redeploy even after failure.
- Only after successful human verification of **both** modalities on this serving stack and explicit owner approval set server `ENABLE_OMNI=1`, `OMNI_AV_VERIFIED=yes`, `ALLOW_AV_PROBE=0`, redeploy idle, then set worker `FLOW_MODAL_OMNI=1`, `FLOW_MODAL_AV_VERIFIED=yes`. Reset verification after model or runtime changes. Never enable on partial results. Review receives the entire reduced-resolution MP4 with sound; the vision processor samples frames at 2 fps (up to 256), not frame-perfect inspection. Human playback and approval remain required.

Restart only previously active worker/Studio processes. On Gemini transient errors the worker reports the model before the normal waits; 401/403 from Gemini don't trigger fallback. Failed validation or exhausted allowance returns to retry/hold. Resume interrupted hybrid boards with `npm run flow:faceless -- --retry-board`, review the saved storyboard before rendering, and recheck held video QC rather than approving it unseen. Modal-protected jobs require video review and manual approval even after resume. No TTS, music, Flow or posting authorization is granted.

## Stop or roll back

Stop new submissions, disable `FLOW_MODAL_ENABLED` on each worker and restart previously active services when idle. Disable any pre-existing local model flags too for Gemini-only operation. Stop `charcha-inference` in Modal, verify no running calls, revoke proxy credentials, remove worker keys and check residual storage charges. Preserve the ledger. For Windows code rollback use `git apply -R --check modal-hour.patch && git apply -R modal-hour.patch` (substitute `modal-local.patch` twice if used). On Oracle restore the backed-up code and settings without legacy endpoints. Never revert job data or bypass a pending review. Leave old public endpoints stopped.

Serving references: [Modal proxy auth](https://modal.com/docs/guide/webhook-proxy-auth), [Dict](https://modal.com/docs/reference/modal.Dict), [Qwen](https://huggingface.co/Qwen/Qwen3.5-35B-A3B), [NVIDIA](https://huggingface.co/nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16). SDK 1.7.1; vLLM 0.20.0 with audio extras. Offline verification does not establish GPU availability, fit, latency, costs or model accuracy.
