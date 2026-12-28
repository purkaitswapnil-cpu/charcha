// Instagram.cmd, on the laptop: puts the poster on the Oracle server, takes the Instagram key there, and connects Charcha.
//   Instagram.cmd            set up, or update after new code
//   Instagram.cmd key        a new Instagram key
//   Instagram.cmd password   a link to set the phone page's password again
//   Instagram.cmd status | pause | resume | logs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, parseEnv } from '../../lib/paths.mjs';
import { sshArgs } from '../../lib/outbox.mjs';

const IP = process.env.ORACLE_IP || '129.225.106.30';
export const HOST = process.env.POSTER_HOST || `post.${IP.replaceAll('.', '-')}.sslip.io`;
const FEEDS = process.env.SITE_FEEDS || 'https://winnieeclub.pages.dev/feeds/reels.json,https://taarini.purkaitswapnil.workers.dev/feeds/reels.json,https://purkaitswapnil-cpu.github.io/feeds/reels.json';
/** Everything the server needs, and nothing else from this folder. */
export const FILES = ['lib/instagram.mjs', 'lib/online.mjs', 'lib/paths.mjs', 'lib/poster/core.mjs', 'lib/poster/main.mjs', 'lib/poster/page.mjs', 'lib/poster/site.mjs', 'lib/poster/sync.mjs', 'web/shared/dates.js', 'web/shared/rules.js', 'ops/poster/service.sh', 'ops/poster/key.sh'];

/** .env with POSTER_SSH in it; every other line stays as it is. */
export const withServer = (text, target) => (/^\s*POSTER_SSH\s*=.*$/m.test(text) ? text.replace(/^\s*POSTER_SSH\s*=.*$/m, `POSTER_SSH=${target}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}\n# The server that posts to Instagram (Instagram.cmd)\nPOSTER_SSH=${target}\n`);
/** The Telegram lines for the server, if Charcha has a bot. */
export function telegram(env) {
  const ok = env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID && !/['\r\n]/.test(env.TELEGRAM_BOT_TOKEN + env.TELEGRAM_CHAT_ID);
  return ok ? `TELEGRAM_BOT_TOKEN='${env.TELEGRAM_BOT_TOKEN}'\nTELEGRAM_CHAT_ID='${env.TELEGRAM_CHAT_ID}'\n` : '';
}

function run(program, args, { input, quiet = false } = {}) {
  const r = spawnSync(program, args, { input, maxBuffer: 64e6, stdio: [input === undefined ? 'inherit' : 'pipe', quiet ? 'pipe' : 'inherit', 'inherit'] });
  if (r.error) throw r.error.code === 'ENOENT' ? new Error(`${program} isn’t on this laptop`) : r.error;
  if (r.status !== 0) throw new Error('It stopped there. See the message above.');
  return r.stdout;
}

function main() {
  const cmd = process.argv[2] ?? 'setup', target = process.env.POSTER_SSH || `ubuntu@${IP}`, file = path.join(ROOT, '.env');
  const ssh = (command, o = {}) => run('ssh', [...sshArgs(target, o.more), command], o);
  const APP = '/opt/winniee-poster';
  if (['status', 'pause', 'resume'].includes(cmd)) return ssh(`sudo -n ${APP}/run ${cmd}`);
  if (cmd === 'logs') return ssh('sudo -n journalctl -u winniee-poster -n 60 --no-pager -o cat');
  if (cmd === 'password') return ssh(`sudo -n ${APP}/run code`);
  if (cmd === 'key') return ssh(`sudo -n bash ${APP}/app/ops/poster/key.sh`, { more: ['-t'] });
  if (cmd !== 'setup') throw new Error('Instagram.cmd  [key | password | status | pause | resume | logs]');

  console.log(`Putting the poster on ${target}…`);
  const tar = run('tar', ['-cf', '-', '-C', ROOT, ...FILES], { input: '', quiet: true });
  ssh('rm -rf ~/winniee-poster-new && mkdir -p ~/winniee-poster-new && tar -xf - -C ~/winniee-poster-new && echo \'{"type":"module"}\' > ~/winniee-poster-new/package.json', { input: tar });
  ssh(`sudo -n bash ~/winniee-poster-new/ops/poster/service.sh ~/winniee-poster-new ${HOST} ${FEEDS} && rm -rf ~/winniee-poster-new`);
  const env = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', bot = telegram(parseEnv(env));
  if (bot) ssh('sudo -n tee /etc/winniee-poster/telegram >/dev/null', { input: bot });
  const had = run('ssh', [...sshArgs(target), 'sudo -n test -s /etc/winniee-poster/key && echo yes || echo no'], { quiet: true }).toString().trim() === 'yes';
  if (!had) {
    console.log('\nNow the key from developers.facebook.com (your app → Instagram → API setup with Instagram login → Generate token).');
    ssh(`sudo -n bash ${APP}/app/ops/poster/key.sh`, { more: ['-t'] });
    console.log('\nThe phone page. Open this link once to choose its password, then keep the page on your phone:');
    ssh(`sudo -n ${APP}/run code`);
  } else if (bot) ssh('sudo -n systemctl restart winniee-poster');
  fs.writeFileSync(file, withServer(env, target));
  console.log(`\nDone. Close Charcha and open it again: approved posts then go to the server by themselves.${bot ? '' : '\nFor messages when something goes out or goes wrong, add the Telegram lines to .env and run this again.'}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try { main(); } catch (e) { console.error(`\n${e.message}`); process.exitCode = 1; }
}
