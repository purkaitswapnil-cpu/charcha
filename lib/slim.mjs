// Makes the cut-out model (BiRefNet lite, MIT) small enough for a laptop's own graphics chip. Nothing it knows changes:
// the parts that were written out as thousands of little steps are put back as the one step each of them is.
//   picture patches: 2,700 splits and joins → reshape, transpose, reshape
//   deformable convolutions: four gathers each → grid samples, a row of the kernel at a time, and 1×1 convolutions
//   resizing: in the 16 bits the rest is in, not 32
import fs from 'node:fs';

/* ------------------------------ reading and writing the model's file (protobuf) ------------------------------ */

function reader(b) {
  const varint = (o) => {
    let r = 0n, s = 0n;
    for (;;) {
      const x = b[o++];
      r |= BigInt(x & 127) << s;
      s += 7n;
      if (!(x & 128)) return [Number(r), o];
    }
  };
  const fields = (from, to) => {
    const out = [];
    for (let o = from; o < to;) {
      const at = o;
      let k;
      [k, o] = varint(o);
      const f = k >>> 3, w = k & 7;
      if (w === 0) { let v; [v, o] = varint(o); out.push({ f, w, v, at, end: o }); } else if (w === 2) { let n; [n, o] = varint(o); out.push({ f, w, s: o, e: o + n, at, end: (o += n) }); } else { o += w === 5 ? 4 : 8; out.push({ f, w, at, end: o }); }
    }
    return out;
  };
  const str = (x) => b.toString('utf8', x.s, x.e);
  return { fields, str };
}
const varint = (n) => {
  const out = [];
  let v = BigInt(n);
  for (; v > 127n; v >>= 7n) out.push(Number(v & 127n) | 128);
  return Buffer.from([...out, Number(v)]);
};
const bytes = (f, buf) => Buffer.concat([varint((f << 3) | 2), varint(buf.length), buf]);
const text = (f, t) => bytes(f, Buffer.from(t, 'utf8'));
const number = (f, n) => Buffer.concat([varint(f << 3), varint(n)]);
const INT64 = 7, FLOAT = 1, FLOAT16 = 10;
const tensor = (name, type, vals) => {
  const raw = Buffer.alloc(vals.length * (type === INT64 ? 8 : 4));
  vals.forEach((v, i) => (type === INT64 ? raw.writeBigInt64LE(BigInt(v), i * 8) : raw.writeFloatLE(v, i * 4)));
  return Buffer.concat([number(1, vals.length), number(2, type), text(8, name), bytes(9, raw)]);
};
const ints = (name, v) => Buffer.concat([text(1, name), ...v.map((x) => number(8, x)), number(20, 7)]);
const int = (name, v) => Buffer.concat([text(1, name), number(3, v), number(20, 2)]);
const string = (name, v) => Buffer.concat([text(1, name), text(4, v), number(20, 3)]);
const step = (op, name, ins, outs, attrs = []) => ({ in: ins, out: outs, buf: Buffer.concat([...ins.map((x) => text(1, x)), ...outs.map((x) => text(2, x)), text(3, name), text(4, op), ...attrs.map((a) => bytes(5, a))]) });

/** Reads the model at `from` and writes the slim one to `to`. */
export function slim(from, to) {
  const b = fs.readFileSync(from);
  const { fields, str } = reader(b);
  const top = fields(0, b.length), graph = top.find((x) => x.f === 7), parts = fields(graph.s, graph.e);
  const nodes = parts.filter((x) => x.f === 1).map((x) => {
    const n = { at: x, in: [], out: [], name: '', op: '' };
    for (const y of fields(x.s, x.e)) if (y.f === 1) n.in.push(str(y)); else if (y.f === 2) n.out.push(str(y)); else if (y.f === 3) n.name = str(y); else if (y.f === 4) n.op = str(y);
    return n;
  });
  const named = new Map(nodes.map((n) => [n.name, n]));
  const need = (name) => { const n = named.get(name); if (!n) throw new Error(`not the model expected: ${name}`); return n; };
  // The numbers inside Constant steps.
  const consts = new Map();
  for (const n of nodes) if (n.op === 'Constant') for (const a of fields(n.at.s, n.at.e)) if (a.f === 5) for (const y of fields(a.s, a.e)) if (y.f === 5) consts.set(n.out[0], y);
  const longs = (name) => { const raw = fields(consts.get(name).s, consts.get(name).e).find((x) => x.f === 9), out = []; for (let o = raw.s; o < raw.e; o += 8) out.push(Number(b.readBigInt64LE(o))); return out; };

  const swap = new Map(), inits = [tensor('dc_swap', INT64, [1, 0]), tensor('dc_one', FLOAT, [1])], shapes = new Map();
  // One row of a kernel's weights: [256, C, k, k] (16 bit) → [256, C × k, 1, 1].
  const weights = new Map(parts.filter((x) => x.f === 5).map((x) => [str(fields(x.s, x.e).find((y) => y.f === 8)), x]));
  const slice = (from, name, C, N, rows, i) => {
    const x = weights.get(from), raw = fields(x.s, x.e).find((y) => y.f === 9), k = N / rows, out = Buffer.alloc(256 * C * k * 2);
    for (let o = 0; o < 256; o++) for (let c = 0; c < C; c++) b.copy(out, (o * C + c) * k * 2, raw.s + ((o * C + c) * N + i * k) * 2, raw.s + ((o * C + c) * N + (i + 1) * k) * 2);
    return Buffer.concat([...[256, C * k, 1, 1].map((v) => number(1, v)), number(2, FLOAT16), text(8, name), bytes(9, out)]);
  };
  // The picture cut into C × C patches.
  for (const [name, C] of [['/decoder/Concat', 32], ['/decoder/Concat_7', 16], ['/decoder/Concat_14', 8], ['/decoder/Concat_21', 4]]) {
    const n = need(name), P = 1024 / C, id = `patch${C}`;
    if (n.in.length !== C * C) throw new Error(`not the model expected: ${name}`);
    inits.push(tensor(`${id}_a`, INT64, [3, C, P, C, P]), tensor(`${id}_b`, INT64, [1, 3 * C * C, P, P]));
    swap.set(n, [step('Reshape', `${id}_r`, ['/decoder/Gather_output_0', `${id}_a`], [`${id}_1`]), step('Transpose', `${id}_t`, [`${id}_1`], [`${id}_2`], [ints('perm', [3, 1, 0, 2, 4])]), step('Reshape', `${id}_s`, [`${id}_2`, `${id}_b`], n.out)]);
  }
  // Deformable convolutions.
  [...new Set(nodes.filter((n) => n.op === 'GatherND').map((n) => n.name.replace(/GatherND.*/, '')))].forEach((at, q) => {
    const of = (x) => need(at + x), id = `dc${q}`;
    const [, , C, N, H, W] = longs(of('Reshape_8').in[1]), pads = longs(of('Pad').in[1]), side = H + 2 * pads[2];
    if (H !== W) throw new Error('not the model expected: not square');
    const [base, offset] = of('Add').in, x = of('Pad').out[0], weigh = of('Mul').out[0], conv = of('Conv');
    // A big kernel is taken a row at a time, so no step holds all its samples at once.
    const rows = N > 9 ? Math.sqrt(N) : 1, M = N / rows, names = Array.from({ length: rows }, (_, i) => (rows > 1 ? `${id}_w${i}` : conv.in[1]));
    inits.push(tensor(`${id}_a`, INT64, [N, 2, H, W]), tensor(`${id}_b`, INT64, [1, M * H, W, 2]), tensor(`${id}_c`, INT64, [1, C, M, H, W]), tensor(`${id}_d`, INT64, [1, 1, N, H, W]), tensor(`${id}_e`, INT64, [1, C * M, H, W]), tensor(`${id}_k`, FLOAT, [2 / (side - 1)]));
    // The same weights, read as one value for each sample.
    if (rows > 1) {
      inits.push(tensor(`${id}_ax0`, INT64, [0]), tensor(`${id}_ax2`, INT64, [2]));
      names.forEach((name, i) => { inits.push(slice(conv.in[1], name, C, N, rows, i), tensor(`${id}_f${i}`, INT64, [i * M]), tensor(`${id}_g${i}`, INT64, [(i + 1) * M])); });
    } else shapes.set(conv.in[1], [256, C * N, 1, 1]);
    const s = (op, n, ins, outs, attrs) => step(op, `${id}_${n}`, ins.map((v) => (v[0] === '$' ? `${id}_${v.slice(1)}` : v)), outs.map((v) => (v[0] === '$' ? `${id}_${v.slice(1)}` : v)), attrs);
    swap.set(conv, [
      s('Cast', 'n1', [offset], ['$1'], [int('to', FLOAT)]), s('Cast', 'n2', [base], ['$2'], [int('to', FLOAT)]), s('Add', 'n3', ['$2', '$1'], ['$3']),
      s('Reshape', 'n4', ['$3', '$a'], ['$4']), s('Reshape', 'n13', [weigh, '$d'], ['$13']),
      ...names.flatMap((w, i) => {
        const last = i === rows - 1, one = rows === 1;
        return [
          ...(one ? [] : [s('Slice', `s${i}`, ['$4', `$f${i}`, `$g${i}`, '$ax0'], [`$s${i}`]), s('Slice', `t${i}`, ['$13', `$f${i}`, `$g${i}`, '$ax2'], [`$t${i}`])]),
          s('Transpose', `n5_${i}`, [one ? '$4' : `$s${i}`], [`$5_${i}`], [ints('perm', [0, 2, 3, 1])]), s('Reshape', `n6_${i}`, [`$5_${i}`, '$b'], [`$6_${i}`]),
          s('Mul', `n7_${i}`, [`$6_${i}`, '$k'], [`$7_${i}`]), s('Sub', `n8_${i}`, [`$7_${i}`, 'dc_one'], [`$8_${i}`]), s('Gather', `n9_${i}`, [`$8_${i}`, 'dc_swap'], [`$9_${i}`], [int('axis', 3)]), s('Cast', `n10_${i}`, [`$9_${i}`], [`$10_${i}`], [int('to', FLOAT16)]),
          s('GridSample', `n11_${i}`, [x, `$10_${i}`], [`$11_${i}`], [string('mode', 'bilinear'), string('padding_mode', 'border'), int('align_corners', 1)]),
          s('Reshape', `n12_${i}`, [`$11_${i}`, '$c'], [`$12_${i}`]), s('Mul', `n14_${i}`, [`$12_${i}`, one ? '$13' : `$t${i}`], [`$14_${i}`]), s('Reshape', `n15_${i}`, [`$14_${i}`, '$e'], [`$15_${i}`]),
          s('Conv', `n16_${i}`, [`$15_${i}`, w], one ? conv.out : [`$16_${i}`], [ints('kernel_shape', [1, 1]), ints('strides', [1, 1])]),
          ...(i ? [s('Add', `n17_${i}`, [i === 1 ? '$16_0' : `$17_${i - 1}`, `$16_${i}`], last ? conv.out : [`$17_${i}`])] : []),
        ];
      }),
    ]);
  });

  // Resizing, without going to 32 bits and back.
  const users = new Map();
  for (const n of nodes) for (const i of n.in) users.set(i, [...(users.get(i) ?? []), n]);
  const before = new Map(nodes.flatMap((n) => n.out.map((o) => [o, n])));
  for (const n of nodes) {
    if (n.op !== 'Resize') continue;
    const up = before.get(n.in[0]), down = users.get(n.out[0]) ?? [];
    if (up?.op !== 'Cast' || down.length !== 1 || down[0].op !== 'Cast') continue;
    const keep1 = fields(n.at.s, n.at.e).filter((y) => y.f === 5).map((y) => b.subarray(y.at, y.end));
    swap.set(n, [{ in: [up.in[0], ...n.in.slice(1)], out: down[0].out, buf: Buffer.concat([...[up.in[0], ...n.in.slice(1)].map((v) => text(1, v)), ...down[0].out.map((v) => text(2, v)), text(3, n.name), text(4, 'Resize'), ...keep1]) }]);
    swap.set(down[0], []);
  }

  // Put together again, without anything the answer no longer needs.
  let list = nodes.flatMap((n) => swap.get(n) ?? [n]);
  const maker = new Map(list.flatMap((n) => n.out.map((o) => [o, n]))), keep = new Set();
  for (const todo = parts.filter((x) => x.f === 12).map((x) => str(fields(x.s, x.e).find((y) => y.f === 1))); todo.length;) {
    const n = maker.get(todo.pop());
    if (n && !keep.has(n)) { keep.add(n); todo.push(...n.in); }
  }
  list = list.filter((n) => keep.has(n));
  const used = new Set(list.flatMap((n) => n.in));
  const out = list.map((n) => (n.buf ? bytes(1, n.buf) : b.subarray(n.at.at, n.at.end)));
  for (const x of parts) {
    if (x.f === 1 || x.f === 13) continue;
    const name = x.f === 5 ? str(fields(x.s, x.e).find((y) => y.f === 8)) : x.f === 11 ? str(fields(x.s, x.e).find((y) => y.f === 1)) : null;
    if (x.f === 5 && !used.has(name)) continue;
    if (shapes.has(name)) { if (x.f === 5) out.push(bytes(5, Buffer.concat([...shapes.get(name).map((v) => number(1, v)), ...fields(x.s, x.e).filter((y) => y.f !== 1).map((y) => b.subarray(y.at, y.end))]))); continue; }
    out.push(b.subarray(x.at, x.end));
  }
  for (const t of inits) out.push(bytes(5, t));
  const g = Buffer.concat(out);
  fs.writeFileSync(`${to}.part`, Buffer.concat(top.map((x) => (x.f === 7 ? bytes(7, g) : b.subarray(x.at, x.end)))));
  fs.renameSync(`${to}.part`, to);
  return { before: nodes.length, after: list.length };
}
