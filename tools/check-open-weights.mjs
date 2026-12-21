import '../lib/paths.mjs';
import { localModels, inferLocal } from '../lib/flow/open-weights.mjs';
import { deflateSync, crc32 } from 'node:zlib';
// An offline-generated visual test. Never submit the owner's catalogue for diagnostics.
function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const bytes = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), bytes, number(crc32(bytes))]);
}
function square(channel) {
  const row = Buffer.alloc(1 + 224 * 3);
  for (let x = 0; x < 224; x++) row[1 + x * 3 + channel] = 255;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(224), number(224), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(Buffer.concat(Array(224).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}
const colors = ['red', 'green', 'blue'];
const first = Math.floor(Math.random() * 3),
  second = (first + 1) % 3;
const parts = [
  {
    text: 'Identify the two square colours in order. Choose red, green or blue. Add a greeting in Hindi. Return JSON {"colors":["first","second"],"hindi":"..."}.',
  },
  ...[first, second].map((c) => ({ inline_data: { mime_type: 'image/png', data: square(c) } })),
];
const models = localModels(parts);
if (!models.length) {
  console.error('Enable FLOW_LOCAL_QWEN=qwen3.5:9b or FLOW_LOCAL_NEMOTRON=1 first.');
  process.exitCode = 1;
}
for (const model of models) {
  try {
    const answer = await inferLocal(model, parts, 0);
    if (
      answer.colors?.[0] !== colors[first] ||
      answer.colors?.[1] !== colors[second] ||
      !/[\u0900-\u097f]/.test(answer.hindi)
    )
      throw Error();
    console.log(
      `${model}: two-image order, Devanagari and JSON passed. This does not test video or creative quality.`,
    );
  } catch {
    console.error(
      `${model}: local check failed. Verify the server, installed model, memory and image support.`,
    );
    process.exitCode = 1;
  }
}
