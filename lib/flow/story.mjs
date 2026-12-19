// Rolling serial story memory for Nisha & Sashi (data/flow/story-bible.json).
// Tracks episode progression, relationship beats, and featured jewellery so every reel continues the serial.
import fs from 'node:fs';
import { STORY_FILE, ensureDirs, envConfig } from './config.mjs';
import { callGeminiJson } from './scriptwriter.mjs';

const DEFAULT_STORY = {
  episodeNumber: 0,
  relationshipArc: 'Early chapters: Nisha is warm, calm, and creatively immersed in resin-flower jewellery; Professor Sashi is strict, composed, and rarely smiles, just beginning to notice her quiet charm.',
  episodes: [],
};

export function loadStory() {
  ensureDirs();
  const file = STORY_FILE();
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(DEFAULT_STORY, null, 2));
    return structuredClone(DEFAULT_STORY);
  }
  try {
    return { ...DEFAULT_STORY, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return structuredClone(DEFAULT_STORY);
  }
}

export function saveStory(story) {
  ensureDirs();
  fs.writeFileSync(STORY_FILE(), JSON.stringify(story, null, 2));
  return story;
}

/** Builds a compact continuity summary fed into Gemini before generating the next episode. */
export function formatStoryContext(story = loadStory()) {
  const recent = (story.episodes || []).slice(-8);
  const lines = [
    `Next episode number: Episode ${story.episodeNumber + 1}`,
    `Current relationship arc: ${story.relationshipArc}`,
  ];
  if (recent.length > 0) {
    lines.push('Recent episodes:');
    for (const ep of recent) {
      const piece = ep.productFeatured ? ` [featured: ${ep.productFeatured}]` : '';
      lines.push(`- Ep ${ep.ep} (${ep.title}): ${ep.summary} | Beat: ${ep.relationshipBeat}${piece}`);
    }
  } else {
    lines.push('Recent episodes: None yet (this is Episode 1 — establish Nisha and Professor Sashi’s signature contrast).');
  }
  return lines.join('\n');
}

/**
 * Records an approved/posted episode into data/flow/story-bible.json.
 * Uses Gemini 2.5 Flash to summarize the episode and update the relationship arc; falls back cleanly if offline.
 */
export async function recordEpisodeMemory(job, { cfg = envConfig() } = {}) {
  const story = loadStory();
  if (job?.canon === false) return story;
  if (story.episodes.some((e) => e.jobId === job.id)) return story;

  const epNum = story.episodeNumber + 1;
  const s = job.script;
  let summary = s.hook || s.title;
  let relationshipBeat = 'Another slice-of-life moment between Nisha and Professor Sashi.';
  let nextArc = story.relationshipArc;

  if (cfg.geminiApiKey) {
    try {
      const prompt = `You are the continuity editor for a Hindi Instagram Reel serial starring Nisha (calm, smiling resin-flower jewellery artist) and Professor Sashi (strict, handsome professor in specs who rarely smiles).

Current relationship arc:
${story.relationshipArc}

Episode ${epNum} just approved:
Title: ${s.title}
Jewellery featured: ${s.jewellery ? s.jewellery.name : 'None'}
Scenes:
${s.scenes.map((sc) => `Scene ${sc.sceneNumber}: ${sc.dialogueHindi || sc.visualPrompt}`).join('\n')}

Return ONLY valid JSON:
{
  "summary": "1-sentence summary of what happened in this episode",
  "relationshipBeat": "Short note on how Nisha & Sashi's dynamic shifted or a recurring motif introduced",
  "relationshipArc": "Updated 1-2 sentence overall relationship arc going into Episode ${epNum + 1}"
}`;
      const res = await callGeminiJson(prompt, { temperature: 0.3, cfg });
      if (res.summary) summary = String(res.summary).trim();
      if (res.relationshipBeat) relationshipBeat = String(res.relationshipBeat).trim();
      if (res.relationshipArc) nextArc = String(res.relationshipArc).trim();
    } catch {}
  }

  const next = {
    episodeNumber: epNum,
    relationshipArc: nextArc,
    episodes: [
      ...story.episodes,
      {
        ep: epNum,
        jobId: job.id,
        date: new Date().toISOString().slice(0, 10),
        title: s.title,
        summary,
        relationshipBeat,
        productFeatured: s.jewellery?.name || null,
      },
    ].slice(-50),
  };
  return saveStory(next);
}
