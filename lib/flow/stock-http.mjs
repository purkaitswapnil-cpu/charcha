const hosts = [
  "coverr.co",
  "pexels.com",
  "pixabay.com",
  "unsplash.com",
  "vimeocdn.com",
];
export async function get(url, headers = {}, max = 2e6) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    !hosts.some((h) => u.hostname === h || u.hostname.endsWith("." + h))
  )
    throw Error("Unexpected stock host");
  const res = await fetch(u, {
    headers,
    signal: AbortSignal.timeout(25000),
    redirect: "error",
  });
  if (!res.ok) throw Error(`Stock API HTTP ${res.status}`);
  const chunks = [];
  let n = 0;
  for await (const buf of res.body) {
    n += buf.length;
    if (n > max) throw Error("Asset exceeds size limit");
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}
