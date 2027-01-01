/**
 * A light keeps its own box of the night pool while another light enters or leaves the view (painted-pool.ts orderBoxes). The scene lists only the lights whose pools reach the view
 * (light.ts lampLights), so a lamp that leaves moves every light after it one place up the list; a box kept by its place in the list was then filled again for every one of them, in one frame.
 */
import { describe, expect, it, vi } from 'vitest';
import emittersFile from '../painted/valley-v1.emitters.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { lampLights, paintedLamps, windowLights } from '../src/light';
import { lampHeads, parseEmitters } from '../src/painted-emitters';
import { parsePieces } from '../src/painted-pieces';
import { PaintedPool, type PoolLight } from '../src/painted-pool';
import type { Standing } from '../src/standing';
import { PLACED, TYPED_PANES } from './valley-lamps';

const shares = vi.hoisted(() => ({ laid: 0 }));
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/pool-box', async (real) => {
  const m = await real<typeof import('../src/pool-box')>();
  return { ...m, layShare: (...a: Parameters<typeof m.layShare>) => (shares.laid++, m.layShare(...a)) };
});

/** The valley's corner, world px, and the town as it stands by night: its lamps at their posts, and its glass panes, each pool a step under its pane. */
const O = 16;
const LAMPS = paintedLamps(lampHeads(parseEmitters(emittersFile, 'valley-v1'), parsePieces(piecesFile, 'valley-v1'), PLACED), O, O);
const PANES = TYPED_PANES.map(([x, y, w, h]) => ({ x: O + (x + w / 2) / 4, y: O + (y + h + 40) / 4, head: 12 }));
const NIGHT = 21 * 60;

/** The land, art px, with a wall by every lamp, its face turned away from it: a wall with no facing takes the ground's own light, and a box over it would look as if nothing stood there. */
const [W, H] = [2400, 1400];
function land(walls = true): Standing {
  const st: Standing = { w: W, h: H, mask: new Uint8Array(W * H), nx: new Int8Array(W * H).fill(100), ny: new Int8Array(W * H), water: true };
  if (walls) for (const l of LAMPS) for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) st.mask[(Math.round((l.y - O) * 4) - 60 + y) * W + Math.round((l.x - O) * 4) + 10 + x] = 1;
  // and one where her shadow lies
  if (walls) for (let y = -40; y < 40; y++) for (let x = -60; x < 60; x++) st.mask[(Math.round((HER[1] + 15 - O) * 4) + y) * W + Math.round((HER[0] + 5 - O) * 4) + x] = 1;
  return st;
}
/** her place, by the lamps in the middle of the town */
const HER = [276, 66] as const;
const LAND = land();

type Img = { data: Uint8ClampedArray; width: number; height: number };
const SW = 40;
const SH = 60;
const maps = { aw: SW, ah: SH, nw: SW, nh: SH, alpha: new Uint8Array(SW * SH).fill(255), normal: new Uint8ClampedArray(SW * SH * 4).map((_, i) => 100 + ((i * 7) % 90)) };
const viewAt = (x: number, y: number) => ({ bx: x, by: y, bw: SW / 4, bh: SH / 4, cutX: 0, cutY: 0, cutW: SW, cutH: SH, flipX: false, footY: y + SH / 4 });
/** a thing that stands by every lamp, so each lamp's box holds a shadow */
const PIECES = LAMPS.map((l, k) => ({ key: `piece${k}`, maps, view: viewAt(l.x + 12, l.y - 12), steady: true, rest: 'standing' }));

/** A pool on stub canvases (its boxes filled by the processor): each frame gives what it stamped, how many boxes it filled and how many shares and patches of her shadow it laid. */
function rig() {
  const shown = new Map<string, Img>();
  let stamps: string[] = [];
  const map: Record<string, unknown> = new Proxy({}, {
    get: (_t, k) => (k === 'stamp'
      ? (key: string, _f: unknown, x: number, y: number) => {
        const img = shown.get(key);
        let h = 2166136261;
        if (img) {
          const u32 = new Uint32Array(img.data.buffer);
          for (let i = 0; i < u32.length; i++) if (u32[i] !== 0 && u32[i] !== 0xffffffff) for (const part of [i % img.width, Math.floor(i / img.width), u32[i]!]) h = Math.imul(h ^ part, 16777619) >>> 0;
        }
        stamps.push(`${x},${y}:${h}`);
        return map;
      }
      : () => map),
  });
  const textures = {
    exists: (key: string) => shown.has(key),
    remove: (key: string) => void shown.delete(key),
    createCanvas: (key: string) => ({
      setFilter: () => undefined,
      has: () => true,
      refresh: () => undefined,
      getContext: () => ({
        createImageData: (w: number, h: number): Img => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (img: Img) => shown.set(key, { ...img, data: img.data.slice() }),
        clearRect: () => undefined,
      }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; drawn: string; boxes: unknown[] };
  Object.assign(p, { map, images: [map], blends: { gain: 1, max: 2 } });
  return {
    pool,
    boxes: () => p.boxes.length,
    /** the lamps made ahead, before any is laid, with no time to spend: true when nothing is left to make */
    prepare: (lights: readonly PoolLight[], st: Standing): boolean =>
      pool.prepare(view(200, 16), lights, { base: [0.17, 0.2, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], shadowBlur: 1.8, standing: { data: st, ox: O, oy: O }, casters: [] } as never, 0),
    frame(x: number, y: number, lights: readonly PoolLight[], o: { her?: boolean; st?: Standing; again?: boolean; bare?: boolean } = {}) {
      const { fill, herFill } = pool.counters;
      const laid = shares.laid;
      stamps = [];
      if (o.again) p.drawn = '';
      const her = { key: 'her', maps, view: viewAt(HER[0], HER[1]), her: true, at: [HER[0] + 5, HER[1] + 15] };
      pool.update(view(x, y) as never, lights, { base: [0.17, 0.2, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], shadowBlur: 1.8, standing: { data: o.st ?? LAND, ox: O, oy: O }, casters: o.bare ? [] : o.her ? [...PIECES, her] : PIECES } as never);
      return { fills: pool.counters.fill - fill, shares: shares.laid - laid, patches: pool.counters.herFill - herFill, stamps };
    },
  };
}
/** the game's view, world px: 640 x 360 art px */
const view = (x: number, y: number) => ({ x, y, width: 160, height: 90 });
/** The lights of a view in the order the scene lists them (world.ts placeNightPools): what she holds, the lamps, the windows. */
const listAt = (x: number, y: number, held: readonly PoolLight[] = []): PoolLight[] => [...held, ...lampLights(LAMPS, NIGHT, view(x, y)), ...windowLights(PANES, NIGHT, view(x, y))];
const name = (l: PoolLight): string => `${l.kind}@${l.x},${l.y}`;

/** The view walked a world px at a time from `from` to `to`: each step on which a light came or went, with what it cost. */
function walk(from: number, to: number, bare = false, y = 16) {
  const r = rig();
  const step = Math.sign(to - from);
  let was = new Set(listAt(from, y).map(name));
  r.frame(from, y, listAt(from, y), { bare });
  const crossings: { x: number; stay: number; came: number; went: number; fills: number; shares: number }[] = [];
  let most = was.size;
  for (let x = from + step; x !== to; x += step) {
    const lights = listAt(x, y);
    const now = new Set(lights.map(name));
    const came = [...now].filter((n) => !was.has(n)).length;
    const went = [...was].filter((n) => !now.has(n)).length;
    const { fills, shares: laid } = r.frame(x, y, lights, { bare });
    if (came || went) crossings.push({ x, stay: now.size - came, came, went, fills, shares: laid });
    else expect(fills, `no light came or went at ${x}`).toBe(0);
    most = Math.max(most, now.size);
    was = now;
  }
  return { r, crossings, most };
}

describe('a walk through the town at night', () => {
  it('fills no box for a light that stays when another leaves, and one when one comes', () => {
    const { r, crossings, most } = walk(120, 420, true);
    expect(crossings.filter((c) => c.went === 1 && !c.came).length).toBeGreaterThan(2);
    expect(crossings.filter((c) => c.came === 1 && !c.went).length).toBeGreaterThan(2);
    for (const c of crossings) expect(c.fills, `at ${c.x}: ${c.came} came, ${c.went} left, ${c.stay} stayed`).toBe(c.came);
    // a new light takes the box of one that left: no box is made past the most lights of one view and the one a moment's light takes
    expect(r.boxes()).toBeLessThanOrEqual(most + 1);
  });

  it('fills the box of a light that stays only where the shadows in it changed: a thing casts from its two strongest lights, and one of them came or went', () => {
    const { crossings } = walk(120, 420);
    for (const c of crossings) expect(c.fills, `at ${c.x}: ${c.stay} stayed`).toBeLessThanOrEqual(c.came + c.shares);
    const sum = (of: 'fills' | 'shares'): number => crossings.reduce((n, c) => n + c[of], 0);
    // kept by the place in the list this walk filled 128 boxes, 15 of them in one frame, and laid 63 shares
    expect(Math.max(...crossings.map((c) => c.fills))).toBeLessThanOrEqual(2);
    expect(sum('fills')).toBeLessThanOrEqual(13);
    expect(sum('shares')).toBeLessThanOrEqual(10);
  });

  it('finds the box of a lamp that left and comes back as it was', () => {
    const r = rig();
    const lights = listAt(200, 16);
    r.frame(200, 16, lights);
    expect(r.frame(200, 16, lights.slice(1)).fills).toBe(0);
    expect(r.frame(200, 16, lights).fills).toBe(0);
  });

  it('fills one box when she lights a torch before every lamp of the list, and none when it goes out', () => {
    const r = rig();
    const torch = { kind: 'torch', x: 250, y: 60, held: true } as PoolLight;
    const bare = { bare: true };
    r.frame(200, 16, listAt(200, 16), bare);
    expect(r.frame(200, 16, listAt(200, 16, [torch]), bare).fills).toBe(1);
    // the box is hers wherever she goes
    expect(r.frame(200, 16, listAt(200, 16, [{ ...torch, x: 252 }]), bare).fills).toBe(1);
    expect(r.frame(200, 16, listAt(200, 16), bare).fills).toBe(0);
  });

  it('draws what a pool draws that never saw another view', () => {
    const { r } = walk(120, 300);
    for (const x of [300, 260, 330]) {
      const fresh = rig();
      const lights = listAt(x, 16);
      const settled = (g: ReturnType<typeof rig>): string[] => {
        for (let i = 0; i < 12; i++) g.frame(x, 16, lights, { her: true, again: true });
        return g.frame(x, 16, lights, { her: true, again: true }).stamps;
      };
      const seen = settled(r);
      expect(seen.length).toBeGreaterThan(lights.length);
      expect(seen, `at ${x}`).toEqual(settled(fresh));
    }
  });
});

describe('her shadow by a lamp', () => {
  it('is not laid again when a lamp that does not reach her leaves the list before the one that casts it', () => {
    const r = rig();
    const near = (l: PoolLight): number => Math.hypot(l.x - HER[0] - 5, l.y - HER[1] - 15);
    const lights = [...listAt(200, 16)].sort((a, b) => near(b) - near(a));
    expect(near(lights[0]!)).toBeGreaterThan(80);
    expect(r.frame(200, 16, lights, { her: true }).patches).toBeGreaterThan(0);
    expect(r.frame(200, 16, lights, { her: true, again: true }).patches).toBe(0);
    expect(r.frame(200, 16, lights.slice(1), { her: true })).toMatchObject({ fills: 0, patches: 0 });
  });
});

describe('a land whose pieces came after the lamps were lit', () => {
  const bare = land(false);
  const settle = (r: ReturnType<typeof rig>, lights: readonly PoolLight[], frames: number, st = LAND): number[] => Array.from({ length: frames }, () => r.frame(200, 16, lights, { st, her: true }).fills);

  it('fills the boxes it changed again, one a frame, though no light comes or goes, and then rests', () => {
    const r = rig();
    const lights = listAt(200, 16);
    r.frame(200, 16, lights, { st: bare, her: true });
    const fills = settle(r, lights, 2 * lights.length);
    expect(Math.max(...fills)).toBe(1);
    expect(fills.reduce((a, b) => a + b, 0)).toBeGreaterThan(2);
    expect(fills.slice(lights.length)).toEqual(lights.map(() => 0));
    const fresh = rig();
    settle(fresh, lights, 12);
    const again = (g: ReturnType<typeof rig>) => g.frame(200, 16, lights, { again: true, her: true }).stamps;
    expect(again(r)).toEqual(again(fresh));
    // the same land in a new field asks for nothing
    expect(settle(r, lights, lights.length, land())).toEqual(lights.map(() => 0));
  });

  it('is found by a lamp that was out of view when they came', () => {
    const r = rig();
    const lights = listAt(200, 16);
    r.frame(200, 16, lights, { st: bare, her: true });
    settle(r, lights.slice(1), 12);
    settle(r, lights, 3);
    const fresh = rig();
    settle(fresh, lights, 12);
    const again = (g: ReturnType<typeof rig>) => g.frame(200, 16, lights, { again: true, her: true }).stamps;
    for (let i = 0; i < 8; i++) again(r);
    expect(again(r)).toEqual(again(fresh));
  });

  /** the town's lamps in one view, each over a wall that `bare` does not have */
  const lamps = lampLights(LAMPS, NIGHT, view(200, 16));
  const fresh = (lights: readonly PoolLight[], st = LAND): string[] => rig().frame(200, 16, lights, { st, bare: true }).stamps;

  it('shows in every lamp\'s box, or the cases below would prove nothing', () => {
    const [without, withWalls] = [fresh(lamps, bare), fresh(lamps)];
    for (const k of lamps.keys()) expect(withWalls[k], `lamp ${k}`).not.toBe(without[k]);
  });

  it('is seen at once under a lamp that comes back in the frame they come, wherever it stands in the list', () => {
    expect(lamps.length).toBeGreaterThan(2);
    const last = lamps.length - 1;
    const r = rig();
    r.frame(200, 16, lamps, { st: bare, bare: true });
    r.frame(200, 16, lamps.slice(0, last), { st: bare, bare: true });
    expect(r.frame(200, 16, lamps, { bare: true }).stamps[last]).toBe(fresh(lamps)[last]);
  });

  it('is seen at once under every lamp when all of them were out of view as they came', () => {
    const r = rig();
    r.frame(200, 16, lamps, { st: bare, bare: true });
    r.frame(200, 16, [], { bare: true });
    expect(r.frame(200, 16, lamps, { bare: true }).stamps).toEqual(fresh(lamps));
  });

  it('is under her shadow too when its lamp comes back to a box that held another meanwhile', () => {
    const far = (l: PoolLight): number => Math.hypot(l.x - HER[0] - 5, l.y - HER[1] - 15);
    const byHer = [...LAMPS].sort((a, b) => far(a as never) - far(b as never)).map((l) => lampLights([l], NIGHT, view(l.x - 80, l.y - 45))[0]!);
    const [near, away] = [byHer[0]!, byHer[byHer.length - 1]!];
    const seen = (g: ReturnType<typeof rig>, l: PoolLight, st: Standing) => g.frame(200, 16, [l], { st, her: true });
    const r = rig();
    expect(seen(r, near, bare).patches).toBeGreaterThan(0);
    // no shadow of hers is laid in the far lamp's light, so the patch of the first stays as it was
    expect(seen(r, away, LAND).patches).toBe(0);
    expect(r.boxes()).toBe(1);
    // drawn again until every thing in the lamp's light has had its turn to be lit
    const settled = (g: ReturnType<typeof rig>, st: Standing): string[] => {
      for (let i = 0; i < 12; i++) g.frame(200, 16, [near], { st, her: true, again: true });
      return g.frame(200, 16, [near], { st, her: true, again: true }).stamps;
    };
    const now = settled(rig(), LAND);
    expect(now).not.toEqual(settled(rig(), bare));
    expect(settled(r, LAND)).toEqual(now);
  });

  it('spends the compare of a frame on a light that stayed, not on a box that went to another light', () => {
    const [a, b, c] = lamps as [PoolLight, PoolLight, PoolLight];
    const r = rig();
    r.frame(200, 16, [a, c], { st: bare, bare: true });
    expect(r.frame(200, 16, [b, c], { bare: true }).stamps.slice(0, 2)).toEqual(fresh([b, c]).slice(0, 2));
  });

  it('is compared within the frame share while the lamps are made ahead of dusk: one box a call when no time is left', () => {
    const r = rig();
    const calls = (st: Standing): number => {
      let n = 1;
      while (!r.prepare(lamps, st)) if (++n > 200) throw new Error('never done');
      return n;
    };
    calls(LAND);
    expect(calls(LAND)).toBe(1);
    expect(calls(land())).toBe(lamps.length + 1);
  });
});
