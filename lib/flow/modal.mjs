import { setTimeout as sleep } from 'node:timers/promises';
import { content, parseAnswer } from './open-weights.mjs';

export const qwen = 'Qwen/Qwen3.5-35B-A3B';
export const omni = 'nvidia/Nemotron-3-Nano-Omni-30B-A3B-Reasoning-BF16';
export const modalEnabled = () => process.env.FLOW_MODAL_ENABLED === '1';
export function configured(env = process.env) {
  return (
    env.FLOW_MODAL_ENABLED === '1' &&
    env.FLOW_MODAL_LIMIT_CONFIRMED === 'yes' &&
    /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.modal\.run\/?$/.test(env.FLOW_MODAL_URL || '') &&
    [env.FLOW_MODAL_KEY, env.FLOW_MODAL_SECRET].every((x) => typeof x === 'string' && /^\S+$/.test(x))
  );
}
export function requestFor(parts, temperature, probe = false, env = process.env) {
  if (!configured(env)) throw Error('disabled');
  let videos = 0,
    images = 0;
  for (const p of parts) {
    if (Object.keys(p).length !== 1) throw Error('ambiguous');
    if (typeof p.text === 'string') continue;
    const m = p.inlineData ?? p.inline_data;
    const mime = m?.mimeType ?? m?.mime_type;
    if (
      !m ||
      Object.keys(m).length !== 2 ||
      typeof m.data !== 'string' ||
      !m.data ||
      Buffer.from(m.data, 'base64').toString('base64') !== m.data
    )
      throw Error('media');
    if (mime === 'video/mp4') videos++;
    else if (/^image\/(jpeg|webp|png)$/.test(mime)) images++;
    else throw Error('unsupported');
  }
  if (!parts.length || parts.length > 100 || videos > 1 || images > 32) throw Error('size');
  if (
    videos &&
    !probe &&
    (env.FLOW_MODAL_OMNI !== '1' ||
      env.FLOW_MODAL_AV_VERIFIED !== 'yes' ||
      !parts[0].text?.startsWith('Review the attached full reel including audio'))
  )
    throw Error('unverified');
  return { model: videos ? omni : qwen, blocks: content(parts), temperature, probe };
}

export async function inferModal(parts, temperature, { probe = false, report = console.info, onModel } = {}) {
  const request = requestFor(parts, temperature, probe);
  report(`Trying Modal ${request.model}.`);
  const deadline = AbortSignal.timeout(940000);
  const post = modalTransport(deadline);
  const { ticket } = await post(request);
  if (typeof ticket !== 'string' || !/^[a-f0-9]{48}$/.test(ticket)) throw Error('invalid ticket');
  while (!deadline.aborted) {
    let result;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await post({ ticket });
        break;
      } catch (err) {
        const transient =
          /^HTTP (502|503|504|408|429)$/.test(String(err?.message || '')) ||
          /fetch failed/i.test(String(err?.message || '')) ||
          err?.name === 'TimeoutError' ||
          err?.name === 'AbortError';
        if (attempt >= 3 || !transient || deadline.aborted) throw err;
        await sleep(1200 * (attempt + 1), null, { signal: deadline });
      }
    }
    if (result.pending === true) {
      await sleep(2000, null, { signal: deadline });
      continue;
    }
    const choice = result.choices?.[0];
    if (result.model !== request.model || choice?.finish_reason !== 'stop') throw Error('incomplete');
    const answer = await parseAnswer(choice.message?.content, parts, request.model === omni);
    onModel?.(`Modal ${request.model}`);
    report(`Modal ${request.model} returned validated JSON. Usual approval checks still apply.`);
    return answer;
  }
  throw Error('timeout');
}
export async function tryModal(parts, temperature, status, report = console.info, onModel) {
  try {
    return await inferModal(parts, temperature, { report, onModel });
  } catch (e) {
    const reason = /^(HTTP \d{3}|daily allowance exhausted|disabled|unverified|unsupported|size)$/.test(
      e.message,
    )
      ? e.message
      : 'unavailable or invalid response';
    report(`Gemini HTTP ${status}: Modal ${reason}. Keeping normal retry and review checks.`);
    return null;
  }
}

export function modalTransport(deadline) {
  const post = async (payload) => {
    const body = JSON.stringify(payload);
    if (Buffer.byteLength(body) > 32 * 1024 ** 2) throw Error('size');
    const res = await fetch(process.env.FLOW_MODAL_URL, {
      method: 'POST',
      redirect: 'error',
      body,
      signal: AbortSignal.any([deadline, AbortSignal.timeout(65000)]),
      headers: {
        'content-type': 'application/json',
        'Modal-Key': process.env.FLOW_MODAL_KEY,
        'Modal-Secret': process.env.FLOW_MODAL_SECRET,
      },
    });
    if (!res.ok) throw Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.error) throw Error(data.error === 'budget' ? 'daily allowance exhausted' : ['duplicate','expired','idle','startup','generation','weights','model','invalid','oversize','turns'].includes(data.error) ? data.error : 'unavailable');
    return data;
  };
  return post;
}
