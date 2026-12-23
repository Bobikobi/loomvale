/**
 * The covers of a lit body (world.ts coversOf) are listed for every body a light reaches, every frame: a cover that has not moved, turned or changed its frame is the same
 * cover as last time, so its key and record are kept and not made again for each body that stands behind it (speed mend, track #1204, the FPS plan's rank 1).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { newState } from '@game/kernel';
import { WorldScene } from '../src/scenes/world';
import { SignBoards } from '../src/sign-boards';
import { app } from '../src/app';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 }, Scenes: { Events: { ADDED_TO_SCENE: 'addedtoscene', REMOVED_FROM_SCENE: 'removedfromscene' } } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const bundle = loadBundle();
const frame = { name: '0', texture: { key: 'bush' } };
const alpha = { alpha: new Uint8Array(16), w: 4, h: 4 };

function sprite(x: number, y: number, extra: Record<string, unknown> = {}) {
  return { x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: 5, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, flipX: false, texture: { key: 'bush' }, frame, data: undefined, ...extra };
}

function scene(list: unknown[]) {
  const w = Object.create(WorldScene.prototype) as Record<string, unknown>;
  const heard: [string, (g: unknown) => void][] = [];
  Object.assign(w, {
    children: { list },
    events: { on: (name: string, fn: (g: unknown) => void) => heard.push([name, fn]) },
    tell: (name: string, g: unknown) => { for (const [n, fn] of heard) if (n === name) fn(g); },
    signBoards: new SignBoards(),
    coverNear: new Map(),
    coverMade: new WeakMap(),
    steadyOf: new WeakMap(),
    coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, touched: 0, checkedNear: 0 },
    verifyCovers: true,
    inGather: false,
    oldCovers: false,
    frameAlpha: { of: () => alpha },
    time: { now: 0 },
    gatherAt: 0,
    gatherOf: { x: 0, y: 0 },
  });
  return w as unknown as { coversOf(p: unknown, pb: unknown): { key: string }[]; coverCounts: { calls: number; made: number; kept: number; checked: number; wrong: number; relists: number; scanned: number; nearRead: number; touched: number; checkedNear: number }; beginCovers(): void; endCovers(): void; oldCovers: boolean; children: { list: unknown[] }; time: { now: number }; tell(name: string, g: unknown): void };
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

  it('reads what went with her when she is put far away at one stroke, in that same gather', () => {
    const player = sprite(20, 20, { depth: 2 });
    const rim = sprite(20, 21, { depth: 3 });
    const post = sprite(420, 420, { depth: 2 });
    const far = { x: 400, y: 400, right: 464, bottom: 464 };
    // enough things that the table's own round does not come to the rim by chance
    const w = scene([...Array.from({ length: 64 }, (_, i) => sprite(2000 + i * 40, 2000)), player, rim, post]);
    (w as unknown as { player: unknown }).player = player;
    const gather = (): number => {
      w.time.now += 16;
      w.beginCovers();
      const n = w.coversOf(post, far).length;
      w.endCovers();
      return n;
    };
    // she stands long enough that nothing of hers is watched as a mover
    for (let i = 0; i < 4; i++) expect(gather()).toBe(0);
    Object.assign(player, { x: 420, y: 424 });
    Object.assign(rim, { x: 420, y: 425 });
    expect(gather()).toBe(1);
    expect(w.coverCounts.wrong).toBe(0);
  });

  it('a tree that grows back at one stroke, as tall as the tallest there is, covers a body more than two tiles north of its foot in that same gather', () => {
    app.bundle = bundle;
    const [source, oak] = Object.entries(bundle.resources).find(([, r]) => r.sprite.endsWith('/tree_oak'))!;
    const painted = JSON.parse(readFileSync(new URL('../public/painted/valley-v1/scene.json', import.meta.url), 'utf8')) as { objects: { kind: string; h: number }[] };
    // the painting holds four of its pixels to one of the world's
    const tallest = Math.max(...painted.objects.filter((o) => o.kind === 'oak').map((o) => o.h)) / 4;
    expect(tallest).toBeGreaterThan(48);
    // the last one told of by nobody: the table still holds the stump, so the call is what makes the tree a cover in time
    for (const [foot, told] of [[36, true], [44, true], [tallest - 2, true], [tallest - 2, false]] as const) {
      // two tiles below these feet a cell of the table ends (they are two tiles high): the stump lies in the next one, which is not read for the body
      const feet = 1023;
      const body = sprite(1000, feet, { depth: feet });
      const at = { x: 992, y: feet - 16, right: 1008, bottom: feet };
      const tree = sprite(1000, feet + foot, { depth: feet + foot, scaleX: 1, scaleY: 1, texture: { key: 'stage' } }) as ReturnType<typeof sprite> & Record<string, unknown>;
      Object.assign(tree, {
        getData: () => undefined, setData: () => tree, setScale: () => tree,
        setTexture: (key: string) => Object.assign(tree, { texture: { key }, displayHeight: key === oak.sprite ? tallest : 8 }),
        setAlpha: (alpha: number) => Object.assign(tree, { alpha }),
        setDepth: (depth: number) => Object.assign(tree, { depth }),
      });
      const w = scene([body, ...Array.from({ length: 400 }, (_, i) => sprite(4000 + i * 20, 4000)), tree]);
      const state = { ...newState(bundle, 1), nodes: { tree: { readyAt: 100 } } };
      const session = { pos: [0, 0], tick: 0, state };
      Object.assign(w, { b: { ...bundle, instances: { tree: { kind: 'resource', source, x: 62, y: 64 } } }, session, nodes: new Map([['tree', tree]]), held: new Set(), appearing: new Set(), digs: new Map() });
      if (!told) Object.assign(w, { pictureChanged: () => undefined });
      const frame = (): number => {
        (w as unknown as { refreshNodes(): void }).refreshNodes();
        w.time.now += 16;
        return w.coversOf(body, at).length;
      };
      for (let i = 0; i < 40; i++) expect(frame()).toBe(0);
      session.tick = 100;
      expect(frame()).toBe(told ? 1 : 0);
      expect(w.coverCounts.wrong).toBe(told ? 0 : 1);
    }
  });

  it('takes a hanging board for no cover, the long way and the table alike', () => {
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


describe('the covers listed by change are the covers the long way gives on a fresh scan of the scene', () => {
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
        // the long way: the lever's own path, a gather of its own; it scans the scene again after half a second only
        old.time.now += 1000;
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

  it('compares each near thing once a gather for all its bodies, and lists again only the bodies a change touches', () => {
    const { things, bodies } = random(5);
    const fresh = scene(things);
    const old = scene(things);
    old.beginCovers();
    old.oldCovers = true;
    for (const b of bodies) old.coversOf(b, rect);
    old.endCovers();
    const gather = (): { nearRead: number; touched: number; relists: number } => {
      const { nearRead, touched, relists } = fresh.coverCounts;
      fresh.time.now += 16;
      fresh.beginCovers();
      for (const b of bodies) fresh.coversOf(b, rect);
      fresh.endCovers();
      const c = fresh.coverCounts;
      return { nearRead: c.nearRead - nearRead, touched: c.touched - touched, relists: c.relists - relists };
    };
    expect(gather().relists).toBe(bodies.length);
    const still = gather();
    // every thing once, near a body or in the table's round; the 12 bodies stand in one corner, and the old way reads the things there for each of them
    expect(still.touched).toBeLessThanOrEqual(things.length);
    expect(still.nearRead).toBeLessThan(old.coverCounts.nearRead / 2);
    expect(still.relists).toBe(0);
    // a thing that goes from before every body touches those it covered, and no more
    things[40]!.visible = false;
    expect(gather().relists).toBeLessThan(bodies.length);
    expect(fresh.coverCounts.wrong).toBe(0);
  });

  const small = { x: 12, y: 4, right: 28, bottom: 20 };
  const far = (): ReturnType<typeof sprite>[] => Array.from({ length: 400 }, (_, i) => sprite(4000 + i * 20, 4000, { depth: 6 }));

  it('the proof switch scans the scene afresh: a thing that jumped over a body from far off, not compared yet, counts as wrong', () => {
    const body = sprite(20, 20, { depth: 2 });
    const things = far();
    const w = scene([body, ...things]);
    expect(w.coversOf(body, small)).toHaveLength(0);
    // the last of the list: the table's round comes to it after some gathers
    Object.assign(things[399]!, { x: 24, y: 24 });
    expect(w.coversOf(body, small)).toHaveLength(0);
    expect(w.coverCounts.wrong).toBe(1);
    // a second gather in the same frame makes no round of the table; a frame does
    for (let i = 0; i < 40; i++) w.coversOf(body, small);
    expect(w.coversOf(body, small)).toHaveLength(0);
    for (let i = 0; i < 16; i++) {
      w.time.now += 16;
      w.coversOf(body, small);
    }
    expect(w.coversOf(body, small)).toHaveLength(1);
  });

  it('after a while with no gather everything is compared: what came near meanwhile is a cover in the first frame', () => {
    const body = sprite(20, 20, { depth: 2 });
    const things = far();
    const w = scene([body, ...things]);
    w.coversOf(body, small);
    Object.assign(things[399]!, { x: 24, y: 24 });
    w.time.now += 1000;
    expect(w.coversOf(body, small)).toHaveLength(1);
    expect(w.coverCounts.wrong).toBe(0);
  });

  it('a gather in which no body asks compares nothing (every frame of the day)', () => {
    const w = scene([sprite(20, 20), ...far()]);
    w.beginCovers();
    w.endCovers();
    expect(w.coverCounts).toMatchObject({ scanned: 0, nearRead: 0, touched: 0 });
  });

  it('takes what the scene adds and lets go what it takes away, and a layer\'s own thing is no cover', () => {
    const body = sprite(20, 20, { depth: 2 });
    const w = scene([body]);
    expect(w.coversOf(body, small)).toHaveLength(0);
    const bush = sprite(24, 24, { depth: 6, displayList: w.children });
    const twin = sprite(24, 24, { depth: 6, displayList: {} });
    w.children.list.push(bush);
    w.tell('addedtoscene', bush);
    w.tell('addedtoscene', twin);
    expect(w.coversOf(body, small)).toHaveLength(1);
    // the layer lets its twin go, and the scene the bush
    w.tell('removedfromscene', twin);
    w.children.list.pop();
    w.tell('removedfromscene', bush);
    expect(w.coversOf(body, small)).toHaveLength(0);
    expect(w.coverCounts.wrong).toBe(0);
  });

  it('a thing is compared once a gather: a change inside a gather shows in the next one, and a call outside a gather is a gather of its own', () => {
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
