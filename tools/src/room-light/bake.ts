/**
 * The light and the shades of a painted room, worked out once from its sheet: what each flame adds, where every object keeps it off the floor, the wall or the table it stands on, and the soft dark
 * line where a thing touches what is under it. One rule for every object, read from the rows the sheet has (`objects`) and the shape each was cut by; nothing here is drawn for one object. The game
 * lays the pictures (game/src/room-lit.ts) and moves nothing but how much of each shows.
 */
import { HOUSES, CELL } from '../../../game/src/room-house';
import { type RoomObject, type RoomSheet, flameLights, houseFlameGlows, houseLights } from '../../../game/src/house-room';
import { type Flame, type Stand, facing, shapes, standing, thrownBy } from './form';
import { SHADE_FAR, type RoomLight, type Share, glowUnder, shadeAt, shadeUnder } from '../../../game/src/room-shade';

export type Spot = readonly [number, number];
type Box = [x: number, y: number, w: number, h: number];

/** Art pixels to a texel of every picture here: half the plate each way. */
export const TEXEL = 2;
/** The floor is seen from above at a slant (room-air.ts). */
export const SLANT = 0.62;
/** What the still dark keeps of each flame's light; the rest is in the flame's own picture, so a flame that dips takes its light with it. Together at full strength they are the night the room had. */
const KEPT = { fire: 0.56, lantern: 0.85, candle: 0.55 } as const;
/** The light a flame has through most of its life (room-burn.ts): at it the room is as light as the night it had, so a flame at its fullest stands a little over and a low one under. */
const USUAL = { fire: 0.9, lantern: 1, candle: 0.98 } as const;
/** The most a flame's picture may brighten a place, where it is the fire's and where it is a candle's: the blend doubles at the most, and the side to the fire asks for more than its face. */
const MOST = { fire: 1.62, candle: 1.85 } as const;
/** How much of what the dark keeps goes to the flame's own picture at the rim of its circle: there the eye sees a light breathe, where it meets the dark. */
const RIM = 0.55;
/** How much of the fire's light its own logs do not take. */
const BED = 0.6;
const STONES = 0.82;
/** How much more the fire gives halfway out in its circle than the night it had. */
const OUTER = 0.36;
/** How far to each side of its middle the fire's light leans, art px: the two shades between which the flame sways. */
const SWAY = 9;
/** The most of a flame's light a thing keeps off another one, by the flame, and off the boards right behind it: the far side of a thing is dim and never black, and keeps its own colour. */
const OFF = { fire: 0.5, lantern: 0, candle: 0.8 } as const;
const OFF_WALL = 0.34;
/** And off a thing that stands close among others: one whose light and dark sides are set apart in its row (`strength`). */
const CLOSE = 0.82;
/** What stands under a table is in its shade already. */
const UNDER = 0.45;
/** The fire lies lower than a table's top and its hood throws its light down again: for what stands high it is this much higher, art px. */
const LIFT = 40;
/** No lit piece of a painting goes over this, or it would lose its inner drawing; and how far a thing may be brought back to the light it had as a whole. */
const WHITE = 0.86;
const EVEN = [0.8, 1.6] as const;
/** The rest of the room's light comes from the flames too, thrown back by its walls: how much less of it a side turned from them has, and how much more one turned to them. */
const BACK = [0.45, 0.16] as const;

/** One picture of numbers at the plate's own size. */
export class Field {
  readonly a: Float32Array;
  constructor(readonly w: number, readonly h: number, a?: Float32Array) { this.a = a ?? new Float32Array(w * h); }
  at(x: number, y: number): number { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.a[y * this.w + x]!; }
  most(x: number, y: number, v: number): void { if (x >= 0 && y >= 0 && x < this.w && y < this.h && v > this.a[y * this.w + x]!) this.a[y * this.w + x] = v; }
}

/** A soft copy: a bell of `s` px each way, in the box (x0, y0, x1, y1) alone. */
export function soft(f: Field, s: number, [x0, y0, x1, y1]: readonly [number, number, number, number] = [0, 0, f.w, f.h]): Field {
  const r = Math.ceil(s * 2.6);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (from: Field, dx: number, dy: number): Field => {
    const out = new Field(f.w, f.h);
    for (let y = Math.max(0, y0); y < Math.min(f.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(f.w, x1); x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += from.at(x + i * dx, y + i * dy) * k[i + r]!;
      out.a[y * f.w + x] = v / sum;
    }
    return out;
  };
  return pass(pass(f, 1, 0), 0, 1);
}

export interface Cut { o: RoomObject; mask: Uint8Array; w: number; h: number }

/** The cuts as they are packed in one picture: rows 512 wide in the order of the sheet's objects, a clear pixel after each. */
export function cutsOf(objects: readonly RoomObject[], lit: (x: number, y: number) => boolean): Cut[] {
  let [x, y, row] = [0, 0, 0];
  return objects.map((o) => {
    const [, , w, h] = o.frame;
    if (x + w + 1 > 512) [x, y, row] = [0, y + row + 1, 0];
    const mask = new Uint8Array(w * h);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) mask[v * w + u] = Number(lit(x + u, y + v));
    x += w + 1;
    row = Math.max(row, h);
    return { o, mask, w, h };
  });
}

/** How a thing is held: it stands on the floor, stands on another thing, hangs before the wall, or lies flat and has no height. */
type Stance = 'floor' | 'on' | 'wall' | 'flat';
/** A thing with boards right behind it, on a shelf or at the foot of its host: its shade falls on them too. */
const backed = (p: Placed): boolean => (p.stance === 'on' && p.host?.stance === 'wall') || (p.stance === 'floor' && !!p.host);
export interface Placed extends Cut { stance: Stance; foot: number; tall: number; host?: Placed }

/** Where each object stands, read from its row: with a host whose top its foot is on it stands there, with its foot over the boards it stands on the floor, else it hangs. `tall` in a row says how high a thing seen from above is. */
export function place(cuts: readonly Cut[], floorTop: number): Placed[] {
  const by = new Map(cuts.map((c) => [c.o.id, c]));
  const out = new Map<string, Placed>();
  const one = (c: Cut): Placed => {
    const known = out.get(c.o.id);
    if (known) return known;
    const foot = c.o.at[1] + c.o.foot[1];
    const hostCut = c.o.on ? by.get(c.o.on) : undefined;
    const host = hostCut && one(hostCut);
    let stance: Stance = foot >= floorTop ? 'floor' : 'wall';
    if (host) {
      const top = host.o.at[1];
      const low = top + host.h;
      if (host.stance === 'wall') stance = foot >= top && foot <= low + 1 && c.o.at[1] < top ? 'on' : 'wall';
      // under a table or in a bed's shade it stands on the boards
      else stance = foot < low - 14 ? 'on' : 'floor';
    }
    const tall = c.o.tall ?? c.h;
    const p: Placed = { ...c, stance: tall <= 0 ? 'flat' : stance, foot, tall, ...(host && { host }) };
    out.set(c.o.id, p);
    return p;
  };
  return cuts.map(one);
}

/** A flame as the shades see it: where its light stands over the floor or the table, how high, and how far it reaches (art px). */
interface Source { at: Spot; high: number; reach: number; of: Spot; host?: string }


/** The shade one thing throws from one light, stamped pixel by pixel of its own shape along the floor, the table or the wall, softer the farther it falls. `wide`: how soft. */
function thrown(p: Placed, l: Source, w: number, h: number, wide: number): Field {
  const bands = [new Field(w, h), new Field(w, h), new Field(w, h)];
  const hung = p.stance === 'wall' || backed(p);
  const reachOf = hung ? 8 : p.stance === 'floor' ? 62 : 16;
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  const put = (x: number, y: number, far: number): void => {
    const band = far < 5 ? 0 : far < 18 ? 1 : 2;
    const v = (1 - far / (reachOf * 1.12)) ** 0.75;
    const [ix, iy] = [Math.round(x), Math.round(y)];
    bands[band]!.most(ix, iy, v);
    bands[band]!.most(ix + 1, iy, v * 0.9);
    x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); y0 = Math.min(y0, iy); y1 = Math.max(y1, iy);
  };
  for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) {
    if (!p.mask[v * p.w + u]) continue;
    const [x, y] = [p.o.at[0] + u, p.o.at[1] + v];
    if (hung) {
      // it hangs some px before the boards: the shade is its own shape, moved from the light
      const [dx, dy] = [x - l.of[0], y - l.of[1]];
      const d = Math.hypot(dx, dy) || 1;
      const far = Math.min(reachOf - 1, 2 + d / 34);
      put(x + (dx / d) * far, y + (dy / d) * far, far);
      continue;
    }
    // a pixel over the front is that high over the foot; one on the top stands as far back as the top is deep
    const up = Math.min(p.foot - y, p.tall);
    if (up < 0) continue;
    const ground = y + up;
    const [dx, dy] = [x - l.at[0], (ground - l.at[1]) / SLANT];
    const d = Math.hypot(dx, dy) || 1;
    // a light `high` over the floor: what stands under it throws a length that grows with the distance, held so a shade is a shade and no streak
    const per = Math.min(1.25, Math.max(p.stance === 'on' ? 0.5 : 0, d / Math.max(l.high, 1) * 0.42));
    for (const k of [1, 0.97]) {
      const far = Math.min(reachOf, up * per) * k;
      put(x + (dx / d) * far, ground + (dy / d) * far * SLANT, far);
    }
  }
  const out = new Field(w, h);
  const pad = Math.ceil(wide * 5 * 2.6) + 2;
  const box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad] as const;
  [1.1, 2.1, 4.2].forEach((s, i) => {
    const b = soft(bands[i]!, s * wide, box);
    for (let y = Math.max(0, box[1]); y < Math.min(h, box[3]); y++) for (let x = Math.max(0, box[0]); x < Math.min(w, box[2]); x++) out.most(x, y, b.at(x, y));
  });
  return out;
}

/** The dark line where a thing meets what is under it, along the lower edge of its own shape, and a little softness round it; a thing with boards behind it has the softness all round. */
function touch(p: Placed, w: number, h: number): Field {
  const line = new Field(w, h);
  const round = new Field(w, h);
  const [ox, oy] = p.o.at;
  const deep = Math.max(3, Math.min(9, p.w * 0.26));
  const behind = p.stance === 'wall' || backed(p);
  for (let u = 0; u < p.w; u++) {
    let low = -1;
    for (let v = p.h - 1; v >= 0; v--) if (p.mask[v * p.w + u]) { if (low < 0) low = v; if (behind) round.most(ox + u, oy + v, 1); }
    if (low < 0) continue;
    const y = oy + low;
    if (p.stance === 'wall') { round.most(ox + u, y + 1, 1); round.most(ox + u, y + 2, 1); continue; }
    if (p.foot - y > deep) continue;
    for (let k = -1; k <= 1; k++) line.most(ox + u, y + k, 1);
    for (let k = -1; k <= (p.stance === 'floor' ? 3 : 1); k++) round.most(ox + u, y + k, 1);
  }
  const pad = 12;
  const box = [ox - pad, oy - pad, ox + p.w + pad, oy + p.h + pad] as const;
  const thin = soft(line, 0.8, box);
  const wide = soft(round, behind ? 2.8 : p.stance === 'floor' ? 2.1 : 1.3, box);
  const most = p.stance === 'floor' && !p.host ? 0.85 : behind ? 0.85 : 0.4;
  for (let i = 0; i < thin.a.length; i++) thin.a[i] = Math.max(thin.a[i]! * 0.95, Math.min(1, wide.a[i]! * (behind ? 1.9 : 1.4)) * most);
  return thin;
}

/** Who is seen at each pixel, by its place in the list, -1 for the bare room: a thing on another lies over it, and one that stands nearer lies over one behind. */
export function owners(all: readonly Placed[], w: number, h: number): Int16Array {
  const deep = (p: Placed): number => (p.host ? 1 + deep(p.host) : 0);
  const root = (p: Placed): Placed => (p.host ? root(p.host) : p);
  const order = all.map((p, i) => ({ p, i })).sort((a, b) => (root(a.p).stance === 'wall' ? 0 : root(a.p).foot) - (root(b.p).stance === 'wall' ? 0 : root(b.p).foot) || deep(a.p) - deep(b.p) || a.p.foot - b.p.foot);
  const out = new Int16Array(w * h).fill(-1);
  for (const { p, i } of order) for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) if (p.mask[v * p.w + u]) out[(p.o.at[1] + v) * w + p.o.at[0] + u] = i;
  return out;
}

export type Name = string;
/** One picture of the file: its name, the room's art px it covers, and its texels (0 to 1, four to each). */
export interface Made { name: Name; box: Box; w: number; h: number; rgba: Float32Array }

/** The flames of a room in the order of `flameLights`: the fire, the lantern where it has one, its candles. */
export const flameNames = (d: RoomSheet): string[] => ['fire', ...(d.lantern ? ['lantern'] : []), ...d.candles.map((_, i) => `candle${i}`)];

export type Colour = (x: number, y: number) => readonly [number, number, number];
/** The things of a room and who is seen where; `shaped` and `shown` have the parts of its own walls that stand out from them too (`stones`: the grey ones in a box). */
export interface Laid { all: Placed[]; seen: Int16Array; shaped: Placed[]; shown: Int16Array }
export function laid(d: RoomSheet, cuts: readonly Cut[], floorTop: number, painted: Colour): Laid {
  const [W, H] = d.size;
  const all = place(cuts, floorTop);
  const seen = owners(all, W, H);
  const [shaped, shown] = [[...all], seen.slice()];
  for (const { id, at, size: [w, h] } of d.stones ?? []) {
    const f = new Field(W, H);
    for (let y = at[1]; y < at[1] + h; y++) for (let x = at[0]; x < at[0] + w; x++) {
      const c = painted(x, y);
      if (seen[y * W + x]! < 0 && Math.max(...c) - Math.min(...c) < 41 && 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 25) f.a[y * W + x] = 1;
    }
    const b = soft(f, 2);
    const mask = Uint8Array.from({ length: w * h }, (_, i) => Number(b.at(at[0] + (i % w), at[1] + Math.floor(i / w)) > 0.5 && seen[(at[1] + Math.floor(i / w)) * W + at[0] + (i % w)]! < 0));
    const o: RoomObject = { id, name: id, at, frame: [0, 0, w, h], foot: [w / 2, h], fixed: true, form: 'stone', from: 'approved' };
    mask.forEach((on, i) => { if (on) shown[(at[1] + Math.floor(i / w)) * W + at[0] + (i % w)] = shaped.length; });
    shaped.push({ o, mask, w, h, stance: 'wall', foot: at[1] + h, tall: h });
  }
  return { all, seen, shaped, shown };
}

/** How the flames find each pixel of a thing beside the flat light, 1 where nothing has a form; `of`: the flame that lights its thing most, by its place in `flameNames`, -1 for none; `over`: the piece that stands apart it is seen on, by its place in `front`. */
export interface Formed { takes: Float32Array; /** how the flames find it by its turn alone */ found: Float32Array; of: Int8Array; over: Int16Array; front: RoomSheet['stand'] }

/** `painted`: the colour of the room's own picture at an art pixel, 0 to 255. */
export function bake(d: RoomSheet, { all, seen, shaped, shown }: Laid, floorTop: number, painted: Colour): { made: Made[]; formed: Formed } {
  const [W, H] = d.size;
  const names = flameNames(d);
  const house = Object.values(HOUSES).find((h) => h.sheet === d.id)!;
  const lights = houseLights(d, house);
  const flames = flameLights(d);
  const glows = houseFlameGlows(d);
  const kind = (i: number): keyof typeof KEPT => names[i]!.replace(/\d+$/, '') as keyof typeof KEPT;
  const dim = lights.map((l, i): RoomLight => i >= flames.length ? l : { ...l, near: [0, 1, 2].map((c) => SHADE_FAR[c]! + ((l.near ?? [1, 0.92, 0.76])[c]! - SHADE_FAR[c]!) * KEPT[kind(i)]) as unknown as Share });
  const none = dim.map((l, i): RoomLight => i >= flames.length ? l : { ...l, near: SHADE_FAR });
  const unit = (x: number, y: number): [number, number] => [(x + 0.5 - d.inside[0]) / d.px, (y + 0.5 - d.inside[1]) / d.px];
  const art = (l: RoomLight): Spot => [l.x * d.px + d.inside[0], l.y * d.px + d.inside[1]];

  const dark = [0, 1, 2].map(() => new Field(W, H));
  const light = names.map(() => [0, 1, 2].map(() => new Field(W, H)));
  const share = names.map(() => new Field(W, H));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [ux, uy] = unit(x, y);
    const i = y * W + x;
    const was = shadeUnder(lights, ux, uy);
    const add = glowUnder(glows.flat(), ux, uy);
    const held = shadeUnder(dim, ux, uy);
    const unlit = shadeUnder(none, ux, uy);
    const parts = flames.map((l, n) => {
      const s = shadeAt(l, ux, uy);
      const g = glowUnder(glows[n]!, ux, uy);
      return Math.max(0, s[0] - SHADE_FAR[0]) / (1 - SHADE_FAR[0]) + g[0];
    });
    const sum = parts.reduce((a, b) => a + b, 0);
    // the light is whitest at the flame and a deeper amber where it thins out; its red is the same
    const lit = Math.min(1, sum / 0.9);
    const edge = 4 * lit * (1 - lit);
    const most = MOST.candle + (MOST.fire - MOST.candle) * (sum > 0 ? parts[0]! / sum : 1);
    const now = held.map((v, c) => Math.max(v + (unlit[c]! - v) * RIM * (1 - lit), (was[c]! * (1 + add[c]!)) / most));
    const tone = [1, 1 - 0.045 * edge, 1 - 0.17 * edge];
    for (let c = 0; c < 3; c++) {
      dark[c]!.a[i] = now[c]!;
      const ratio = Math.max(1, (was[c]! * (1 + add[c]!) * tone[c]!) / now[c]!);
      for (let n = 0; n < names.length; n++) light[n]![c]!.a[i] = sum > 0 ? (ratio ** (parts[n]! / sum) - 1) / USUAL[kind(n)] : 0;
    }
    // the objects by the fire keep light off each other, so halfway out in its circle it gives a little more, and nothing where it does not reach
    const half = Math.min(1, parts[0]! / 0.9);
    for (let c = 0; c < 3; c++) light[0]![c]!.a[i]! *= 1 + OUTER * 4 * half * (1 - half);
    for (let n = 0; n < names.length; n++) share[n]!.a[i] = sum > 0 ? Math.sqrt(Math.min(1, parts[n]! * 2.2) * (parts[n]! / sum)) : 0;
  }
  const shine = names.map((_, n): Spot => (n === 0 ? [d.fire.floor[0], d.fire.at[1] + 10] : art(flames[n]!)));

  // the logs of an open fire are seen against the light that stands over them: they take less of it, or their dark sides and their embers are one
  const open = d.fire.open;
  const bedOf = (x: number, y: number): number => open ? Math.min(1, 3 * Math.max(0, 1 - Math.hypot((x + 0.5 - open.foot[0]) / (open.wide * 1.55), (y + 0.5 - open.foot[1] + 2) / 10))) : 0;
  if (open) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = all[seen[y * W + x]!];
    if (o?.host?.o.id === d.fire.on) continue;
    // the lit haze stands thickest before the stones round it, so they ask for less too
    const less = Math.max(BED * bedOf(x, y), o?.o.id === d.fire.on ? STONES : 0);
    for (let c = 0; c < 3; c++) light[0]![c]!.a[y * W + x]! *= 1 - less;
  }

  // ---- the shades
  const sources: Source[] = names.map((_, n) => {
    const l = flames[n]!;
    if (n === 0) return { at: d.fire.floor, high: 30, reach: l.reach * d.px, of: shine[0]! };
    const c = d.candles[n - 1 - Number(!!d.lantern)];
    const at = art(l);
    const host = c && all.find((p) => p.o.id === c.on)?.host;
    return { at: c ? [c.at[0] + 6.5, c.at[1] + 19] : at, high: 26, reach: l.reach * d.px, of: at, ...(host && { host: host.o.id }) };
  });
  // what stands apart from the room's picture (`stand`) takes the shades that fall on it in a picture of its own, at its own depth
  const front = d.stand.filter((s) => !s.flat);
  const over = new Int16Array(W * H).fill(-1);
  front.map((s, i) => ({ s, i })).sort((a, b) => a.s.foot - b.s.foot).forEach(({ s, i }) => {
    const ids = new Set(all.filter((p) => { for (let q: Placed | undefined = p; q; q = q.host) if (q.o.id === s.id) return true; return false; }).map((p) => all.indexOf(p)));
    for (let y = s.at[1]; y < s.at[1] + s.frame[3]; y++) for (let x = s.at[0]; x < s.at[0] + s.frame[2]; x++) if (ids.has(seen[y * W + x]!)) over[y * W + x] = i;
  });
  const floorEnd = Math.max(...d.stand.map((s) => s.foot));
  const takes = (p: Placed, i: number): number => {
    const o = seen[i]!;
    const on = o < 0 ? undefined : all[o]!;
    if (on?.o.id === p.o.id) return 0;
    const y = Math.floor(i / W);
    if (p.stance === 'on') return on === p.host ? 1 : on ? 0.35 * Number(on.host === p.host) : Number(backed(p) && y < floorTop);
    if (p.stance === 'floor') return (on === undefined || on.stance === 'flat' || on === p.host) && y >= floorTop - 2 && y < floorEnd ? 1 : 0;
    // on the wall, over what is flatter than itself
    return y < floorTop ? (on === undefined ? 1 : on.stance === 'wall' && on === p.host ? 0.8 : 0) : 0;
  };
  const join = (into: Field, f: Field, p: Placed, by?: Field, most = 1): void => {
    for (let i = 0; i < into.a.length; i++) {
      const v = f.a[i]!;
      if (v <= 0.004) continue;
      const k = takes(p, i) * v * most * (by ? by.a[i]! : 1);
      if (k > into.a[i]!) into.a[i] = k;
    }
  };
  const shades = new Map<Name, Field>([['touch', new Field(W, H)]]);
  for (const p of all) if (p.stance !== 'flat') join(shades.get('touch')!, touch(p, W, H), p, undefined, p.stance === 'floor' ? 0.74 : 0.6);
  names.forEach((name, n) => {
    if (name === 'lantern') return;
    const s = sources[n]!;
    const ways: [Name, Source, number, number][] = n === 0
      ? [['fire:left', { ...s, at: [s.at[0] - SWAY, s.at[1]], of: [s.of[0] - SWAY, s.of[1]] }, 1, 0.95], ['fire:right', { ...s, at: [s.at[0] + SWAY, s.at[1]], of: [s.of[0] + SWAY, s.of[1]] }, 1, 0.95], ['fire:low', s, 2.3, 0.75]]
      : [[name, s, 1.15, 0.85]];
    for (const [as, from, wide, most] of ways) {
      const f = new Field(W, H);
      for (const p of all) {
        if (p.stance === 'flat' || p.o.id === s.host || p.o.id === d.candles[n - 1 - Number(!!d.lantern)]?.on || (n === 0 && (p.o.id === d.fire.on || p.host?.o.id === d.fire.on))) continue;
        const mid: Spot = [p.o.at[0] + p.w / 2, p.foot - 4];
        if (Math.hypot(mid[0] - from.at[0], mid[1] - from.at[1]) > from.reach * 1.2) continue;
        join(f, thrown(p, from, W, H, wide), p, share[n], most * (p.stance === 'on' ? 0.46 : 1));
      }
      shades.set(as, f);
    }
  });

  // ---- the form: how much of the flames' light each pixel of a thing takes by how it is turned, and what another thing keeps off it
  const colour = Array.from({ length: W * H }, (_, i) => painted(i % W, Math.floor(i / W)));
  const grey = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  const turn = shapes(shaped, shown, new Field(W, H, Float32Array.from(colour, (c) => grey(c) / 255)));
  const stands: Stand = standing(shaped, shown, W, H, floorTop);
  const isOn = (p: Placed, id?: string): boolean => p.o.id === id || p.host?.o.id === id;
  const spots = names.map((name, n): { f: Flame; mute: (p: Placed) => boolean } => {
    if (n === 0) return { f: { at: open ? [open.foot[0], open.foot[1] - 0.45 * open.tall] : d.fire.at, ground: d.fire.floor[1], lift: LIFT }, mute: (p) => isOn(p, d.fire.on) };
    if (name === 'lantern') return { f: { at: [d.lantern!.at[0] + d.lantern!.lit[2] / 2, d.lantern!.at[1] + d.lantern!.lit[3] * 0.6], ground: floorTop + 8, lift: 0 }, mute: () => true };
    const c = d.candles[n - 1 - Number(!!d.lantern)]!;
    const body = all.find((p) => p.o.id === c.on)!;
    return { f: { at: [c.at[0] + 6.6, c.at[1] + 6], ground: body.foot + (body.host?.tall ?? 0), lift: 0 }, mute: (p) => p === body || p === body.host };
  });
  /** What the shades leave of the light at a place when each flame is as it usually is. */
  const left = (i: number): number => [...shades].reduce((v, [name, f]) => v * (1 - f.a[i]! * (name === 'touch' ? 1 : name === 'fire:low' ? 0 : name.startsWith('fire:') ? 0.6 : 0.98)), 1);
  const before = Float32Array.from({ length: W * H }, (_, i) => left(i));
  spots.forEach(({ f, mute }, n) => {
    const most = OFF[kind(n)];
    if (!most) return;
    const off = thrownBy(f, shaped, shown, stands, W, H, floorTop, mute);
    for (let i = 0; i < W * H; i++) {
      if (!off.a[i]) continue;
      const on = shaped[shown[i]!];
      if (!on || on.stance === 'flat') { if (i >= floorTop * W) continue; }
      const v = off.a[i]! * share[n]!.a[i]! * (on && on.stance !== 'flat' ? ((on.o.strength?.[1] ?? 1) === 1 ? most : Math.max(CLOSE, most)) * (on.stance === 'floor' && on.host ? UNDER : 1) : OFF_WALL);
      for (const name of n === 0 ? ['fire:left', 'fire:right', 'fire:low'] : [names[n]!]) { const into = shades.get(name)!; into.a[i] = Math.max(into.a[i]!, v); }
    }
  });
  const k = spots.map(({ f }, n) => facing(f, shaped, shown, turn, stands, W, (p) => n === 0 && !!open && p.host?.o.id === d.fire.on));
  const takesLight = new Float32Array(W * H).fill(1);
  const turnedTo = new Float32Array(W * H).fill(1);
  const flat = new Float32Array(W * H);
  const most = new Float32Array(W * H);
  const soup = d.pot?.soup;
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    const by = (even: boolean): number[] => [0, 1, 2].map((c) => dark[c]!.a[i]! * names.reduce((v, _, n) => v * (1 + Math.min(1, light[n]![c]!.a[i]!) * USUAL[kind(n)] * (even ? 1 : k[n]![i]!)), 1));
    const even = by(true);
    flat[i] = grey(even);
    most[i] = Math.max(...even.map((v, c) => (v * colour[i]![c]!) / 255));
    // where the logs glow and the soup lies the light is their own
    const own = Math.max(bedOf(x, y), soup && ((x + 0.5 - soup[0]) / (soup[2] + 1)) ** 2 + ((y + 0.5 - soup[1]) / (soup[3] + 1)) ** 2 < 1 ? 1 : 0);
    const all3 = names.reduce((v, _, n) => v + light[n]![0]!.a[i]!, 0.1);
    const found = names.reduce((v, _, n) => v + light[n]![0]!.a[i]! * k[n]![i]!, 0.1) / all3;
    turnedTo[i] = found;
    const rest = 1 - BACK[0] * Math.max(0, 1 - found) + BACK[1] * Math.min(1, Math.max(0, found - 1));
    takesLight[i] = 1 + ((grey(by(false)) / flat[i]!) * rest - 1) * (1 - own);
  }
  const of = new Int8Array(shaped.length).fill(-1);
  shaped.forEach((p, n) => {
    if (!p.o.form) return;
    const mine: number[] = [];
    for (let y = p.o.at[1]; y < p.o.at[1] + p.h; y++) for (let x = p.o.at[0]; x < p.o.at[0] + p.w; x++) if (shown[y * W + x] === n) mine.push(y * W + x);
    if (!mine.length) return;
    const sums = names.map((_, m) => mine.reduce((v, i) => v + light[m]![0]!.a[i]!, 0));
    of[n] = sums.indexOf(Math.max(...sums));
    // as a whole a thing keeps the light it had, and where it would go white it stops short, by its soft picture, so that what is drawn in it stays
    const face = new Field(W, H);
    const has = new Field(W, H);
    for (const i of mine) { face.a[i] = most[i]!; has.a[i] = 1; }
    const box = [p.o.at[0] - 4, p.o.at[1] - 4, p.o.at[0] + p.w + 4, p.o.at[1] + p.h + 4] as const;
    const [a, b] = [soft(face, 1.4, box), soft(has, 1.4, box)];
    const want = mine.reduce((v, i) => v + grey(colour[i]!) * flat[i]! * before[i]!, 0);
    const raw = mine.map((i) => takesLight[i]!);
    let bring = 1;
    for (let round = 0; round < 4; round++) {
      mine.forEach((i, j) => {
        const [to, v] = [raw[j]! * bring, (a.a[i]! / b.a[i]!) * raw[j]! * bring];
        const knee = WHITE * 0.68;
        const held = v <= knee ? 1 : (knee + (WHITE - knee) * (1 - Math.exp(-(v - knee) / (WHITE - knee)))) / v;
        takesLight[i] = Math.max(Math.min(1, to), to * held);
      });
      const got = mine.reduce((v, i) => v + grey(colour[i]!) * flat[i]! * left(i) * takesLight[i]!, 0);
      bring = Math.min(EVEN[1], Math.max(EVEN[0], bring * (want / got)));
    }
    const [level, depth] = p.o.strength ?? [1, 1];
    for (const i of mine) takesLight[i] = level * takesLight[i]! ** depth;
  });

  // ---- cut to their boxes, half the size
  const out: Made[] = [];
  const small = (name: Name, get: (i: number, c: number) => number, channels: 3 | 1, [bx, by, bw, bh]: Box): void => {
    const [w, h] = [Math.ceil(bw / TEXEL), Math.ceil(bh / TEXEL)];
    const rgba = new Float32Array(w * h * 4);
    let any = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < channels; c++) {
      let v = 0;
      for (let k = 0; k < TEXEL * TEXEL; k++) {
        const [px, py] = [Math.min(W - 1, bx + x * TEXEL + (k % TEXEL)), Math.min(H - 1, by + y * TEXEL + Math.floor(k / TEXEL))];
        v += get(py * W + px, c);
      }
      v /= TEXEL * TEXEL;
      any = Math.max(any, v);
      const at = (y * w + x) * 4;
      if (channels === 3) { rgba[at + c] = v; rgba[at + 3] = 1; } else { rgba[at] = rgba[at + 1] = rgba[at + 2] = 1; rgba[at + 3] = v; }
    }
    if (any > 0.02) out.push({ name, box: [bx, by, bw, bh], w, h, rgba });
  };
  const round2 = (b: Box): Box => { const x = b[0] & ~1, y = b[1] & ~1; return [x, y, Math.min(W - x, (b[0] + b[2] - x + 1) & ~1), Math.min(H - y, (b[1] + b[3] - y + 1) & ~1)]; };
  const boxOf = (get: (i: number) => number): Box | undefined => {
    let [x0, y0, x1, y1] = [W, H, -1, -1];
    for (let i = 0; i < W * H; i++) if (get(i) > 0.004) { const x = i % W, y = Math.floor(i / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x1 < 0 ? undefined : round2([x0, y0, x1 - x0 + 1, y1 - y0 + 1]);
  };
  small('dark', (i, c) => dark[c]!.a[i]!, 3, [0, 0, W, H]);
  names.forEach((name, n) => {
    const b = boxOf((i) => light[n]![0]!.a[i]!);
    if (b) small(`glow:${name}`, (i, c) => light[n]![c]!.a[i]!, 3, b);
  });
  for (const [name, f] of shades) {
    const get = (i: number) => (over[i]! < 0 ? f.a[i]! : 0);
    const b = boxOf(get);
    if (b) small(`shade:${name}`, get, 1, b);
    front.forEach((s, k) => {
      const own = (i: number) => (over[i] === k ? f.a[i]! : 0);
      const part = boxOf(own);
      if (part && part[2] * part[3] > 40) small(`shade:${name}@${s.id}`, own, 1, part);
    });
  }
  // how far back a place of the room is, for its air: the wall is farthest, and the floor comes nearer row by row
  const back = new Field(W, H);
  for (let i = 0; i < W * H; i++) {
    const y = Math.floor(i / W);
    const o = seen[i]!;
    let r = o < 0 ? undefined : all[o]!;
    while (r?.host) r = r.host;
    const line = r ? (r.stance === 'wall' ? floorTop : r.foot) : Math.max(floorTop, y);
    // what hangs or stands there is before most of that air: it stands out from the boards
    back.a[i] = Math.max(0, 1 - (line - floorTop) / (H - 92 - floorTop)) * (o < 0 ? 1 : 0.2);
  }
  const far = soft(back, 1.2);
  small('back', (i) => far.a[i]!, 1, [0, 0, W, H]);
  // what hangs over an open fire stands before its flame, to the pixel; under half is how far the painted wood glows there
  if (open) {
    const [bx, by, w, h] = open.box;
    const rgba = new Float32Array(w * h * 4).fill(1);
    for (let i = 0; i < w * h; i++) {
      const [x, y] = [bx + (i % w), by + Math.floor(i / w)];
      const [r, , b] = painted(x, y);
      rgba[4 * i + 3] = all[seen[y * W + x]!]?.host?.o.id === d.fire.on ? 1 : bedOf(x, y) * 0.5 * Math.min(1, Math.max(0, (r - b - 40) / 110));
    }
    out.push({ name: 'before', box: [bx, by, w, h], w, h, rgba });
  }
  return { made: out, formed: { takes: takesLight, found: turnedTo, of: Int8Array.from(shown, (o) => (o < 0 ? -1 : of[o]!)), over, front } };
}

export const floorTopOf = (d: RoomSheet): number => Object.values(HOUSES).find((h) => h.sheet === d.id)!.wall * CELL * d.px + d.inside[1] - 7;
