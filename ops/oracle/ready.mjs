import { envConfig } from '../../lib/flow/config.mjs';
import { TelegramClient } from '../../lib/flow/telegram.mjs';
import { checkCdpHealth } from '../../lib/flow/browser.mjs';
import { loadCatalog } from '../../lib/flow/catalog.mjs';
import { readState } from '../../lib/flow/store.mjs';
import { checkTtsProvider } from '../../lib/flow/tts.mjs';
import { stockKeys } from '../../lib/flow/stock.mjs';
import { budget } from '../../lib/flow/credits.mjs';

export async function ready(mode, cfg = envConfig(), tg = new TelegramClient(cfg)) {
  if (!tg.configured || !cfg.geminiApiKey) throw Error('Missing Telegram or Gemini settings.');
  if (cfg.takeOverTelegram || cfg.autoPost || cfg.facelessAutopublish || cfg.flowCreditGate !== 'strict')
    throw Error('Unsafe automation settings.');
  if ((await tg.call('getWebhookInfo')).url)
    throw Error(
      'Active Telegram webhook. Leave this worker stopped; use a dedicated bot or disconnect the previous service first.',
    );
  if (!(await checkCdpHealth(cfg.flowCdpUrl)).reachable) throw Error('Waiting for the Oracle browser.');
  if (mode === 'boot') return;
  if (!readState().dailyPaused && mode === 'activate') throw Error('Pause daily jobs before cutover.');
  if (!Object.values(stockKeys()).some(Boolean)) throw Error('No stock provider configured.');
  if (!(await checkTtsProvider(cfg)).ready)
    throw Error('Voice provider not ready. Check Linux settings and existing spend limits.');
  if (!(await loadCatalog({ catalogUrl: cfg.catalogUrl })).items.some((j) => j.brand === 'winniee'))
    throw Error('Winniee catalogue unavailable.');
  budget();
  if (mode === 'activate') {
    const updates = await tg.getUpdates(readState().telegramOffset, 0);
    if (updates.length)
      throw Error(
        'Pending Telegram messages. Process them on the old worker before switching, or review manually. No messages executed.',
      );
  }
  console.log(
    'Provider configuration, browser transport, catalogue and Telegram checks passed. Verify Google sign-in visually.',
  );
}
if (process.argv[1]?.endsWith('/ops/oracle/ready.mjs'))
  ready(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
