import { createHash } from "node:crypto";
import { configured, modalTransport, requestFor, qwen } from "./modal.mjs";
import { parseAnswer } from "./open-weights.mjs";

export const digest = (data) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const pause = () =>
  Object.assign(Error("Qwen session interrupted"), { code: "GEMINI_BUSY" });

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
    post,
    started;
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
      let reply = await post({
        ticket,
        turn,
        ...(turn ? { next: payload } : {}),
      });
      while (reply.pending === true) reply = await post({ ticket, turn });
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
      const reason =
        /^(HTTP \d{3}|daily allowance exhausted|duplicate|expired|idle|startup|generation|weights|model|Invalid local JSON|Invalid local response|Incomplete fallback JSON|invalid draft beats|invalid concepts|finish=[a-z_]+)$/.test(
          err.message,
        )
          ? err.message
          : "connection or response validation";
      report(
        `Qwen session stopped: ${reason}. Check reservations before further work.`,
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
        const closeTurn = Math.max(1, turn);
        let end = await finish({
          ticket,
          turn: closeTurn,
          next: null,
          close: true,
        });
        while (end.pending === true)
          end = await finish({ ticket, turn: closeTurn, close: true });
        if (!end.closed) throw pause();
        report(
          `Qwen released; worker ${Number(end.workerMs)} ms, wall ${Date.now() - started} ms. Not a billing measurement.`,
        );
      } catch {
        report(
          "GPU release not confirmed. Check Modal activity; holding storyboard.",
        );
        throw pause();
      } finally {
        ticket = null;
        if (turn) onModel?.(`Modal ${qwen}`);
      }
    },
  };
}
