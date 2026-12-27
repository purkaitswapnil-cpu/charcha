# Winniee public reel gallery

From Charcha's root on Node 22+ run `npm run flow:gallery`. Open `http://127.0.0.1:4850/`. The service starts independently of Studio, Telegram and the render worker. No API calls, database, frontend build or extra packages are needed. An empty library shows a waiting message. To run the integration checks with FFmpeg on PATH: `node --test test/gallery.test.mjs`.

## Oracle service interface

- Start `node gallery/server.mjs` from Charcha's root, binding only to loopback (`GALLERY_PORT`, default 4850). Give the gallery read-only access to the app code, the two web fonts, job JSON and final media. Use the same absolute `FLOW_DATA_DIR` and `FLOW_OUT_DIR` as the worker (defaults `data/flow` and `out/flow`). Do not supply bot or provider credentials. Keep private configuration outside this service's readable files.
- Use a dedicated HTTPS hostname or a trailing-slash prefix stripped by the proxy. Forward only to this loopback service, preserving `Range`, `Content-Range` and `Cache-Control`. Disable proxy caching. Never serve the output directory statically or proxy Studio, Chrome, or review controls through this origin.
- `GET /` serves the collection. `/?reel=<id>` opens one film, or shows an unavailable message when removed. `GET /reels.json` lists only public id, title, product and caption. `GET /media/<id>.mp4` supports single byte ranges, HEAD, and `?download=1` attachment downloads. The other paths are restricted to the listed frontend assets. Use `GET /reels.json` for readiness (an empty array is valid).
- Migrate approved jobs as `FLOW_DATA_DIR/jobs/<id>.json` with `reelPath` remapped to the absolute `FLOW_OUT_DIR/<id>/reel.mp4` on Oracle. Keep the original identifier and review state; do not infer approval from a file, rating score or Instagram URL. Copy complete regular files, not links. Install media before making the corresponding record visible.

## What is visible

Final Studio and Telegram approvals (`final_approved`, including older status-only decisions and synchronized cloud jobs) qualify. After manual posting the gallery requires an approving human rating or the retained final decision. Ambiguous older posts require fresh final approval. Automatic posting alone, preview tones, storyboard-only jobs, conflicting ratings, missing media and incomplete MP4 containers do not qualify. Only put public copy in titles, product names and captions.

Use Studio or Telegram to rate a reel **revise** or **reject** to withdraw it. New requests, including seek requests, recheck the job and file. Open pages refresh every 30 seconds and when made visible again. Revocation cannot retract already delivered copies or bytes in an existing response.
