// Interactive one-time setup wizard for Google Flow Reel Automation.
// Writes .env safely, auto-detects TELEGRAM_CHAT_ID, checks dependencies, and opens Flow login.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { ROOT, parseEnv } from '../paths.mjs';
import { DEFAULT_FLOW_MUSIC_URL, DEFAULT_FLOW_URL, envConfig } from './config.mjs';
import { loginInteractive } from './driver.mjs';
import { TelegramClient } from './telegram.mjs';

/**
 * Updates or appends KEY=value entries in an .env file while preserving existing comments and other keys.
 */
export function upsertEnvFile(envPath, updates) {
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const lines = existing ? existing.split(/\r?\n/) : [];
  const seen = new Set();

  const updatedLines = lines.map((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      seen.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }
    return line;
  });

  const missing = Object.entries(updates).filter(([k]) => !seen.has(k));
  if (missing.length > 0) {
    if (updatedLines.length > 0 && updatedLines[updatedLines.length - 1].trim() !== '') {
      updatedLines.push('');
    }
    for (const [k, v] of missing) {
      updatedLines.push(`${k}=${v}`);
    }
  }

  fs.writeFileSync(envPath, updatedLines.join('\n').replace(/\n*$/, '\n'));
}

/**
 * Polls Telegram getUpdates until a message arrives and returns { chatId, username }.
 */
export async function detectTelegramChatId(token, { apiBase = 'https://api.telegram.org', timeoutMs = 60000, pollIntervalMs = 2000 } = {}) {
  const base = apiBase.replace(/\/$/, '');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${base}/bot${token}/getUpdates`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      throw new Error(`Telegram token check failed: ${json.description || res.status}`);
    }
    const updates = Array.isArray(json.result) ? json.result : [];
    for (let i = updates.length - 1; i >= 0; i--) {
      const chat = updates[i]?.message?.chat || updates[i]?.callback_query?.message?.chat;
      if (chat?.id) {
        return { chatId: String(chat.id), username: chat.username || chat.first_name || '' };
      }
    }
    if (Date.now() + pollIntervalMs >= deadline) break;
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
  return null;
}

export async function runSetupWizard({ runCheck } = {}) {
  const envPath = path.join(ROOT, '.env');
  const current = fs.existsSync(envPath) ? parseEnv(fs.readFileSync(envPath, 'utf8')) : {};
  const rl = readline.createInterface({ input, output });

  try {
    console.log('\n=== Google Flow Reel Automation — One-Time Setup ===\n');

    const ask = async (label, key, defaultVal = '') => {
      const existing = current[key];
      const hint = existing ? '[Enter to keep existing]' : defaultVal ? `[default: ${defaultVal}]` : '';
      const ans = (await rl.question(`${label} ${hint}: `)).trim();
      return ans || existing || defaultVal;
    };

    const geminiKey = await ask('1. Gemini API key (from aistudio.google.com/apikey)', 'GEMINI_API_KEY');
    const tgToken = await ask('2. Telegram Bot token (from @BotFather)', 'TELEGRAM_BOT_TOKEN');

    let tgChatId = current.TELEGRAM_CHAT_ID || '';
    if (tgToken && !tgChatId) {
      console.log('\n   Now open your Telegram bot and send it "hi" (waiting up to 60s to auto-detect your chat ID)...');
      const detected = await detectTelegramChatId(tgToken);
      if (detected) {
        tgChatId = detected.chatId;
        console.log(`   Detected Telegram chat ID: ${tgChatId}${detected.username ? ` (${detected.username})` : ''}`);
      } else {
        tgChatId = await ask('   Could not auto-detect. Enter TELEGRAM_CHAT_ID manually', 'TELEGRAM_CHAT_ID');
      }
    } else if (tgChatId) {
      tgChatId = await ask('3. Telegram Chat ID', 'TELEGRAM_CHAT_ID');
    }

    const flowUrl = await ask('4. Google Flow project URL (video)', 'FLOW_PROJECT_URL', DEFAULT_FLOW_URL);
    const flowMusicUrl = await ask('5. Google Flow Music URL (audio)', 'FLOW_MUSIC_URL', DEFAULT_FLOW_MUSIC_URL);
    const flowCdpUrl = await ask('6. Chrome CDP URL (recommended: http://127.0.0.1:9222, or blank for persistent profile)', 'FLOW_CDP_URL', current.FLOW_CDP_URL || '');
    const dailyTime = await ask('7. Daily script time (24h, Asia/Kolkata)', 'FLOW_DAILY_TIME', '09:00');
    const promoEvery = await ask('8. Feature Winniee jewellery render every Nth reel', 'FLOW_PROMO_EVERY', '2');

    const updates = {
      GEMINI_API_KEY: geminiKey,
      TELEGRAM_BOT_TOKEN: tgToken,
      TELEGRAM_CHAT_ID: tgChatId,
      FLOW_PROJECT_URL: flowUrl,
      FLOW_MUSIC_URL: flowMusicUrl,
      FLOW_CDP_URL: flowCdpUrl,
      FLOW_DAILY_TIME: dailyTime,
      FLOW_TIMEZONE: current.FLOW_TIMEZONE || 'Asia/Kolkata',
      FLOW_PROMO_EVERY: promoEvery,
      FLOW_AUTO_POST: current.FLOW_AUTO_POST || '0',
    };

    upsertEnvFile(envPath, updates);
    for (const [k, v] of Object.entries(updates)) process.env[k] = v;
    console.log(`\nSaved settings to ${envPath}.`);

    if (tgToken && tgChatId) {
      const tg = new TelegramClient(envConfig());
      await tg.sendMessage('Nisha & Sashi Flow Reel Bot is connected! Send /daily or /promo rose once the daemon is running.').then(
        () => console.log('Sent test confirmation message to Telegram.'),
        (err) => console.log(`Telegram test message failed: ${err.message}`),
      );
    }

    if (runCheck) {
      console.log('');
      await runCheck(envConfig());
    }

    const openLogin = (await rl.question('\nOpen Google Flow now to sign in once? (Y/n): ')).trim().toLowerCase();
    rl.close();
    if (openLogin !== 'n' && openLogin !== 'no') {
      await loginInteractive(envConfig());
    }
    console.log('\nSetup complete! Run `npm run flow` locally or `bash ops/deploy-flow-oracle.sh` for 24/7 on Oracle.\n');
  } finally {
    rl.close();
  }
}
