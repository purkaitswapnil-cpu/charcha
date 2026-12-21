import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { ffmpeg } from '../lib/paths.mjs';
import { loadCharacters, loadSelectors } from '../lib/flow/config.mjs';
import { loadCatalog, pickJewellery } from '../lib/flow/catalog.mjs';
import { listCharacterAssets, resolveSceneAttachments, saveCharacterImage } from '../lib/flow/characters.mjs';
import { analyzeHookVideo, loadScoutedReels } from '../lib/flow/hook-scout.mjs';
import { deleteHookClip, listHookClips, listReferenceHooks, prepareHookOpener, saveHookClip } from '../lib/flow/hooks.mjs';
import { adaptUserScript, extractJson, generateScript, reviseScript, validateScript } from '../lib/flow/scriptwriter.mjs';
import { lovedIds, setStage, toggleLove } from '../lib/flow/shortlist.mjs';
import { createJob, getJob, isDailyDue, listJobs, readState, updateJob, writeState } from '../lib/flow/store.mjs';
import { FLOW_API } from '../lib/flow/studio-api.mjs';
import { stitchClips } from '../lib/flow/driver.mjs';
import { publishFlowReel } from '../lib/flow/publisher.mjs';
import { generateAndReviewScript, reviewRenderedVideo } from '../lib/flow/reviewer.mjs';
import { detectTelegramChatId, upsertEnvFile } from '../lib/flow/setup.mjs';
import { formatStoryContext, loadStory, recordEpisodeMemory } from '../lib/flow/story.mjs';
import { TelegramClient, formatDraftMessage, handleUpdate } from '../lib/flow/telegram.mjs';

function withTempFlowDirs(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charcha-flow-'));
  const prev = {
    FLOW_DATA_DIR: process.env.FLOW_DATA_DIR,
    FLOW_OUT_DIR: process.env.FLOW_OUT_DIR,
  };
  process.env.FLOW_DATA_DIR = path.join(dir, 'data');
  process.env.FLOW_OUT_DIR = path.join(dir, 'out');
  t.after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks).toString('utf8');
      handler(req, res, body);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

test('default character bible defines Nisha and Sashi in Hindi and persists editable JSON', (t) => {
  withTempFlowDirs(t);
  const bible = loadCharacters();
  assert.equal(bible.language, 'Hindi');
  assert.deepEqual(bible.characters.map((c) => c.name), ['Nisha', 'Sashi']);
  assert.match(bible.characters[0].description, /resin jewellery/i);
  assert.match(bible.characters[1].description, /professor/i);
  const selectors = loadSelectors();
  assert.ok(Array.isArray(selectors.promptInput) && selectors.promptInput.length > 0);
});

test('catalog loads remote index, caches it, filters by keyword, and avoids repeating recent renders', async (t) => {
  withTempFlowDirs(t);
  const mockIndex = {
    designs: [
      { id: 'w-rose-earrings', brand: 'winniee', group: 'new', name: 'Rose Petal Earrings', category: 'earrings', colours: ['pink', 'gold'], text: 'Real rose petals in clear resin', photos: [{ kind: 'product', src: '/new/rose.webp', thumb: '/new/rose-s.webp' }] },
      { id: 'w-fern-pendant', brand: 'winniee', group: 'new', name: 'Fern Leaf Pendant', category: 'necklaces', colours: ['green'], text: 'Pressed fern in resin', photos: [{ kind: 'product', src: '/new/fern.webp', thumb: '/new/fern-s.webp' }] },
      { id: 'n-onyx-ring', brand: 'noire', group: 'pieces', name: 'Onyx Ring', category: 'rings', colours: ['black'], text: 'Bold ring', photos: [{ kind: 'product', src: '/new/onyx.webp', thumb: '/new/onyx-s.webp' }] },
    ],
  };
  const { server, url } = await startMockServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(mockIndex));
  });
  t.after(() => server.close());

  const { source, items } = await loadCatalog({ forceRefresh: true, catalogUrl: `${url}/new/index.json` });
  assert.equal(source, 'remote');
  assert.equal(items.length, 3);

  const matched = pickJewellery(items, { query: 'rose earrings', brand: 'winniee', random: () => 0 });
  assert.equal(matched.id, 'w-rose-earrings');
  assert.equal(matched.photoUrl, `${url}/new/rose.webp`);

  const fresh = pickJewellery(items, { brand: 'winniee', recentIds: ['w-rose-earrings'], random: () => 0 });
  assert.equal(fresh.id, 'w-fern-pendant');
});

test('scriptwriter generates and revises structured Hindi scripts via Gemini API', async (t) => {
  withTempFlowDirs(t);
  const requests = [];
  const sampleScript = {
    title: 'फूलों का जादू (Magic of Flowers)',
    hook: 'प्रोफेसर शशि ने पहली बार मुस्कुराकर देखा!',
    caption: 'निशा के हाथों का जादू और प्रोफेसर शशि की मुस्कान ✨ #Winniee #ResinJewellery #HindiReels',
    scenes: [
      { sceneNumber: 1, durationSec: 7, characters: ['Nisha'], useProductImage: false, visualPrompt: 'Vertical 9:16 shot of Nisha smiling calmly in a sunlit studio.', dialogueHindi: 'निशा: आज कुछ खास बनाया है।' },
      { sceneNumber: 2, durationSec: 7, characters: ['Nisha', 'Sashi'], useProductImage: true, visualPrompt: 'Close-up of the rose resin earrings as Professor Sashi adjusts his specs.', dialogueHindi: 'शशि: ये फूल अभी भी ज़िंदा लग रहे हैं।' },
    ],
  };
  const { server, url } = await startMockServer((req, res, body) => {
    requests.push(JSON.parse(body));
    const revised = requests.length > 1
      ? { ...sampleScript, title: 'प्रोफेसर की मुस्कान (Revised)' }
      : sampleScript;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(revised) }] } }] }));
  });
  t.after(() => server.close());

  const cfg = { geminiApiKey: 'test-key', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url };
  const jewellery = { id: 'w-rose-earrings', name: 'Rose Petal Earrings', category: 'earrings', colours: ['pink'], text: 'Real rose petals' };

  const script = await generateScript({ topic: 'Rainy afternoon', jewellery, cfg });
  assert.equal(script.promo, true);
  assert.equal(script.scenes.length, 2);
  assert.equal(script.scenes[1].useProductImage, true);

  const updated = await reviseScript({ currentScript: script, feedback: 'Make Sashi smile more at the end', cfg });
  assert.equal(updated.title, 'प्रोफेसर की मुस्कान (Revised)');
  assert.equal(requests.length, 2);

  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => validateScript({ scenes: [] }), /at least 1 scene/);
});

test('store persists jobs and gates daily schedule once per day in timezone', (t) => {
  withTempFlowDirs(t);
  const job = createJob({
    kind: 'daily',
    script: {
      title: 'Test Episode',
      hook: 'Hook',
      caption: 'Caption',
      promo: false,
      jewellery: null,
      scenes: [{ sceneNumber: 1, durationSec: 7, characters: ['Nisha'], useProductImage: false, visualPrompt: 'Prompt', dialogueHindi: 'निशा: नमस्ते' }],
    },
  });
  assert.equal(getJob(job.id).status, 'awaiting_approval');
  updateJob(job.id, { status: 'approved' });
  assert.equal(getJob(job.id).status, 'approved');
  assert.equal(listJobs().length, 1);

  // 04:00 UTC = 09:30 Asia/Kolkata -> due for 09:00
  const morningIst = new Date('2026-12-18T04:00:00Z');
  assert.equal(isDailyDue({ dailyTime: '09:00', timezone: 'Asia/Kolkata', now: morningIst }), true);
  writeState({ lastDailyDate: '2026-12-18' });
  assert.equal(isDailyDue({ dailyTime: '09:00', timezone: 'Asia/Kolkata', now: morningIst }), false);
  assert.equal(readState().lastDailyDate, '2026-12-18');
});

test('telegram bot formats drafts, routes commands/callbacks, and ignores unauthorized chats', async (t) => {
  withTempFlowDirs(t);
  const sent = [];
  const { server, url } = await startMockServer((req, res, body) => {
    sent.push({ path: req.url, body });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  });
  t.after(() => server.close());

  const tg = new TelegramClient({ telegramBotToken: 'tok', telegramChatId: '12345', telegramApiBase: url });
  await tg.sendMessage('Hello Nisha & Sashi');
  assert.equal(sent.length, 1);

  const job = createJob({
    kind: 'adhoc',
    script: {
      title: 'बारिश और रेज़िन',
      hook: 'हुक',
      caption: 'कैप्शन #Winniee',
      promo: true,
      jewellery: { id: 'w-1', name: 'Marigold Studs', category: 'earrings' },
      scenes: [{ sceneNumber: 1, durationSec: 7, characters: ['Nisha', 'Sashi'], useProductImage: true, visualPrompt: 'Scene 1', dialogueHindi: 'निशा: देखिए प्रोफेसर।' }],
    },
  });
  const text = formatDraftMessage(job);
  assert.match(text, /Marigold Studs/);
  assert.match(text, /निशा: देखिए प्रोफेसर/);

  const events = [];
  const handlers = {
    onCallback: (e) => events.push(['cb', e]),
    onAdHocReel: (e) => events.push(['reel', e]),
    onTriggerDaily: () => events.push(['daily']),
    onStatus: () => events.push(['status']),
    onHelp: () => events.push(['help']),
    onFreeText: (txt) => events.push(['text', txt]),
  };

  // Unauthorized chat must be ignored
  const ignored = await handleUpdate({ message: { chat: { id: 99999 }, text: '/reel hack' } }, handlers, '12345');
  assert.equal(ignored.ignored, true);
  assert.equal(events.length, 0);

  // Authorized commands and callback
  await handleUpdate({ message: { chat: { id: 12345 }, text: '/promo rose earrings' } }, handlers, '12345');
  await handleUpdate({ callback_query: { id: 'cb1', data: `approve:${job.id}`, message: { chat: { id: 12345 } } } }, handlers, '12345');
  assert.equal(events[0][0], 'reel');
  assert.equal(events[0][1].forcePromo, true);
  assert.equal(events[0][1].query, 'rose earrings');
  assert.equal(events[1][0], 'cb');
  assert.equal(events[1][1].action, 'approve');
});

test('publisher respects FLOW_AUTO_POST toggle and delegates to Instagram module when ready', async () => {
  const job = { id: 'flow-test', outDir: '/tmp', script: { caption: 'Hindi caption' } };
  const skipped = await publishFlowReel(job, { cfg: { autoPost: false } });
  assert.equal(skipped.posted, false);

  const mockIg = {
    canPublish: () => true,
    host: async () => ({ 'reel.mp4': 'https://example.com/reel.mp4', 'cover.jpg': 'https://example.com/cover.jpg' }),
    publish: async ({ spec }) => ({ id: 'ig-123', permalink: `https://instagram.com/reel/${spec.kind}` }),
  };
  const posted = await publishFlowReel(job, { cfg: { autoPost: true }, ig: mockIg });
  assert.equal(posted.posted, true);
  assert.equal(posted.id, 'ig-123');
});

test('ffmpeg stitches multiple clips into a 9:16 reel.mp4 and cover.jpg', async (t) => {
  const bin = ffmpeg();
  if (!bin) {
    t.skip('ffmpeg not installed');
    return;
  }
  const dir = withTempFlowDirs(t);
  const clip1 = path.join(dir, 'c1.mp4');
  const clip2 = path.join(dir, 'c2.mp4');
  for (const [clip, color] of [[clip1, 'blue'], [clip2, 'green']]) {
    const r = spawnSync(bin, [
      '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=320x480:d=1`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip,
    ], { stdio: 'ignore' });
    assert.equal(r.status, 0);
  }

  const outDir = path.join(dir, 'stitched');
  const { reelPath, coverPath } = await stitchClips([clip1, clip2], outDir);
  assert.ok(fs.existsSync(reelPath) && fs.statSync(reelPath).size > 1000);
  assert.ok(fs.existsSync(coverPath) && fs.statSync(coverPath).size > 500);
});

test('setup helper updates .env without losing comments or unrelated keys and detects Telegram chat ID', async (t) => {
  const dir = withTempFlowDirs(t);
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, '# Existing comment\nEXISTING_KEY=keep-me\nGEMINI_API_KEY=old\n');

  upsertEnvFile(envFile, { GEMINI_API_KEY: 'new-key', TELEGRAM_CHAT_ID: '777888' });
  const content = fs.readFileSync(envFile, 'utf8');
  assert.match(content, /# Existing comment/);
  assert.match(content, /EXISTING_KEY=keep-me/);
  assert.match(content, /GEMINI_API_KEY=new-key/);
  assert.match(content, /TELEGRAM_CHAT_ID=777888/);

  const { server, url } = await startMockServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, result: [{ update_id: 1, message: { chat: { id: 987654, username: 'swapnil' } } }] }));
  });
  t.after(() => server.close());

  const detected = await detectTelegramChatId('fake-token', { apiBase: url, timeoutMs: 2000, pollIntervalMs: 50 });
  assert.deepEqual(detected, { chatId: '987654', username: 'swapnil' });
});

test('serial story memory records episode continuity and feeds context into future scripts', async (t) => {
  withTempFlowDirs(t);
  const { server, url } = await startMockServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              summary: 'Nisha gifted Sashi a pressed-fern bookmark and caught him smiling.',
              relationshipBeat: 'Sashi smiled for the first time when he thought nobody was looking.',
              relationshipArc: 'Sashi is still strict in class, but secretly looks forward to Nisha’s craft visits.',
            }),
          }],
        },
      }],
    }));
  });
  t.after(() => server.close());

  const initial = loadStory();
  assert.equal(initial.episodeNumber, 0);
  const job = {
    id: 'flow-ep1',
    script: {
      title: 'पहली मुस्कान',
      hook: 'प्रोफेसर मुस्कुराए!',
      jewellery: { name: 'Fern Leaf Pendant' },
      scenes: [{ sceneNumber: 1, dialogueHindi: 'निशा: आपके लिए।', visualPrompt: 'Nisha hands over resin piece.' }],
    },
  };
  const updated = await recordEpisodeMemory(job, { cfg: { geminiApiKey: 'k', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url } });
  assert.equal(updated.episodeNumber, 1);
  assert.equal(updated.episodes[0].productFeatured, 'Fern Leaf Pendant');
  const ctx = formatStoryContext(updated);
  assert.match(ctx, /Next episode number: Episode 2/);
  assert.match(ctx, /Fern Leaf Pendant/);
});

test('script critic auto-revises weak drafts once and surfaces scores in Telegram message', async (t) => {
  withTempFlowDirs(t);
  let call = 0;
  const draft1 = {
    title: 'कच्चा ड्राफ्ट',
    hook: 'हुक',
    caption: 'कैप्शन #Winniee',
    scenes: [{ sceneNumber: 1, durationSec: 7, characters: ['Nisha', 'Sashi'], useProductImage: true, visualPrompt: 'Studio scene', dialogueHindi: 'निशा: यह प्रोडक्ट खरीदें।' }],
  };
  const draft2 = {
    ...draft1,
    title: 'फूलों की कहानी',
    scenes: [{ sceneNumber: 1, durationSec: 7, characters: ['Nisha', 'Sashi'], useProductImage: true, visualPrompt: 'Warm sunlit studio scene', dialogueHindi: 'निशा: प्रोफेसर, ये फूल कभी मुरझाते नहीं।' }],
  };
  const { server, url } = await startMockServer((req, res) => {
    call++;
    let payload;
    if (call === 1) payload = draft1;
    else if (call === 2) payload = { scores: { dialogueNaturalness: 5, characterVoice: 6, serialProgression: 8, productFit: 4 }, verdict: 'revise', notes: 'Too salesy', fixInstructions: 'Make Hindi warmer and weave the pendant organically.' };
    else if (call === 3) payload = draft2;
    else payload = { scores: { dialogueNaturalness: 9, characterVoice: 9, serialProgression: 8, productFit: 9 }, verdict: 'pass', notes: 'Warm natural Hindi and organic product beat.', fixInstructions: '' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }));
  });
  t.after(() => server.close());

  const cfg = { geminiApiKey: 'k', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url };
  const jewellery = { id: 'w-1', name: 'Rose Pendant', category: 'necklaces', colours: ['pink'], text: 'Real rose' };
  const { script, review } = await generateAndReviewScript({ jewellery, cfg });
  assert.equal(call, 4);
  assert.equal(script.title, 'फूलों की कहानी');
  assert.equal(review.autoRevised, true);
  assert.equal(review.verdict, 'pass');
  assert.equal(review.scores.productFit, 9);

  const msg = formatDraftMessage({ id: 'flow-test', kind: 'daily', script, review });
  assert.match(msg, /AI Review: 8\.8\/10/);
  assert.match(msg, /auto-refined/);
});

test('post-render visual QC sends the reference and a complete review video to Gemini vision', async (t) => {
  const bin = ffmpeg();
  if (!bin) {
    t.skip('ffmpeg not installed');
    return;
  }
  const dir = withTempFlowDirs(t);
  const reelPath = path.join(dir, 'reel.mp4');
  const prodPath = path.join(dir, 'product.jpg');
  const r1 = spawnSync(bin, ['-y', '-f', 'lavfi', '-i', 'color=c=orange:s=360x640:d=2', '-f','lavfi','-i','sine=duration=2','-c:a','aac','-c:v', 'libx264', '-pix_fmt', 'yuv420p', reelPath], { stdio: 'ignore' });
  const r2 = spawnSync(bin, ['-y', '-f', 'lavfi', '-i', 'color=c=pink:s=200x200:d=0.1', '-frames:v', '1', prodPath], { stdio: 'ignore' });
  assert.equal(r1.status, 0);
  assert.equal(r2.status, 0);

  let receivedImages = 0;
  const { server, url } = await startMockServer((req, res, body) => {
    const parsed = JSON.parse(body);
    const parts = parsed.contents?.[0]?.parts || [];
    receivedImages = parts.filter((p) => p.inline_data).length;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ passed: false, points: [10,8,5,8,5,5,5,4], issues: ['Jewellery looks distorted in frame 2'], summary: 'Hold for manual check.' }) }],
        },
      }],
    }));
  });
  t.after(() => server.close());

  const silent = path.join(dir,'silent.mp4');
  assert.equal(spawnSync(bin,['-i',reelPath,'-an','-c:v','copy',silent]).status,0);
  await assert.rejects(reviewRenderedVideo({reelPath:silent,outDir:dir,script:{}},
    {cfg:{geminiApiKey:'k',geminiBaseUrl:url}}),/ffmpeg exited/);
  assert.equal(receivedImages,0);
  const qc = await reviewRenderedVideo(
    { id: 'flow-qc', reelPath, outDir: dir, productImagePath: prodPath, script: { title: 'Test', jewellery: { name: 'Rose Studs' } } },
    { cfg: { geminiApiKey: 'k', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url } },
  );
  assert.equal(receivedImages, 2);
  assert.equal(qc.passed, false);
  assert.equal(qc.score, 50);
  assert.match(qc.issues[0], /distorted/i);
});

test('shortlist love-react curates manufacturing pool and prioritizes shortlisted renders for promos', (t) => {
  withTempFlowDirs(t);
  const res1 = toggleLove('w-rose-earrings', { loved: true });
  assert.equal(res1.loved, true);
  assert.deepEqual(lovedIds(), ['w-rose-earrings']);

  setStage('w-rose-earrings', 'in_production');
  const items = [
    { id: 'w-rose-earrings', brand: 'winniee', group: 'new', name: 'Rose Earrings', category: 'earrings', colours: ['pink'], text: '', photos: [{ kind: 'product', src: '/new/r.webp', url: 'https://x/r.webp', thumbUrl: 'https://x/r-s.webp' }] },
    { id: 'w-other-ring', brand: 'winniee', group: 'new', name: 'Other Ring', category: 'rings', colours: ['gold'], text: '', photos: [{ kind: 'product', src: '/new/o.webp', url: 'https://x/o.webp', thumbUrl: 'https://x/o-s.webp' }] },
  ];
  const picked = pickJewellery(items, { brand: 'winniee', shortlistIds: lovedIds(), random: () => 0.99 });
  assert.equal(picked.id, 'w-rose-earrings');
  assert.equal(picked.shortlisted, true);

  const res2 = toggleLove('w-rose-earrings');
  assert.equal(res2.loved, false);
  assert.equal(lovedIds().length, 0);
});

test('character portrait locker auto-attaches Nisha, Sashi, and product render per scene', (t) => {
  const dir = withTempFlowDirs(t);
  saveCharacterImage('Nisha', Buffer.from([137, 80, 78, 71]), '.png');
  saveCharacterImage('Sashi', Buffer.from([137, 80, 78, 71]), '.png');
  const prod = path.join(dir, 'product.png');
  fs.writeFileSync(prod, Buffer.from([137, 80, 78, 71]));

  const assets = listCharacterAssets();
  assert.equal(assets.every((a) => a.hasImage), true);

  const atts = resolveSceneAttachments(
    { characters: ['Nisha', 'Sashi'], useProductImage: true },
    { productImagePath: prod, script: { jewellery: { name: 'Rose Studs' } } },
  );
  assert.deepEqual(atts.map((a) => a.label), ['Nisha', 'Sashi', 'Rose Studs']);
});

test('bring-your-own-script adapts custom Hindi dialogue and standalone reels skip serial memory', async (t) => {
  withTempFlowDirs(t);
  const { server, url } = await startMockServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              title: 'मेरी अपनी स्क्रिप्ट',
              hook: 'हुक',
              caption: 'कैप्शन #Winniee',
              scenes: [{ sceneNumber: 1, durationSec: 7, characters: ['Nisha', 'Sashi'], useProductImage: false, visualPrompt: 'Warm vertical shot.', dialogueHindi: 'निशा: मेरी असली लाइन।' }],
            }),
          }],
        },
      }],
    }));
  });
  t.after(() => server.close());

  const cfg = { geminiApiKey: 'k', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url };
  const adapted = await adaptUserScript({ rawScript: 'निशा: मेरी असली लाइन।', mode: 'exact', cfg });
  assert.equal(adapted.scenes[0].dialogueHindi, 'निशा: मेरी असली लाइन।');

  const standaloneJob = createJob({ kind: 'adhoc', canon: false, scriptSource: 'user_exact', script: adapted });
  const story = await recordEpisodeMemory(standaloneJob, { cfg });
  assert.equal(story.episodeNumber, 0);

  const stateRes = await FLOW_API['GET flow/state']();
  assert.equal(stateRes.jobs.length, 1);
  assert.equal(stateRes.jobs[0].canon, false);
});

test('viral reference hooks browser and hook clip locker trim peak-cut opener with ffmpeg', async (t) => {
  const dir = withTempFlowDirs(t);
  const refs = listReferenceHooks({ tag: 'diy' });
  assert.ok(refs.total > 0);
  assert.ok(refs.items.every((r) => r.tag === 'diy' && r.url.startsWith('https://www.instagram.com/reel/')));

  const bin = ffmpeg();
  assert.ok(bin, 'ffmpeg must be available to test peak-cut hook trimming');
  const srcClip = path.join(dir, 'raw-hook.mp4');
  const mk = spawnSync(bin, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=360x640:d=3', '-c:v', 'libx264', srcClip]);
  assert.equal(mk.status, 0);

  const saved = saveHookClip({
    name: 'Petal Drop Shock',
    tag: 'pattern-interrupt',
    cutSec: 1.2,
    buffer: fs.readFileSync(srcClip),
    ext: '.mp4',
  });
  assert.equal(listHookClips().length, 1);
  assert.equal(saved.cutSec, 1.2);

  const opener = await prepareHookOpener(saved.id, path.join(dir, 'out'));
  assert.ok(opener?.outPath && fs.existsSync(opener.outPath));
  assert.ok(fs.statSync(opener.outPath).size > 500);

  deleteHookClip(saved.id);
  assert.equal(listHookClips().length, 0);
});

test('Gemini Video Watcher extracts 5 rapid 0-3s keyframes, scores hook, and persists to swipe file', async (t) => {
  const dir = withTempFlowDirs(t);
  const bin = ffmpeg();
  const clip = path.join(dir, 'sample-hook.mp4');
  const mk = spawnSync(bin, ['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=360x640:d=4', '-c:v', 'libx264', clip]);
  assert.equal(mk.status, 0);

  let inlineImages = 0;
  const { server, url } = await startMockServer((req, res, raw) => {
    const body = JSON.parse(raw);
    inlineImages = (body.contents?.[0]?.parts || []).filter((p) => p.inlineData).length;
    res.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
    res.end(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              score: 92,
              archetype: 'aligned-pattern-interrupt',
              visualHook0to3s: 'Sudden petal drop in slow motion',
              peakCutSec: 2.1,
              whyItWorks: 'Immediate vertical motion stops the thumb before product reveal.',
              winnieeHatkeIdea: 'Drop real rose petals onto desk -> hard cut at 2.1s to Winniee Rose Pendant.',
            }),
          }],
        },
      }],
    }));
  });
  t.after(() => { server.closeAllConnections?.(); server.close(); });

  const rec = await analyzeHookVideo({
    videoPath: clip,
    url: 'https://www.instagram.com/reel/TEST999/',
    cfg: { geminiApiKey: 'k', geminiModel: 'gemini-2.5-flash', geminiBaseUrl: url },
  });
  assert.equal(inlineImages, 5);
  assert.equal(rec.aiScore, 92);
  assert.equal(rec.tag, 'aligned-pattern-interrupt');
  assert.equal(loadScoutedReels().length, 1);

  const refs = listReferenceHooks({ platform: 'all', limit: 20 });
  assert.ok(refs.catalogTotal > 1500);
  assert.equal(refs.items[0].aiScore, 92);
});
