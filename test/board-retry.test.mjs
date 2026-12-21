import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { callGeminiJson } from "../lib/flow/scriptwriter.mjs";
import {
  produceFacelessReel,
  buildOfflineFacelessScript,
} from "../lib/flow/standalone.mjs";
import { createJob, updateJob } from "../lib/flow/store.mjs";
const cfg = {
  geminiApiKey: "fixture",
  geminiBaseUrl: "https://example.invalid",
  geminiModel: "fixture",
};
test("overload backs off, then recovers or signals a pause", async (t) => {
  let n = 0;
  const delays = [], messages = [];
  t.mock.method(globalThis, "fetch", async () =>
    ++n === 4
      ? Response.json({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        })
      : Response.json({ error: { message: "high demand" } }, { status: 503 }),
  );
  const options = {
    cfg,
    boardProgress: message => messages.push(message),
    boardBudget: {remainingMs: 3600000},
    wait: async (ms) => delays.push(ms),
  };
  assert.deepEqual(await callGeminiJson("fixture", options), { ok: true });
  assert.deepEqual(delays, [60000, 180000, 300000]);
  await assert.rejects(callGeminiJson("fixture", options), {
    code: "GEMINI_BUSY",
  });
  assert.equal(n, 11);
  assert.deepEqual(delays.map(ms => ms / 60000), [1, 3, 5, 1, 3, 5, 10, 15, 17]);
  assert.match(messages.at(-1), /Next attempt at .*final retry/);
});
test("continuous 503s use exactly an hour; respect Retry-After", async t => {
  let hint = "0";
  t.mock.method(globalThis, "fetch", async () => Response.json({}, {status:503, headers:{"Retry-After":hint}}));
  const delays = [];
  const run = () => assert.rejects(callGeminiJson("fixture", {cfg, boardProgress:()=>{}, wait:async ms=>delays.push(ms/60000)}), {code:"GEMINI_BUSY"});
  await run();
  assert.deepEqual(delays.splice(0), [1,3,5,10,15,26]);
  hint = "1200";
  await run();
  assert.deepEqual(delays.splice(0), [20,20,20]);
  hint = "3601";
  await run();
  assert.deepEqual(delays, []);
});
test("recover an old failed storyboard, pause at script generation, resume without repeating analysis or rendering", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "board-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  process.env.FLOW_DATA_DIR = path.join(root, "data");
  process.env.FLOW_OUT_DIR = path.join(root, "out");
  const photo = path.resolve(
    "data/shots/phulwari-botanical-pendant-mwtfjl9j.jpg",
  );
  const piece = {
    name: "Blue flower pendant",
    category: "pendant",
    id: "w-blue",
    brand: "winniee",
    photoSrc: photo,
  };
  const { id } = createJob({
    kind: "faceless",
    scriptSource: "hybrid",
    script: buildOfflineFacelessScript(piece),
  });
  updateJob(id, {
    status: "failed",
    error: "Gemini API error (503 on gemini-3.8-flash): high demand",
    productImagePath: photo,
    styledImagePath: photo,
  });
  let calls = 0;
  const ask = async () => {
    switch (++calls) {
      case 1:
        return {
          usable: true,
          details: "blue",
          concepts: ["discovery", "memory", "twist"].map((format, i) => ({
            format,
            idea: "idea " + i,
            fit: 95 - i,
          })),
        };
      case 2:
        throw Object.assign(Error("overload"), { code: "GEMINI_BUSY" });
      case 3:
        return {
          title: "Blue",
          caption: "A flower",
          tagline: "Sky blue",
          beats: ["macro", "product", "macro", "product"].map((visualKind) => ({
            visualKind,
            action: "blue flower",
            lineHindi: "फूल देखा है कभी?",
            cards: [
              ["Ye phool", "dekha hai?"],
              ["Aasmaan sa", "neela?"],
            ],
          })),
        };
      case 4:
        return { pass: true, issues: [] };
      default:
        assert.fail("unexpected generation");
    }
  };
  const opts = { cfg, hybridServices: { ask } };
  const pause = await produceFacelessReel({ ...opts, retryBoard: true });
  assert.equal(pause.pausedProvider, "gemini-board");
  assert.equal(pause.id, id);
  const done = await produceFacelessReel({ ...opts, resumeJobId: id });
  assert.equal(done.pausedProvider, "storyboard");
  assert.equal(done.script.jewellery.id, piece.id);
  assert.equal(done.audioClips, undefined);
  assert.equal(calls, 4);
  await assert.rejects(
    produceFacelessReel({ ...opts, retryBoard: true }),
    /No interrupted/,
  );
});
