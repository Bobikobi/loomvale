/**
 * The lights' boxes drawn on the card (pool-box-gl.ts), value by value the processor's: the card's formula in plain code (cardTexel), run over the very bytes the card is sent, against
 * today's fill (fillBoxQuick) and today's patch under her shadow (shadePatch), over the real boxes of the valley's woods and of the camp: the land's own pieces, their own shadows, the lights' own
 * colours at every step of a flame. The shader itself is played against the same fill in a browser (game/e2e/gpu-parity.ts).
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { herSuns } from '../src/her-shadow';
import { FLAME_LEVELS, PAINTED_LIGHTS, PAINTED_POOL, type PaintedLightKind, lampOf, lightNow, paintedPoolTexel, poolGain, poolRadiusArt, poolTexelValue, waterGain } from '../src/light';
import { type BoxInputs, type BoxTexels, fillBoxAll, fillBoxQuick, layShare } from '../src/pool-box';
import { type BoxCard, BoxGl, type BoxUniforms, COLOUR_ROWS, type CardBytes, type CardDevice, LAND_SIDE, cardOf, cardTexel, herLayers } from '../src/pool-box-gl';
import { type HerShade, herShade, shadeLut, shadePatch } from '../src/pool-casters';
import { FACE_SHARE, type Standing, WATER, facingStep, bayerAt, standingOf } from '../src/standing';
import { markWater, reachOf } from '../src/water-rects';

const ART = 4;
const TILE = 16 * ART;
const SHADE = shadeLut(PAINTED_POOL.passes);
const LAND = new URL('../public/painted/valley-v1/', import.meta.url);

/** The largest box any light needs, as the pool makes it (painted-pool.ts boxSize). */
const SIZE = 2 * Math.ceil(poolRadiusArt() * Math.max(...Object.values(PAINTED_LIGHTS).map((r) => r.reach * (1 + r.flicker.radius)))) + 2;
const C = SIZE / 2;
const N = SIZE * SIZE;

const ux = new Int8Array(N);
const uy = new Int8Array(N);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const dx = C - (x + 0.5);
    const dy = C - (y + 0.5);
    const d = Math.hypot(dx, dy) || 1;
    ux[y * SIZE + x] = Math.round((dx / d) * 127);
    uy[y * SIZE + x] = Math.round((dy / d) * 127);
  }
}
const stamps = new Map<number, Uint8Array>();
const stampOf = (R: number): Uint8Array => {
  let s = stamps.get(R);
  if (!s) {
    s = new Uint8Array(N);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) s[y * SIZE + x] = Math.round(paintedPoolTexel(x, y, C, R) * 255);
    stamps.set(R, s);
  }
  return s;
};
const lutOf = (gain: readonly number[]): Uint8Array => {
  const n = Math.ceil(255 * FACE_SHARE[2]) + 2;
  const lut = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round(255 * Math.min(1, poolTexelValue(i / 255, false) * gain[c]!));
  return lut;
};

/** A card in plain memory: what it is sent lies where it was sent, and a draw runs the shader's formula over it. */
interface Target {
  w: number;
  h: number;
  px: Uint32Array;
}
type Memory = CardDevice<CardBytes, Target> & { lost: boolean; turn: number; held: Set<CardBytes> };
const memory = (): Memory => {
  const d: Memory = {
    lost: false,
    turn: 0,
    held: new Set<CardBytes>(),
    ready: () => !d.lost,
    epoch: () => d.turn,
    picture: (w: number, h: number) => {
      const t = { w, h, px: new Uint8Array(w * h * 4) };
      d.held.add(t);
      return t;
    },
    send: (t: CardBytes, x: number, y: number, w: number, h: number, bytes: Uint8Array) => {
      if (bytes.length < w * h * 4 || x < 0 || y < 0 || x + w > t.w || y + h > t.h) throw new Error(`a send that does not fit: ${[x, y, w, h, bytes.length, t.w, t.h].join(' ')}`);
      for (let j = 0; j < h; j++) t.px.set(bytes.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * t.w + x) * 4);
    },
    drop: (t: CardBytes) => void d.held.delete(t),
    draw: (target: Target, pictures: readonly CardBytes[], u: BoxUniforms, most: boolean, clear: boolean) => {
      for (const t of pictures) if (!d.held.has(t)) throw new Error('a draw reads a picture that is gone');
      if (clear) target.px.fill(0);
      const [x0, y0, w, h] = u.uRect as [number, number, number, number];
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const v = cardTexel(u, pictures, x, y);
          if (v === undefined) continue;
          const i = y * target.w + x;
          const was = target.px[i]!;
          let out = v;
          if (most) {
            out = 0;
            for (const s of [0, 8, 16, 24]) out |= Math.max((v >>> s) & 255, (was >>> s) & 255) << s;
          }
          target.px[i] = out >>> 0;
        }
      }
    },
  };
  return d;
};
const target = (w: number, h: number): Target => ({ w, h, px: new Uint32Array(w * h) });

/** The texels where two boxes differ, and the first of them: an array's own comparison would print every texel. */
const differ = (a: Uint32Array, b: Uint32Array): string => {
  let n = a.length === b.length ? 0 : 1;
  let first = '';
  for (let i = 0; i < b.length; i++) {
    if (a[i] === b[i]) continue;
    if (!n++) first = ` first at ${i}: ${a[i]!.toString(16)} for ${b[i]!.toString(16)}`;
  }
  return `${n} differ${first}`;
};

interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
  foot: number;
  mask: Uint8Array;
  count: number;
}

/** The valley as the game builds it: its pieces' own opaque pixels, and the field they make (painted.ts stampStanding, standingOf). */
function valley(): { st: Standing; pieces: Piece[] } {
  const scene = JSON.parse(readFileSync(new URL('scene.json', LAND), 'utf8')) as {
    width: number;
    height: number;
    objects: { i: number; x0: number; y0: number; w: number; h: number; fy: number }[];
    tiles: { units: { alpha?: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
  };
  const { width, height } = scene;
  const sheets = scene.tiles.units.map((u) => ({ a: inflateSync(readFileSync(new URL(u.alpha!, LAND))), stride: u.layers.find((l) => l.name === 'objects')!.w }));
  const mask = new Uint8Array(width * height);
  const pieces = scene.objects.map((o): Piece => {
    const [unit, sx, sy] = scene.tiles.pieces[o.i]!;
    const { a, stride } = sheets[unit]!;
    const own = new Uint8Array(o.w * o.h);
    let count = 0;
    for (let r = 0; r < o.h; r++) {
      for (let c = 0; c < o.w; c++) {
        if ((a[(sy + r) * stride + sx + c] ?? 0) < 128) continue;
        own[r * o.w + c] = 1;
        count++;
        const gx = o.x0 + c;
        const gy = o.y0 + r;
        if (gx >= 0 && gy >= 0 && gx < width && gy < height) mask[gy * width + gx] = 1;
      }
    }
    return { x: o.x0, y: o.y0, w: o.w, h: o.h, foot: o.fy, mask: own, count };
  });
  return { st: standingOf(mask, width, height), pieces };
}

interface Light {
  kind: PaintedLightKind;
  /** its place, art px of the land */
  x: number;
  y: number;
  held?: boolean;
}

/** The shadows a light throws of the land's pieces in its pool, as the pool casts them (painted-pool.ts pieceShades), by the light's steady level. */
function shadows(pieces: readonly Piece[], l: Light): HerShade[] {
  const now = lightNow(PAINTED_LIGHTS[l.kind], 0);
  const out: HerShade[] = [];
  for (const p of pieces) {
    if (Math.abs(p.x + p.w / 2 - l.x) > now.radius + p.w || Math.abs(p.foot - l.y) > now.radius) continue;
    const suns = herSuns((p.x + p.w / 2) / ART, p.foot / ART, [{ x: l.x / ART, y: l.y / ART, radius: now.radius, strength: now.strength, held: l.held, kind: l.kind }], 1, Math.max(1, p.foot - p.y) / ART);
    for (const sun of suns) {
      const sh = herShade(p, sun, p.mask, 1.2);
      if (sh) out.push(sh);
    }
  }
  return out;
}

const inputs = (st: Standing | undefined, l: Light, level: number): BoxInputs => {
  const now = lightNow(PAINTED_LIGHTS[l.kind], level);
  const base = [0.32, 0.34, 0.45];
  const gain = poolGain(base, now.strength, lampOf(l.kind, l.held));
  return { size: SIZE, stamp: stampOf(now.radius), lut: lutOf(gain), water: lutOf(waterGain(gain, base)), ux, uy, st, x0: Math.round(l.x) - C, y0: Math.round(l.y) - C, shade: SHADE };
};

/** The places: the woods' measuring walk (tile 14,10 of the valley; tools/src/feel-scenes.ts) and the camp's ground beside the fire (11,13 and the slot 12,12). */
/** A map tile's middle on the land's picture, whose corner is the map's tile 1,1. */
const at = (tx: number, ty: number, dx = 0, dy = 0): [number, number] => [(tx - 0.5) * TILE + dx, (ty - 0.5) * TILE + dy];
const PLACES: { name: string; lights: Light[][] }[] = [
  {
    name: 'the woods',
    lights: [0, 1, 2, 3].map((k) => {
      const [x, y] = at(14 + k, 10, k * 7, k * 3);
      const [lx, ly] = at(16, 11);
      return [{ kind: 'torch', x, y, held: true }, { kind: 'lamp', x: lx, y: ly }] as Light[];
    }),
  },
  {
    name: 'the camp',
    lights: [0, 1, 2, 3].map((k) => {
      const [fx, fy] = at(10, 13);
      const [x, y] = at(11, 13, k * 11, k * 5);
      return [{ kind: 'fire', x: fx, y: fy }, { kind: k % 2 ? 'torch' : 'lantern', x, y, held: true }] as Light[];
    }),
  },
];

describe("the card's boxes are the processor's", () => {
  let land: ReturnType<typeof valley>;
  beforeAll(() => {
    land = valley();
  });

  for (const place of PLACES) {
    it(`over the real boxes of ${place.name}, with their pieces' shadows, and under her shadow`, () => {
      const d = memory();
      const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
      const boxes = [0, 1].map(() => ({ card: card.card(), out: target(SIZE, SIZE), t: { u32: new Uint32Array(N) } as BoxTexels, at: [0, 0] as [number, number] }));
      const seen = { faced: 0, shaded: 0, patched: 0, lit: 0 };
      const levels = [0, -FLAME_LEVELS, 1, FLAME_LEVELS];
      place.lights.forEach((lights, step) => {
        lights.forEach((l, k) => {
          const b = boxes[k]!;
          const p = inputs(land.st, l, PAINTED_LIGHTS[l.kind].flicker.every ? levels[step]! : 0);
          const own = shadows(land.pieces, l);
          if (own.length) {
            b.t.share ??= new Uint8Array(N);
            b.t.clean ??= new Uint32Array(N);
            b.t.shareBox = layShare(b.t.share, SIZE, p.x0, p.y0, own);
          } else b.t.share = b.t.shareBox = undefined;
          b.at = [p.x0 + C, p.y0 + C];
          fillBoxQuick(b.t, p);
          expect(card.fill(b.out, b.card, p, b.t.share, b.t.shareBox)).toBe(true);
          expect(differ(b.out.px, b.t.u32)).toBe('0 differ');
          for (let y = 0; y < SIZE; y++) {
            for (let x = 0; x < SIZE; x++) {
              const i = y * SIZE + x;
              if (!p.stamp[i]) continue;
              seen.lit++;
              if (b.t.share?.[i]) seen.shaded++;
              const s = (p.y0 + y) * land.st.w + p.x0 + x;
              if (land.st.mask[s] && facingStep(land.st.nx[s]!, land.st.ny[s]!, ux[i]! / 127, uy[i]! / 127, bayerAt(p.x0 + x, p.y0 + y)) !== 1) seen.faced++;
            }
          }
        });
        // her own shadow: a body of 40 x 60 standing by the held light, cast by each light, laid over both boxes and the pieces' shadows in them
        const [hx, hy] = boxes[1]!.at;
        const body: Piece = { x: hx + 12, y: hy - 50, w: 40, h: 60, foot: hy + 10, mask: new Uint8Array(40 * 60).fill(1), count: 2400 };
        const her = lights.flatMap((l, k) => shadows([body], { ...l, held: false }).map((sh) => ({ ...sh, k })));
        if (!her.length) return;
        const cpu = shadePatch(boxes.map((b) => ({ ...b.t, at: b.at })), SIZE, her, SHADE)!;
        const out = target(cpu.w + 16, cpu.h + 16);
        out.px.fill(0x12345678);
        expect(card.patch(out, out.w, out.h, boxes, her)).toEqual({ x: cpu.x, y: cpu.y, w: cpu.w, h: cpu.h });
        const want = new Uint32Array(out.w * out.h);
        for (let y = 0; y < cpu.h; y++) want.set(cpu.u32.subarray(y * cpu.w, (y + 1) * cpu.w), y * out.w);
        expect(differ(out.px, want)).toBe('0 differ');
        seen.patched += cpu.u32.filter((v) => v !== 0).length;
      });
      // the boxes hold what the test is for: pieces turned to and from the light, shadows, her patch
      expect(seen.lit).toBeGreaterThan(50_000);
      expect(seen.faced).toBeGreaterThan(500);
      expect(seen.shaded).toBeGreaterThan(500);
      expect(seen.patched).toBeGreaterThan(200);
    });
  }

  it('a window takes no lamp light, a box off the land and one with no facing at all are the same too', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const st: Standing = { ...land.st, mask: land.st.mask.slice() };
    for (let i = 0; i < st.mask.length; i += 3) if (st.mask[i]) st.mask[i] = 2;
    const c: BoxCard<CardBytes> = card.card();
    const out = target(SIZE, SIZE);
    for (const [s, x, y] of [[st, ...at(14, 10)], [st, 20, 15], [st, st.w - 9, st.h - 30], [undefined, ...at(14, 10)], [st, -5000, 40]] as [Standing | undefined, number, number][]) {
      const p = inputs(s, { kind: 'lantern', x, y }, 0);
      const cpu: BoxTexels = { u32: new Uint32Array(N) };
      fillBoxAll(cpu, p);
      card.fill(out, c, p);
      expect(differ(out.px, cpu.u32)).toBe('0 differ');
    }
  });

  it('still water takes the light by its own table: a box over the river and one over the lake, with the pieces that stand in the water and their shadows', () => {
    const fix = JSON.parse(readFileSync(new URL('./fixtures/valley-still-water-alpha.json', import.meta.url), 'utf8')) as { w: number; h: number; rows: number[][] };
    const alpha = new Uint8Array(fix.w * fix.h);
    fix.rows.forEach((runs, y) => {
      let x = 0;
      runs.forEach((n, i) => {
        if (i % 2) alpha.fill(255, y * fix.w + x, y * fix.w + x + n);
        x += n;
      });
    });
    const st: Standing = { ...land.st, mask: land.st.mask.slice() };
    for (const _ of markWater(reachOf({ width: st.w, height: st.h }, alpha, fix.w, fix.h, 4), st.mask, WATER)) void _;
    const card = new BoxGl(memory(), SIZE, SHADE, [ux, uy]);
    const c = card.card();
    const out = target(SIZE, SIZE);
    const seen = { wet: 0, piece: 0, shaded: 0, other: 0 };
    for (const [x, y] of [at(8, 8), at(10, 8), at(9, 20)]) for (const kind of ['torch', 'lantern', 'moment'] as const) {
      const l: Light = { kind, x, y, held: kind !== 'moment' };
      const p = inputs(st, l, 0);
      // the pieces' own shadows hardly reach the water here: one is laid across the middle of the box beside them
      const own = [...shadows(land.pieces, l), { x: p.x0 + C - 40, y: p.y0 + C - 30, w: 80, h: 60, s: new Uint8Array(80 * 60).fill(6) }];
      const quick: BoxTexels = { u32: new Uint32Array(N) };
      const whole: BoxTexels = { u32: new Uint32Array(N) };
      for (const t of [quick, whole]) {
        t.share = new Uint8Array(N);
        t.clean = new Uint32Array(N);
        t.shareBox = layShare(t.share, SIZE, p.x0, p.y0, own);
      }
      fillBoxQuick(quick, p);
      fillBoxAll(whole, p);
      card.fill(out, c, p, quick.share, quick.shareBox);
      expect(differ(quick.u32, whole.u32)).toBe('0 differ');
      expect(differ(out.px, whole.u32)).toBe('0 differ');
      expect(differ(quick.clean!, whole.clean!)).toBe('0 differ');
      // the same box with no water in the land: the water's texels alone read another colour
      const dry: BoxTexels = { u32: new Uint32Array(N), share: whole.share, clean: whole.clean?.slice(), shareBox: whole.shareBox };
      fillBoxAll(dry, { ...p, st: land.st });
      for (let i = 0; i < N; i++) {
        if (!p.stamp[i]) continue;
        const m = st.mask[(p.y0 + Math.floor(i / SIZE)) * st.w + p.x0 + (i % SIZE)]!;
        if (m === WATER) {
          seen.wet++;
          if (whole.share?.[i]) seen.shaded++;
        } else {
          if (m) seen.piece++;
          if (dry.u32[i] !== whole.u32[i]) seen.other++;
        }
      }
    }
    expect(seen.other).toBe(0);
    expect(seen.wet).toBeGreaterThan(50_000);
    expect(seen.piece).toBeGreaterThan(500);
    expect(seen.shaded).toBeGreaterThan(100);
  });

  it('a standing light sends nothing again; a step of a flame sends its colours, a new field its tiles', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const c = card.card();
    const out = target(SIZE, SIZE);
    const [x, y] = at(14, 10);
    const fill = (level: number, st = land.st): number => {
      const was = card.sent.bytes;
      card.fill(out, c, inputs(st, { kind: 'torch', x, y, held: true }, level));
      return card.sent.bytes - was;
    };
    fill(0);
    fill(1);
    expect(fill(1)).toBe(0);
    expect(fill(0)).toBe(256 * COLOUR_ROWS * 4);
    const tiles = card.sent.tiles;
    fill(0, { ...land.st });
    // at most four tiles each way lie under a box
    expect(card.sent.tiles - tiles).toBeGreaterThanOrEqual(4);
    expect(card.sent.tiles - tiles).toBeLessThanOrEqual(16);
  });

  it('lamps of one view keep their own places in the picture: laid by turns, no land is sent twice', () => {
    // a land all standing, 40 x 40 map tiles of 64 texels: the valley of these tests is smaller than the view
    const side = 40 * 64;
    const st = { w: side, h: side, mask: new Uint8Array(side * side).fill(1), nx: new Int8Array(side * side), ny: new Int8Array(side * side) };
    const from = 6 * 64;
    for (const [dx, dy] of [[12, 0], [16, 0], [0, 12], [0, 16], [16, 16]] as const) {
      const card = new BoxGl(memory(), SIZE, SHADE, [ux, uy]);
      const out = target(SIZE, SIZE);
      const lamps = [[from, from], [from + dx * 64, from + dy * 64]].map(([x0, y0]) => ({ card: card.card(), x0: x0!, y0: y0! }));
      const fill = (l: (typeof lamps)[number]): void => {
        card.fill(out, l.card, { ...inputs(st, { kind: 'lamp', x: 0, y: 0 }, 0), x0: l.x0, y0: l.y0 });
      };
      for (const l of lamps) fill(l);
      const once = card.sent.tiles;
      expect(once, `${dx},${dy}`).toBeGreaterThanOrEqual(18);
      for (let turn = 0; turn < 3; turn++) for (const l of lamps) fill(l);
      expect(card.sent.tiles, `${dx},${dy}`).toBe(once);
    }
  });

  it('the shared pictures are made ahead once, and count no tile of the land as sent', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    d.lost = true;
    expect(card.warm()).toBe(false);
    d.lost = false;
    expect(card.warm()).toBe(true);
    const made = d.held.size;
    expect(made).toBe(3);
    expect(card.sent.tiles).toBe(0);
    expect(card.warm()).toBe(false);
    expect(d.held.size).toBe(made);
  });

  it('two boxes whose tiles share a place in the picture each read their own land', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const boxes = [at(14, 10), [at(14, 10)[0] + LAND_SIDE, at(14, 10)[1]] as [number, number]].map(([x, y]) => ({ x, y, card: card.card(), at: [Math.round(x), Math.round(y)] as [number, number], t: { u32: new Uint32Array(N) } as BoxTexels }));
    for (const b of boxes) {
      const p = inputs(land.st, { kind: 'lamp', x: b.x, y: b.y }, 0);
      const out = target(SIZE, SIZE);
      fillBoxAll(b.t, p);
      card.fill(out, b.card, p);
      expect(differ(out.px, b.t.u32)).toBe('0 differ');
    }
    // the first box's land has left the picture: her patch over it brings it back
    const [hx, hy] = boxes[0]!.at;
    const her = [{ x: hx - 40, y: hy - 30, w: 80, h: 60, s: new Uint8Array(4800).fill(5), k: 0 }];
    const cpu = shadePatch(boxes.map((b) => ({ ...b.t, at: b.at })), SIZE, her, SHADE)!;
    const out = target(80, 60);
    card.patch(out, 80, 60, boxes, her);
    expect(differ(out.px, cpu.u32)).toBe('0 differ');
  });

  it('her patch reads the land a box was filled from, though its field was written over since', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const [x, y] = at(14, 10);
    const old: Standing = { ...land.st, mask: land.st.mask.slice(), nx: land.st.nx.slice(), ny: land.st.ny.slice() };
    const p = inputs(old, { kind: 'lamp', x, y }, 0);
    const b = { card: card.card(), at: [p.x0 + C, p.y0 + C] as [number, number], t: { u32: new Uint32Array(N) } as BoxTexels };
    fillBoxAll(b.t, p);
    card.fill(target(SIZE, SIZE), b.card, p);
    // another light is filled from the next field over the same ground, then the first field's planes take a third
    card.fill(target(SIZE, SIZE), card.card(), inputs({ ...land.st }, { kind: 'lantern', x, y }, 0));
    old.mask.fill(1);
    old.nx.fill(127);
    old.ny.fill(-127);
    const her = [{ x: b.at[0] - 90, y: b.at[1] - 60, w: 180, h: 120, s: new Uint8Array(180 * 120).fill(5), k: 0 }];
    const cpu = shadePatch([{ ...b.t, at: b.at }], SIZE, her, SHADE)!;
    const out = target(180, 120);
    card.patch(out, 180, 120, [b], her);
    expect(differ(out.px, cpu.u32)).toBe('0 differ');
  });

  /** Two lamps whose boxes overlap and her lantern between them, each filled once in `st`; `play` lays her patch as a walking frame does, her own light filled again from `now` first. */
  const lamps = (st: Standing) => {
    const card = new BoxGl(memory(), SIZE, SHADE, [ux, uy]);
    const [x, y] = at(14, 10);
    const lights = [{ kind: 'lamp', x, y }, { kind: 'lamp', x: x + 90, y: y + 30 }, { kind: 'lantern', x: x + 40, y: y + 20, held: true }] as Light[];
    const boxes = lights.map((l) => ({ l, card: card.card(), at: [Math.round(l.x), Math.round(l.y)] as [number, number], t: { u32: new Uint32Array(N) } as BoxTexels }));
    const fill = (k: number, field: Standing): void => {
      const p = inputs(field, boxes[k]!.l, 0);
      fillBoxAll(boxes[k]!.t, p);
      card.fill(target(SIZE, SIZE), boxes[k]!.card, p);
    };
    for (const k of [0, 1, 2]) fill(k, st);
    return {
      card,
      play(now: Standing, carried = true): void {
        if (carried) fill(2, now);
        else card.over(now);
        const her = [0, 1, 2].map((k) => ({ x: boxes[2]!.at[0] - 90, y: boxes[2]!.at[1] - 60, w: 180, h: 120, s: new Uint8Array(180 * 120).fill(3 + k), k }));
        const cpu = shadePatch(boxes.map((b) => ({ ...b.t, at: b.at })), SIZE, her, SHADE)!;
        const out = target(180, 120);
        card.patch(out, 180, 120, boxes, her);
        expect(differ(out.px, cpu.u32)).toBe('0 differ');
      },
    };
  };
  const copyOf = (st: Standing): Standing => ({ ...st, mask: st.mask.slice(), nx: st.nx.slice(), ny: st.ny.slice() });

  it('two steady lamps and her light share the tiles of a new field that reads the same under them', () => {
    for (const carried of [true, false]) {
      const old = copyOf(land.st);
      const { card, play } = lamps(old);
      play(old, carried);
      const next = copyOf(land.st);
      // the field they were filled from is written over, as the game does two fields later
      old.mask.fill(1);
      old.nx.fill(127);
      play(next, carried);
      const { tiles } = card.sent;
      for (let i = 0; i < 20; i++) play(next, carried);
      expect(card.sent.tiles - tiles).toBe(0);
    }
  });

  it('a lamp keeps the land it was filled on where a new field reads another under it, and sends it once', () => {
    const { card, play } = lamps(land.st);
    play(land.st);
    // a piece that arrived with a unit stands across both lamps
    const next = copyOf(land.st);
    const [x, y] = at(14, 10).map(Math.round) as [number, number];
    for (let j = -30; j < 60; j++) {
      for (let i = -40; i < 80; i++) {
        const g = (y + j) * next.w + x + i;
        next.mask[g] = i % 3 ? 1 : 0;
        next.nx[g] = 90;
        next.ny[g] = -80;
      }
    }
    play(next);
    const { tiles, bytes } = card.sent;
    for (let i = 0; i < 20; i++) play(next, false);
    expect(card.sent.tiles - tiles).toBe(0);
    // only her shadow's shares go up again
    expect((card.sent.bytes - bytes) / 20).toBeLessThan(100_000);
    // the next field reads as the first again: the lamps are back on the shared tiles
    play(copyOf(land.st));
    play(copyOf(land.st), false);
  });

  it('a lost context draws nothing, and one that came back starts from empty pictures', () => {
    const d = memory();
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const [x, y] = at(14, 10);
    const p = inputs(land.st, { kind: 'lamp', x, y }, 0);
    const out = target(SIZE, SIZE);
    expect(card.renewed()).toBe(false);
    card.fill(out, card.card(), p);
    expect(card.renewed()).toBe(false);
    d.lost = true;
    expect(card.fill(out, card.card(), p)).toBe(false);
    expect(card.renewed()).toBe(false);
    d.lost = false;
    d.turn++;
    for (const t of d.held) t.px.fill(0);
    expect(card.renewed()).toBe(true);
    expect(d.held.size).toBe(0);
    expect(card.renewed()).toBe(false);
    card.fill(out, card.card(), p);
    const cpu: BoxTexels = { u32: new Uint32Array(N) };
    fillBoxAll(cpu, p);
    expect(differ(out.px, cpu.u32)).toBe('0 differ');
    card.destroy();
    expect(d.held.size).toBe(0);
  });

  it('a shade of a light that has no box still counts in the patch rectangle, and lies nowhere', () => {
    const g = herLayers([{ x: 2, y: 3, w: 2, h: 1, s: new Uint8Array([4, 0]), k: 0 }, { x: 5, y: 3, w: 1, h: 2, s: new Uint8Array([9, 9]), k: 7 }], 2)!;
    expect([g.x, g.y, g.w, g.h, g.layer[0], g.layer[7]]).toEqual([2, 3, 4, 2, 1, undefined]);
    expect([...g.bytes.subarray(0, 16)]).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0]);
    expect(herLayers([], 2)).toBeUndefined();
  });

  it('the engine is asked in order: what it batched goes out, the target is emptied, one draw', () => {
    const log: string[] = [];
    const context = { setScissorBox: () => undefined, setBlendMode: (m: number) => void log.push(`blend ${m}`), clear: () => void log.push('empty') };
    const r = {
      gl: { NEAREST: 1, CLAMP_TO_EDGE: 2, RGBA: 3, UNSIGNED_BYTE: 4, TEXTURE_2D: 5, COLOR_BUFFER_BIT: 6, MAX_TEXTURE_SIZE: 7, getParameter: () => 4096, texSubImage2D: (...a: unknown[]) => void log.push(`send ${a.slice(2, 6).join(' ')}`) },
      maxTextures: 16,
      contextLost: false,
      renderNodes: { startStandAloneRender: () => void log.push('batch out') },
      glVAOWrappers: [],
      glWrapper: { updateVAO: () => undefined, updateTexturing: (s: { texturing: object }) => void log.push(JSON.stringify(s.texturing)) },
      glTextureUnits: { bind: () => undefined },
      createProgram: () => ({ setUniform: vi.fn() }),
      createVAO: () => ({ destroy: () => undefined }),
      createTexture2D: () => ({ webGLTexture: {} }),
      deleteTexture: () => undefined,
      deleteProgram: () => undefined,
      drawInstancedArrays: (_c: unknown, t: unknown[]) => void log.push(`draw ${t.length}`),
    };
    const d = cardOf(r as never, 9);
    const t = d.picture(4, 4);
    d.send(t, 0, 1, 4, 2, new Uint8Array(32));
    const u: BoxUniforms = { uTarget: [4, 4, 0, 0], uRect: [0, 0, 4, 4], uBox: [0, 0, 0, 4], uLandAt: [0, 0, 0, 0], uHerAt: [0, 0, 0, 0] };
    const to = { width: 4, height: 4, framebuffer: {}, getClone: () => context };
    d.draw(to as never, [t], u, false, true);
    d.draw(to as never, [t], u, true, false);
    expect(log).toEqual(['{"flipY":false,"premultiplyAlpha":false}', 'send 0 1 4 2', 'blend 0', 'batch out', 'empty', 'draw 1', 'blend 9', 'batch out', 'draw 1']);
    expect(() => cardOf({ ...r, maxTextures: 6 } as never, 9)).toThrow('only 6 pictures');
    // a picture past the card's largest is refused by a throw, so the processor takes over: the card itself would only leave it empty
    expect(() => d.picture(256, 8192)).toThrow('over the card');
  });
});

describe('TRIAL COUNTS, never to land', () => {
  it('a torch walk along the river: what the card is sent', async () => {
    const land = valley();
    const wr = (await import('../src/water-rects')) as unknown as Record<string, any>;
    const lt = (await import('../src/light')) as unknown as Record<string, any>;
    const st: Standing = { ...land.st, mask: land.st.mask.slice() };
    if (wr.markWater) {
      const fix = JSON.parse(readFileSync(new URL('./fixtures/valley-still-water-alpha.json', import.meta.url), 'utf8')) as { w: number; h: number; rows: number[][] };
      const alpha = new Uint8Array(fix.w * fix.h);
      fix.rows.forEach((runs, y) => { let x = 0; runs.forEach((n, i) => { if (i % 2) alpha.fill(255, y * fix.w + x, y * fix.w + x + n); x += n; }); });
      for (const _ of wr.markWater(wr.reachOf({ width: st.w, height: st.h }, alpha, fix.w, fix.h, 4), st.mask, 3)) void _;
    }
    const d = memory();
    let sends = 0; let draws = 0; let pictures = 0;
    const [send, pic] = [d.send, d.picture];
    d.send = (...a) => { sends++; send(...a); };
    d.picture = (...a) => { pictures++; return pic(...a); };
    d.draw = () => { draws++; };
    const card = new BoxGl(d, SIZE, SHADE, [ux, uy]);
    const c = card.card();
    const out = target(SIZE, SIZE);
    const base = [0.1732, 0.1955, 0.3963];
    for (let f = 0; f < 600; f++) {
      const [x, y] = at(9.4, 5 + f / 60);
      const now = lightNow(PAINTED_LIGHTS.torch, f >> 3 & 1);
      const gain = poolGain(base, now.strength, lampOf('torch', true));
      const p = { ...inputs(st, { kind: 'torch', x, y, held: true }, f >> 3 & 1), lut: lutOf(gain), ...(lt.waterGain ? { water: lutOf(lt.waterGain(gain, base)) } : {}) };
      card.fill(out, c, p);
    }
    console.log(`COUNTS card, marked ${!!wr.markWater}: draws ${draws} sends ${sends} pictures ${pictures} tiles ${card.sent.tiles} bytes ${card.sent.bytes}`);
  });
});
