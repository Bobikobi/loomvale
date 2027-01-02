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
  const grass = Object.assign(new PaintedThreads(ART, {} as never), { slots: [chunk], x: CORNER, y: CORNER }) as unknown as {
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

describe('the tool in her hand', () => {
  /** her depth and the tool's just behind it (clips.ts toolPlacement), a tree behind her, a bush well before her */
  const HER = 306.315;
  const TOOL = HER - 0.001;
  const TREE = 300;
  const BUSH = 322;
  /** the axe low beside her at the foot of a swing, its box in art px: the blade lies below her soles */
  const AXE = { x0: 1250, y0: 505, x1: 1270, y1: 538 };
  const at = (x: number, y: number, lb: number, ub = Infinity) => ({ t: thread(x, y, 12), lb, ub, tint: [0, 0] });
  const sheet = (size: number, depth: number) => {
    const layer = { depth, setDepth: (d: number) => { layer.depth = d; }, setVisible: () => undefined };
    return { size, filled: 0, reach: [0, 0, 0, 0], movers: new Float32Array(32), marks: new Float32Array(16), layer };
  };
  type Sheet = ReturnType<typeof sheet>;
  const made = () => {
    const front = [at(1240, 530, TREE), at(1262, 528, TREE), at(1262, 575, BUSH), at(1500, 530, TREE)];
    let written = 0;
    /** the layer over her feet, as overFeet leaves it */
    const feet = sheet(0, HER + 0.001);
    const grass = Object.assign(new PaintedThreads(ART, {} as never), {
      slots: [{ front }], skirt: [], pieces: [], dirty: true, used: 0, heldFor: 0, sheet, write: () => { written++; }, discard: () => undefined, front: feet, world: {}, x: CORNER, y: CORNER,
    }) as unknown as { layers(f: unknown): void; cuts(f: unknown): void };
    const step = (held: boolean, n = 1, ax = FEET.ax, depth = HER): void => {
      const f = { time: 0, figure: { ...FEET, ax, h: 40, depth }, movers: [], ...(held ? { tool: AXE } : {}) };
      for (let k = 0; k < n; k++) { grass.layers(f); grass.cuts(f); }
    };
    const depthOf = (p: unknown): number => (p as { sheet: Sheet }).sheet.layer.depth;
    /** whether the layers were made since the last asking */
    const makes = (): boolean => { const n = written; written = 0; return n > 0; };
    return { front, feet, step, depthOf, makes };
  };
  /** whether a layer leaves a thread out: VERT_CUT's rule for its movers, in the land's art px (a scale of one art px) */
  const cut = (s: Sheet, x: number, y: number, h: number): boolean => {
    for (let k = 0; k < s.movers.length; k += 4) {
      const [mx, my, hw, mh] = [(s.movers[k]! - CORNER) * ART, (s.movers[k + 1]! - CORNER) * ART, s.movers[k + 2]! * ART, s.movers[k + 3]! * ART];
      if (hw > 0 && y <= my + 0.5 && y > my - mh && Math.abs(x - mx) < hw + 3 && y - h < my) return true;
    }
    return false;
  };

  it('leaves no member to a thread that comes into no layer, so a new light on it is written over no other', () => {
    const m = made();
    m.step(false);
    const shut = m.front[2]! as unknown as { lb: number; ub: number; sheet?: unknown; at?: number };
    expect(shut.sheet).toBeDefined();
    shut.ub = shut.lb;
    m.step(true, 6);
    expect(shut.sheet).toBeUndefined();
  });

  it('has no layer over it whose threads only stand before a thing behind her, and every other thread stays inside its own window', () => {
    const m = made();
    m.step(false);
    // the fault: a thread that stands before the tree shares the bush's layer, over the tool
    expect(m.depthOf(m.front[0])).toBeGreaterThan(TOOL);
    m.step(true, 6);
    for (const k of [0, 1]) {
      expect(m.depthOf(m.front[k]), `thread ${k}`).toBeLessThan(TOOL);
      expect(m.depthOf(m.front[k]), `thread ${k}`).toBeGreaterThan(TREE);
    }
    expect(m.depthOf(m.front[2])).toBeGreaterThan(BUSH);
    // far from her: its window is its own, and any layer in it is right (it may share the lower one, before the tree)
    expect(m.depthOf(m.front[3])).toBeGreaterThan(TREE);
    for (const p of m.front) expect(p.ub).toBe(Infinity);
    m.step(false, 6);
    expect(m.depthOf(m.front[0])).toBeGreaterThan(TOOL);
    expect(m.front[0]!.ub).toBe(Infinity);
  });

  it('has none of the grass over her feet on its blade, and her feet keep all of theirs', () => {
    const m = made();
    const blade = [[1262, 527], [1265, 533], [1269, 538], [1264, 545]] as const;
    const feet = [[1239, 527], [1244, 530], [1250, 527], [1254, 533], [1257, 536]] as const;
    m.step(false);
    for (const [x, y] of [...blade, ...feet]) expect(cut(m.feet, x, y, 12), `${x},${y} with empty hands`).toBe(false);
    m.step(true);
    for (const [x, y] of blade) expect(cut(m.feet, x, y, 12), `${x},${y} by the blade`).toBe(true);
    for (const [x, y] of feet) expect(cut(m.feet, x, y, 12), `${x},${y} by her feet`).toBe(false);
    m.step(false);
    for (const [x, y] of blade) expect(cut(m.feet, x, y, 12), `${x},${y} after the work`).toBe(false);
  });

  it('makes the layers again once as the work starts and once as it ends, not for a swing nor for work broken off at once', () => {
    const m = made();
    m.step(false);
    m.makes();
    m.step(true, 2);
    m.step(false, 6);
    expect(m.makes()).toBe(false);
    m.step(true, 4);
    expect(m.makes()).toBe(true);
    for (let k = 0; k < 40; k++) m.step(true, 1, FEET.ax + (k % 5));
    expect(m.makes()).toBe(false);
    m.step(false, 4);
    expect(m.makes()).toBe(true);
    m.step(false, 20);
    expect(m.makes()).toBe(false);
  });

  it('waits until her depth stands still when she steps to the work', () => {
    const m = made();
    m.step(false);
    m.makes();
    for (let k = 0; k < 30; k++) m.step(true, 1, FEET.ax, HER - 3 + k / 10);
    expect(m.makes()).toBe(false);
    m.step(true, 5);
    expect(m.makes()).toBe(true);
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

describe('the grass behind a walker, by the clock the game steps it with', () => {
  /** the bends sent to the shader, strongest first: [art px across, how much] */
  const walk = (stop: number, until: number): { at: number; bends: [number, number][] }[] => {
    const grass = Object.assign(new PaintedThreads(ART, { wind: () => undefined } as never), { x: CORNER, y: CORNER }) as unknown as { uniforms(f: unknown, now: number): void; bend: Float32Array };
    const out: { at: number; bends: [number, number][] }[] = [];
    // the engine's clock counts ms, 60 pictures a second; she goes 3 art px a picture and stops
    for (let k = 0; (k * 1000) / 60 <= until; k++) {
      const now = 5000 + (k * 1000) / 60;
      grass.uniforms({ time: now, figure: { ax: 100 + 3 * Math.min(k, stop), ay: 50, hw: 9, h: 50, depth: 0 }, bodies: [], movers: [], logs: [], flowers: [] }, now);
      const bends: [number, number][] = [];
      for (let n = 0; n < grass.bend.length; n += 4) if (grass.bend[n + 2]! > 0) bends.push([(grass.bend[n]! - CORNER) * ART, grass.bend[n + 2]!]);
      out.push({ at: k, bends });
    }
    return out;
  };

  it('stays bent a moment where she was, comes up softly and is up again by itself', () => {
    const seen = walk(60, 2500);
    const last = 100 + 3 * 60;
    // a tenth of a second after she stopped the grass a stride back is still down
    const soon = seen[66]!.bends.filter(([x]) => x < last - 20);
    expect(Math.max(0, ...soon.map(([, k]) => k))).toBeGreaterThan(0.2);
    // and never more bends than the shader reads
    expect(Math.max(...seen.map((s) => s.bends.length))).toBeLessThan(12);
    // no place comes up by more than a tenth of its bend from one picture to the next, the last of it included
    for (let k = 61; k < seen.length; k++) {
      for (const [x, was] of seen[k - 1]!.bends) {
        const now = seen[k]!.bends.find(([at]) => at === x)?.[1] ?? 0;
        expect(was - now, `picture ${k}, ${x}`).toBeLessThan(0.1);
      }
    }
    // half a second after the stop only the grass at her feet is bent
    expect(seen[60 + 30]!.bends).toEqual([[last, 1]]);
  });

  it('in the real meadow each foot treads by itself, a lifted one not at all, and their trails share the room', () => {
    const [w, h] = [20, 24];
    /** two feet, the left one `up` rows higher */
    const cell = (up: number): { w: number; h: number; d: Uint8Array } => {
      const d = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x >= 3 && x < 7 && y < h - up) || (x >= 12 && x < 16)) d[y * w + x] = 1;
      return { w, h, d };
    };
    let shown = cell(0);
    const player = { x: 50, y: 50, frame: {}, flipX: false, originX: 0.5, displayWidth: w / ART, scaleX: 1 / ART, scaleY: 1 / ART };
    const host = { wind: () => undefined, realRoot: () => 0, maskSoon: () => shown };
    const grass = Object.assign(new PaintedThreads(ART, host as never), { x: 0, y: 0, world: { player } }) as unknown as { uniforms(f: unknown, now: number): void; bend: Float32Array };
    const ask = (now: number, bodies: object[] = []): number[][] => {
      grass.uniforms({ time: now, figure: { ax: player.x * ART, ay: player.y * ART, hw: 9, h: 50, depth: 0 }, bodies, movers: [], logs: [], flowers: [] }, now);
      const out: number[][] = [];
      for (let n = 0; n < grass.bend.length; n += 4) if (grass.bend[n + 2]! > 0) out.push([(grass.bend[n]! - player.x) * ART, (grass.bend[n + 1]! - player.y) * ART, grass.bend[n + 2]!, grass.bend[n + 3]!]);
      return out;
    };
    expect(ask(5000)).toEqual([[-5, 0, 1, 1], [4, 0, 1, 1]]);
    // the left foot goes up: when it has eased there the grass under it is let go
    shown = cell(10);
    let last: number[][] = [];
    for (let now = 5016; now < 7000; now += 16) last = ask(now);
    expect(last.filter(([, , k]) => k! > 0.01)).toEqual([[4, 0, 1, 1]]);
    // she walks with both down among three creatures: neither foot's trail is left out for the other's
    shown = cell(0);
    const bodies = [1, 2, 3].map((k) => ({ ax: 900 + k, ay: 0, hw: 9, h: 20, depth: 0 }));
    for (let now = 7000; now < 9000; now += 16) {
      player.x += 0.75;
      last = ask(now, bodies);
    }
    const trail = last.filter(([, , k, foot]) => foot && k! < 1);
    const left = trail.filter((_, i) => i % 2 === 0);
    expect(last.length).toBeLessThanOrEqual(12);
    expect(trail.length).toBeGreaterThanOrEqual(4);
    // a pair is the same step of the two feet, nine art px apart
    for (const [i, t] of left.entries()) if (trail[2 * i + 1]) expect(trail[2 * i + 1]![0]! - t[0]!).toBeCloseTo(9, 0);
  });
});
