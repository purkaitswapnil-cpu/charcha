import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { createInterface } from 'node:readline/promises';
import { parseEnv } from '../../lib/paths.mjs';
import { snapshot } from './library.mjs';

const pkg = fileURLToPath(new URL('../../', import.meta.url));

const script = (name) => fs.readFileSync(path.join(pkg, 'ops', 'oracle', name), 'utf8').replace(/\r/g, '');
const names =
  `GEMINI_API_KEY GEMINI_MODEL TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID COVERR_API_KEY PIXABAY_API_KEY UNSPLASH_ACCESS_KEY PEXELS_API_KEY
FLOW_PROJECT_URL FLOW_MUSIC_URL FLOW_CATALOG_URL FLOW_TTS_PROVIDER FLOW_EDGE_VOICE FLOW_TTS_MODEL FLOW_GEMINI_VOICE FLOW_TTS_BATCH FLOW_ALLOW_PAID_API GEMINI_UNBILLED_CONFIRMED FLOW_MUSIC_ENABLED FLOW_MUSIC_REUSE FLOW_MUSIC_INSTRUMENTAL FLOW_USE_FLOW_REVEAL FLOW_USE_FLOW_STORY FLOW_FACELESS_VIDEO_QC FLOW_FACELESS_MIN_QC FLOW_FACELESS_REQUIRE_SHORTLIST FLOW_DAILY_TIME FLOW_TIMEZONE FLOW_DAY_CAP FLOW_MONTH_CAP FLOW_SCENE_CAP FLOW_MUSIC_CAP FLOW_RESERVE`.split(
    /\s+/,
  );
export function settings(env) {
  const rows = ['FLOW_DAILY_MODE=faceless', 'FLOW_FACELESS_PIPELINE=hybrid'];
  const selected = [...names];
  if(env.FLOW_MODAL_ENABLED==='1'){
    if(!env.FLOW_MODAL_KEY || !env.FLOW_MODAL_SECRET || !env.FLOW_MODAL_URL || env.FLOW_MODAL_LIMIT_CONFIRMED!=='yes')
      throw Error('Incomplete Modal settings. Disable fallback or verify provider controls first.');
    selected.push('FLOW_MODAL_ENABLED','FLOW_MODAL_LIMIT_CONFIRMED','FLOW_MODAL_URL','FLOW_MODAL_KEY','FLOW_MODAL_SECRET',
      'FLOW_MODAL_OMNI','FLOW_MODAL_AV_VERIFIED');
  }
  for (const name of selected) {
    const value = env[name];
    if (!value) continue;
    if (/[\r\n\0']/.test(value)) throw Error(`Unsupported character in ${name}`);
    rows.push(`${name}='${value}'`);
  }
  if (!env.FLOW_TTS_PROVIDER) rows.push('FLOW_TTS_PROVIDER=edge');
  return rows.join('\n') + '\n';
}
function run(program, args, input) {
  const r = spawnSync(program, args, {
    input,
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
    windowsHide: false,
  });
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw Error(`${program} did not finish successfully. Stop here and review the message above.`);
}
async function confirm(word, note) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if ((await rl.question(`${note}\nType ${word} to continue: `)).trim() !== word)
      throw Error('Cancelled');
  } finally {
    rl.close();
  }
}
export async function verify(site) {
  const base = `https://${site}`;
  const get = (route, opts) =>
    fetch(base + route, { signal: AbortSignal.timeout(15000), redirect: 'error', ...opts });
  const index = await get('/reels.json');
  if (!index.ok || !index.headers.get('cache-control')?.includes('no-store'))
    throw Error('Unexpected gallery response');
  const items = await index.json();
  if (!Array.isArray(items) || !(await (await get('/')).text()).includes('The reel collection'))
    throw Error('Unexpected site');
  for (const route of ['/api/flow/state', '/flow.html', '/json/version', '/vnc.html'])
    if ((await get(route)).status !== 404) throw Error('Private route isolation check failed');
  if (items.length) {
    const media = await get(`/media/${items[0].id}.mp4`, { headers: { Range: 'bytes=0-15' } });
    if (media.status !== 206 || Buffer.from(await media.arrayBuffer()).toString('ascii', 4, 8) !== 'ftyp')
      throw Error('MP4 seeking check failed');
  }
  console.log(
    `Verified ${base}/ — ${items.length} approved reels. ${items.length ? 'MP4 range passed.' : 'Playback not verified: empty gallery.'}`,
  );
}
async function main() {
  const cmd = process.argv[2] || 'check';
  const ip = process.env.ORACLE_IP || '129.225.106.30';
  const site = process.env.ORACLE_SITE || `reels.${ip.replaceAll('.', '-')}.sslip.io`;
  if (
    !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ||
    !/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(site) ||
    site.includes('..')
  )
    throw Error('Invalid Oracle IP or DNS name');
  console.log(`Target ubuntu@${ip} | Proposed gallery host ${site}`);
  if (cmd === 'verify') return verify(site);
  if (cmd === 'help') return console.log(script('README.txt'));
  const key = process.env.FLOW_SSH_KEY || path.join(os.homedir(), '.ssh', 'avid_oracle');
  const opts = [
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    'ConnectTimeout=15',
    '-o',
    'ExitOnForwardFailure=yes',
  ];
  if (fs.existsSync(key)) opts.push('-i', key);
  const host = `ubuntu@${ip}`;
  const ssh = (command, input, more = []) => run('ssh', [...opts, ...more, host, command], input);
  const control = 'bash /opt/charcha-oracle/ops/oracle/control.sh';
  if (cmd === 'login')
    return ssh(`${control} login`, undefined, ['-t', '-L', '127.0.0.1:6080:127.0.0.1:6080']);
  if (cmd === 'studio') {
    console.log(
      'Open http://127.0.0.1:4848/flow.html and http://127.0.0.1:4850/ after SSH connects. Ctrl+C closes the private tunnel.',
    );
    return run('ssh', [
      ...opts,
      '-N',
      '-L',
      '127.0.0.1:4848:127.0.0.1:4848',
      '-L',
      '127.0.0.1:4850:127.0.0.1:4850',
      host,
    ]);
  }
  if (['status', 'stop', 'restart', 'rollback', 'activate', 'publish'].includes(cmd)) {
    if (cmd === 'rollback')
      await confirm(
        'STOP',
        'Remove the Charcha public route and stop Oracle Charcha services. Files remain.',
      );
    if (cmd === 'restart')
      await confirm('RESTART', 'Restart Chrome, Studio and gallery only when no rendering is active.');
    if (cmd === 'activate')
      await confirm(
        'SWITCH',
        'Confirm local and Modal bots stopped, no pending jobs, sign-in verified. This starts the Oracle bot; daily jobs remain paused.',
      );
    if (cmd === 'publish') {
      const addresses = await lookup(site, { all: true, family: 4 });
      if (!addresses.length || !addresses.every((row) => row.address === ip))
        throw Error('Confirm the DNS points to this VM before public access.');
      await confirm(
        site,
        'Publish all final approvals publicly, including future approvals, and accept Let’s Encrypt terms (https://letsencrypt.org/repository/).',
      );
    }
    ssh(`${control} ${cmd} ${site}`);
    if (cmd === 'publish') await verify(site);
    return;
  }
  if (!['install', 'check'].includes(cmd)) throw Error('Use Oracle.cmd help');
  if (!fs.existsSync('lib/flow/daemon.mjs') || !fs.existsSync('.env'))
    throw Error('Run inside your Windows Charcha folder with .env');
  const env = parseEnv(fs.readFileSync('.env', 'utf8'));
  const data = path.resolve(env.CHARCHA_DATA || 'data'),
    out = path.resolve(env.CHARCHA_OUT || 'out');
  process.env.FLOW_DATA_DIR = path.resolve(env.FLOW_DATA_DIR || path.join(data, 'flow'));
  process.env.FLOW_OUT_DIR = path.resolve(env.FLOW_OUT_DIR || path.join(out, 'flow'));
  const { collection } = await import('../../gallery/library.mjs');
  const items = collection();
  console.log(`${items.length} eligible Windows reels`, items.map((x) => x.id).join(', '));
  const bytes = items.reduce(
    (n, item) => n + fs.statSync(path.join(process.env.FLOW_OUT_DIR, item.id, 'reel.mp4')).size,
    0,
  );
  const needed = 8 * 1024 ** 3 + 3 * bytes;
  const addresses = await lookup(site, { all: true, family: 4 });
  if (!addresses.length || !addresses.every((row) => row.address === ip))
    throw Error('Gallery DNS must point directly to this VM.');
  ssh(`bash -s -- ${site} ${needed}`, script('preflight.sh'));
  if (cmd === 'check') return;
  const config = settings(env);
  if (!env.GEMINI_API_KEY || !env.TELEGRAM_CHAT_ID || !env.TELEGRAM_BOT_TOKEN)
    throw Error('Missing bot or Gemini configuration');
  await confirm(
    ip,
    'Confirm correct private VM, local Studio/bot stopped and approved count correct. Install software and transfer approved reels, history and selected provider settings (including enabled Modal proxy credentials) via SSH.',
  );
  const backup = fs.mkdtempSync(path.join(os.homedir(), 'CharchaBackup-'));
  const count = snapshot(path.join(backup, 'library'));
  if (count !== items.length) throw Error('Approval list changed. Stop local workers and try again.');
  console.log('Private local backup:', backup);
  run('tar', ['-czf', path.join(backup, 'library.tgz'), '-C', backup, 'library']);
  const stage = `charcha-stage-${Date.now()}`;
  console.log('Private remote backup directory:', stage);
  ssh(`umask 077; mkdir ${stage}`);
  run('scp', [
    ...opts,
    path.join(pkg, 'runtime.tgz'),
    path.join(backup, 'library.tgz'),
    `${host}:${stage}/`,
  ]);
  ssh(
    `cd ${stage} && tar -xzf library.tgz && tar -xzf runtime.tgz ops/oracle/install.sh && bash ops/oracle/install.sh`,
    config,
  );
  console.log('Next: Oracle.cmd login, then Oracle.cmd studio. Read Oracle.cmd help before activation.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
