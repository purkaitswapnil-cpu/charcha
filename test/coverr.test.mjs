import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ffmpeg } from "../lib/paths.mjs";
import { searchStock, sourceBoard } from "../lib/flow/stock.mjs";
import { creditedCaption, coverrMessage } from "../lib/flow/coverr.mjs";
const item = {
  id: "abc",
  duration: 9,
  is_vertical: true,
  max_width: 1080,
  urls: {
    mp4_preview: "https://storage.coverr.co/test/preview?token=example",
    mp4_download: "https://storage.coverr.co/test/download?token=example",
  },
};
test("free portrait search, header only, no still or AI footage", async () => {
  const read = async (url, headers) => {
    assert.equal(headers["x-api-key"], "dummy");
    assert.ok(!url.includes("dummy"));
    const params = new URL(url).searchParams;
    assert.equal(params.get("query"), "blue waves");
    assert.equal(params.get("urls"), "true");
    assert.match(params.get("filter"), /-is_ai_generated:true/);
    return JSON.stringify({
      hits: [
        item,
        { ...item, is_premium: true },
        { ...item, is_vertical: false },
        { ...item, is_ai_generated: true },
        { ...item, duration: 1 },
        { ...item, urls: { mp4: "https://other.invalid" } },
      ],
    });
  };
  const found = await searchStock("coverr", "blue waves", true, "dummy", read);
  assert.equal(found.length, 1);
  assert.equal(found[0].full, item.urls.mp4_download);
  assert.deepEqual(
    await searchStock("coverr", "blue", false, "dummy", assert.fail),
    [],
  );
  assert.match(coverrMessage(Error("Stock API HTTP 429")), /quota/);
  assert.equal(creditedCaption("Hello", {}), "Hello");
});
test("only winning full file is used, no signed URL saved, credit once on resume", async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "coverr-"));
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));
  const clip = path.join(outDir, "sample.mp4");
  execFileSync(ffmpeg(), [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:s=360x640:r=4:d=3",
    "-c:v",
    "libx264",
    clip,
  ]);
  const requests = [];
  const shots = await sourceBoard({
    job: { outDir },
    script: {
      beats: [{ visualKind: "background", queries: ["ocean", "waves"] }],
    },
    brief: {},
    product: clip,
    recent: [],
    keys: { coverr: "dummy" },
    onProgress: () => {},
    save: () => {},
    search: async (p, q, v, k) =>
      searchStock(p, q, v, k, async () =>
        JSON.stringify({ hits: [{ ...item, id: q }] }),
      ),
    download: async (c, dir, i) => {
      requests.push([c.id, c.asset]);
      const f = path.join(dir, `${i}.mp4`);
      fs.copyFileSync(clip, f);
      return f;
    },
    ask: async () => ({
      rows: [
        { index: 0, safe: false, scores: Array(7).fill(10) },
        { index: 1, safe: true, scores: Array(7).fill(9) },
      ],
    }),
  });
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[2], ["coverr-v-waves", item.urls.mp4_download]);
  assert.ok(fs.existsSync(shots[0].file));
  assert.ok(!JSON.stringify(shots).includes("token="));
  assert.equal(
    creditedCaption(creditedCaption("Hi", shots), shots),
    "Hi\n\nVideos by Coverr (coverr.co)",
  );
});
