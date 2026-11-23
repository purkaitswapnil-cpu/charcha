// Takes a snapshot of the Winniee site's data (catalogue, hooks, campaigns, gifting) into data/winniee.json.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, WINNIEE, hasWinniee } from './paths.mjs';
import { load, save } from './store.mjs';

export function readWinniee() {
  return new Promise((resolve, reject) => {
    const args = ['--experimental-strip-types', '--no-warnings', '--import', './tests/unit/ts-alias-loader.mjs', path.join(ROOT, 'lib/sync-child.mjs')];
    const child = spawn(process.execPath, args, { cwd: WINNIEE, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(err.trim().split('\n').pop() || `exit ${code}`));
      try {
        resolve(JSON.parse(out));
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** Fresh data if the site's folder is there, otherwise the last snapshot. */
export async function sync() {
  const last = load('winniee', null);
  if (!hasWinniee()) return { data: last, fresh: false, error: last ? null : 'Winniee folder not found' };
  try {
    const data = await readWinniee();
    if (JSON.stringify({ ...data, at: 0 }) !== JSON.stringify({ ...last, at: 0 })) save('winniee', data);
    return { data, fresh: true, error: null };
  } catch (e) {
    return { data: last, fresh: false, error: e.message };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { data, fresh, error } = await sync();
  console.log(error ?? `${fresh ? 'fresh' : 'last'}: ${data.products.length} pieces, ${data.hooks.length} hooks, ${data.campaigns.length} campaigns, ${data.days.length} days`);
}
