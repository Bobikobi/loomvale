import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { setDeep } from '../src/grass-trial';
import { tooth } from '../src/painted-blades-core';
import {
  ATLAS_PART,
  BEND_MOST,
  CELL,
  CHUNK,
  HALF,
  LEAN,
  LIES,
  COVER,
  EDGE,
  FILL,
  SHORT_H,
  SLOT,
  STANDING,
  TALL_H,
  Trail,
  atlasLayout,
  atlasParts,
  atlasPixels,
  bareMask,
  bladePx,
  chunkThreads,
  footColour,
  framePx,
  grassBefore,
  restName,
  seedAt,
  shapeParts,
  shapes,
  spanOf,
  skirtSeeds,
  meet,
  rowSlack,
  stabLayers,
  threadEdge,
  tints,
  runFor,
  trimKept,
  type GroundReads,
  type Thread,
  type Patch,
  type Seed,
} from '../src/painted-threads-core';

const flat = { mean: [60, 90, 30] as [number, number, number], span: [20, 24, 10] as [number, number, number] };
const ground = (more: Partial<GroundReads> = {}): GroundReads => ({ meadow: () => true, bare: () => false, colour: () => flat, ...more });

/** a patch of one colour with a block of another */
function patch(w: number, h: number, base: number[], block?: { x: number; y: number; n: number; c: number[] }): Patch {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = block && x >= block.x && x < block.x + block.n && y >= block.y && y < block.y + block.n ? block.c : base;
      data.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
    }
  }
  return { x: 0, y: 0, w, h, data };
}

describe('thread seeds', () => {
  it('a chunk is made from its own cells alone, whatever else was made', () => {
    const a = chunkThreads(3, 2, ground());
    chunkThreads(4, 2, ground());
    expect(chunkThreads(3, 2, ground())).toEqual(a);
    expect(a.length).toBeGreaterThan(300);
    for (const t of a) {
      expect(t.x).toBeGreaterThanOrEqual(3 * CHUNK.w);
      expect(t.x).toBeLessThan(4 * CHUNK.w);
      expect(t.y).toBeGreaterThanOrEqual(2 * CHUNK.h);
      expect(t.y).toBeLessThan(3 * CHUNK.h);
    }
  });

  it('is farthest first, so a nearer thread is drawn over a farther one', () => {
    const a = chunkThreads(0, 0, ground());
    for (let i = 1; i < a.length; i++) expect(a[i]!.y).toBeGreaterThanOrEqual(a[i - 1]!.y);
  });

  it('a chunk holds a whole number of cells', () => {
    expect(CHUNK.w % CELL.w).toBe(0);
    expect(CHUNK.h % CELL.h).toBe(0);
  });

  it('grows 4 to 14 px and never off the meadow or over bare ground', () => {
    const half = ground({ meadow: (x) => x < 64, bare: (_x, y) => y < 40 });
    const a = chunkThreads(0, 0, half);
    expect(a.length).toBeGreaterThan(20);
    for (const t of a) {
      expect(t.h).toBeGreaterThanOrEqual(SHORT_H[0]);
      expect(t.h).toBeLessThanOrEqual(TALL_H[1]);
      expect(t.x).toBeLessThan(64);
      // no row of it, foot to tip, stands in the bare strip
      expect(t.y - (t.h - 1)).toBeGreaterThanOrEqual(40);
    }
  });

  it('takes the straight thread where the place asks for none of the soft blade, the same foot and height', () => {
    const list = shapes().list;
    let n = 0;
    for (let cy = 0; cy < 60; cy++) {
      for (let cx = 0; cx < 60; cx++) {
        const soft = seedAt(cx, cy);
        const straight = seedAt(cx, cy, () => 0);
        if (!soft || !straight) continue;
        n++;
        expect([straight.x, straight.y, straight.h]).toEqual([soft.x, soft.y, soft.h]);
        expect(list[soft.shape]!.soft).toBe(true);
        expect(list[straight.shape]!.soft).toBe(false);
        expect(list[straight.shape]!.px.length).toBe(straight.h);
      }
    }
    expect(n).toBeGreaterThan(500);
  });

  it('a seed names a shape of its own height', () => {
    const list = shapes().list;
    for (let cy = 0; cy < 60; cy++) {
      for (let cx = 0; cx < 60; cx++) {
        const s = seedAt(cx, cy);
        if (s) expect(list[s.shape]!.dx.length).toBe(s.h);
      }
    }
  });
});

describe('the ground under a thread', () => {
  it('takes pale stone and bare earth as bare, the meadow greens not, and a lone speck not', () => {
    const green = [62, 92, 34];
    expect([...bareMask(patch(12, 12, green))].some(Boolean)).toBe(false);
    const stone = bareMask(patch(12, 12, green, { x: 4, y: 4, n: 3, c: [170, 165, 150] }));
    expect(stone[5 * 12 + 5]).toBe(1);
    // and the px round it
    expect(stone[3 * 12 + 5]).toBe(1);
    expect(stone[1 * 12 + 5]).toBe(0);
    expect([...bareMask(patch(12, 12, green, { x: 5, y: 5, n: 1, c: [150, 120, 80] }))].some(Boolean)).toBe(false);
  });

  it('keeps a lone petal clear as far as a tip sways to each side, and no farther', () => {
    const daisy = bareMask(patch(12, 12, [62, 92, 34], { x: 5, y: 5, n: 1, c: [220, 220, 210] }));
    expect([2, 3, 4, 5, 6, 7, 8].map((x) => daisy[5 * 12 + x])).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect([daisy[4 * 12 + 5], daisy[6 * 12 + 5]]).toEqual([0, 0]);
  });

  it('keeps a flower head of cream or yellow clear, and lets the grass over one bright glint', () => {
    for (const head of [[243, 231, 148], [234, 194, 72]]) {
      const flower = bareMask(patch(12, 12, [62, 92, 34], { x: 5, y: 5, n: 2, c: head }));
      expect([flower[5 * 12 + 5], flower[5 * 12 + 4], flower[5 * 12 + 8]]).toEqual([1, 1, 1]);
      expect([...bareMask(patch(12, 12, [62, 92, 34], { x: 5, y: 5, n: 1, c: head }))].some(Boolean)).toBe(false);
    }
  });

  it('gives its mean and the difference of its light and dark px', () => {
    const c = footColour(patch(5, 5, [40, 60, 20], { x: 0, y: 0, n: 3, c: [80, 100, 40] }), 2, 2);
    expect(c.mean[0]).toBeCloseTo((9 * 80 + 16 * 40) / 25);
    expect(c.span[1]).toBeCloseTo(40);
  });

  it('a thread is darker at the foot than at the tip, round the ground mean', () => {
    const t = chunkThreads(0, 0, ground())[0]!;
    const [lo, hi] = tints(t, 1);
    const green = (v: number): number => (v >> 8) & 255;
    expect(green(lo)).toBeLessThan(90);
    expect(green(hi)).toBeGreaterThan(90);
  });
});

describe('the atlas', () => {
  const a = atlasLayout(1024);

  it('holds every shape at every lean, in the order the shader counts them', () => {
    const n = shapes().list.length;
    expect(a.frames.length).toBe(n * (2 * LEAN + 1));
    for (let id = 0; id < n; id++) {
      const rest = a.frames.findIndex((f) => f.name === restName(id));
      for (let k = -LEAN; k <= LEAN; k++) expect(a.frames[rest + k]!.name).toBe(`${id}:${k}`);
    }
  });

  it('frames stay on the sheet and apart, and a lean never leaves its frame', () => {
    const taken = new Uint8Array(a.w * a.h);
    for (const f of a.frames) {
      expect(f.x + f.w).toBeLessThanOrEqual(a.w);
      expect(f.y + f.h).toBeLessThanOrEqual(a.h);
      for (let y = f.y; y < f.y + f.h; y++) {
        for (let x = f.x; x < f.x + f.w; x++) {
          expect(taken[y * a.w + x]).toBe(0);
          taken[y * a.w + x] = 1;
        }
      }
      // the foot stands on the frame's middle column
      expect(framePx(f).some((p) => p.r === 0 && p.x === HALF && p.a > 0)).toBe(true);
      for (const p of framePx(f)) expect(p.x >= 0 && p.x < f.w && p.r >= 0 && p.r < f.h).toBe(true);
    }
    expect(a.h).toBeLessThanOrEqual(1024);
  });

  it('is written px by px in one go: each frame its own px and cover, white, and nothing else', () => {
    const a = atlasLayout(1024);
    const d = atlasPixels(a);
    let n = 0;
    for (const f of a.frames) {
      for (const p of framePx(f)) {
        const at = ((f.y + f.h - 1 - p.r) * a.w + f.x + p.x) * 4;
        if (d[at] !== 255 || d[at + 3] !== Math.round(p.a * 255)) throw new Error(`${f.name} ${p.x},${p.r}`);
        n++;
      }
    }
    // no two px share a place, so writing them is the same as drawing them one after another
    let lit = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) lit++;
    expect(lit).toBe(n);
  });
});

describe('the sheet made in parts', () => {
  const OFF_SUM = 'ea550338c4fc13d2565767ee112a2e18b2568c2430730ccebc8c772ff5613002';
  const DEEP_SUM = '057ae4b4396a4936668a60553eed1da3e6be540be4bda4440d6b1f7511c3e8b7';
  afterEach(() => setDeep('off'));
  // read off the sheet as it was made in one piece (926771bf6): the bytes and their order are the picture every blade is drawn from
  it.each([['off', OFF_SUM], ['places', DEEP_SUM]] as const)('is the same bytes as in one piece, the patches %s', (deep, sum) => {
    setDeep(deep);
    const a = atlasLayout(1024);
    const parts = atlasParts(a);
    let n = 1;
    let p = parts.next();
    for (; !p.done; p = parts.next()) n++;
    expect(n).toBe(Math.ceil(a.frames.length / ATLAS_PART));
    expect(createHash('sha256').update(p.value).update(JSON.stringify(a.frames)).update(JSON.stringify(shapes().list)).digest('hex')).toBe(sum);
  });

  it('gives the same list of shapes when another asks for it half way', () => {
    shapes(); // the last list made is kept: with the patches off, the one with them on is made anew
    setDeep('places');
    const parts = shapeParts();
    expect(parts.next().done).toBe(false);
    const whole = shapes();
    let p = parts.next();
    while (!p.done) p = parts.next();
    expect(p.value.list).toEqual(whole.list);
    expect([...p.value.of]).toEqual([...whole.of]);
  });
});

describe('the layers', () => {
  it('gives a piece cut from the painting no row of slack, everything else one world px', () => {
    expect(['painted:wind@0,0', 'painted:wind-low@1,2', 'painted:objects@0,0'].map(rowSlack)).toEqual([0, 0, 0]);
    expect(['painted:walls@0,0', 'painted:lip@0,0', 'painted:woods', 'core/base-kit:props/rock'].map(rowSlack)).toEqual([1, 1, 1, 1]);
  });

  it('marks a thread whose root a nearer sprite covers, so it is lifted over nothing farther', () => {
    const open = { lb: -Infinity, ub: Infinity };
    meet(open, 10, true, () => true);
    meet(open, 30, false, () => false);
    expect(open).toEqual({ lb: 10, ub: 30, buried: false });
    const hidden = { lb: -Infinity, ub: Infinity };
    meet(hidden, 30, false, () => true);
    meet(hidden, 10, true, () => false);
    meet(hidden, 40, false, () => false);
    expect(hidden).toEqual({ lb: 10, ub: 30, buried: true });
  });

  it('keeps a thread rooted on the ferns of a skirted plant under them, though it is in front of the trunk\'s row', () => {
    const onFerns = { lb: -Infinity, ub: Infinity };
    meet(onFerns, 10, true, () => true, true);
    expect(onFerns).toMatchObject({ buried: true });
    const beside = { lb: -Infinity, ub: Infinity };
    meet(beside, 10, true, () => false, true);
    expect(beside).toEqual({ lb: 10, ub: Infinity, buried: false });
    // a stone's lower edge: a thread rooted on it still crosses it
    const onStone = { lb: -Infinity, ub: Infinity };
    meet(onStone, 10, true, () => true);
    expect(onStone).toEqual({ lb: 10, ub: Infinity });
  });

  it('every item lands in one layer strictly inside its window', () => {
    let n = 7;
    const rnd = (): number => (n = (n * 48271) % 2147483647) / 2147483647;
    const items = Array.from({ length: 300 }, () => {
      const lb = Math.floor(rnd() * 500);
      return { lb, ub: rnd() < 0.5 ? Infinity : lb + 1 + Math.floor(rnd() * 60) };
    });
    const layers = stabLayers(items);
    expect(layers.reduce((s, l) => s + l.items.length, 0)).toBe(items.length);
    for (const l of layers) {
      for (const q of l.items) {
        expect(l.depth).toBeGreaterThan(q.lb);
        expect(l.depth).toBeLessThan(q.ub);
      }
    }
  });

  it('one layer is enough for items that can share a depth', () => {
    expect(stabLayers([{ lb: 10, ub: Infinity }, { lb: 30, ub: Infinity }, { lb: 20, ub: 40 }])).toHaveLength(1);
    expect(stabLayers([{ lb: 10, ub: 20 }, { lb: 30, ub: 40 }])).toHaveLength(2);
  });

  it('an item with no side left takes no layer', () => {
    expect(stabLayers([{ lb: 20, ub: 10 }])).toHaveLength(0);
  });

  it('keeps inside a window thinner than its own step', () => {
    const [l] = stabLayers([{ lb: 5, ub: 5.00002 }]);
    expect(l!.depth).toBeGreaterThan(5);
    expect(l!.depth).toBeLessThan(5.00002);
  });
});

describe('the cut at the feet', () => {
  const stand = (h: number): Seed[] => {
    // the drawing of that height: what hides a leg is asked of the blades' own px
    const shape = shapes().list.findIndex((s) => s.dx.length === h && s.dx.every((d) => d === 0));
    return Array.from({ length: 40 }, (_, i) => ({ x: 80 + i, y: 200, h, shape }));
  };
  const hidden = (h: number, capH?: number): number => {
    const e = threadEdge(stand(h), { ax: 100, ay: 200, hw: 8 }, capH)!;
    const c = 100 - e.x0;
    return 200 - e.tips[c]!;
  };

  it('hides about 11 px in tall grass and about 4 in short, ragged by a few', () => {
    expect(hidden(11)).toBeGreaterThanOrEqual(8);
    expect(hidden(11)).toBeLessThanOrEqual(12);
    expect(hidden(5)).toBeGreaterThanOrEqual(1);
    expect(hidden(5)).toBeLessThanOrEqual(6);
  });

  it('keeps the whole height of the tall grass in the fields as they grow', () => {
    const hides: number[] = [];
    for (let k = 0; hides.length < 300 && k < 60_000; k++) {
      const [cx, cy] = [100 + ((k * 37) % 500), 60 + ((k * 53) % 500)];
      const field: Seed[] = [];
      for (let j = -8; j <= 7; j++) for (let i = -9; i <= 9; i++) { const s = seedAt(cx + i, cy + j); if (s) field.push(s); }
      if (field.some((s) => s.h <= SHORT_H[1])) continue;
      const [ax, ay] = [cx * CELL.w, cy * CELL.h + 0.2];
      const e = threadEdge(field, { ax, ay, hw: 9.4 });
      for (const c of [-6, 6]) { const v = e?.tips[ax + c - e.x0]; hides.push(v === undefined || !Number.isFinite(v) ? 0 : ay - v); }
    }
    hides.sort((a, b) => a - b);
    expect(hides.length).toBeGreaterThanOrEqual(300);
    expect(hides[hides.length >> 1]).toBeGreaterThanOrEqual(10);
    expect(hides[Math.floor(hides.length / 10)]).toBeGreaterThanOrEqual(6);
  });

  it('goes no higher than a creature may be hidden', () => {
    expect(hidden(13, 5)).toBeLessThanOrEqual(5 + 1);
  });

  it('cuts nothing where no thread stands by the feet', () => {
    expect(threadEdge(stand(11), { ax: 100, ay: 230, hw: 8 })).toBeUndefined();
    expect(threadEdge([], { ax: 100, ay: 200, hw: 8 })).toBeUndefined();
  });
});

describe('a column no thread stands beside', () => {
  // a blade whose tip stands over its own foot: a soft one's may stand 5 px to a side, and it cuts the columns under its tip
  const upright = shapes().list.findIndex((s) => s.dx.every((d) => d === 0));
  const at = (x: number, y = 200): Seed => ({ x, y, h: 11, shape: upright });
  // the field in front, too far from the feet to cut them itself
  const field = Array.from({ length: 31 }, (_, k) => at(85 + k, 205));
  const tipsAt = (xs: number[], col: number): number => {
    const e = threadEdge([...xs.map((x) => at(x)), ...field], { ax: 100, ay: 200, hw: 10 })!;
    return e.tips[col - e.x0]!;
  };

  it('is cut like its two sides, so a leg does not show through a hole in the field', () => {
    const e = threadEdge([at(90), at(106), ...field], { ax: 100, ay: 200, hw: 10 })!;
    const filled = [...e.tips].map((t) => Number.isFinite(t));
    // one unbroken run from the first cut column to the last
    expect(filled.slice(filled.indexOf(true), filled.lastIndexOf(true) + 1).every(Boolean)).toBe(true);
    expect(filled.filter(Boolean).length).toBeGreaterThan(14);
  });

  it('stays bare where grass stands on one side only, as at a path rim', () => {
    // one blade alone hides no more than the short grass does
    expect(tipsAt([92], 92)).toBeLessThan(197);
    expect(tipsAt([92], 104)).toBe(Infinity);
    expect(tipsAt([80, 115], 100)).toBe(Infinity);
  });
});

describe('the chunk slot', () => {
  it('holds the densest chunk of a meadow that covers more land than the valley has', () => {
    let most = 0;
    for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) most = Math.max(most, chunkThreads(i, j, ground()).length);
    expect(most).toBeLessThanOrEqual(SLOT);
  }, 60_000);
});

describe('what stands in the grass', () => {
  it('is every kind of standing picture the valley draws, and nothing that lies flat or hangs in the air', () => {
    for (const key of ['core/base-kit:props/oak', 'bark3:core/base-kit:props/log_fallen', 'core/base-kit:items/stone_small', 'core/base-kit:buildings/hut', 'painted:objects@0,0', 'painted:wind@1,0', 'painted:wind-low@0,1', 'painted:lip@0,0', 'painted:walls@0,0', 'painted:woods'])
      expect(STANDING.test(key), key).toBe(true);
    for (const key of ['painted:ground@0,0', 'painted:wall-shade@0,0', 'painted:crown-shade', 'painted:cloud-shade', 'painted:fog-wall', 'cast-standing', 'core/base-kit:props/grass_tall', 'core/base-kit:props/fog_bank', 'core/base-kit:creatures/roe_idle_left', 'painted:threads'])
      expect(STANDING.test(key), key).toBe(false);
  });
});

describe('the skirt along a log', () => {
  it('is short threads rooted on its lower edge, about one in three columns', () => {
    const feet: [number, number][] = Array.from({ length: 90 }, (_, i) => [300 + i, 120]);
    const s = skirtSeeds(feet);
    expect(s.length).toBeGreaterThan(15);
    expect(s.length).toBeLessThan(50);
    for (const t of s) {
      expect(t.h).toBeLessThanOrEqual(SHORT_H[1]);
      expect(t.y - 120).toBeGreaterThanOrEqual(0);
      expect(t.y - 120).toBeLessThanOrEqual(1);
    }
  });
});

describe('the spring back', () => {
  it('bends fully where the walker is, less where it was, and not at all after a while', () => {
    const t = new Trail();
    expect(t.step(0, 0, 0)).toEqual([{ x: 0, y: 0, k: 1 }]);
    t.step(10, 0, 0.1);
    const moving = t.step(20, 0, 0.2);
    expect(moving[0]).toEqual({ x: 20, y: 0, k: 1 });
    expect(moving.length).toBeGreaterThan(1);
    for (let i = 2; i < moving.length; i++) expect(moving[i]!.k).toBeLessThan(moving[i - 1]!.k);
    expect(t.step(20, 0, 2)).toEqual([{ x: 20, y: 0, k: 1 }]);
  });
});

describe('what lies under the grass, and how wide a thread is', () => {
  it('a dropped thing, a dig spot and a loose prop lie; grass, fog, walls and figures do not', () => {
    for (const k of ['core/base-kit:items/basket', 'core/base-kit:props/dig_spot', 'bark2:core/base-kit:props/stump', 'painted:objects@0,0']) expect(LIES.test(k), k).toBe(true);
    for (const k of ['core/base-kit:props/grass_tall', 'core/base-kit:props/fog', 'painted:walls@0,0', 'painted:ground@0,0', 'core/base-kit:chars/human_hit_front', 'cast:core/base-kit:props/stump']) expect(LIES.test(k), k).toBe(false);
  });

  it("covers every column of each shape's drawing, and two each side at least", () => {
    shapes().list.forEach(({ px }, n) => {
      const [l, r] = spanOf(n);
      expect(l).toBeLessThanOrEqual(Math.min(...px.map((p) => p.d)) - 2);
      expect(r).toBeGreaterThanOrEqual(Math.max(...px.map((p) => p.d)) + 3);
    });
  });

  it('is wide at the foot and about a px at the tip, and no row of it is empty', () => {
    const covered = (px: { r: number; a: number }[], r: number): number => px.reduce((n, p) => n + (p.r === r ? p.a : 0), 0);
    for (const h of [SHORT_H[0], SHORT_H[1], TALL_H[0], TALL_H[1]]) {
      for (const bend of [-BEND_MOST, 0, BEND_MOST]) {
        const px = bladePx(h, bend);
        for (let r = 0; r < h; r++) expect(covered(px, r)).toBeGreaterThan(0);
        expect(covered(px, 0)).toBeGreaterThanOrEqual(1.5);
        expect(covered(px, h - 1)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('a job run a share at a time', () => {
  function* five(): Generator<void> {
    for (let i = 0; i < 4; i++) yield;
  }

  it('stops when the share is used and ends on its last step', () => {
    let t = 0;
    const job = five();
    const now = (): number => t++;
    expect(runFor(job, 2, now)).toBe(false);
    expect(runFor(job, 2, now)).toBe(false);
    expect(runFor(job, 2, now)).toBe(true);
  });

  it('takes one step even with no time, and runs whole with all of it', () => {
    let t = 0;
    const job = five();
    expect(runFor(job, 0, () => t++)).toBe(false);
    expect(runFor(job, Infinity, () => t++)).toBe(true);
  });
});

describe('the kept chunks', () => {
  it('drops the oldest past the cap and never one still needed', () => {
    const kept = new Map([['a', 1], ['b', 2], ['c', 3], ['d', 4]]);
    trimKept(kept, 4, () => false);
    expect([...kept.keys()]).toEqual(['a', 'b', 'c', 'd']);
    trimKept(kept, 2, (v) => v === 1);
    expect([...kept.keys()]).toEqual(['a', 'd']);
    trimKept(kept, 0, () => true);
    expect([...kept.keys()]).toEqual(['a', 'd']);
  });
});

describe('the cut at the feet, worked out in reused buffers', () => {
  // the first way it was written: a list for every column, sorted for its middle
  const listed = (threads: Seed[], body: { ax: number; ay: number; hw: number }, capH?: number): { x0: number; tips: Float32Array; high: number } | undefined => {
    const reach = Math.ceil(body.hw) + EDGE.reach;
    const x0 = Math.floor(body.ax) - reach;
    const w = 2 * reach + 1;
    const dx = (shape: number): number => shapes().list[shape]!.dx[shapes().list[shape]!.dx.length - 1]!;
    const cols: number[][] = Array.from({ length: w }, () => []);
    const full = capH === undefined ? Math.min(1, Math.max(0, (grassBefore(threads, body) - FILL.none) / (FILL.field - FILL.none))) : 1;
    for (const t of threads) {
      if (Math.abs(t.y - body.ay) > EDGE.band) continue;
      const at = t.x + dx(t.shape) - x0;
      if (at < -EDGE.side || at >= w + EDGE.side) continue;
      const hid = t.h * (t.h <= SHORT_H[1] ? EDGE.short : full);
      if (hid < 1) continue;
      for (let c = Math.max(0, at - EDGE.side); c <= Math.min(w - 1, at + EDGE.side); c++) cols[c]!.push(hid);
    }
    const ceiling = capH === undefined ? -Infinity : body.ay - capH;
    const amp = capH === undefined ? 3 : Math.max(1, Math.min(3, Math.floor(capH / 3)));
    const tips = new Float32Array(w).fill(Infinity);
    let high = Infinity;
    const hides = cols.map((list) => (list.length ? list.sort((a, b) => a - b)[list.length >> 1]! : undefined));
    for (let c = 1, last = hides[0] === undefined ? -1 : 0; c < w; c++) {
      const right = hides[c];
      if (right === undefined) continue;
      const wide = c - last - 1;
      if (last >= 0 && wide > 0 && wide <= EDGE.gap) {
        const left = hides[last]!;
        for (let k = 1; k <= wide; k++) hides[last + k] = left + ((right - left) * k) / (wide + 1);
      }
      last = c;
    }
    // tall threads by a walker's feet: no higher than the blades fill the place, and no two columns far apart
    const low = SHORT_H[1] * EDGE.short;
    const tall = capH === undefined && full > 0 && threads.some((t) => {
      const at = t.x + dx(t.shape) - x0;
      return t.h > SHORT_H[1] && t.h * full >= 1 && Math.abs(t.y - body.ay) <= EDGE.band && at >= -EDGE.side && at < w + EDGE.side;
    });
    if (tall) {
      const px = new Set(threads.flatMap((t) => shapes().list[t.shape]!.px.map(({ d, r }) => `${t.x + d - x0},${Math.floor(body.ay) - t.y + r}`)));
      for (let c = 0; c < w; c++) {
        if (hides[c] === undefined || hides[c]! <= low) continue;
        let top = 0;
        for (let y = 0, sum = 0; y < COVER.rows; y++) {
          for (let k = c - COVER.side; k <= c + COVER.side; k++) if (px.has(`${k},${y}`)) sum++;
          if (sum >= COVER.share * (2 * COVER.side + 1) * (y + 1)) top = y + 1;
        }
        hides[c] = Math.max(low, Math.min(hides[c]!, top));
      }
    }
    for (let c = 0; c < w; c++) {
      const hidden = hides[c];
      if (hidden === undefined) continue;
      tips[c] = Math.max(body.ay - hidden, ceiling) + tooth(x0 + c, amp) - 1;
    }
    if (tall) for (const [from, to, by] of [[1, w, -1], [w - 2, -1, 1]] as const) for (let c = from; c !== to; c -= by) {
      if (tips[c]! < body.ay - low) tips[c] = Math.max(tips[c]!, Math.min(body.ay - low, Math.min(tips[c + by]!, body.ay) - COVER.step));
    }
    for (const t of tips) high = Math.min(high, t);
    return Number.isFinite(high) ? { x0, tips, high } : undefined;
  };

  it('gives the same line as a list per column, over many fields, bodies and caps', () => {
    let seed = 12345;
    const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
    const all = [...shapes().of.values()];
    for (let round = 0; round < 300; round++) {
      const count = Math.floor(rnd() * (round % 5 === 0 ? 400 : 60));
      const threads: Seed[] = Array.from({ length: count }, () => ({ x: 60 + Math.floor(rnd() * 80), y: 197 + Math.floor(rnd() * 7), h: 3 + Math.floor(rnd() * 12), shape: all[Math.floor(rnd() * all.length)]! }));
      const body = { ax: 90 + rnd() * 20, ay: 200 + Math.floor(rnd() * 3), hw: 2 + rnd() * 12 };
      const cap = rnd() < 0.5 ? undefined : 2 + Math.floor(rnd() * 12);
      const want = listed(threads, body, cap);
      const got = threadEdge(threads, body, cap);
      expect(got === undefined).toBe(want === undefined);
      if (want && got) {
        expect(got.x0).toBe(want.x0);
        expect(got.high).toBe(want.high);
        expect([...got.tips]).toEqual([...want.tips]);
      }
    }
  });
});

describe('a thread keeps its tint for the light it was worked out in', () => {
  const thread = (): Thread => ({ x: 5, y: 6, h: 9, shape: [...shapes().of.values()][3]!, mean: [90, 120, 60], span: [20, 30, 10] });

  it('gives the same pair as a thread that never had one, at every light, in any order', () => {
    const kept = thread();
    for (const f of [1, 0.8, 1, 0.5, 0.8, 1, 0.5]) {
      const fresh = thread();
      expect(tints(kept, f)).toEqual(tints(fresh, f));
    }
  });
});
