import { get } from "./stock-http.mjs";
import { pathToFileURL } from "node:url";
import "../paths.mjs"; // Load the local Charcha .env before checking configuration.

const credit = "Videos by Coverr (coverr.co)";
export function creditedCaption(caption, shots) {
  if (!Object.values(shots).some((s) => s.provider === "coverr"))
    return caption;
  const body = String(caption || "")
    .replaceAll(credit, "")
    .trim();
  return [body, credit].filter(Boolean).join("\n\n");
}

function media(url) {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.hostname.endsWith(".coverr.co")
    )
      return url;
  } catch {}
  return null;
}

export async function coverrVideos(query, key, read) {
  if (!key?.trim()) throw Error("COVERR_API_KEY is missing in the local .env");
  const url = new URL("https://api.coverr.co/videos");
  url.search = new URLSearchParams({
    query,
    page_size: "20",
    urls: "true",
    filter: "is_vertical:true,is_premium:false,-is_ai_generated:true",
  });
  // Signed URLs are temporary: do not persist search results or send them to the reviewer.
  const data = JSON.parse(await read(url.href, { "x-api-key": key.trim() }));
  if (!Array.isArray(data.hits)) throw Error("Unexpected Coverr response");
  return data.hits.flatMap((v) => {
    if (
      !v.id ||
      v.is_vertical !== true ||
      v.is_premium ||
      v.is_ai_generated ||
      !(v.duration >= 4.5) ||
      Number(v.max_width) < 720
    )
      return [];
    const asset = media(v.urls?.mp4_preview) || media(v.urls?.mp4);
    const full = media(v.urls?.mp4_download) || media(v.urls?.mp4);
    if (!asset || !full) return [];
    return [
      {
        provider: "coverr",
        id: `coverr-v-${v.id}`,
        video: true,
        query,
        asset,
        full,
        creator: "Coverr",
        page: "https://coverr.co/",
      },
    ];
  });
}

export function coverrMessage(error) {
  const status = error?.message?.match(/HTTP (\d{3})/)?.[1];
  if (status === "401" || status === "403")
    return `Coverr HTTP ${status}: check COVERR_API_KEY and app access`;
  if (status === "429")
    return "Coverr HTTP 429: quota reached; wait before retrying";
  return status
    ? `Coverr HTTP ${status}`
    : "Coverr unavailable; check connectivity and API response";
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const key = process.env.COVERR_API_KEY;
  if (!key?.trim()) {
    console.error("Missing COVERR_API_KEY in Charcha .env");
    process.exitCode = 1;
  } else
    try {
      const clips = await coverrVideos("ocean", key, get);
      console.log(
        `Coverr connected. Eligible vertical ocean clips: ${clips.length}. No video downloaded.`,
      );
    } catch (error) {
      console.error(coverrMessage(error));
      process.exitCode = 1;
    }
}
