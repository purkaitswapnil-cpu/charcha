// Small JSON files, written whole and swapped in, so a crash or a full disk never leaves half a file.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './paths.mjs';

const file = (name) => path.join(DATA, `${name}.json`);

export function load(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return fallback;
  }
}

export function save(name, value) {
  fs.mkdirSync(DATA, { recursive: true });
  const tmp = `${file(name)}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
    fs.renameSync(tmp, file(name));
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw e;
  }
  return value;
}
