import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coverAt } from '../../kernel/src/danger';
import {
  CELL,
  CHUNK,
  COVER_H,
  HALF,
  LEAN,
  SHORT_H,
  SLOT,
  STANDING,
  TALL_H,
  Trail,
  atlasLayout,
  bareMask,
  chunkThreads,
  coverOf,
  footColour,
  restName,
  seedAt,
  shapes,
  skirtSeeds,
  stabLayers,
  threadEdge,
  tints,
  type GroundReads,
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
    expect([...bareMask(patch(12, 12, green, { x: 5, y: 5, n: 1, c: [220, 220, 210] }))].some(Boolean)).toBe(false);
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
      expect(f.cols[0]).toBe(HALF);
      for (const c of f.cols) expect(c >= 0 && c < f.w).toBe(true);
    }
    expect(a.h).toBeLessThanOrEqual(1024);
  });
});

describe('the layers', () => {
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
    const shape = shapes().of.values().next().value!;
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

  it('goes no higher than a creature may be hidden', () => {
    expect(hidden(13, 5)).toBeLessThanOrEqual(5 + 1);
  });

  it('cuts nothing where no thread stands by the feet', () => {
    expect(threadEdge(stand(11), { ax: 100, ay: 230, hw: 8 })).toBeUndefined();
    expect(threadEdge([], { ax: 100, ay: 200, hw: 8 })).toBeUndefined();
  });
});

describe('a column no thread stands beside', () => {
  const at = (x: number): Seed => ({ x, y: 200, h: 11, shape: seedAt(0, 0)!.shape });
  const tipsAt = (xs: number[], col: number): number => {
    const e = threadEdge(xs.map(at), { ax: 100, ay: 200, hw: 10 })!;
    return e.tips[col - e.x0]!;
  };

  it('is cut like its two sides, so a leg does not show through a hole in the field', () => {
    const e = threadEdge([at(90), at(106)], { ax: 100, ay: 200, hw: 10 })!;
    const filled = [...e.tips].map((t) => Number.isFinite(t));
    // one unbroken run from the first cut column to the last
    expect(filled.slice(filled.indexOf(true), filled.lastIndexOf(true) + 1).every(Boolean)).toBe(true);
    expect(filled.filter(Boolean).length).toBeGreaterThan(14);
  });

  it('stays bare where grass stands on one side only, as at a path rim', () => {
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

describe('the tall grass on a cover tile', () => {
  // the valley's six tufts of tall grass; the land's corner is (0, 16) world px, 4 art px to one, 16 world px to a tile
  const TILES = [[10, 26], [10, 27], [11, 26], [11, 27], [9, 27], [14, 26]] as const;
  const cover = coverOf(TILES.map(([x, y]) => ({ x, y })), { x: 0, y: 16 }, 4, 16)!;
  const chunks = [3, 4, 5, 6, 7].flatMap((i) => [15, 16, 17, 18].map((j) => chunkThreads(i, j, ground({ cover }))));
  const all = chunks.flat();

  it('the map still has them as cover, and the kernel still hides a body on each', () => {
    const map = JSON.parse(readFileSync(join(import.meta.dirname, '../../content/core/map.json'), 'utf8')) as { map?: unknown; props: { sprite: string; x: number; y: number; cover?: boolean; solid: boolean }[] };
    const props = (map.map ?? map) as typeof map;
    const tufts = props.props.filter((p) => p.cover === true && p.sprite.endsWith('props/grass_tall') && !p.solid);
    expect(tufts.map((p) => [p.x, p.y])).toEqual(TILES.map((t) => [...t]));
    for (const at of TILES) expect(coverAt({ map: props } as unknown as Parameters<typeof coverAt>[0], [at[0], at[1]])).toBe(true);
  });

  it('it grows on a cover tile whatever is painted there, but not on a grey stone', () => {
    const soil = chunkThreads(5, 17, ground({ cover, meadow: () => false, bare: () => true }));
    expect(soil.length).toBeGreaterThan(300);
    expect(soil.every((t) => cover(t.x, t.y))).toBe(true);
    const grey = { mean: [130, 130, 130] as [number, number, number], span: flat.span };
    expect(chunkThreads(5, 17, ground({ cover, colour: () => grey })).filter((t) => cover(t.x, t.y))).toHaveLength(0);
  });

  it('keeps to its tiles but for a ragged edge, and is grass-green on ground that is not', () => {
    for (const t of all.filter((q) => cover(q.x, q.y))) {
      const [tx, ty] = [Math.floor((t.x + 0.5) / 64), Math.floor((16 + (t.y + 0.5) / 4) / 16)];
      expect(TILES.some(([x, y]) => Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1)).toBe(true);
    }
    const sand = { mean: [190, 165, 95] as [number, number, number], span: flat.span };
    const t = chunkThreads(5, 17, ground({ cover, colour: () => sand })).find((q) => cover(q.x, q.y))!;
    expect(t.mean[1]).toBeGreaterThan(t.mean[0]);
  });

  it('a thread rooted on the tile is tall and one beside it is not', () => {
    const on = all.filter((t) => cover(t.x, t.y));
    const off = all.filter((t) => !cover(t.x, t.y));
    expect(on.length).toBeGreaterThan(6 * 200);
    for (const t of on) {
      expect(t.h).toBeGreaterThanOrEqual(COVER_H[0]);
      expect(t.h).toBeLessThanOrEqual(COVER_H[1]);
      const dx = shapes().list[t.shape]!.dx;
      expect(dx).toHaveLength(t.h);
      expect(Math.abs(dx[dx.length - 1]!) + LEAN).toBeLessThanOrEqual(HALF);
    }
    for (const t of off) expect(t.h).toBeLessThanOrEqual(TALL_H[1]);
  });

  it('a chunk full of it still fits its slot', () => {
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(SLOT);
    const whole = coverOf(Array.from({ length: 64 }, (_, k) => ({ x: k % 8, y: (k / 8) | 0 })), { x: 0, y: 0 }, 4, 16)!;
    for (const [i, j] of [[0, 0], [1, 1], [2, 3]] as const) expect(chunkThreads(i, j, ground({ cover: whole })).length).toBeLessThanOrEqual(SLOT);
  });
});
