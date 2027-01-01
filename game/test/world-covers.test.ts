/**
 * The covers of a lit body (world.ts coversOf) are listed for every body a light reaches, every frame: a cover that has not moved, turned or changed its frame is the same
 * cover as last time, so its key and record are kept and not made again for each body that stands behind it (speed mend, track #1204, the FPS plan's rank 1).
 */
import { describe, expect, it, vi } from 'vitest';
import { WorldScene } from '../src/scenes/world';
import { SignBoards } from '../src/sign-boards';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const frame = { name: '0', texture: { key: 'bush' } };
const alpha = { alpha: new Uint8Array(16), w: 4, h: 4 };

function sprite(x: number, y: number, extra: Record<string, unknown> = {}) {
  return { x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: 5, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, flipX: false, texture: { key: 'bush' }, frame, data: undefined, ...extra };
}

function scene(list: unknown[]) {
  const w = Object.create(WorldScene.prototype) as Record<string, unknown>;
  Object.assign(w, {
    children: { list },
    signBoards: new SignBoards(),
    coverNear: new Map(),
    coverMade: new WeakMap(),
    steadyOf: new WeakMap(),
    coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, touched: 0, checkedNear: 0 },
    verifyCovers: true,
    nearRecs: new WeakMap(),
    gatherNo: 0,
    inGather: false,
    oldCovers: false,
    frameAlpha: { of: () => alpha, askNear: () => {} },
    time: { now: 0 },
  });
  return w as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; coverCounts: { calls: number; made: number; kept: number; checked: number; wrong: number; relists: number; scanned: number; nearRead: number; touched: number; checkedNear: number }; beginCovers(indexed?: boolean): void; endCovers(): void; steadyCovers(c: { key: string }[]): { key: string }[]; oldCovers: boolean; nearRecs: WeakMap<object, object> };
}

describe('coversOf keeps the record of a cover that is unchanged', () => {
  const rect = { x: 0, y: 0, right: 64, bottom: 64 };

  it('makes a cover once for the bodies that stand behind it, and keeps it while it does not move', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bodyB = sprite(30, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bodyB, bush]);
    const a = w.coversOf(body, rect);
    const b = w.coversOf(bodyB, rect);
    const again = w.coversOf(body, rect);
    expect(a).toHaveLength(1);
    expect(b[0]).toBe(a[0]);
    expect(again[0]).toBe(a[0]);
    expect(w.coverCounts).toMatchObject({ calls: 3, made: 1, kept: 2, wrong: 0 });
    expect(w.coverCounts.checked).toBe(2);
  });

  it('keeps unchanged cover lists while preserving earlier answers when another body or frame differs', () => {
    const body = sprite(20, 20, { depth: 2 });
    const other = sprite(200, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, other, bush]);
    w.beginCovers();
    const first = w.coversOf(body, rect);
    const key = first[0]!.key;
    const steady = w.steadyCovers(first);
    expect(w.steadyCovers(w.coversOf(other, rect))).toEqual([]);
    expect(w.steadyCovers(w.coversOf(body, rect))).toBe(steady);
    expect(w.coversOf(body, rect)).toBe(first);
    w.endCovers();
    bush.x++;
    w.beginCovers();
    const moved = w.coversOf(body, rect);
    expect(moved[0]!.key).not.toBe(key);
    expect(w.steadyCovers(moved)[0]!.key).toBe(moved[0]!.key);
    expect(first.map((cover) => cover.key)).toEqual([key]);
    expect(steady.map((cover) => cover.key)).toEqual([key]);
    w.endCovers();
  });

  it('borrows a near list per body across refreshes without filling another body’s list', () => {
    const body = sprite(20, 20);
    const other = sprite(200, 20);
    const bush = sprite(24, 40);
    const tree = sprite(200, 40);
    const w = scene([body, other, bush, tree]) as unknown as {
      nearOf(p: object): { o: object }[]; time: { now: number };
    };
    const first = w.nearOf(body);
    const second = w.nearOf(other);
    expect(first.map((r) => r.o)).toEqual([bush]);
    expect(second.map((r) => r.o)).toEqual([tree]);
    w.time.now = 501;
    bush.x = 200;
    expect(w.nearOf(other)).toBe(second);
    expect(second.map((r) => r.o)).toEqual([bush, tree]);
    expect(first.map((r) => r.o)).toEqual([bush]);
  });

  it('takes a hanging board for no cover, the long way and the records alike', () => {
    const body = sprite(20, 20, { depth: 2 });
    const board = sprite(24, 40, { depth: 6 });
    const w = scene([body, board]);
    (w as unknown as { signBoards: SignBoards }).signBoards.restAt.set(board as never, [24, 40]);
    expect(w.coversOf(body, rect)).toHaveLength(0);
    expect(w.coverCounts.wrong).toBe(0);
  });

  it('keeps the painted flame out of both cover paths even when its lean is zero', () => {
    const body = sprite(20, 20, { depth: 2 });
    const flame = sprite(24, 40, { depth: 6, texture: { key: 'fx-flame' } });
    const w = scene([body, flame]);
    expect(w.coversOf(body, rect)).toHaveLength(0);
    w.oldCovers = true;
    expect(w.coversOf(body, rect)).toHaveLength(0);
    expect(w.coverCounts.wrong).toBe(0);
  });

  it('makes it again when the cover moves', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]);
    const first = w.coversOf(body, rect)[0]!;
    bush.x = 25;
    const second = w.coversOf(body, rect)[0]!;
    expect(second).not.toBe(first);
    expect(second.key).not.toBe(first.key);
    expect(w.coverCounts).toMatchObject({ made: 2, kept: 0, wrong: 0 });
  });

  it('hands a steady piece the same copy of a cover record each frame, not a new one', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]) as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; steadyCovers(c: { key: string }[]): { key: string }[] };
    const first = w.steadyCovers(w.coversOf(body, rect));
    const second = w.steadyCovers(w.coversOf(body, rect));
    expect(second[0]).toBe(first[0]);
    expect(first[0]!.key).toBe(w.coversOf(body, rect)[0]!.key);
  });
});


describe('a gather reads each near thing once, for all its bodies, and gives the covers the long way gives', () => {
  const rect = { x: 0, y: 0, right: 4000, bottom: 4000 };
  // a seeded scene: 300 images spread over 80 x 80 tiles, depths round the bodies', 12 bodies among them
  function random(seed: number) {
    let s = seed;
    const r = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const things = Array.from({ length: 300 }, () => sprite(Math.round(r() * 20 * 16), Math.round(r() * 20 * 16), { depth: 1 + Math.round(r() * 12), displayWidth: 8 + Math.round(r() * 40), displayHeight: 8 + Math.round(r() * 40) }));
    const bodies = things.slice(0, 12).map((b) => Object.assign(b, { depth: 2 }));
    return { things, bodies, r };
  }
  const keysOf = (c: { key: string }[]): string => c.map((x) => x.key).join('|');
  // what can change between two gathers (a sprite hidden, faded, turned, moved, re-depthed, flipped, a window's laid-on mark)
  const change = (o: Record<string, unknown>, r: () => number, body: unknown): void => {
    const k = Math.floor(r() * 9);
    if (k === 0) o.visible = !o.visible;
    else if (k === 1) o.active = !o.active;
    else if (k === 2) o.alpha = r() < 0.5 ? 0.2 : 1;
    else if (k === 3) o.blendMode = o.blendMode === 0 ? 1 : 0;
    else if (k === 4) o.rotation = o.rotation === 0 ? 0.3 : 0;
    else if (k === 5) o.depth = 1 + Math.round(r() * 12);
    else if (k === 6) { o.x = (o.x as number) + Math.round((r() - 0.5) * 40); o.y = (o.y as number) + Math.round((r() - 0.5) * 40); }
    else if (k === 7) o.flipX = !o.flipX;
    else o.data = r() < 0.5 ? { get: () => body } : undefined;
  };

  it('every body of every gather gets the covers the long way gives, in the same order, over rounds in which things change between gathers', () => {
    for (const seed of [1, 7, 99, 2026]) {
      const { things, bodies, r } = random(seed);
      const fresh = scene(things);
      const old = scene(things);
      old.oldCovers = true;
      let compared = 0;
      for (let round = 0; round < 12; round++) {
        // the long way: the lever's own path (no records), a gather of its own
        fresh.beginCovers();
        old.beginCovers();
        old.oldCovers = true;
        for (const b of bodies) {
          expect(keysOf(fresh.coversOf(b, rect))).toBe(keysOf(old.coversOf(b, rect)));
          compared++;
        }
        fresh.endCovers();
        old.endCovers();
        for (let k = 0; k < 25; k++) change(things[Math.floor(r() * things.length)] as unknown as Record<string, unknown>, r, bodies[Math.floor(r() * bodies.length)]);
      }
      expect(fresh.coverCounts.wrong).toBe(0);
      expect(fresh.coverCounts.checkedNear).toBe(compared);
      expect(old.coverCounts.wrong).toBe(0);
    }
  });

  it('reads each thing once a gather: the long way reads each thing once for every body that lists it', () => {
    const { things, bodies } = random(5);
    const fresh = scene(things);
    const old = scene(things);
    fresh.beginCovers();
    old.beginCovers();
    old.oldCovers = true;
    for (const b of bodies) {
      fresh.coversOf(b, rect);
      old.coversOf(b, rect);
    }
    expect(fresh.coverCounts.nearRead).toBe(old.coverCounts.nearRead);
    expect(old.coverCounts.touched).toBe(old.coverCounts.nearRead);
    // the 12 bodies stand in a 20 x 20 tile corner: they list many of the same things
    expect(fresh.coverCounts.touched).toBeLessThan(fresh.coverCounts.nearRead / 2);
    expect(fresh.coverCounts.touched).toBeLessThanOrEqual(things.length);
    // a second gather reads them again, in place: the records are the same objects
    const rec = fresh.nearRecs.get(things[40]!);
    const before = fresh.coverCounts.touched;
    fresh.endCovers();
    fresh.beginCovers();
    for (const b of bodies) fresh.coversOf(b, rect);
    expect(fresh.coverCounts.touched).toBeGreaterThan(before);
    expect(fresh.nearRecs.get(things[40]!)).toBe(rec);
  });

  it('a record is valid for its gather only: a change inside a gather shows in the next one, and a call outside a gather is a gather of its own', () => {
    const body = sprite(20, 20, { depth: 2 });
    const bush = sprite(24, 40, { depth: 6 });
    const w = scene([body, bush]);
    expect(w.coversOf(body, rect)).toHaveLength(1);
    // inside a gather (the kit's, the town's and the plate's lists, the pieces' maps, a window's pixels and the thread grass run in it: none of them sets a sprite's depth, visibility, position or frame)
    w.beginCovers();
    expect(w.coversOf(body, rect)).toHaveLength(1);
    bush.visible = false;
    expect(w.coversOf(body, rect)).toHaveLength(1);
    w.endCovers();
    // the next gather sees it, and so does a call with no gather
    w.beginCovers();
    expect(w.coversOf(body, rect)).toHaveLength(0);
    w.endCovers();
    bush.visible = true;
    expect(w.coversOf(body, rect)).toHaveLength(1);
    bush.depth = 1;
    expect(w.coversOf(body, rect)).toHaveLength(0);
    // the proof switch caught the one change made inside a gather (and none of the others)
    expect(w.coverCounts.wrong).toBe(1);
  });
});

it('finds the same covers on the night walk while scanning fewer scene entries', () => {
  const bodies = Array.from({ length: 15 }, (_, i) => sprite(i * 7, 5, { depth: 2 }));
  const tree = sprite(13, 17);
  const door = sprite(15, 18);
  const things = [...bodies, tree, door, ...Array.from({ length: 1000 }, (_, i) => sprite((i % 33) * 8, Math.floor(i / 33) * 32 - 480))];
  const fast = scene(things);
  const slow = scene(things);
  const rect = { x: -120, y: -48, right: 120, bottom: 48 };
  const timeOf = (w: object) => (w as { time: { now: number } }).time;
  for (let i = 0; i < 48; i++) {
    bodies[0]!.x = i * 3;
    if (i === 12) Object.assign(tree, { displayWidth: 40, displayHeight: 8, flipX: true });
    if (i === 24) door.visible = false;
    timeOf(fast).now = timeOf(slow).now = i * 17;
    fast.beginCovers(true);
    slow.beginCovers();
    for (const b of bodies) expect(fast.coversOf(b, rect)).toEqual(slow.coversOf(b, rect));
    fast.endCovers();
    slow.endCovers();
  }
  expect(fast.coverCounts.nearRead).toBe(slow.coverCounts.nearRead);
  expect(fast.coverCounts.scanned).toBeLessThan(slow.coverCounts.scanned / 2);
  console.log(JSON.stringify([fast.coverCounts, slow.coverCounts]));
});
