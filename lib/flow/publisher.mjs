// Publishes finished Flow reels to Instagram using Charcha's existing Instagram Graph API publisher.
import * as instagram from '../instagram.mjs';
import { envConfig } from './config.mjs';

export function isAutoPostReady(cfg = envConfig()) {
  return cfg.autoPost && instagram.canPublish();
}

/**
 * Hosts reel.mp4 + cover.jpg via Charcha's configured public host (PAGES_DIR / PAGES_URL)
 * and publishes as an Instagram Reel. Returns { posted, id?, permalink?, reason? }.
 */
export async function publishFlowReel(job, { cfg = envConfig(), ig = instagram } = {}) {
  if (!cfg.autoPost) {
    return { posted: false, reason: 'FLOW_AUTO_POST is off (set FLOW_AUTO_POST=1 in .env to auto-publish).' };
  }
  if (!ig.canPublish()) {
    return { posted: false, reason: 'Instagram credentials missing (set IG_ACCESS_TOKEN, PAGES_DIR, and PAGES_URL in .env).' };
  }
  const files = ['reel.mp4', 'cover.jpg'];
  const urls = await ig.host(job.id, job.outDir, files);
  const spec = {
    kind: 'reel',
    caption: job.script.caption,
    ai: true,
  };
  const result = await ig.publish({ spec, files, urls });
  await ig.pruneHosted?.(Number(process.env.IG_KEEP_HOSTED) || 5).catch(() => {});
  return { posted: true, id: result.id, permalink: result.permalink };
}
