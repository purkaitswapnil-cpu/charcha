import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { configured, modalTransport, requestFor, qwen } from "./modal.mjs";
import { parseAnswer } from "./open-weights.mjs";

export const digest = (data) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const pause = () =>
  Object.assign(Error("Qwen session interrupted"), { code: "GEMINI_BUSY" });

const SAFE_ERROR_RE =
  /^(HTTP \d{3}|daily allowance exhausted|duplicate|expired|idle|startup|generation|weights|model|invalid|oversize|turns|unavailable|Invalid local JSON|Invalid local response|Incomplete fallback JSON|invalid draft beats|invalid concepts|finish=[a-z_]+)$/;

function isTransientPollError(err) {
  const msg = String(err?.message || "");
  if (/^HTTP (502|503|504|408|429)$/.test(msg)) return true;
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return true;
  if (/fetch failed/i.test(msg)) return true;
  const code = String(err?.cause?.code || err?.code || "");
  return /^(ECONNRESET|ETIMEDOUT|EPIPE|EAI_AGAIN|ENOTFOUND|UND_ERR_)/i.test(code);
}

function safeErrorReason(err) {
  const msg = String(err?.message || "");
  if (SAFE_ERROR_RE.test(msg)) return msg;
  const code = String(err?.cause?.code || err?.code || "");
  if (code && /^[A-Z0-9_]{2,40}$/.test(code)) return code;
  if (err?.name && /^(TimeoutError|AbortError|SyntaxError|TypeError)$/.test(err.name)) {
    return `${err.name}${/fetch failed/i.test(msg) ? ":fetch_failed" : ""}`;
  }
  return "connection or response validation";
}

// Owned by exactly one director run. Never put this object on the shared cfg
// used later by stock selection, Telegram, rendering or video QC.
export function boardSession({
  jobId,
  report,
  attempted,
  markAttempt,
  onModel,
}) {
  let tried = attempted,
    ticket,
    turn = 0,
    sentTurn = 0,
    post,
    started;

  async function pollTurn(fn, payload, maxRetries = 3) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn(payload);
      } catch (err) {
        if (attempt >= maxRetries || !isTransientPollError(err)) throw err;
        await sleep(1200 * (attempt + 1));
      }
    }
  }

  async function next(parts, temperature, stage) {
    try {
      const payload = requestFor(parts, temperature);
      if (payload.model !== qwen || turn >= 5) throw Error("invalid");
      if (!ticket) {
        markAttempt(true); // A lost POST response must never trigger an automatic resubmit.
        const opened = await post({
          ...payload,
          board: digest(["storyboard", jobId]),
        });
        if (!/^[a-f0-9]{48}$/.test(opened.ticket)) throw Error("invalid");
        ticket = opened.ticket;
        report("Qwen storyboard submitted once. Waiting for model load.");
      }
      let reply;
      if (turn > 0) {
        sentTurn = Math.max(sentTurn, turn);
        for (let attempt = 0; ; attempt++) {
          try {
            reply = await post({ ticket, turn, next: payload });
            break;
          } catch (err) {
            if (err?.message === "duplicate") {
              // Modal already received the first POST before the socket dropped; poll for its output.
              reply = await pollTurn(post, { ticket, turn });
              break;
            }
            if (attempt >= 2 || !isTransientPollError(err)) throw err;
            await sleep(1200 * (attempt + 1));
          }
        }
      } else {
        reply = await pollTurn(post, { ticket, turn });
      }
      while (reply.pending === true) reply = await pollTurn(post, { ticket, turn });
      if (
        reply.turn !== turn ||
        reply.model !== qwen ||
        reply.choices?.[0]?.finish_reason !== "stop"
      )
        throw Error(`finish=${reply.choices?.[0]?.finish_reason || "unknown"}`);
      turn++;
      report(
        `Qwen ${stage}: ${Number(reply.stageMs)} ms${turn === 1 ? `; model startup ${Number(reply.loadMs)} ms` : ""}.`,
      );
      // Draft quality belongs to the director, which has the catalogue and can
      // request one revision. Still require a structured draft before checkpointing.
      const draft = stage === "draft" || stage === "rewrite";
      const answer = await parseAnswer(
        reply.choices[0].message.content,
        draft ? [] : parts,
        false,
      );
      if (
        draft &&
        (!Array.isArray(answer.beats) ||
          !answer.beats.length ||
          answer.beats.some((b) => typeof b?.lineHindi !== "string"))
      )
        throw Error("invalid draft beats");
      if (
        stage === "concepts" &&
        !Array.isArray(answer.concepts) &&
        answer.usable !== false
      )
        throw Error("invalid concepts");

      return answer;
    } catch (err) {
      if (
        !ticket &&
        ["daily allowance exhausted", "weights"].includes(err.message)
      )
        markAttempt(false);
      const reason = safeErrorReason(err);
      report(
        `Qwen session stopped (${stage || "turn"} #${turn}): ${reason}. Check reservations before further work.`,
      );
      throw pause();
    }
  }
  return {
    get active() {
      return Boolean(ticket);
    },
    next,
    async begin(parts, temperature, stage) {
      if (tried || !configured()) return null;
      tried = true;
      started = Date.now();
      post = modalTransport(AbortSignal.timeout(940000));
      const check = await post({ op: "board-ready" }).catch(() => null);
      if (check?.protocol !== 1 || check.ready !== true) {
        report(
          "Qwen weights or session endpoint not ready; no GPU requested. Keeping Gemini retries.",
        );
        return null;
      }
      report("Pinned Qwen weights ready.");
      return next(parts, temperature, stage);
    },
    async close() {
      if (!ticket) return;
      try {
        const finish = modalTransport(AbortSignal.timeout(45000));
        let closeTurn = Math.min(5, Math.max(1, turn, sentTurn ? sentTurn + 1 : 1));
        let end;
        try {
          end = await finish({
            ticket,
            turn: closeTurn,
            next: null,
            close: true,
          });
        } catch (err) {
          if (err?.message === "duplicate" && closeTurn < 5) {
            closeTurn++;
            end = await finish({
              ticket,
              turn: closeTurn,
              next: null,
              close: true,
            });
          } else {
            throw err;
          }
        }
        while (end.pending === true)
          end = await pollTurn(finish, { ticket, turn: closeTurn, close: true }, 2);
        if (!end.closed) throw pause();
        report(
          `Qwen released; worker ${Number(end.workerMs)} ms, wall ${Date.now() - started} ms. Not a billing measurement.`,
        );
      } catch (err) {
        report(
          `GPU release not confirmed (${safeErrorReason(err)}). Check Modal activity; holding storyboard.`,
        );
        throw pause();
      } finally {
        ticket = null;
        if (turn) onModel?.(`Modal ${qwen}`);
      }
    },
  };
}
