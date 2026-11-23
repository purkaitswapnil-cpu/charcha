// Where a photo lands in a frame. Plain sums, so it can be tested without a screen.

/** How an image is placed to cover a box: focus is the point to keep in view, 0–1. */
export function coverRect(iw, ih, w, h, { focus = [0.5, 0.5], zoom = 1, shift = [0, 0] } = {}) {
  const s = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * s, dh = ih * s;
  return {
    dw, dh,
    dx: Math.min(0, Math.max(w - dw, w / 2 - focus[0] * dw + shift[0] * w)),
    dy: Math.min(0, Math.max(h - dh, h / 2 - focus[1] * dh + shift[1] * h)),
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The model wearing a piece. Earrings and bracelets sit clear of the words, so the photo fills the
 * frame. Pendants and anklets are low in their photos, so the words get a panel of their own below.
 * view: { at, kind: 'ear' | 'neck' | 'wrist' | 'ankle' }. z: 0 whole, 1 moved in on the piece.
 */
export function herView(view, w, h, { textH, safeB, z = 0, drift = 0 }) {
  const u = w / 1080, tall = h / w > 1.5;
  const panel = view.kind === 'neck' || view.kind === 'ankle';
  const box = { x: 0, y: 0, w, h: panel ? Math.round(h - safeB - textH - 54 * u) : h };
  let focus, zoom;
  if (view.kind === 'neck') {
    // A wide box shows less of her, so it reaches further up, to keep her eyes in.
    const room = (box.h / 2 - 130 * u) / (1216 * Math.max(w / 832, box.h / 1216) * 1.04);
    focus = [lerp(0.5, view.at[0], z), view.at[1] - Math.min(room, lerp(box.h < w ? 0.215 : 0.16, 0.05, z))];
    zoom = lerp(1, 1.4, z);
  } else if (view.kind === 'ear') {
    focus = [lerp(0.5, view.at[0], z), lerp(tall ? 0.5 : h < w * 1.1 ? 0.44 : 0.34, view.at[1], z)];
    zoom = lerp(tall ? 1 : 1.08, 1.45, z);
  } else {
    focus = view.at;
    zoom = lerp(1.16, 1.55, z);
  }
  zoom *= 1 + drift * 0.04;
  return { panel, box, focus, zoom, textTop: h - safeB - textH };
}

/** Where the piece itself ends up in the frame. */
export function pieceAt(view, v, iw = 832, ih = 1216) {
  const r = coverRect(iw, ih, v.box.w, v.box.h, v);
  return [v.box.x + r.dx + view.at[0] * r.dw, v.box.y + r.dy + view.at[1] * r.dh];
}

export const viewOf = (p) => (p.ear
  ? { kind: 'ear', at: [(p.ear.x + p.ear.w / 2) / 832, (p.ear.y + p.ear.h / 2) / 1216] }
  : { kind: { portrait: 'neck', wrist: 'wrist', ankle: 'ankle' }[p.worn?.framing] ?? 'wrist', at: p.worn?.at ?? [0.5, 0.4] });
