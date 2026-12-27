import { describe, expect, it, vi } from 'vitest';
import { PaintedThreads } from '../src/painted-threads';
import { CHUNK, FILL, SHORT_H, grassBefore, shapes, threadEdge, type Thread } from '../src/painted-threads-core';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

/** the land's corner and the art px of a world px, as the valley has them */
const ART = 4;
const CORNER = 16;
/** where the figure stands on tile 20,8 of the valley: its feet's middle, their row, half their width, in the land's art px */
const FEET = { ax: 1248, ay: 525.2, hw: 9.4 };
/** the leg on the right of the picture, the one that ended at the knee */
const LEG = [1250, 1257] as const;
/** the three threads that cut it there, as the game grew them: root and height */
const TALL = [[1253, 527, 14], [1256, 527, 11], [1254, 528, 13]] as const;

const shapeOf = (h: number): number => shapes().list.findIndex((s) => s.dx.length === h && s.dx[h - 1] === 0);
const thread = (x: number, y: number, h: number): Thread => ({ x, y, h, shape: shapeOf(h), mean: [90, 120, 40], span: [10, 10, 10] }) as unknown as Thread;

/** the field in front of the feet, too far south to cut them itself: with it the tall threads by the feet hide their whole height */
const FIELD = Array.from({ length: 13 }, (_, k) => [1236 + 2 * k, 532, 14] as const);

/** a standing piece's record as the sweep makes it: a full box, sorted at its ground row */
const wall = (id: string, x: number, y: number, w: number, h: number, ground: number) => ({
  id, x, y, w, h, depth: CORNER + (ground + 1) / ART, slack: 0,
  hits: (x0: number, y0: number, x1: number, y1: number) => x1 > x && x0 < x + w && y1 > y && y0 < y + h,
});

function meadow(own: Thread[], field: readonly (readonly [number, number, number])[] = FIELD) {
  const threads = [...own, ...field.map(([x, y, h]) => thread(x, y, h))];
  const i = Math.floor(FEET.ax / CHUNK.w);
  const j = Math.floor(FEET.ay / CHUNK.h);
  const chunk = { key: `${i},${j}`, i, j, threads: threads.sort((a, b) => a.y - b.y), tints: threads.map(() => [0, 0]), lit: 0, near: '', hits: new Map(), wins: [] as [number, number, number][], before: new Map(), front: [], low: '', under: new Map(), gone: new Set() };
  const grass = Object.assign(Object.create(PaintedThreads.prototype) as object, { slots: [chunk], edges: new Map(), covers: new Map(), statics: [] as unknown[], lies: [], art: ART, x: CORNER, y: CORNER, cost: { frame: 0 } }) as unknown as {
    statics: unknown[]; place(c: unknown): boolean; edge(b: typeof FEET, capH?: number): { x0: number; tips: Float32Array } | undefined;
  };
  return {
    chunk, grass,
    stand: (...pieces: unknown[]) => { grass.statics = pieces; grass.place(chunk); },
    /** the highest row the leg is cut at: everything of it from there down is hidden */
    legCut: () => { const e = grass.edge(FEET); return e ? Math.min(...[...e.tips].filter((v, c) => Number.isFinite(v) && e.x0 + c >= LEG[0] && e.x0 + c <= LEG[1])) : Infinity; },
  };
}

/** tile 14,10 in the open at the edge of a field of tall grass, every thread about the feet as the game grew it: root, height, shape */
const OPEN = { ax: 864, ay: 653.2, hw: 9.4 };
const GREW: readonly (readonly [number, number, number, number])[] = [
  [842, 651, 8, 29], [868, 651, 11, 71], [873, 651, 9, 37], [883, 651, 14, 121], [849, 652, 12, 85], [876, 652, 10, 60], [884, 653, 9, 41], [881, 654, 11, 65], [853, 655, 10, 53], [878, 655, 9, 45], [887, 655, 11, 64], [882, 657, 12, 79], [848, 658, 10, 55], [841, 659, 12, 84], [843, 660, 12, 80], [886, 660, 13, 99], [888, 660, 10, 57], [850, 661, 10, 58], [878, 661, 9, 40], [848, 665, 11, 70], [854, 666, 9, 44], [847, 667, 11, 69], [882, 667, 12, 79], [885, 667, 13, 95],
];

describe('tall grass that hides a leg', () => {
  const grew = GREW.map(([x, y, h, shape]) => ({ ...thread(x, y, h), shape }));
  const cutAt = (threads: Thread[], x: number): number => { const e = threadEdge(threads, OPEN); const v = e?.tips[x - e.x0]; return v === undefined || !Number.isFinite(v) ? 0 : OPEN.ay - v; };

  it('hides no shin where two lone threads stand by the foot and bare ground lies behind the cut (tile 14,10)', () => {
    for (let x = 854; x <= 874; x++) expect(cutAt(grew, x), `column ${x}`).toBeLessThanOrEqual(3);
  });

  it('hides it by the whole height of the grass where a field stands before it, from the same threads and more', () => {
    const field = [...grew, ...[855, 858, 861, 864, 867, 870, 873].map((x, k) => thread(x, 653 + (k % 3), 11))];
    for (const x of [857, 858, 870, 871]) expect(cutAt(field, x), `column ${x}`).toBeGreaterThanOrEqual(7);
  });

  it('does not count a thread rooted behind the feet as grass before them', () => {
    const row = (y: number) => [855, 858, 861, 864, 867, 870, 873].map((x) => thread(x, y, 11));
    expect(grassBefore(row(653), OPEN)).toBeGreaterThan(FILL.none);
    expect(grassBefore(row(649), OPEN)).toBe(0);
  });

  it('does not jump as a step brings one thread more', () => {
    const e = (dx: number, dy: number): number => grassBefore(grew, { ax: OPEN.ax + dx, ay: OPEN.ay + dy, hw: OPEN.hw });
    // a step of one px moves the share by less than a quarter of the way from nothing to a field
    for (let d = -12; d < 12; d++) {
      expect(Math.abs(e(d + 1, 0) - e(d, 0)), `aside ${d}`).toBeLessThan((FILL.field - FILL.none) / 4);
      expect(Math.abs(e(0, d + 1) - e(0, d)), `down ${d}`).toBeLessThan((FILL.field - FILL.none) / 4);
    }
  });
});

describe('the grass that cuts a body at its feet', () => {
  it('cuts a leg before a wall no higher than the ground of the stone (tile 20,8)', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand(wall('177', 1198, 477, 81, 53, 518));
    expect(m.chunk.wins).toHaveLength(3 + FIELD.length); // still drawn in front of the wall, and so over the foot
    expect(m.legCut()).toBeGreaterThanOrEqual(519);
    expect(m.legCut()).toBeLessThan(FEET.ay);
    // tall threads alone before a wall: the ankle, as in short grass, and not the shin
    const lone = m.grass.edge(FEET)!;
    const short = threadEdge(TALL.map(([x, y]) => thread(x, y, SHORT_H[1])), FEET)!;
    for (let x = LEG[0]; x <= LEG[1]; x++) expect(lone.tips[x - lone.x0], `column ${x}`).toBeCloseTo(short.tips[x - short.x0]!, 3);
  });

  it('cuts the leg in the open meadow as before', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand();
    expect(m.legCut()).toBeLessThan(519);
    expect(m.grass.edge(FEET)).toEqual(threadEdge(m.chunk.threads, FEET));
  });

  it('cuts a leg before a narrow post no higher than its ground, with grass on both its sides', () => {
    const m = meadow([1238, 1240, 1242, 1244, 1246, 1253, 1259, 1261].map((x) => thread(x, 527, 12)), []);
    m.stand(wall('post', 1251, 480, 6, 40, 520));
    expect(m.chunk.wins).toHaveLength(1);
    const e = m.grass.edge(FEET)!;
    const cut = [...e.tips].flatMap((v, c) => (Number.isFinite(v) ? [e.x0 + c] : []));
    const at = (x: number): number => e.tips[x - e.x0]!;
    expect(cut.filter((x) => x >= 1251 && x < 1257 && at(x) < 521)).toEqual([]);
    expect(at(1244)).toBeLessThan(521); // the tuft beside it cuts as in the open
  });

  it('holds the cut in the bridged hole between two threads before a wall too', () => {
    const m = meadow([1246, 1258].map((x) => thread(x, 527, 13)));
    m.stand(wall('177', 1198, 477, 81, 53, 518));
    const e = m.grass.edge(FEET)!;
    for (let x = 1243; x <= 1261; x++) expect(e.tips[x - e.x0], `column ${x}`).toBeGreaterThanOrEqual(519);
    expect(e.tips[1252 - e.x0]).toBeLessThan(FEET.ay);
  });

  it('cuts as in the open beside a piece whose ground is at the feet or below them', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand();
    const open = m.grass.edge(FEET);
    m.stand(wall('post', 1250, 500, 6, 26, 526));
    expect(m.chunk.before.size).toBeGreaterThan(0);
    expect(m.grass.edge(FEET)).toEqual(open);
  });

  it('cuts a creature before a wall as in the open: no thread is drawn over its feet', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand();
    const open = m.grass.edge(FEET, 8);
    m.stand(wall('177', 1198, 477, 81, 53, 518));
    expect(m.grass.edge(FEET, 8)).toEqual(open);
  });

  it('keeps the cut steady while the strips of a wall come and go with who stands behind it', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand();
    const open = m.grass.edge(FEET);
    m.stand(wall('painted:walls@1,0:1198,477', 1198, 477, 81, 53, 518));
    expect(m.chunk.wins).toHaveLength(3 + FIELD.length);
    expect(m.grass.edge(FEET)).toBe(open); // not even worked out again
    m.stand(wall('painted:walls@1,0:1198,477', 1198, 477, 81, 53, 518), wall('177', 1198, 477, 81, 53, 518));
    expect(m.legCut()).toBeGreaterThanOrEqual(519);
    expect(m.legCut()).toBeLessThan(FEET.ay);
  });

  it('finds the edge again when a piece comes or goes, and keeps it when nothing in front changed', () => {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    m.stand();
    const open = m.grass.edge(FEET);
    m.stand(wall('far', 1198, 540, 20, 5, 545));
    expect(m.grass.edge(FEET)).toBe(open);
    m.stand(wall('177', 1198, 477, 81, 53, 518));
    expect(m.legCut()).toBeGreaterThanOrEqual(519);
    expect(m.legCut()).toBeLessThan(FEET.ay);
    m.stand();
    expect(m.grass.edge(FEET)).toEqual(open);
  });
});

describe('a new light on the grass', () => {
  /** One chunk in one slot, lit by a host whose shadows and wetness the test moves; `write` counts the members written. */
  function lit() {
    const m = meadow(TALL.map(([x, y, h]) => thread(x, y, h)));
    const host = { shadows: 0, wetness: 0, dark: 0 };
    let written = 0;
    const grass = Object.assign(m.grass as object, {
      host: { shade: () => 0, wet: () => host.dark, shadeVersion: () => host.shadows, wetVersion: () => host.wetness },
      ground: {}, made: new Map(), stale: [], skirt: [], passes: 0, cutV: 5, shadeSeen: 0, wetSeen: 0, shadeAt: -1e9, settle: 0, write: () => void written++,
    }) as unknown as { shade(time: number): void; fill(slot: number, chunk: unknown): void; passes: number; cutV: number; edges: Map<string, unknown>; covers: Map<string, unknown> };
    grass.shade(0);
    return { ...m, grass, host, written: () => written };
  }

  it('leaves the feet\'s cuts and the covers as they were, for no thread moved; a chunk laid in the slot finds them again', () => {
    const { grass, host, chunk, written } = lit();
    grass.edges.set('a body', 1);
    grass.covers.set('a thing', undefined);
    const before = chunk.tints;
    [host.dark, host.wetness] = [0.2, 1];
    grass.shade(2000);
    expect(chunk.tints).not.toBe(before);
    expect(written()).toBeGreaterThan(0);
    expect([grass.cutV, grass.edges.size, grass.covers.size]).toEqual([5, 1, 1]);
    grass.fill(0, chunk);
    expect([grass.cutV, grass.edges.size, grass.covers.size]).toEqual([6, 0, 0]);
  });

  it('takes one pass for the wetness and two for the shadows, and the wetness does not lose the shadows\' second', () => {
    const { grass, host } = lit();
    const run = (from: number, to: number): number => {
      const { passes } = grass;
      for (let t = from; t < to; t += 100) grass.shade(t);
      return grass.passes - passes;
    };
    host.wetness = 1;
    expect(run(2000, 12_000)).toBe(1);
    host.shadows = 1;
    expect(run(12_000, 22_000)).toBe(2);
    host.shadows = 2;
    expect(run(22_000, 23_500)).toBe(1);
    host.wetness = 2;
    expect(run(23_500, 33_000)).toBe(2);
  });
});
