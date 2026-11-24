// Works out the light on the plain sheet a piece was photographed on, so it can be told from the piece and its shadow.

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
