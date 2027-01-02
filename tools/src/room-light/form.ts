/**
 * The form of the things of a painted room: how each pixel of a thing is turned, and from that how much of the flames' light it takes beside the flat light the room has (bake.ts). The figures' own maps
 * (kit/normals.ts) are a dome over the outline and the slopes of the painted lights and darks; a dome makes a cushion of a table, so here a row of the sheet says what kind of body a thing is (`form`) and only
 * the second half is kept. Everything is derived from the approved painting; nothing is drawn.
 */
import { Field, type Placed, SLANT, type Spot, soft } from './bake';

type Three = readonly [number, number, number];
/** A small picture of numbers, as large as one thing. */
interface Patch { w: number; h: number; a: Float32Array }
const patch = (w: number, h: number, at: (x: number, y: number) => number = () => 0): Patch => ({ w, h, a: Float32Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))) });
const held = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const ease = (a: number, b: number, v: number): number => { const t = held((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const unit = (x: number, y: number, z: number): Three => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** A soft copy; what lies over the edge repeats the edge. */
function blur(p: Patch, s: number): Patch {
  const r = Math.ceil(s * 2.6);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (q: Patch, dx: number, dy: number): Patch => patch(q.w, q.h, (x, y) => {
    let v = 0;
    for (let i = -r; i <= r; i++) v += q.a[held(y + i * dy, 0, q.h - 1) * q.w + held(x + i * dx, 0, q.w - 1)]! * k[i + r]!;
    return v / sum;
  });
  return pass(pass(p, 1, 0), 0, 1);
}
/** A soft copy that takes from the thing's own pixels alone. */
function within(p: Patch, m: Patch, s: number): Patch {
  const [a, b] = [blur(patch(p.w, p.h, (x, y) => p.a[y * p.w + x]! * m.a[y * p.w + x]!), s), blur(m, s)];
  return patch(p.w, p.h, (x, y) => a.a[y * p.w + x]! / Math.max(1e-3, b.a[y * p.w + x]!));
}
/** How deep each pixel lies in the shape, px. */
export function depth(m: Patch): Patch {
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < m.w && y < m.h && m.a[y * m.w + x]! > 0;
  const rim: number[] = [];
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (on(x, y) && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) rim.push(x, y);
  return patch(m.w, m.h, (x, y) => {
    if (!on(x, y)) return 0;
    let d = Infinity;
    for (let i = 0; i < rim.length; i += 2) d = Math.min(d, (x - rim[i]!) ** 2 + (y - rim[i + 1]!) ** 2);
    return Math.sqrt(d) + 0.5;
  });
}
const slope = (h: Patch, x: number, y: number): [number, number] => {
  const at = (u: number, v: number): number => h.a[held(v, 0, h.h - 1) * h.w + held(u, 0, h.w - 1)]!;
  return [(at(x + 1, y) - at(x - 1, y)) / 2, (at(x, y + 1) - at(x, y - 1)) / 2];
};
/** The slopes of a thing's painted lights and darks: right and up. */
function relief(m: Patch, lum: Patch, s: number, k: number): [number, number][] {
  const [a, b] = [within(lum, m, s), within(lum, m, s * 3.2)];
  const h = patch(m.w, m.h, (x, y) => a.a[y * m.w + x]! - b.a[y * m.w + x]!);
  return Array.from(m.a, (on, i) => { const [x, y] = slope(h, i % m.w, Math.floor(i / m.w)); return on ? [-x * k, y * k] : [0, 0]; });
}
/** Round from its edge to `cap` px in. */
function dome(m: Patch, cap: number, k = 1): [number, number][] {
  const d = depth(m);
  const h = within(patch(m.w, m.h, (x, y) => { const t = Math.min(1, d.a[y * m.w + x]! / cap); return Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) * cap * 0.8; }), m, 1.1);
  const inner = patch(m.w, m.h, (x, y) => Number(d.a[y * m.w + x]! >= 1.2));
  const s = Array.from(m.a, (_, i) => slope(h, i % m.w, Math.floor(i / m.w)));
  const [sx, sy] = [0, 1].map((c) => within({ w: m.w, h: m.h, a: Float32Array.from(s, (v) => v[c]!) }, inner, 1.2));
  // the outermost ring has no neighbour outside to read a slope from: it turns as the ring inside it
  return s.map(([x, y], i) => { const own = inner.a[i]! > 0; return [-(own ? x : sx!.a[i]!) * k, (own ? y : sy!.a[i]!) * k]; });
}

/** Turned round its upright middle, as a jar on a wheel: out to the sides by where it stands across, up or down by how its side opens. What sticks out of that body (a handle, a spout, a feather) is round by itself, on the side of the body where it is. */
function turned(m: Patch, mouth?: Three): Three[] {
  const { w, h } = m;
  const on = (x: number, y: number): boolean => x >= 0 && x < w && m.a[y * w + x]! > 0;
  const columns = Array.from({ length: w }, (_, x) => { let n = 0; for (let y = 0; y < h; y++) n += Number(on(x, y)); return n; });
  const tall = columns.map((n, x) => [n, x] as const).filter(([n]) => n >= Math.max(...columns) * 0.6);
  const mid = Math.round(tall.reduce((a, [, x]) => a + x, 0) / tall.length);
  const run = Array.from({ length: h }, (_, y): [number, number] | undefined => {
    const x = on(mid, y) ? mid : on(mid - 1, y) ? mid - 1 : on(mid + 1, y) ? mid + 1 : -1;
    if (x < 0) return undefined;
    let [a, b] = [x, x];
    while (on(a - 1, y)) a--;
    while (on(b + 1, y)) b++;
    return [(a + b) / 2, (b - a + 1) / 2];
  });
  const middle = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  const low = run.slice(Math.floor(h * 0.4)).filter((r) => r !== undefined);
  const [c, body] = [middle(low.map((r) => r[0])), middle(low.map((r) => r[1]))];
  let last = body;
  const raw = run.map((r) => (last = r ? Math.min(r[1], body * 1.25) : last));
  const at = (y: number): number => raw[held(y, 0, h - 1)]!;
  const wide = raw.map((_, y) => (at(y - 2) + 2 * at(y - 1) + 3 * at(y) + 2 * at(y + 1) + at(y + 2)) / 9);
  const by = dome(m, 3);
  return Array.from(m.a, (_, i) => {
    const [x, y] = [i % w, Math.floor(i / w)];
    if (mouth) {
      const [u, v] = [(x - c) / mouth[1], (y - mouth[0]) / mouth[2]];
      // what is in its opening lies level, and the inner wall faces back
      if (u * u + v * v < 1) return unit(-0.5 * u, 0.7, held(0.45 + 0.3 * v));
    }
    const u = (x - c) / Math.max(1, wide[y]!);
    if (Math.abs(u) > 1.12) return unit(by[i]![0] * 0.6 + 1.3 * held(u, -1, 1), by[i]![1] * 0.6, 1);
    const s = (wide[Math.min(h - 1, y + 1)]! - wide[Math.max(0, y - 1)]!) / 2;
    const k = held(u, -0.96, 0.96);
    return unit(k, held(s, -0.9, 0.9), Math.sqrt(1 - k * k));
  });
}

/** What a kind of body does with the light: how sharply it turns from it, the least and the most of it beside the flat light. Iron and glaze take it in a narrower place. */
const TAKES: Readonly<Record<string, readonly [power: number, least: number, most: number]>> = { round: [1.55, 0.26, 2.3], iron: [1.9, 0.26, 2.9], pan: [1.9, 0.32, 2.6], box: [0.75, 0.62, 1.3], bed: [0.75, 0.62, 1.3] };
const OTHER = [1.5, 0.3, 2.2] as const;

const LEVEL = 0.6;
function shapeOf(p: Placed, lum: Patch): Three[] {
  const { w, h } = p;
  const m = patch(w, h, (x, y) => p.mask[y * w + x]!);
  const fine = (s: number, k: number): [number, number][] => relief(m, lum, s, k);
  const face = (a: readonly [number, number][], b?: readonly [number, number][]): Three[] => a.map(([x, y], i) => unit(x + (b?.[i]![0] ?? 0), y + (b?.[i]![1] ?? 0), 1));
  const own = fine(0.9, 2.6);
  switch (p.o.form) {
    case 'round': case 'iron': return turned(m, p.o.mouth).map(([x, y, z], i) => unit(x + own[i]![0] * 0.5, y + own[i]![1] * 0.5, z));
    case 'box': {
      // its top is what is higher in the picture than it stands; a shelf shows its board from above
      const top = p.stance === 'wall' ? h * 0.42 : p.foot - p.tall - p.o.at[1];
      return own.map(([x, y], i) => (Math.floor(i / w) < top ? unit(x, 1, 0.35) : unit(x, y, 1)));
    }
    case 'seat': return own.map(([x, y], i) => { const [u, v] = [(i % w) / (w - 1) * 2 - 1, (Math.floor(i / w) - w / 4) / (w / 4)]; return u * u + v * v < 1 ? unit(x + 0.25 * u, 1, 0.35) : unit(u * 0.8 + x, y, 0.6); });
    case 'bed': return fine(1.6, 5).map(([x, y], i) => { const [u, v] = [(i % w) / (w / 2) - 1, Math.floor(i / w) / h]; return v > 0.32 && v < 0.78 ? unit(Math.sign(u) * Math.max(0, Math.abs(u) - 0.55) * 2 + x, 0.8 + y, 0.6) : unit(x, y, 1); });
    case 'pan': {
      // a shallow dish hung by its handle: its rim stands, its bottom lies back
      const handle = dome(m, 2.5);
      const r = w / 2 - 0.5;
      return own.map(([x, y], i) => {
        const [u, v] = [(i % w - r) / r, (Math.floor(i / w) - (h - r - 1)) / r];
        const q = Math.hypot(u, v);
        if (v < -1.02) return unit(...handle[i]!, 1);
        const a = q > 1.05 ? 0 : 1.05 * ease(0.78, 0.9, q) - 1.1 * ease(0.5, 0.68, q) * (1 - ease(0.78, 0.9, q)) - 0.14;
        return unit(a * u + x * 0.4, -a * v + y * 0.4, 0.8);
      });
    }
    case 'post': return own.map(([x, y], i) => { const u = (i % w - (w - 1) / 2) / (w / 2); return unit(Math.sign(u) * Math.max(0, Math.abs(u) - 0.35) * 1.5 + x, y, 1); });
    case 'stone': return face(fine(1.5, 9));
    case 'logs': return face(fine(1.2, 7), dome(m, 4, 0.5));
    case 'balls': return face(fine(1.6, 9), dome(m, 5, 0.9));
    case 'rod': return face(own, dome(m, 2.2));
    default: return face(fine(1.3, 5), dome(m, 6, 0.9));
  }
}

/** How each pixel of a room's things is turned: right, up, to the eye, three to a pixel; 0 where no thing with a form is seen. */
export function shapes(all: readonly Placed[], seen: Int16Array, lum: Field): Float32Array {
  const { w: W, h: H } = lum;
  const out = new Float32Array(W * H * 3);
  all.forEach((p, n) => {
    if (!p.o.form) return;
    const [ox, oy] = p.o.at;
    shapeOf(p, patch(p.w, p.h, (x, y) => lum.at(ox + x, oy + y))).forEach((v, i) => {
      const at = (oy + Math.floor(i / p.w)) * W + ox + (i % p.w);
      if (seen[at] === n) out.set(v, at * 3);
    });
  });
  return out;
}

/** Where a light or a pixel of the picture is in the room: across, over the floor, and how near to the eye, art px. */
type Place3 = readonly [number, number, number];
export interface Stand { /** the picture's row of the floor right under it */ ground: Float32Array; /** how thick the thing there is, 0 for the bare room */ thick: Float32Array }

/** Where every pixel of the picture stands: the wall on its row, the floor on its own, a thing over its foot, its top as far back as it is seen. */
export function standing(all: readonly Placed[], seen: Int16Array, W: number, H: number, floorTop: number): Stand {
  const ground = Float32Array.from({ length: W * H }, (_, i) => Math.max(floorTop, Math.floor(i / W)));
  const thick = new Float32Array(W * H);
  const base = (p: Placed): [row: number, over: number] => {
    if (p.stance === 'wall') return [floorTop + 4, 0];
    if (p.stance !== 'on' || !p.host) return [p.foot, 0];
    if (p.host.stance === 'wall') return [floorTop + 10, 0];
    return [p.foot + p.host.tall, p.host.tall];
  };
  const rows = all.map(base);
  for (let i = 0; i < W * H; i++) {
    const n = seen[i]!;
    const p = all[n];
    if (!p || p.stance === 'flat') continue;
    const up = p.foot - Math.floor(i / W);
    const lying = p.stance !== 'wall' && p.o.form !== 'stone' && p.tall < p.h;
    ground[i] = rows[n]![0] - (lying ? Math.max(0, up - p.tall) : 0);
    thick[i] = lying && p.stance === 'floor' ? 60 : held(p.w * 0.9, 5, 34);
  }
  return { ground, thick };
}

const across = (at: Spot, ground: number): Place3 => [at[0], ground - at[1], ground / SLANT];
/** A flame for the form and the shades: its middle in the picture, the row of the floor under it. The open fire lies lower than a table's top and its hood throws its light down again, so over `lift` a thing finds it higher. */
export interface Flame { at: Spot; ground: number; lift: number }
const lifted = (f: Flame, high: number): number => f.lift * ease(16, 46, high);

/** How much of a flame's light each pixel takes beside the flat light, 1 for the bare room. `over`: the things that hang right over the flame. */
export function facing(f: Flame, all: readonly Placed[], seen: Int16Array, turn: Float32Array, { ground }: Stand, W: number, over: (p: Placed) => boolean): Float32Array {
  const [fx, fh, fz] = across(f.at, f.ground);
  const t = new Float32Array(seen.length);
  const sums = all.map(() => [0, 0, 0, 0] as [number, number, number, number]);
  for (let i = 0; i < t.length; i++) {
    const p = all[seen[i]!];
    if (!p?.o.form) continue;
    const [x, y] = [i % W, Math.floor(i / W)];
    const high = ground[i]! - y;
    const hangs = over(p);
    const [lx, ly, lz] = unit(fx - x, (fh + (hangs ? 0 : lifted(f, high)) - high) * 0.75, hangs ? 7 : Math.max(10, (fz - ground[i]! / SLANT) * 0.5));
    const [nx, ny, nz] = [turn[i * 3]!, turn[i * 3 + 1]!, turn[i * 3 + 2]!];
    t[i] = Math.max(0, (nx * lx + ny * ly + nz * lz + 0.28) / 1.28);
    const s = sums[seen[i]!]!;
    const k = (p.o.form === 'box' || p.o.form === 'bed') && ny > LEVEL ? 2 : 0;
    s[k]! += t[i]!;
    s[k + 1]!++;
  }
  return t.map((v, i) => {
    const p = all[seen[i]!];
    if (!p?.o.form) return 1;
    const s = sums[seen[i]!]!;
    const flat = p.o.form === 'box' || p.o.form === 'bed';
    const k = flat && turn[i * 3 + 1]! > LEVEL ? 2 : 0;
    const [power, least, most] = TAKES[p.o.form] ?? OTHER;
    // a top and a front are each lit evenly, the front a step under the top
    const r = (v / Math.max(0.2, s[k]! / Math.max(1, s[k + 1]!))) ** power * (flat ? (k ? 1.04 : 0.88) : 1);
    return held(r, least, over(p) ? 1.35 : most);
  });
}

/** What stands between each place and a flame, 0 to 1, softer the farther off: from five places of the flame. `skip`: what throws no shade from it. */
export function thrownBy(f: Flame, all: readonly Placed[], seen: Int16Array, { ground, thick }: Stand, W: number, H: number, floorTop: number, skip: (p: Placed) => boolean): Field {
  const out = new Field(W, H);
  const mute = all.map(skip);
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    const high = ground[i]! - y;
    const own = seen[i]!;
    const reach = own < 0 && y < floorTop ? 18 : 50;
    const from: Place3 = [x, high, ground[i]! / SLANT];
    if (Math.hypot(f.at[0] - x, f.at[1] - y) > 200) continue;
    let sum = 0;
    for (const [jx, jy] of [[0, 0], [-6, 0], [6, 0], [-3, 4], [3, -4]] as const) {
      const [fx, fh, fz] = across([f.at[0] + jx, f.at[1] - jy - lifted(f, high)], f.ground);
      const d = [fx - from[0], fh - from[1], fz - from[2]] as const;
      const far = Math.hypot(...d);
      let hit = 0;
      for (let s = 1.5; s < Math.min(reach, far - 6) && hit < 1 - s / reach; s += 1.5) {
        const z = from[2] + (d[2] / far) * s;
        const [px, py] = [Math.round(x + (d[0] / far) * s), Math.round(z * SLANT - from[1] - (d[1] / far) * s)];
        if (px < 0 || py < 0 || px >= W || py >= H) break;
        const j = py * W + px;
        const o = seen[j]!;
        if (o < 0 || o === own || mute[o] || !thick[j]) continue;
        const at = ground[j]! / SLANT;
        if (at > z + 0.8 && at - thick[j]! < z) hit = 1 - s / reach;
      }
      sum += hit / 5;
    }
    out.a[i] = sum;
  }
  return soft(out, 1);
}

/** The ring of near-black that is drawn round each thing. By day `own` is laid over it, as far as `t`: a colour between the thing's own darker one and what is behind it lets go of it. By night it goes by the
 * light: `ring` is how far a pixel is one of it, `body` the thing's own colour right beside it, `painted` what was there, `of` the pixel of the thing it stands at. */
export interface Rings { t: Float32Array; own: Float32Array; ring: Float32Array; body: Float32Array; painted: Float32Array; of: Int32Array }
export function outlines(all: readonly Placed[], seen: Int16Array, W: number, H: number, painted: (x: number, y: number) => Three): Rings {
  const light = (c: ArrayLike<number>): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  const [t, own, rings, bodies] = [1, 3, 1, 3].map((n) => new Float32Array(W * H * n)) as [Float32Array, Float32Array, Float32Array, Float32Array];
  const of = new Int32Array(W * H).fill(-1);
  all.forEach((p, n) => {
    if (!p.o.form || p.stance === 'flat') return;
    const [x0, y0, w, h] = [p.o.at[0] - 2, p.o.at[1] - 2, p.w + 4, p.h + 4];
    const has = (x: number, y: number): boolean => x0 + x >= 0 && y0 + y >= 0 && x0 + x < W && y0 + y < H;
    const m = patch(w, h, (x, y) => Number(has(x, y) && seen[(y0 + y) * W + x0 + x] === n));
    const d = depth(m);
    const c = (x: number, y: number): Three => (has(x, y) ? painted(x0 + x, y0 + y) : [0, 0, 0]);
    let body = patch(w, h, (x, y) => Number(d.a[y * w + x]! > 2.3));
    // a thin thing has no such middle: all but its ring is its body
    if (body.a.reduce((a, b) => a + b, 0) < 0.25 * m.a.reduce((a, b) => a + b, 0)) body = patch(w, h, (x, y) => Number(d.a[y * w + x]! > 1.2));
    if (body.a.reduce((a, b) => a + b, 0) < 4) return;
    const near = [0, 1, 2].map((k) => within(patch(w, h, (x, y) => c(x, y)[k]!), body, 1.6));
    const beside = blur(body, 1.6);
    const around = blur(m, 0.7);
    const out = patch(w, h, (x, y) => Number(has(x, y) && around.a[y * w + x]! <= 0.16));
    const behind = [0, 1, 2].map((k) => within(patch(w, h, (x, y) => c(x, y)[k]!), out, 2.4));
    const open = blur(out, 2.4);
    for (let i = 0; i < w * h; i++) {
      const [x, y] = [i % w, Math.floor(i / w)];
      if (!has(x, y) || beside.a[i]! < 0.004) continue;
      const at = (y0 + y) * W + x0 + x;
      const mine = near.map((f) => f.a[i]!);
      const [l, b] = [light(c(x, y)), light(mine)];
      const ring = m.a[i] ? d.a[i]! < 1.6 : around.a[i]! > 0.16 && seen[at]! < 0 && l < 33;
      // the ring itself; a second dark pixel inside it goes with it only where it is as dark
      const k = ring ? 1 - ease(0.55, 0.8, l / b) : m.a[i] && d.a[i]! < 2.3 && p.o.form !== 'soft' ? 0.8 * (1 - ease(0.35, 0.5, l / b)) : 0;
      const back = behind.map((f) => 0.9 * f.a[i]!);
      // the cut left a lighter px outside some rings: without the ring it would be a bright line of its own
      const inner = Math.min(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => (d.a[held(y + v!, 0, h - 1) * w + held(x + u!, 0, w - 1)]! > d.a[i]! ? light(c(x + u!, y + v!)) : 255)));
      const room = light(back) / 0.9;
      const stray = m.a[i] ? (d.a[i]! < 1.05 && open.a[i]! > 0.01 && Math.abs(l / Math.max(1, room) - 1) < 0.35 ? 0.9 * (1 - ease(0.6, 0.78, inner / Math.max(1, l))) : 0) : seen[at]! < 0 && around.a[i]! > 0.08 && open.a[i]! > 0.01 ? 0.85 * ease(1.15, 1.45, l / Math.max(1, light(back))) : 0;
      if (Math.max(k, stray) <= t[at]!) continue;
      t[at] = Math.max(k, stray);
      rings[at] = stray > k ? 0 : k;
      if (stray > k) { own.set(back, at * 3); continue; }
      // a pale thing before a dark wall would grow by its ring: by night too it is no lighter than what is behind it
      const most = open.a[i]! > 0.01 ? Math.min(1, (1.6 * light(back)) / Math.max(1, b)) : 1;
      bodies.set(mine.map((v, n) => v * most * 0.75 + (most < 1 ? 0.25 * back[n]! * 1.6 : 0.25 * v)), at * 3);
      const beside1 = m.a[i] ? [0, 0] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].find(([u, v]) => has(x + u!, y + v!) && m.a[held(y + v!, 0, h - 1) * w + held(x + u!, 0, w - 1)]);
      of[at] = beside1 ? (y0 + y + beside1[1]!) * W + x0 + x + beside1[0]! : -1;
      const dim = Math.min(0.5, light(back) / Math.max(1, b));
      // half its own colour, half what is behind it: between the two there is no line
      own.set(mine.map((v, n) => (open.a[i]! > 0.01 ? 0.5 * (v * dim + back[n]!) : v * 0.5)), at * 3);
    }
  });
  return { t, own, ring: rings, body: bodies, painted: Float32Array.from({ length: W * H * 3 }, (_, i) => painted(Math.floor(i / 3) % W, Math.floor(i / 3 / W))[i % 3]!), of };
}
