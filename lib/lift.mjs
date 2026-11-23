// Lifts a piece off the plain sheet it was photographed on. Nothing is redrawn: the sheet's own light is worked out
// and divided away, so the piece's pixels and its real shadow stay, on pure white, ready to be set on any light ground.

const TERMS = 10;
const basis = (x, y) => [1, x, y, x * x, x * y, y * y, x * x * x, x * x * y, x * y * y, y * y * y];

/** Solves a small set of equations, or null if it can't. */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
/** A quick box blur. */
function blur(src, w, h, r) {
  const mid = new Float32Array(w * h), out = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      mid[y * w + x] = s * k;
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += mid[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s * k;
      s += mid[Math.min(h - 1, y + r + 1) * w + x] - mid[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The sheet's light as a smooth surface (log RGB), from a small copy of the photo.
 * px: RGB bytes, w × h. Returns { fit: [r, g, b], ok, why }.
 */
export function sheet(px, w, h) {
  const n = w * h, L = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) L[i] = Math.log(Math.max(4, px[i]) / 255);
  const ring = [];
  const b = Math.max(2, Math.round(Math.min(w, h) * 0.07));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < b || y < b || x >= w - b || y >= h - b) ring.push(y * w + x);
  const mid = [0, 1, 2].map((c) => median(ring.map((i) => L[i * 3 + c])));
  let fit = mid.map((m) => [m, ...Array(TERMS - 1).fill(0)]);
  const B = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) B.push(basis((x / (w - 1)) * 2 - 1, (y / (h - 1)) * 2 - 1));
  const at = (i, c) => { let s = 0; for (let k = 0; k < TERMS; k++) s += fit[c][k] * B[i][k]; return s; };
  let inside = [];
  for (const band of [0.42, 0.3, 0.2, 0.13, 0.09, 0.07, 0.06]) {
    inside = [];
    for (let i = 0; i < n; i++) {
      const d = [0, 1, 2].map((c) => L[i * 3 + c] - at(i, c));
      const light = (d[0] + d[1] + d[2]) / 3;
      // Shadows and the piece are darker than the sheet, so the band is tighter below than above.
      if (light < band && light > -band * 0.75 && Math.max(...d) - Math.min(...d) < band * 0.9 + 0.03) inside.push(i);
    }
    if (inside.length < n * 0.12) return { fit, ok: false, why: 'busy' };
    const next = [0, 1, 2].map((c) => {
      const A = Array.from({ length: TERMS }, () => new Array(TERMS).fill(0)), v = new Array(TERMS).fill(0);
      const step = Math.max(1, Math.floor(inside.length / 6000));
      for (let k = 0; k < inside.length; k += step) {
        const i = inside[k], r = B[i], y = L[i * 3 + c];
        for (let a = 0; a < TERMS; a++) { v[a] += r[a] * y; for (let z = 0; z < TERMS; z++) A[a][z] += r[a] * r[z]; }
      }
      for (let a = 1; a < TERMS; a++) A[a][a] += 0.4;
      return solve(A, v);
    });
    if (next.some((x) => !x)) return { fit, ok: false, why: 'busy' };
    fit = next;
  }
  const set = new Set(inside);
  const edge = ring.filter((i) => set.has(i)).length / ring.length;
  const bright = Math.exp((mid[0] + mid[1] + mid[2]) / 3);
  // Warm or cool light on white paper runs along one line of colours; anything off it is a coloured sheet,
  // and dividing that away would change the piece's own colours.
  const gr = mid[1] - mid[0], br = mid[2] - mid[0];
  const coloured = Math.abs(gr - 0.38 * br) > 0.1 || Math.abs(br) > 0.75;
  const why = bright <= 0.3 ? 'dark' : inside.length <= n * 0.3 || edge <= 0.72 ? 'busy' : coloured ? 'coloured' : null;
  return { fit, ok: !why, why };
}

/**
 * Divides the sheet's light out of a photo. px: RGB bytes, w × h (changed in place).
 * Returns { box } the piece sits in, 0–1, or { why } not: a white piece on a white sheet can't be told from it.
 */
export function lift(px, w, h, fit) {
  const n = w * h, R = new Float32Array(n * 3), light = new Float32Array(n), tint = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const v = (y / (h - 1)) * 2 - 1;
    // Along a row the surface is a cubic in x.
    const k = fit.map((f) => [f[0] + v * (f[2] + v * (f[5] + v * f[9])), f[1] + v * (f[4] + v * f[8]), f[3] + v * f[7], f[6]]);
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1)) * 2 - 1, i = y * w + x;
      for (let c = 0; c < 3; c++) R[i * 3 + c] = Math.min(1, px[i * 3 + c] / 255 / Math.exp(k[c][0] + u * (k[c][1] + u * (k[c][2] + u * k[c][3]))));
      light[i] = R[i * 3] * 0.3 + R[i * 3 + 1] * 0.55 + R[i * 3 + 2] * 0.15;
      tint[i] = Math.max(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]) - Math.min(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]);
    }
  }
  // Judged on a little blur, so a camera's grain doesn't speckle the shadow.
  const rad = Math.max(2, Math.round(w / 360));
  const softLight = blur(light, w, h, rad), softTint = blur(tint, w, h, rad), wide = blur(softLight, w, h, rad * 3);
  const col = new Uint32Array(w), row = new Uint32Array(h);
  let plain = 0, pale = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = softLight[i], t = softTint[i];
    if (l < 0.62 || t > 0.2) plain++; else if (l < 0.96 && t < 0.12 && Math.abs(l - wide[i]) > 0.02) pale++;
    // The sheet, its grain and the faintest shadow go to pure white; colour never does.
    const clean = smooth(0.9, 0.97, l) * (1 - smooth(0.06, 0.13, t));
    // A shadow is smooth and grey: keep its shape, drop the grain in it.
    const shade = (1 - smooth(0.06, 0.11, t)) * (1 - smooth(0.025, 0.06, Math.abs(l - wide[i]))) * smooth(0.45, 0.6, l);
    const e = Math.min(1, x / (w * 0.02), (w - 1 - x) / (w * 0.02), y / (h * 0.02), (h - 1 - y) / (h * 0.02));
    for (let c = 0; c < 3; c++) {
      const v = R[i * 3 + c] + (wide[i] - R[i * 3 + c]) * shade;
      px[i * 3 + c] = Math.round(255 * (1 - (1 - (v + (1 - v) * clean)) * e));
    }
    if ((l < 0.62 || t > 0.2) && e >= 1) { col[x]++; row[y]++; }
  }
  const span = (a, min) => { let s = 0, t = a.length - 1; while (s < t && a[s] < min) s++; while (t > s && a[t] < min) t--; return [s / a.length, (t + 1) / a.length]; };
  const [x0, x1] = span(col, Math.max(2, h * 0.002)), [y0, y1] = span(row, Math.max(2, w * 0.002));
  if (pale > plain * 4) return { why: 'pale' };
  return x1 - x0 < 0.04 || y1 - y0 < 0.02 ? { why: 'empty' } : { box: [x0, y0, x1, y1].map((v) => +v.toFixed(4)) };
}

/** Reads a photo with sharp and lifts it. Returns { jpg, box } or { why }. */
export async function liftPhoto(sharp, file, { max = 1600 } = {}) {
  const small = await sharp(file).rotate().resize({ width: 220, height: 220, fit: 'inside' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const s = sheet(small.data, small.info.width, small.info.height);
  if (!s.ok) return { why: s.why };
  const full = await sharp(file).rotate().resize({ width: max, height: Math.round(max * 1.34), fit: 'inside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const { width, height } = full.info;
  const { box, why } = lift(full.data, width, height, s.fit);
  if (!box) return { why };
  return { jpg: await sharp(full.data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer(), box };
}
