/**
 * Her place in the depth order out of the feet beside her (src/foot-rows.ts), held against the walk over every foot of the land that it replaced: the scene's own sort step (`sortPlayer`) with the kit's real
 * feet (`kitFeetOf`) and the painted land's real list (`PaintedMount.trunkDiscs`), over the whole valley, and again after each thing that changes a foot. The old way lives here alone.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Bundle, type State, campTile, newState, step } from '@game/kernel';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { beforePiece, behindTrunk, footRow } from '../src/contact';
import { feetBeside } from '../src/foot-rows';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { PaintedMount } from '../src/painted';
import { type BlocksFile, landDiscs } from '../src/painted-blocks';
import { parseTrees, tileKey } from '../src/painted-fall';
import { airRow, figureDepth } from '../src/prop-depth';
import { StoneLayer } from '../src/scenes/stones';
import { WorldScene } from '../src/scenes/world';
import { ART_PX as ART, BODY_BOX, type Disc, FOOT_DRAWN, SOLE_DRAWN } from '../src/walking';
import { paintedOakAt } from './helpers/painted-oaks';

const sole = vi.hoisted(() => ({ below: 3 }));
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
/** her drawn soles under the sprite's ground point, world units: 12 to 21 art px over the races' sheets */
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), feetBelow: () => sole.below }));
const BELOW = [3, 4, 5.25];

type Point = readonly [number, number];
type Hop = { from: Point; to: Point; row?: number; caps?: [number, number] };
type Sorted = { depth: number; cap: number; cut: number | undefined };

/** world units an art px */
const U = 16 / ART;
const bodyRow = (y: number): number => Math.round(y) * U + 8;

/** The sort step as it was: every question asked of every foot of the land. */
function oldSort(x: number, y: number, discs: readonly Disc[], hop?: Hop): Sorted {
  const capOf = (cx: number, cy: number): number => Math.max(
    bodyRow(cy),
    (behindTrunk(cx, cy, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) + FOOT_DRAWN) * U - 1,
    beforePiece(cx, cy, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) * U,
  );
  let cap = capOf(x, y);
  if (hop) {
    hop.caps ??= [capOf(...hop.from), capOf(...hop.to)];
    const from = hop.row ?? Math.min(bodyRow(hop.from[1]) + sole.below, hop.caps[0]);
    cap = hop.row = airRow(from, Math.min(bodyRow(y) + sole.below, cap), Math.min(bodyRow(hop.to[1]) + sole.below, hop.caps[1]));
  }
  const depth = figureDepth(bodyRow(y), sole.below, cap);
  const row = footRow(x, y, depth / U, discs, SOLE_DRAWN);
  return { depth, cap, cut: row === undefined ? undefined : row * U };
}

const PAINTED = join(CONTENT_DIR, '..', 'game', 'painted');
const side = <T>(name: string): T => JSON.parse(readFileSync(join(PAINTED, `valley-v1.${name}.json`), 'utf8')) as T;
const scene = JSON.parse(readFileSync(join(CONTENT_DIR, '..', 'game', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { width: number; height: number; feet: [number, number, number][]; objects: { i: number }[] };
const woods = { data: side<{ trees: { x: number; y: number; r: number }[] }>('woods') };
const blocks = side<BlocksFile>('blocks');
const footed = side<{ feet: string[] }>('rests').feet;
const oaks = parseTrees(side('trees'), 'valley-v1')!.trees;
const bundle: Bundle = loadBundle();
const TOP = 1 + PAINTED_TOP_ROWS;

const read = new Map<string, Foot | undefined>();
function readFoot(ref: string, lying = false, rise = 0): Foot | undefined {
  const key = `${ref} ${lying} ${rise}`;
  if (!read.has(key)) {
    const info = bundle.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    read.set(key, footOf(frame, info.w, info.h, 4 / info.density, lying, rise));
  }
  return read.get(key);
}

/** The painted land's own list of round feet, with the steps of `PaintedMount` that change it; the drawing behind them is not here. */
function mounted() {
  const trees = new Map(oaks.map((t) => {
    // the foot of the plate nearest the tree's tile is its trunk's
    const [cx, cy] = [(t.x - 0.5) * ART, (t.y + 1 - TOP) * ART];
    const [fx, fy] = scene.feet.reduce((a, b) => (Math.hypot(b[0] - cx, b[1] - cy) < Math.hypot(a[0] - cx, a[1] - cy) ? b : a));
    const trunk = { i: 0, x0: fx, y0: fy, w: 1, h: 1, fx, fy };
    return [tileKey(t.x, t.y), { trunk, parts: [], box: trunk }] as const;
  }));
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    x0: 1, y0: TOP, scene, baseMode: true, restored: [], cleared: new Set(), heapPieces: new Set(), showPieces: () => undefined, world: {},
    paintedTrees: trees, treeByFoot: new Map([...trees.values()].map((t) => [tileKey(t.trunk.fx, t.trunk.fy), t])), alteredTrees: new Map(), felled: new Set(), fallBoxes: [], meshes: new Map(), sprites: [], spriteObj: [],
  }) as unknown as PaintedMount;
  mount.setBlocks(blocks);
  return mount;
}

const begun = step(bundle, newState(bundle, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!begun.ok) throw new Error(begun.error);
const fresh: State = begun.state;
const shown = (built: readonly string[]): State => ({ ...fresh, player: { ...fresh.player, camp: [...built] } });
/** a built camp, as most of the walk is played */
const CAMP = Object.keys(bundle.camps);

/** The scene on a land: where she is sorted now, and the list of feet she is sorted by. */
function play(mount: PaintedMount = mounted()) {
  const player = { y: 0, depth: 0, setDepth(d: number) { player.depth = d; return player; } };
  const body = { x: 0, y: 0 };
  const session = { tick: 0, state: shown(CAMP) };
  const kitFeet = kitFeetOf(bundle, readFoot, {}, footed, paintedOakAt(bundle));
  const world = Object.assign(Object.create(WorldScene.prototype) as object, { player, body, session, kitFeet, hop: null }) as unknown as { sortPlayer(): void; sortCap: number; footCut: number | undefined; hop: Hop | null };
  app.painted = mount;
  return {
    mount, session, kitFeet, world,
    feet: () => kitFeet(session as never, mount.trunkDiscs),
    sort: (x: number, y: number): Sorted => {
      [body.x, body.y] = [x, y];
      world.sortPlayer();
      return { depth: player.depth, cap: world.sortCap, cut: world.footCut };
    },
  };
}
type Play = ReturnType<typeof play>;

/** Where the two ways differ at these places, the first few. */
function differs(p: Play, places: Iterable<Point>): { places: number; finds: string[]; held: number } {
  const discs = p.feet();
  const out = { places: 0, finds: [] as string[], held: 0 };
  for (const [x, y] of places) {
    sole.below = BELOW[out.places++ % BELOW.length]!;
    const [now, was] = [p.sort(x, y), oldSort(x, y, discs)];
    if (was.cap < bodyRow(y) + sole.below || was.cut !== undefined) out.held++;
    if ((now.depth !== was.depth || now.cap !== was.cap || now.cut !== was.cut) && out.finds.length < 5) out.finds.push(`${x},${y}: ${JSON.stringify(now)} for ${JSON.stringify(was)}`);
  }
  return out;
}
/** Places round some feet: on each side of the last row at which a foot still counts, and between. */
function* round(feet: readonly Disc[]): Generator<Point> {
  for (const d of feet) for (const dx of [-20, 0, 9.5]) for (const dy of [-SOLE_DRAWN - 0.01, -SOLE_DRAWN, -SOLE_DRAWN + 0.01, -38.3, -FOOT_DRAWN, -FOOT_DRAWN + 0.01, -12.4, -0.01, 0, 0.01, 14.7, FOOT_DRAWN - 0.01, FOOT_DRAWN]) yield [d.x + dx, d.y + dy];
}

/** At most `n` of a list, taken evenly from all of it. */
const some = (feet: readonly Disc[], n: number): Disc[] => feet.filter((_, i) => i % Math.ceil(feet.length / n) === 0);

afterAll(() => { delete (app as { painted?: unknown }).painted; });
beforeEach(() => { sole.below = BELOW[0]!; });

describe('over the whole valley she is sorted as by every foot of it', () => {
  test('on every tile, at 32 places of each', () => {
    const p = play();
    p.mount.setWoods(woods as never);
    const grid = function* (): Generator<Point> {
      // four across and eight down, no two rows at the same share of a px
      for (let ty = 0; ty < bundle.map.height; ty++) for (let tx = 0; tx < bundle.map.width; tx++) for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) yield [(tx + i / 4) * ART + 8, ty * ART + j * 8 + ((tx * 7 + j * 3 + i) % 8) / 8];
    };
    const { places, finds, held } = differs(p, grid());
    console.log(`${places} places over ${p.feet().length} feet, ${held} held by a foot`);
    expect(places).toBe(bundle.map.width * bundle.map.height * 32);
    expect(held).toBeGreaterThan(places / 100);
    expect(finds).toEqual([]);
  }, 120_000);

  test('at the edge of a foot\'s reach, for a thousand feet from all over the land, both ways, to a hundredth of a px', () => {
    const p = play();
    p.mount.setWoods(woods as never);
    const { places, finds, held } = differs(p, round(some(p.feet(), 1000)));
    expect(held).toBeGreaterThan(places / 10);
    expect(finds).toEqual([]);
  }, 120_000);

  test('the comparison sees rows that reach too short: as far as a trunk holds her, and not as far as a ragged foot cuts her', () => {
    const p = play();
    p.mount.setWoods(woods as never);
    const discs = p.feet();
    const places = [...round(some(discs.filter((d) => d.sill), 150))];
    const wrong = places.filter(([x, y]) => JSON.stringify(oldSort(x, y, discs.filter((d) => Math.abs(d.y - y) < FOOT_DRAWN))) !== JSON.stringify(oldSort(x, y, discs)));
    console.log(`rows cut at ${FOOT_DRAWN} px: wrong at ${wrong.length} of ${places.length} places; as built: ${differs(p, places).finds.length}`);
    expect(wrong.length).toBeGreaterThan(0);
  }, 120_000);

  test('in the air, from the row of the take-off to the row of the landing', () => {
    const p = play();
    p.mount.setWoods(woods as never);
    const discs = p.feet();
    let held = 0;
    for (const [i, d] of some(discs, 1000).entries()) {
      // over the foot, up the land and down it and across, so the two ends lie in rows of their own
      const [dx, dy] = ([[0, 90], [0, -90], [70, 60], [-90, 0]] as const)[i % 4]!;
      const [from, to]: Point[] = [[d.x - dx, d.y - dy - 10], [d.x + dx, d.y + dy - 10]];
      const [mine, old]: Hop[] = [{ from: from!, to: to! }, { from: from!, to: to! }];
      p.world.hop = mine!;
      for (let k = 0; k <= 12; k++) {
        const [x, y] = [from![0] + ((to![0] - from![0]) * k) / 12, from![1] + ((to![1] - from![1]) * k) / 12];
        const was = oldSort(x, y, discs, old);
        if (was.cap < bodyRow(y) + sole.below) held++;
        expect(p.sort(x, y), `hop ${i} at ${x},${y}`).toEqual(was);
      }
    }
    expect(held).toBeGreaterThan(1000);
  }, 120_000);
});

describe('each thing that changes a foot reaches the rows', () => {
  /** She has stood in every row of the land; then the thing happens, and she is asked round the feet that came and went. Says how many they are. */
  const through = (p: Play, happens: () => void, sorts = true): { came: number; went: number } => {
    const before = p.feet();
    // every row of the land is filled from the feet as they are
    for (let y = 0; y < bundle.map.height * ART; y += 8) p.sort(640, y);
    happens();
    const after = p.feet();
    const [had, has] = [new Set(before), new Set(after)];
    const moved = [...before.filter((d) => !has.has(d)), ...after.filter((d) => !had.has(d))];
    expect(moved.length).toBeGreaterThan(0);
    // the change is one she can be sorted by: with the rows of before she would stand wrong somewhere
    const stale = [...round(moved.slice(0, 60))].filter(([x, y]) => JSON.stringify(oldSort(x, y, before)) !== JSON.stringify(oldSort(x, y, after)));
    if (sorts) expect(stale.length).toBeGreaterThan(0);
    expect(differs(p, round(some(moved, 300))).finds).toEqual([]);
    return { came: after.filter((d) => !had.has(d)).length, went: before.filter((d) => !has.has(d)).length };
  };
  const nodeOf = (fits: (r: Bundle['resources'][string]) => boolean): string => Object.entries(bundle.instances).find(([id, i]) => i.kind === 'resource' && fits(bundle.resources[i.source]!) && !paintedOakAt(bundle)(id))![0];
  const nodes = (p: Play, id: string, readyAt: number, tick: number): void => {
    p.session.state = { ...p.session.state, nodes: { ...p.session.state.nodes, [id]: { readyAt, regrowFrom: 0, draws: 1 } } } as State;
    p.session.tick = tick;
  };

  test('a camp piece built, and one taken away', () => {
    const p = play();
    p.session.state = shown([]);
    expect(through(p, () => { p.session.state = shown(['core/campfire']); })).toMatchObject({ went: 0 });
    expect(through(p, () => { p.session.state = shown([]); })).toMatchObject({ came: 0 });
  });

  test('a tree of the kit felled, its stump growing, each step of a young tree, and the tree whole again', () => {
    const p = play();
    const oak = nodeOf((r) => r.solid === true && r.growth_days !== undefined && !r.painted);
    const r = bundle.resources[bundle.instances[oak]!.source]!;
    // the stump stands on the trunk's own circles: the list is new, her row beside it is not
    through(p, () => nodes(p, oak, 1000, 10), false);
    through(p, () => { p.session.tick = 300; p.kitFeet.setGrowth(oak, r.growth![1], 0.5, 1000); });
    through(p, () => { p.session.tick = 400; p.kitFeet.setGrowth(oak, r.growth![1], 0.75, 1000); });
    through(p, () => { p.session.tick = 1000; p.kitFeet.setGrowth(oak, undefined, 1, undefined); });
  });

  test('a stone or a bush picked, which opens its ground, and back again', () => {
    const p = play();
    const plant = nodeOf((r) => !r.solid && !r.painted && r.growth_days === undefined && readFoot(r.sprite) !== undefined);
    expect(through(p, () => nodes(p, plant, 1000, 10))).toMatchObject({ came: 0 });
    expect(through(p, () => { p.session.tick = 1000; })).toMatchObject({ went: 0 });
  });

  test('a tree of the painting felled, growing and whole again', () => {
    const p = play();
    const { x, y } = oaks[0]!;
    // a list with a tree altered is made of the same circles but for that tree's
    expect(through(p, () => p.mount.growTree(x, y, 0, 0, false))).toEqual({ came: 0, went: 1 });
    expect(through(p, () => p.mount.growTree(x, y, 0.6, 0.5, false))).toEqual({ came: 1, went: 0 });
    expect(through(p, () => p.mount.growTree(x, y, 1, 1, true))).toEqual({ came: 1, went: 1 });
  });

  test('the land\'s woods read in after she woke', () => {
    const p = play();
    expect(through(p, () => p.mount.setWoods(woods as never))).toEqual({ came: woods.data.trees.length, went: 0 });
  });

  test('the land\'s own foot lines read in, and a way that opens: a fence, a heap, a blocked gate', () => {
    const p = play();
    for (const id of [...new Set(blocks.lines.flatMap((l) => l.until ?? []))]) {
      p.mount.placesRestored([]);
      expect(through(p, () => p.mount.placesRestored([id])), id).toMatchObject({ came: 0 });
    }
    through(p, () => p.mount.setBlocks(undefined));
    through(p, () => p.mount.setBlocks(blocks));
  });

  test('another land, or the same one begun again, has feet of its own', () => {
    const p = play();
    expect(differs(p, round(p.feet().slice(0, 200))).finds).toEqual([]);
    const again = play();
    expect(again.feet()).not.toBe(p.feet());
    expect(differs(again, round(again.feet().slice(0, 200))).finds).toEqual([]);
  });

  test('what has no foot changes none: the hour, a door, a thing thrown or carried, people and animals', () => {
    const p = play();
    const feet = p.feet();
    const { state } = p.session;
    p.session.tick = 5000;
    expect(p.feet(), 'the hour').toBe(feet);
    for (const key of Object.keys(state) as (keyof State)[]) {
      // all of the state but the nodes and the camp, which the tests above change: not read
      if (key === 'nodes') continue;
      p.session.state = { ...state, [key]: key === 'player' ? { camp: state.player.camp } : undefined } as never;
      expect(p.feet(), key).toBe(feet);
    }
    p.session.state = state;
    // a person, a beast, a door and a thing that lies on the ground are not in the bundle's list of standing things
    const bare = kitFeetOf({ ...bundle, npcs: {}, hazards: {}, restores: {} } as Bundle, readFoot, {}, footed, paintedOakAt(bundle))(p.session as never, p.mount.trunkDiscs);
    expect(bare).toEqual(feet);
  });

  test('a taken thing on its way to the hand, with what lay there hidden: it has no foot, and its own depth follows hers', () => {
    const picture = (x: number, y: number) => {
      const o = { x, y, depth: 0, alpha: 1, originX: 0.5, originY: 0.5, displayWidth: 8, displayHeight: 8, rotation: 0, getData: () => undefined, setScale: () => o, setRotation: () => o, destroy: () => undefined,
        setPosition: (px: number, py: number) => { [o.x, o.y] = [px, py]; return o; }, setAlpha: (v: number) => { o.alpha = v; return o; }, setDepth: (v: number) => { o.depth = v; return o; } };
      return o;
    };
    const p = play();
    const feet = p.feet();
    const trunk = feet.find((d) => d.front !== undefined && !d.flat && !d.ground)!;
    const { player } = p.world as unknown as { player: { x: number; y: number; depth: number } };
    // from before her and from behind her, as she walks up to a trunk from the north
    for (const [south, side] of [[60, 1], [-60, -1]] as const) {
      const flown = picture(0, 0);
      const stones = Object.assign(Object.create(StoneLayer.prototype) as object, { taking: [], throwImage: () => flown, scene: { add: { ellipse: () => picture(0, 0) } } }) as unknown as StoneLayer;
      const at = (k: number): Point => [trunk.x, trunk.y - 40 + k * 2];
      p.sort(...at(0));
      Object.assign(player, { x: trunk.x * U, y: bodyRow(at(0)[1]) });
      const lay = picture(trunk.x * U, player.depth + south * U);
      stones.take(lay as never, player as never, { hand: 20, chin: 30 }, 0, { kind: 'core/stone' });
      lay.setAlpha(0);
      for (let k = 0; k <= 9; k++) {
        const was = oldSort(...at(k), feet);
        expect(p.sort(...at(k)), `frame ${k}`).toEqual(was);
        (stones as unknown as { moveTaken(f: object, now: number): boolean }).moveTaken((stones as unknown as { taking: object[] }).taking[0]!, k * 16);
        expect(Math.sign(flown.depth - was.depth), `frame ${k}, from ${south}`).toBe(side);
        expect(p.feet(), `frame ${k}`).toBe(feet);
      }
    }
  });

  test('a list is never written into: the rows are kept by the list', () => {
    const p = play();
    const feet = p.feet();
    const copy = [...feet];
    const { x, y } = oaks[0]!;
    p.mount.growTree(x, y, 0, 0, false);
    p.mount.setWoods(woods as never);
    p.session.state = shown([]);
    expect(p.feet()).not.toBe(feet);
    expect(feet).toEqual(copy);
    expect(landDiscs(1, TOP)(blocks, [scene, () => scene.feet])).not.toBe(p.mount.trunkDiscs);
  });
});

describe('what a walked frame looks at', () => {
  /** A list that counts the feet gone through, and the lists made of it. */
  const seen = { feet: 0, lists: 0 };
  class Counted extends Array<Disc> {
    override [Symbol.iterator](): ArrayIterator<Disc> {
      seen.feet += this.length;
      return super[Symbol.iterator]();
    }
    override filter(keep: never): never {
      seen.feet += this.length;
      seen.lists++;
      return super.filter(keep) as never;
    }
  }
  const [fx, fy] = campTile(bundle, 'fire')!;
  // the tiles of tools/src/feel-scenes.ts: the square's anchor and the woods' torch walk
  test.each([['the camp fire', fx + 1, fy + 2], ['the woods', 14, 15], ['the town', 18, 8]] as const)('%s', (name, tx, ty) => {
    const p = play();
    p.mount.setWoods(woods as never);
    const feet = Counted.from(p.feet()) as unknown as readonly Disc[];
    const world = p.world as unknown as { kitFeet: () => readonly Disc[] };
    world.kitFeet = () => feet;
    Object.assign(seen, { feet: 0, lists: 0 });
    // four seconds at a walk's pace, a second each way, sorted twice a frame as `drawBody` and `showPlayer` do
    const pace = ART / 21;
    let [x, y, frames] = [(tx + 0.5) * ART, (ty + 0.5) * ART, 0];
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) for (let f = 0; f < 60; f++, frames++) {
      [x, y] = [x + dx * pace, y + dy * pace];
      p.sort(x, y);
      p.sort(x, y);
    }
    const now = seen.feet / frames;
    const was = feet.length * 6;
    console.log(`${name}: ${was} feet a walked frame before, ${now.toFixed(1)} now; ${seen.lists} lists made in ${frames} frames, ${(seen.lists / frames).toFixed(3)} a frame (none before)`);
    expect(now).toBeLessThan(was / 5);
    expect(seen.lists).toBeLessThan(frames / 20);
    Object.assign(seen, { feet: 0 });
    oldSort(x, y, feet);
    expect(seen.feet * 2, 'the old way, counted the same').toBe(was);
  });
});

test('the feet beside a body are the same list until it comes to another row', () => {
  const feet = play().feet();
  expect(feetBeside(feet, 640)).toBe(feetBeside(feet, 671.9));
  expect(feetBeside(feet, 640)).not.toBe(feetBeside(feet, 672));
  expect(feetBeside([...feet], 640)).not.toBe(feetBeside(feet, 640));
});
