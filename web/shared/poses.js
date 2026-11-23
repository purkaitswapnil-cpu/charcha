// Camera moves, each from a start to an end, in degrees and centimetres. They are fitted to whatever piece is put in
// front of them, so a move doesn't belong to a piece. el, az: the camera's height and turn; k: how much of its box the
// piece fills; light: where the light comes from; ry, rz: the piece turning and tilting; y: lifted off the ground.
export const POSES = {
  sweep: { part: 'all', el: [70, 54], az: [-18, 18], k: [0.86, 0.94], light: [-70, 40] },
  spin: { part: 'all', el: [52, 46], az: [0, 0], k: [0.84, 0.9], light: [-50, 10], ry: [-43, 34] },
  sway: { part: 'all', el: [80, 76], az: [0, 0], k: [0.9, 0.97], light: [-30, 10], y: [0.7, 0.7], swing: 28, rx: 7 },
  low: { part: 'all', el: [30, 24], az: [-34, 20], k: [0.88, 0.94], light: [-40, 50] },
  macro: { part: 'detail', el: [46, 33], az: [26, -12], k: [0.9, 0.97], light: [-62, 24] },
  lay: { part: 'all', el: [84, 70], az: [-13, 12], k: [0.88, 0.98], light: [-70, 40] },
  drift: { part: 'all', el: [76, 84], az: [6, -6], k: [0.84, 0.95], light: [-40, 20], ry: [-11, 9] },
  near: { part: 'all', el: [78, 66], az: [10, -8], k: [0.96, 1.08], light: [-60, 20] },
  turn: { part: 'all', el: [48, 48], az: [0, 0], k: [0.9, 0.9], light: [-45, -45], ry: [0, 360] },
  still: { part: 'all', el: [66, 66], az: [0, 0], k: [0.92, 0.92], light: [-45, -45] },
};
const GROUP = { el: [74, 60], az: [-9, 9], k: [0.96, 1.02], light: [-60, 30] };
const BOXES = { shut: { el: [26, 26], az: [-30, 22], k: [1, 1], light: [-48, -10] }, open: { el: [27, 22], az: [-20, -7], k: [0.97, 1.02], light: [-48, -18] }, front: { el: [46, 40], az: [-16, -4], k: [0.97, 1.02], light: [-48, -18] } };
const CARD = { el: [74, 62], az: [-7, 7], k: [0.97, 1.02], light: [-55, 5] };

/** A move with a layer's own changes on top. */
export const poseOf = (move, pose) => ({ ...(POSES[move] ?? POSES.sweep), ...(pose ?? {}) });
export const groupPose = (pose) => ({ ...GROUP, ...(pose ?? {}) });
export const boxPose = (open, flat, pose) => ({ ...BOXES[!open ? 'shut' : flat ? 'front' : 'open'], ...(pose ?? {}) });
export const cardPose = (pose) => ({ ...CARD, ...(pose ?? {}) });
export const poseFor = (l, flat = false) => (l.type === 'piece' ? poseOf(l.move, l.pose) : l.type === 'group' ? groupPose(l.pose) : l.type === 'box' ? boxPose(l.open, flat, l.pose) : cardPose(l.pose));
