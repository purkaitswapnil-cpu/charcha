import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { FLOW_DATA } from "./config.mjs";
import { digest } from "./board-session.mjs";
import { qwen } from "./modal.mjs";

const directory = () => path.join(FLOW_DATA(), "private-observations");
function filename(key) {
  if (!/^[a-f0-9]{64}$/.test(key)) throw Error("Invalid observation key");
  return path.join(directory(), key + ".json");
}
export function observationKey(piece, files, model, prompt) {
  const facts = { ...piece };
  for (const name of ["shortlisted", "photoSrc", "photoUrl", "thumbUrl"])
    delete facts[name];
  return digest([
    facts,
    files.map((f) => digest(fs.readFileSync(f).toString("base64"))),
    model || "gemini-3.8-flash",
    qwen,
    "2508b2437e382c605eb0fc52b83f5545960f6b4a",
    process.env.FLOW_LOCAL_QWEN,
    prompt,
  ]);
}
const validFocus = (f) =>
  Array.isArray(f) &&
  f.length === 2 &&
  f.every((x) => Number.isFinite(x) && x >= 0 && x <= 1);
export function readObservation(key) {
  try {
    const o = JSON.parse(fs.readFileSync(filename(key), "utf8"));
    if (
      o.key === key &&
      validFocus(o.focus) &&
      typeof o.styledMatch === "boolean" &&
      typeof o.details === "string" &&
      o.details.trim() &&
      o.details.length <= 500 &&
      ["owner", "catalogue"].includes(o.source)
    )
      return o;
  } catch (err) {
    if (err.code !== "ENOENT")
      throw Error("Observation unreadable; inspect or remove the entry.");
  }
  return null;
}
export function forget(key) {
  fs.rmSync(filename(key), { force: true });
}
export function saveObservation(key, piece, brief, owner = false) {
  if (!piece.id || !validFocus(brief.focus)) return;
  // Never promote free-form model prose, materials, flower species or match decisions.
  // On styled sets only an owner can confirm the comparison.
  const catalogue = JSON.stringify([
    piece.name,
    piece.category,
    piece.colours,
    piece.text,
  ]);
  const tokens = (s) =>
    new Set(
      String(s)
        .toLowerCase()
        .match(
          /\b(?:blue|green|white|yellow|purple|red|pink|orange|black|round|oval|circular|teardrop|pendant|earrings|leaves|petals|flowers)\b/g,
        ) || [],
    );
  const allowed = tokens(catalogue);
  const matched = [...tokens(brief.details)].filter((x) => allowed.has(x));
  const details = owner ? brief.details?.trim() : matched.join(", ");
  if (!owner && (matched.length < 2 || readObservation(key))) return;
  if (!details || details.length > 500 || /[\r\n]/.test(details))
    throw Error("Use 1–500 characters of verified visual observations.");
  const data = {
    key,
    product: piece.id,
    source: owner ? "owner" : "catalogue",
    details,
    focus: brief.focus,
    styledMatch: owner && brief.styledMatch === true,
  };
  const file = filename(key);
  fs.mkdirSync(directory(), { recursive: true, mode: 0o700 });
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
}
