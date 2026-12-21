import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { score, searchStock } from "../lib/flow/stock.mjs";
import { produceFacelessReel } from "../lib/flow/standalone.mjs";
import { formats, validateBoard } from "../lib/flow/director.mjs";
import { envConfig } from "../lib/flow/config.mjs";
import { execFileSync } from "node:child_process";
import { ffmpeg } from "../lib/paths.mjs";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "win-hybrid-"));
process.env.FLOW_DATA_DIR = path.join(root, "data");
process.env.FLOW_OUT_DIR = path.join(root, "out");
process.env.FLOW_HYBRID_FALLBACK = "hold";
const piece = {
  id: "w-blue",
  name: "Blue flower pendant",
  category: "pendant",
  brand: "winniee",
  colours: ["blue"],
  text: "blue petals",
  photos: [
    {
      kind: "product",
      src: path.resolve("data/shots/phulwari-botanical-pendant-mwtfjl9j.jpg"),
    },
    { kind: "styled", src: path.join(root, "wrong.jpg") },
  ],
};
const board = {
  title: "Neela phool",
  tagline: "A little sky",
  caption: "For you",
  style: "tide",
  beats: ["macro", "background", "product", "styled"].map((visualKind, i) => ({
    visualKind,
    action: "inspect flower",
    lineHindi: "ये फूल देखा है कभी, आसमान की तरह नीला?",
    cards: [
      ["Ye phool", "dekha hai?"],
      ["Aasmaan sa", "neela?"],
    ],
    queries: ["blue flower", "sky"],
  })),
};
test("five directions and relevance gates", async () => {
  for (const format of formats)
    assert.deepEqual(
      validateBoard({
        ...board,
        format,
        jewellery: piece,
        hook: board.beats[0].lineHindi,
      }),
      [],
    );
  const romanErrors = validateBoard({
    ...board,
    format: "discovery",
    jewellery: piece,
    hook: "Kya hai ye?",
    beats: board.beats.map((b, i) => (i === 0 ? { ...b, lineHindi: "Kya hai ye?" } : b)),
  });
  assert.ok(romanErrors.some((e) => /Devanagari/i.test(e)), `Expected explicit Devanagari error, got: ${romanErrors}`);
  const { normalizeBoard } = await import("../lib/flow/director.mjs");
  const noisy = normalizeBoard({
    ...structuredClone(board),
    title: "Neelā Phool — Special Edition Drop",
    format: "discovery",
    jewellery: piece,
    beats: board.beats.map((b, i) =>
      i === 0
        ? { ...b, cards: [["Ye phool kabhi murjhaate nahi", "Asli khushboo hamesha!"], ["Dekho zara paas se abhi", "Neela rang bilkul asli"]] }
        : { ...b },
    ),
  });
  assert.deepEqual(validateBoard(noisy), []);
  assert.ok(noisy.title.length <= 24);
  assert.ok(noisy.beats[0].cards.flat().every((line) => line.length <= 23));
  assert.equal(score({ safe: true, scores: [7, 10, 10, 10, 10, 10, 10] }), 0);
  assert.equal(score({ safe: false, scores: Array(7).fill(10) }), 0);
  assert.equal(score({ safe: true, scores: Array(7).fill(9) }), 90);
  const matches = await searchStock("pexels", "blue", true, "fake", async () =>
    JSON.stringify({
      videos: [
        {
          duration: 9,
          id: 12,
          video_files: [{ width: 720, height: 1280, link: "test" }],
        },
      ],
    }),
  );
  assert.equal(matches[0].id, "pexels-v-12");
});
test("board, mismatch, stock hold, candidate selection, resume, manual approval", async () => {
  execFileSync(ffmpeg(), [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:s=720x1280",
    "-frames:v",
    "1",
    piece.photos[1].src,
  ]);
  const replies = [
    {
      usable: true,
      styledMatch: false,
      details: "blue",
      concepts: ["discovery", "memory", "twist"].map((format, i) => ({
        format,
        idea: "idea " + i,
        fit: 95 - i,
      })),
    },
    board,
    { pass: true, issues: [] },
  ];
  const options = {
    cfg: { ...envConfig(), facelessAutopublish: true, flowMusicEnabled: false },
    catalogOverride: [piece],
    ttsProvider: "local_tone",
    productId: piece.id,
    pipeline: "hybrid",
    useFlowStoryClips: true,
    useFlowReveal: false,
    useFlowMusic: false,
    hybridServices: { ask: async () => replies.shift(), keys: {} },
    flowRenderer: () => assert.fail("unexpected Flow generation"),
    videoQcFn: async () => ({ passed: true, score: 99 }),
    publishFn: () => assert.fail("unexpected publish"),
  };
  const held = await produceFacelessReel({ ...options, storyboardOnly: true });
  assert.equal(held.pausedProvider, "storyboard");
  assert.equal(held.productImagePath, held.styledImagePath);
  assert.equal(held.script.beats[3].visualKind, "product");
  assert.equal(held.audioClips, undefined);
  const pause = await produceFacelessReel({ ...options, resumeJobId: held.id });
  assert.equal(pause.pausedProvider, "stock");
  replies.push({
    rows: [
      { index: 0, safe: false, scores: Array(7).fill(10) },
      { index: 1, safe: true, scores: Array(7).fill(9), why: "blue sky" },
    ],
  });
  options.hybridServices.keys = { pexels: "fake" };
  options.hybridServices.search = async (p, q, v) =>
    v ? [] : [{ id: q, provider: p }];
  options.hybridServices.download = async (c, dir, i) => {
    const file = path.join(dir, i + ".jpg");
    fs.copyFileSync(piece.photos[1].src, file);
    return file;
  };
  const job = await produceFacelessReel({ ...options, resumeJobId: held.id });
  assert.equal(job.shots[1].id, "sky");
  assert.equal(
    job.status,
    "awaiting_human_review",
    JSON.stringify(job.technicalQc),
  );
  assert.ok(fs.existsSync(job.coverPath));
  console.log(job.reelPath);
});

test("hybrid mode rejects 0-background boards and combines stock background with one script-driven Flow product video", async () => {
  const zeroBg = validateBoard({
    ...board,
    format: "discovery",
    jewellery: piece,
    hook: board.beats[0].lineHindi,
    beats: board.beats.map((b) => ({ ...b, visualKind: b.visualKind === "background" ? "product" : b.visualKind })),
  });
  assert.ok(zeroBg.some((e) => /background/i.test(e)), `Expected 0-background rejection, got: ${zeroBg}`);

  const flowClip = path.join(root, "flow-product.mp4");
  execFileSync(ffmpeg(), [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "testsrc2=s=720x1280:d=4:r=24",
    "-c:v", "libx264", "-pix_fmt", "yuv420p",
    flowClip,
  ]);
  const replies = [
    {
      usable: true,
      styledMatch: false,
      details: "blue pressed petals in clear oval resin pendant",
      concepts: ["discovery", "memory", "twist"].map((format, i) => ({
        format,
        idea: "flow idea " + i,
        fit: 96 - i,
      })),
    },
    board,
    { pass: true, issues: [] },
    {
      rows: [
        { index: 0, safe: true, scores: Array(7).fill(9), why: "matching blue petals" },
      ],
    },
  ];
  let capturedFlowJob = null;
  const job = await produceFacelessReel({
    cfg: { ...envConfig(), flowMusicEnabled: false, useFlowReveal: true },
    catalogOverride: [piece],
    ttsProvider: "local_tone",
    productId: piece.id,
    pipeline: "hybrid",
    useFlowStoryClips: true,
    useFlowReveal: true,
    useFlowMusic: false,
    hybridServices: {
      ask: async () => replies.shift(),
      keys: { pexels: "fake" },
      search: async (p, q, v) => (v ? [] : [{ id: `p-${q}`, provider: p }]),
      download: async (c, dir, i) => {
        const file = path.join(dir, i + ".jpg");
        fs.copyFileSync(piece.photos[1].src, file);
        return file;
      },
    },
    flowRenderer: async (fj) => {
      capturedFlowJob = fj;
      return { clips: [flowClip] };
    },
    videoQcFn: async () => ({ passed: true, score: 95 }),
  });
  const earlyReveal = validateBoard({
    ...board,
    format: "metaphor",
    jewellery: piece,
    hook: board.beats[0].lineHindi,
    beats: ["product", "background", "styled", "macro"].map((visualKind, i) => ({
      ...board.beats[i],
      visualKind,
    })),
  });
  assert.ok(earlyReveal.some((e) => /Beat 1|beat 3/i.test(e)), `Expected Beat-1 full product spoiler rejection, got: ${earlyReveal}`);

  assert.ok(capturedFlowJob, "Expected Flow renderer to be called for the single product video");
  assert.equal(capturedFlowJob.script.scenes.length, 1);
  assert.equal(capturedFlowJob.script.scenes[0].useProductImage, true);
  assert.match(capturedFlowJob.script.scenes[0].visualPrompt, /inspect flower/i);
  assert.equal(job.script.beats[2].visualKind, "flow_reveal", "Beat 3 must persist flow_reveal in saved job script");
  assert.equal(job.status, "awaiting_human_review", JSON.stringify(job.technicalQc));
  assert.ok(fs.existsSync(job.reelPath));
  assert.ok(fs.existsSync(job.coverPath));
});

test('stock adapters keep eligible vertical files (4.5s+), prioritize videos first, and reject <86 mediocre stock',async()=>{
 const read=body=>async()=>JSON.stringify(body);
 const videos=await searchStock('pixabay','flower',true,'fake',read({hits:[{id:12,duration:5,videos:{medium:{url:'vertical',width:720,height:1280}}},{id:13,duration:9,videos:{large:{url:'wide',width:1280,height:720}}}]}));
 assert.deepEqual(videos.map(x=>x.asset),['vertical']);
 const photos=await searchStock('unsplash','flower',false,'fake',read({results:[{id:'123',width:1800,urls:{regular:'photo'},user:{name:'author'},links:{download_location:'tracking',html:'page'}}]}));
 assert.equal(photos[0].creator,'author');assert.equal(photos[0].tracking,'tracking');

 const { sourceBoard } = await import('../lib/flow/stock.mjs');
 const searchOrder = [];
 await assert.rejects(
   sourceBoard({
     job: { id: 'mediocre', outDir: path.join(root, 'mediocre'), hybridFallback: 'hold' },
     script: { beats: [{ visualKind: 'background', action: 'ocean waves', lineHindi: 'नीला समंदर', queries: ['aqua waves', 'blue sea'] }] },
     brief: { details: 'aqua bead necklace' },
     product: piece.photos[0].src,
     recent: [],
     keys: { pixabay: 'fake' },
     onProgress: () => {},
     save: () => {},
     search: async (p, q, v) => {
       searchOrder.push(`${q}:${v ? 'video' : 'photo'}`);
       return v ? [] : [{ id: `px-${q}`, provider: p }];
     },
     download: async (c, dir, i) => {
       const file = path.join(dir, `${i}.jpg`);
       fs.copyFileSync(piece.photos[0].src, file);
       return file;
     },
     ask: async () => ({
       rows: [
         { index: 0, safe: true, scores: [8, 8, 8, 8, 8, 8, 8], why: 'mediocre generic wood table' },
         { index: 1, safe: true, scores: [8, 8, 8, 8, 8, 8, 8], why: 'mediocre generic shadow' },
       ],
     }),
   }),
   /No stock match above threshold/,
 );
 assert.deepEqual(searchOrder.slice(0, 2), ['aqua waves:video', 'blue sea:video']);
});
