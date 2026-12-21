import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { produceFacelessReel } from "../lib/flow/standalone.mjs";
import { qwen } from "../lib/flow/modal.mjs";
import {
  observationKey,
  saveObservation,
  readObservation,
  forget,
} from "../lib/flow/observations.mjs";
const photo = path.resolve(
  "data/shots/phulwari-botanical-pendant-mwtfjl9j.jpg",
);
const piece = {
  id: "blue",
  brand: "winniee",
  name: "Blue pendant",
  category: "pendant",
  colours: ["blue"],
  text: "petals",
  photos: [{ kind: "product", src: photo }],
};
const analysis = {
  usable: true,
  details: "blue gold-plated pendant",
  reason: "one",
  styledMatch: false,
  focus: [0.3, 0.6],
  concepts: ["discovery", "memory", "twist"].map((format, i) => ({
    format,
    idea: `idea ${i}`,
    fit: 98 - i,
  })),
};
const draft = {
  title: "Blue",
  caption: "A flower",
  tagline: "Sky blue",
  style: "tide",
  beats: ["macro", "background", "product", "product"].map((visualKind) => ({
    visualKind,
    action: "blue flower",
    lineHindi: "फूल देखा है कभी?",
    cards: [
      ["Ye phool", "dekha hai?"],
      ["Aasmaan sa", "neela?"],
    ],
    queries: ["blue flower petals", "morning sunlit linen"],
  })),
};
const pass = { pass: true, issues: [] };
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "board-cache-"));
  const orig = process.env;
  process.env = {
    ...orig,
    FLOW_DATA_DIR: root,
    FLOW_OUT_DIR: path.join(root, "out"),
    FLOW_MODAL_ENABLED: "1",
    FLOW_MODAL_LIMIT_CONFIRMED: "yes",
    FLOW_MODAL_URL: "https://fixture.us-east.modal.run",
    FLOW_MODAL_KEY: "fixture",
    FLOW_MODAL_SECRET: "fixture",
  };
  t.after(() => {
    process.env = orig;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const logs = [];
  const opts = {
    productId: "blue",
    catalogOverride: [piece],
    pipeline: "hybrid",
    storyboardOnly: true,
    onProgress: (s) => logs.push(s),
    cfg: { geminiApiKey: "fixture", geminiBaseUrl: "https://gemini.invalid" },
  };
  const requests = [];
  const replies = [];
  const primary = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    if (url.startsWith("https://gemini.invalid")) {
      const first = primary.shift();
      return first
        ? Response.json({
            candidates: [
              { content: { parts: [{ text: JSON.stringify(first) }] } },
            ],
          })
        : Response.json({ error: {} }, { status: 429 });
    }
    if (body.op) return Response.json({ protocol: 1, ready: true });
    if (body.board) return Response.json({ ticket: "a".repeat(48) });
    if (body.close) return Response.json({ closed: true, workerMs: 300 });
    if (!replies.length) return Response.json({ error: "generation" });
    return Response.json({
      model: qwen,
      turn: body.turn,
      loadMs: 100,
      stageMs: 25,
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify(replies.shift()) },
        },
      ],
    });
  });
  return { root, requests, logs, opts, replies, primary };
}
test("one submission for all five turns, then release, cache only verified features and regenerate ideas", async (t) => {
  const { opts, requests, replies, logs, primary } = fixture(t);
  replies.push(
    analysis,
    draft,
    { pass: false, issues: ["weak ending"] },
    draft,
    pass,
  );
  const job = await produceFacelessReel(opts);
  assert.equal(job.pausedProvider, "storyboard");
  assert.equal(job.review.autoRevised, true);
  assert.equal(requests.filter((r) => r.board).length, 1);
  assert.equal(requests.filter((r) => r.contents).length, 1);
  assert.equal(requests.at(-1).close, true);
  assert.deepEqual(
    requests.filter((r) => r.next).map((r) => r.next.temperature),
    [0.75, 0.15, 0.4, 0.15],
  );
  assert.equal(readObservation(job.observationKey).details, "blue, pendant");
  assert.ok(logs.some((m) => m.includes("worker 300")));
  requests.length = 0;
  primary.push({ concepts: analysis.concepts }, draft, pass);
  const again = await produceFacelessReel({ ...opts, topic: "fresh" });
  assert.equal(again.pausedProvider, "storyboard");
  assert.equal(requests.length, 3);
  assert.equal(requests[0].contents[0].parts.length, 1);
  assert.match(requests[0].contents[0].parts[0].text, /fresh/);
  assert.ok(logs.some((m) => m.includes("cache hit")));
});
test("mid-board outage, partial worker failure and resume do not resubmit or repeat ideas", async (t) => {
  const { opts, requests, replies, primary } = fixture(t);
  primary.push(analysis);
  replies.push(draft);
  const paused = await produceFacelessReel(opts);
  assert.equal(paused.pausedProvider, "gemini-board");
  assert.equal(paused.boardReplies.length, 2);
  assert.equal(requests.find((r) => r.board).temperature, 0.75);
  assert.equal(requests.at(-1).close, true);
  const again = await produceFacelessReel({ ...opts, retryBoard: true });
  assert.equal(again.pausedProvider, "gemini-board");
  assert.equal(requests.filter((r) => r.board).length, 1);
  primary.push(pass);
  const done = await produceFacelessReel({ ...opts, retryBoard: true });
  assert.equal(done.pausedProvider, "storyboard");
  assert.equal(requests.filter((r) => r.board).length, 1);
  assert.match(
    requests.at(-1).contents[0].parts[0].text,
    /^Independent review/,
  );
});
test("private observation corrections, deletion and invalidation", (t) => {
  const { root } = fixture(t);
  const other = path.join(root, "other");
  fs.writeFileSync(other, "two");
  const key = (
    p = piece,
    files = [photo, other],
    model = "a",
    prompt = "inspect",
  ) => observationKey(p, files, model, prompt);
  const k = key();
  saveObservation(
    k,
    piece,
    { ...analysis, details: "verified blue petals" },
    true,
  );
  assert.equal(readObservation(k).details, "verified blue petals");
  for (const changed of [
    key({ ...piece, id: "other" }),
    key({ ...piece, text: "new" }),
    key(piece, [other, photo]),
    key(piece, undefined, "b"),
    key(piece, undefined, "a", "revised"),
  ])
    assert.equal(readObservation(changed), null);
  fs.writeFileSync(other, "three");
  assert.equal(readObservation(key()), null);
  forget(k);
  assert.equal(readObservation(k), null);
});
test("unsupported material claim requires rewrite before critique and release", async (t) => {
  const { opts, replies, requests } = fixture(t);
  replies.push(
    analysis,
    { ...draft, caption: "Gold-plated pendant" },
    draft,
    pass,
  );
  const job = await produceFacelessReel(opts);
  assert.equal(job.pausedProvider, "storyboard");
  assert.equal(job.review.autoRevised, true);
  assert.deepEqual(
    requests.filter((r) => r.next).map((r) => r.next.temperature),
    [0.75, 0.4, 0.15],
  );
});
test("no GPU POST when weights are missing or when a legacy service responds", async (t) => {
  const { opts } = fixture(t);
  const requests = [];
  globalThis.fetch = async (url, { body }) => {
    requests.push(JSON.parse(body));
    return url.includes("gemini.invalid")
      ? Response.json({ error: {} }, { status: 429 })
      : Response.json({ protocol: 1, ready: false });
  };
  const job = await produceFacelessReel(opts);
  assert.equal(job.pausedProvider, "gemini-board");
  assert.deepEqual(requests.slice(1), [{ op: "board-ready" }]);
});
test("transient fetch failure during a read-only poll retries cleanly without dropping the Qwen session", async (t) => {
  const { opts, replies } = fixture(t);
  replies.push(analysis, draft, pass);
  const origFetch = globalThis.fetch;
  let injectedDrop = false;
  let sentPending = false;
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (!url.startsWith("https://gemini.invalid") && body.ticket && body.turn === 2 && !body.close) {
      if (body.next && !sentPending) {
        sentPending = true;
        return Response.json({ pending: true });
      }
      if (!body.next && !injectedDrop) {
        injectedDrop = true;
        throw new TypeError("fetch failed");
      }
    }
    return origFetch(url, options);
  };
  const job = await produceFacelessReel(opts);
  assert.equal(injectedDrop, true);
  assert.equal(job.pausedProvider, "storyboard");
});
test("dropped next-turn POST resends next payload instead of starving GPU into idle", async (t) => {
  const { opts, replies } = fixture(t);
  replies.push(analysis, draft, pass);
  const origFetch = globalThis.fetch;
  let droppedNextOnce = false;
  let resentNext = false;
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (!url.startsWith("https://gemini.invalid") && body.ticket && body.turn === 1 && body.next && !body.close) {
      if (!droppedNextOnce) {
        droppedNextOnce = true;
        throw new TypeError("fetch failed");
      }
      resentNext = true;
    }
    return origFetch(url, options);
  };
  const job = await produceFacelessReel(opts);
  assert.equal(droppedNextOnce, true);
  assert.equal(resentNext, true);
  assert.equal(job.pausedProvider, "storyboard");
});
