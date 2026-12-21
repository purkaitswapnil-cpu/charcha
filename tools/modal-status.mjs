import '../lib/paths.mjs';
import { configured } from '../lib/flow/modal.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Only the private CPU endpoint: an empty ticket returns before policy, ledger or spawn.
async function check() {
  const url = process.env.FLOW_MODAL_URL;
  if (!configured()) return 'worker configuration incomplete';
  if (!/^https:\/\/[a-z0-9-]+--charcha-inference-inference(?:\.[a-z0-9-]+)?\.modal\.run\/?$/.test(url)) return 'unexpected endpoint name; skipped';
  try {
    const res = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(65000),
      headers: {'Content-Type':'application/json','Modal-Key':process.env.FLOW_MODAL_KEY,'Modal-Secret':process.env.FLOW_MODAL_SECRET},
      body: JSON.stringify({ticket:''}) });
    if (!res.ok) return `HTTP ${res.status}`;
    const data = await res.json().catch(()=>null);
    return data?.error === 'invalid' ? 'private endpoint responded as expected' : 'unexpected endpoint response';
  } catch(e) {
    const code = e.cause?.code;
    return ['ENOTFOUND','ECONNRESET','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code) ? code : e.name === 'TimeoutError' ? 'timeout' : 'connection or header error';
  }
}
console.log('Endpoint:', await check());
const child = spawnSync('python',[fileURLToPath(new URL('./modal-status.py',import.meta.url))],{timeout:60000,encoding:'utf8',stdio:['ignore','pipe','ignore']});
if(child.status === 0) console.log(child.stdout.trim());
else console.log('Ledger check unavailable; check Python and Modal SDK.');
