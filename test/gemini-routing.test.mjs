import test from 'node:test';
import assert from 'node:assert/strict';
import {callGeminiJson} from '../lib/flow/scriptwriter.mjs';
for (const [model,status,expected] of [
  ['gemini-2.0-flash',200,['gemini-3.8-flash']],
  ['models/custom',404,['custom','gemini-3.8-flash']],
  ['custom',429,['custom']],
  ['custom',403,['custom']],
]) test(`Gemini ${model} status ${status}`,async t=>{
  const seen=[];
  t.mock.method(globalThis,'fetch',async url=>{
    seen.push(new URL(url).pathname.split('/').pop().split(':')[0]);
    return Response.json(status===200?{candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]}:{error:{message:'provider failure'}},{status});
  });
  const req=callGeminiJson('test',{cfg:{geminiApiKey:'fixture',geminiBaseUrl:'https://example.invalid',geminiModel:model}});
  if(status===200) assert.deepEqual(await req,{ok:true});
  else await assert.rejects(req,err=>expected.every(m=>err.message.includes(`${status} on ${m}`)));
  assert.deepEqual(seen,expected);
});
