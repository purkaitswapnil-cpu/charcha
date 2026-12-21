import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

for (const status of [200, 401, 429])
  test(`Coverr CLI with configured key: HTTP ${status}`, () => {
    const mock = `globalThis.fetch=async(url,opts)=>{
    if(new URL(url).hostname!=='api.coverr.co'||opts.headers['x-api-key']!=='dummy')throw Error('unexpected request');
    return new Response(JSON.stringify({hits:[{id:'one',duration:9,is_vertical:true,max_width:1080,urls:{mp4:'https://storage.coverr.co/example'}}]}),{status:${status}});
  };`;
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(mock),
        fileURLToPath(new URL("../lib/flow/coverr.mjs", import.meta.url)),
      ],
      {
        encoding: "utf8",
        timeout: 10000,
        env: { ...process.env, COVERR_API_KEY: "dummy" },
      },
    );
    assert.equal(result.status, status === 200 ? 0 : 1, result.stderr);
    assert.match(
      result.stdout + result.stderr,
      status === 200
        ? /Eligible vertical ocean clips: 1/
        : new RegExp("Coverr HTTP " + status),
    );
    assert.doesNotMatch(result.stdout + result.stderr, /dummy|unsettled/);
  });
