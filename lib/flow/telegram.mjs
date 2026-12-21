// Interactive Telegram bot for daily script approval, script editing, and ad-hoc reel requests.
// Uses pure Node 22 fetch long-polling — zero external npm packages required.
import fs from 'node:fs';
import path from 'node:path';
import { envConfig } from './config.mjs';

export class TelegramClient {
  constructor(cfg = envConfig()) {
    this.token = cfg.telegramBotToken;
    this.chatId = String(cfg.telegramChatId || '');
    this.apiBase = (cfg.telegramApiBase || 'https://api.telegram.org').replace(/\/$/, '');
  }

  get configured() {
    return Boolean(this.token && this.chatId);
  }

  async call(method, payload = {}, isForm = false) {
    if (!this.token) throw new Error('TELEGRAM_BOT_TOKEN is missing in .env');
    const url = `${this.apiBase}/bot${this.token}/${method}`;
    const opts = isForm
      ? { method: 'POST', body: payload }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) };
    const res = await fetch(url, opts);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      throw new Error(`Telegram ${method}: ${json.description || res.status}`);
    }
    return json.result;
  }

  async sendMessage(text, extra = {}) {
    return this.call('sendMessage', {
      chat_id: this.chatId,
      text: String(text).slice(0, 4096),
      ...extra,
    });
  }

  async sendPhoto(filePath, caption = '') {
    const form = new FormData();
    form.set('chat_id', this.chatId);
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    form.set('photo', new Blob([fs.readFileSync(filePath)], { type: mime }), path.basename(filePath));
    if (caption) form.set('caption', String(caption).slice(0, 1024));
    return this.call('sendPhoto', form, true);
  }

  async sendVideo(filePath, caption = '') {
    const form = new FormData();
    form.set('chat_id', this.chatId);
    form.set('video', new Blob([fs.readFileSync(filePath)], { type: 'video/mp4' }), path.basename(filePath));
    if (caption) form.set('caption', String(caption).slice(0, 1024));
    return this.call('sendVideo', form, true);
  }

  async sendAudio(filePath, caption = '', title = '') {
    const form = new FormData();
    form.set('chat_id', this.chatId);
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';
    form.set('audio', new Blob([fs.readFileSync(filePath)], { type: mime }), path.basename(filePath));
    if (caption) form.set('caption', String(caption).slice(0, 1024));
    if (title) form.set('title', String(title).slice(0, 128));
    return this.call('sendAudio', form, true);
  }

  async answerCallback(callbackQueryId, text = '') {
    return this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text: text.slice(0, 200),
    });
  }

  async getUpdates(offset = 0, timeoutSec = 25) {
    return this.call('getUpdates', {
      offset,
      timeout: timeoutSec,
      allowed_updates: ['message', 'callback_query'],
    });
  }

  async deleteWebhook({ dropPendingUpdates = false } = {}) {
    return this.call('deleteWebhook', {
      drop_pending_updates: Boolean(dropPendingUpdates),
    });
  }
}

export function formatDraftMessage(job) {
  const s = job.script;
  const header = job.kind === 'daily' ? 'Daily Reel Draft' : 'Ad-Hoc Reel Draft';
  const continuity = job.canon === false ? 'Continuity: Standalone (does not alter serial)' : 'Continuity: Canon (merges into serial)';
  const promoLine = s.jewellery
    ? `Product promo: ${s.jewellery.name} (${s.jewellery.category})${s.jewellery.shortlisted ? ' [Shortlisted ❤️]' : ''}`
    : 'Story-only reel (no product promo)';
  const sceneLines = s.scenes
    .map((sc) => `Scene ${sc.sceneNumber} (${sc.durationSec}s${sc.useProductImage ? ', +product render' : ''}):\n${sc.dialogueHindi || sc.visualPrompt}`)
    .join('\n\n');

  const reviewLine = job.review?.scores
    ? `AI Review: ${job.review.overall}/10 (Dialogue ${job.review.scores.dialogueNaturalness} · Voice ${job.review.scores.characterVoice} · Serial ${job.review.scores.serialProgression} · Product ${job.review.scores.productFit})${job.review.autoRevised ? ' [auto-refined]' : ''}${job.review.notes ? `\nNote: ${job.review.notes}` : ''}`
    : '';

  return [
    `${header} [${job.id}]`,
    `Title: ${s.title}`,
    continuity,
    job.sceneCap != null ? `Flow limit: ${job.sceneCap} per scene · up to ${job.sceneCap*s.scenes.length} credits. Final publishing requires separate approval.` : '',
    promoLine,
    reviewLine,
    s.hook ? `Hook: ${s.hook}` : '',
    '',
    sceneLines,
    '',
    `Caption:\n${s.caption}`,
  ].filter(Boolean).join('\n');
}

export function approvalKeyboard(jobId) {
  return {
    inline_keyboard: [
      [
        { text: 'Approve & Make Reel', callback_data: `approve:${jobId}` },
        { text: 'Edit Script', callback_data: `edit:${jobId}` },
      ],
      [
        { text: 'Regenerate', callback_data: `regen:${jobId}` },
        { text: 'Skip', callback_data: `skip:${jobId}` },
      ],
    ],
  };
}

export function finalKeyboard(job, publishEnabled) {
  const button = (text,action) => ({text,callback_data:`${action}_${job.take}:${job.id}`});
  const rows = [];
  if (job.videoQc.passed) rows.push([button(publishEnabled ? 'Approve & publish' : 'Approve final · save only',publishEnabled ? 'publish' : 'final')]);
  if (job.kind !== 'local') {
    for (const scene of job.script.scenes) rows.push([button(`Redo scene ${scene.sceneNumber} · up to ${job.sceneCap} credits`,`redo${scene.sceneNumber}`)]);
  }
  rows.push([button('Recheck · Gemini only','recheck'),button('Reject','reject')]);
  return {inline_keyboard:rows};
}

export async function sendDraftForApproval(tg, job) {
  if (job.productImagePath && fs.existsSync(job.productImagePath)) {
    const label = job.script.jewellery ? `Jewellery piece: ${job.script.jewellery.name}` : 'Selected jewellery render';
    await tg.sendPhoto(job.productImagePath, label).catch(() => {});
  }
  return tg.sendMessage(formatDraftMessage(job), {
    reply_markup: approvalKeyboard(job.id),
  });
}

/**
 * Handles a single Telegram update (message or callback_query).
 * Ignores any chat that doesn't match TELEGRAM_CHAT_ID.
 */
export async function handleUpdate(update, handlers, allowedChatId) {
  const allowed = String(allowedChatId || '');

  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = String(cb.message?.chat?.id ?? '');
    if (allowed && chatId !== allowed) return { ignored: true };
    const [action, jobId] = String(cb.data || '').split(':');
    await handlers.onCallback({ callbackId: cb.id, action, jobId });
    return { handled: 'callback', action, jobId };
  }

  if (update.message?.text) {
    const msg = update.message;
    const chatId = String(msg.chat?.id ?? '');
    if (allowed && chatId !== allowed) return { ignored: true };
    const text = msg.text.trim();

    if (/^\/storage(?:@\w+)?(?:\s|$)/i.test(text)) {
      if (!/^[1-9]\d*$/.test(allowed) || msg.chat?.type !== 'private' ||
          String(msg.from?.id) !== allowed) return { ignored: true };
      await handlers.onStorage();
      return { handled: 'command', command: '/storage' };
    }
    if (text.startsWith('/reel')) {
      const idea = text.replace(/^\/reel(?:@\S+)?\s*/i, '').trim();
      await handlers.onAdHocReel({ idea, forcePromo: false, canon: true });
      return { handled: 'command', command: '/reel' };
    }
    if (text.startsWith('/standalone')) {
      const idea = text.replace(/^\/standalone(?:@\S+)?\s*/i, '').trim();
      await handlers.onAdHocReel({ idea, forcePromo: false, canon: false });
      return { handled: 'command', command: '/standalone' };
    }
    if (text.startsWith('/script')) {
      const rawScript = text.replace(/^\/script(?:@\S+)?\s*/i, '').trim();
      await handlers.onUserScript?.({ rawScript, mode: 'exact', canon: true });
      return { handled: 'command', command: '/script' };
    }
    if (text.startsWith('/promo')) {
      const query = text.replace(/^\/promo(?:@\S+)?\s*/i, '').trim();
      await handlers.onAdHocReel({ idea: query ? `Feature resin jewellery matching: ${query}` : '', forcePromo: true, query, canon: true });
      return { handled: 'command', command: '/promo' };
    }
    if (text.startsWith('/music')) {
      const prompt = text.replace(/^\/music(?:@\S+)?\s*/i, '').trim();
      await handlers.onFlowMusic?.({ prompt });
      return { handled: 'command', command: '/music' };
    }
    if (text.startsWith('/faceless')) {
      const query = text.replace(/^\/faceless(?:@\S+)?\s*/i, '').trim();
      await handlers.onFacelessReel?.({ query });
      return { handled: 'command', command: '/faceless' };
    }
    if (text.startsWith('/rate')) {
      const rest = text.replace(/^\/rate(?:@\S+)?\s*/i, '').trim();
      await handlers.onRateReel?.(rest);
      return { handled: 'command', command: '/rate' };
    }
    if (text.startsWith('/scores')) {
      await handlers.onScores?.();
      return { handled: 'command', command: '/scores' };
    }
    if (text.startsWith('/pause')) {
      await handlers.onPause?.();
      return { handled: 'command', command: '/pause' };
    }
    if (text.startsWith('/resume')) {
      await handlers.onResume?.();
      return { handled: 'command', command: '/resume' };
    }
    if (text.startsWith('/daily')) {
      await handlers.onTriggerDaily();
      return { handled: 'command', command: '/daily' };
    }
    if (text.startsWith('/status')) {
      await handlers.onStatus();
      return { handled: 'command', command: '/status' };
    }
    if (text.startsWith('/help') || text.startsWith('/start')) {
      await handlers.onHelp();
      return { handled: 'command', command: '/help' };
    }
    await handlers.onFreeText(text);
    return { handled: 'text' };
  }

  return { ignored: true };
}
