import { CUT_SIDES, cutSideCrosses, drawnBody } from '../src/see-cut-side';
/**
 * Whoever stands with her soles below a thing's drawn foot is drawn before it. Every place she can reach on the painted valley is walked, her sort row is worked out by the game's own rules
 * (`behindTrunk`, `beforePiece`), and a thing whose pixels cover her there although it stands north of her soles is a find. One cause is counted here: the pull of a NEIGHBOUR's foot. A foot
 * south of her body draws her row up to its own, for the tree she stands behind, and so puts her behind the other things there too. A thing that names its row (`front`) is before nobody
 * whose soles are past it (contact.ts); what is left on the list are painted things that name none.
 * Bad cases: the two stone posts at the arch without a foot of their own; a house's corner, two street lamps, a sign's board and a fire's ring with that rule off.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';
import { type Bundle, flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readLayer } from '../../tools/src/painted-plate';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { IN_AIR, beforePiece, behindTrunk } from '../src/contact';
import { BODY_ART_PX } from '../src/contact';
import { silhouettePoints } from '../src/painted-silhouette';
import { pointBox } from '../src/see-box';
import { type FlightGround, flightAt, planFlight } from '../src/flight';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, blockFeet, landDiscs, standingBlocks } from '../src/painted-blocks';
import { type PieceHeight, footRowAt, heightOf, inFrontOfLine, parseHeights } from '../src/painted-heights';
import { groundMap, parseStands } from '../src/painted-stand';
import type { StreamUnitMeta } from '../src/painted-stream';
import { ART_PX, BODY_BOX, type Disc, FOOT_DRAWN, type Open, FOOT_RADIUS, SOLE_DRAWN, boxFree, canEnter, jumpTarget, trunkDiscsOf } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(...p), 'utf8')) as T;
const side = <T>(name: string): T => read<T>(GAME, 'painted', `valley-v1.${name}.json`);

/** the grid of places walked, art px */
const STEP = 4;
/** her body as a rectangle over her soles: half its width and its height, art px */
const HALF = 9;
const TALL = 48;
/** fewer covered pixels than this is a leaf's edge */
const COVERED = 40;
/** soles this little below a foot are still on its row */
const ON_ROW = 3;
/** soles nearer than this to a thing's sort row are on it, before it as little as behind it */
const ON_ROW_ITSELF = 2;
/** Beside a thing, the thing's own foot may hold her behind it until her soles are this far below it: the walk's own rule at every kit thing, art px. */
const BESIDE = 6;
/** a painted piece under this height sorts by its box and lets her stand in it (scenes/painted.ts) */
const LOW = 26;
const POSTS = ['core/arch-bowl-west', 'core/arch-bowl-east'];
const GREEN = /oak|pine|tree|bush|flower|reed|grass|fern|birch|willow|shrub|plant/;

/** The things a neighbour's pull draws over her today, most of them at one to four places: a foot's width in a corner between two things. A painted thing is named by its picture's id (painted-pieces.ts), which stays when the land is cut again. */
const KNOWN: readonly string[] = [
  'core/town-sign-board', 'bf4c46782006 rock', '4a68e83e3149 bush', 'b28877bf0d1e rock', 'af6a9f77d0ff terrace', '5e3810db742d bush', 'b496c80983de bush',
  'ae7e7be4c14e pine', '8c44c9e53b4e pine', '01836339b7d7 oak', '2a86a1abd523 rock', '088a28a0ac6b oak', 'e01231185d22 rock', 'fe96e6834095 bush',
  '0a3f1871f1e6 bush', '609ca31b4558 bush', '64f30154408a ruin', 'c094cf6226f7 bush', '631bc3545271 bush', 'fcf41da0b6f5 rock', '0b5fe6aed784 bush', '1171afa2c011 bush',
  '0dd395507a18 ruin', 'e4d645d38815 pine', '5c9c54b21726 rock', '04bfb7f4c92f rock', '5e6387693c21 pine',
  '36f57c8203ee oak', 'ccb4dec087d8 bush', '4ccd47cacfe1 ruin', 'b6ce350b6188 bush', '811750fa0c6a bush', 'd90244f13228 bush',
  'a2f5e5ac948c oak', 'core/base-kit:props/grass_tall 10,26', 'eb6c6dcb1c17 oak', 'ee1b4744ea2a bush', 'ae20542de8d5 rock', '99d16a821ea1 rock',
  '51d92d735b9a bush', '88018af1cc37 bush', '3d666e38d08d bush', 'f838b384414b bush', 'a6b152951221 rock', 'd860395b2f89 pine', '9e0c31fc5c94 bush',
];
/** the places in all, of about 166,700 */
const PLACES = 145;

interface Piece { kind: string; x0: number; y0: number; w: number; h: number; fy: number; masspart?: boolean }
interface Thing {
  id: string;
  x0: number; y0: number; w: number; h: number;
  /** the row of its foot, and the row of its foot under a column where one is read */
  foot: number;
  footAt(px: number): number | undefined;
  solid(px: number, py: number): boolean;
  /** the row a pixel sorts by; negative: baked into the ground */
  row(px: number, py: number): number;
  line?: PieceHeight;
  kit?: true;
}
interface Find { id: string; at: [number, number]; under: number; own: boolean }

const scene = read<{ width: number; height: number; feet: [number, number, number][]; objects: Piece[]; tiles: { units: StreamUnitMeta[]; pieces: [number, number, number][] } }>(LAND, 'scene.json');
const trees = side<{ trees: { x: number; y: number; r: number }[] }>('woods').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const lines = blockFeet(standingBlocks(side<BlocksFile>('blocks'), [])!);

interface Frame { data: Uint8Array; w: number; h: number; scale: number }
const frames = new Map<string, Frame>();
function frameOf(b: Bundle, ref: string): Frame {
  let f = frames.get(ref);
  if (!f) {
    const info = b.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    frames.set(ref, (f = { data, w: info.w, h: info.h, scale: 4 / info.density! }));
  }
  return f;
}
const readFoot = (b: Bundle) => (ref: string): Foot | undefined => {
  const f = frameOf(b, ref);
  return footOf(f.data, f.w, f.h, f.scale);
};

async function paintedThings(): Promise<Thing[]> {
  const pieces = side<NonNullable<Parameters<typeof heightOf>[1]>>('pieces');
  const heights = parseHeights(side('heights'), 'valley-v1');
  const stands = parseStands(side('stand'), 'valley-v1')!;
  const rests = side<{ lying: string[]; embedded: string[] }>('rests');
  const lies = new Set([...rests.lying, ...rests.embedded]);
  const sheets = await Promise.all(scene.tiles.units.map((u) => readLayer(async (file) => readFileSync(join(LAND, file)), u.layers.find((l) => l.name === 'objects')!, true)));
  return scene.objects.flatMap((o, i): Thing[] => {
    const [u, sx, sy] = scene.tiles.pieces[i]!;
    const sheet = sheets[u];
    if (!sheet || o.masspart) return [];
    const id = pieces.pieces[String(i)]!;
    const stand = stands.pieces[id];
    const line = heightOf(heights, pieces, i);
    const rows = stand && groundMap(stand, o.fy - o.y0, o.w, o.h);
    const low = !stand && o.h < LOW;
    return [{
      id: `${id} ${o.kind}`, x0: o.x0, y0: o.y0, w: o.w, h: o.h, foot: o.fy,
      footAt: (px) => {
        const at = !rows && !GREEN.test(o.kind) && line ? footRowAt(line, px) : undefined;
        return at === undefined ? undefined : o.y0 + at;
      },
      solid: (px, py) => sheet.data[((sy + py) * sheet.width + sx + px) * 4 + 3]! >= 128,
      row: (px, py) => (rows ? (rows[py * o.w + px]! < 0 ? -1 : o.y0 + rows[py * o.w + px]! + 1) : low ? o.y0 + o.h + 0.96 : o.fy + 1),
      ...(!stand && lies.has(id) && line ? { line } : {}),
      // a piece drawn in parts has a ground row for each pixel: that row is its foot there
      ...(rows ? { footAt: () => NaN } : {}),
    }];
  });
}

function kitThings(b: Bundle): Thing[] {
  return b.map.props.filter((p) => !p.hazard && !/crossing_mark|berries_fallen/.test(p.sprite)).flatMap((p): Thing[] => {
    const f = frameOf(b, p.sprite);
    const foot = readFoot(b)(p.sprite);
    if (!foot) return [];
    const [w, h] = [Math.round(f.w * f.scale), Math.round(f.h * f.scale)];
    const bottom = (p.y + (p.h ?? 1) - 1) * ART_PX;
    return [{
      id: p.id ?? `${p.sprite} ${p.x},${p.y}`, x0: Math.round((p.x + (p.w ?? 1) / 2 - 1) * ART_PX - w / 2), y0: bottom - h, w, h, foot: bottom - foot.below, kit: true,
      footAt: () => undefined,
      solid: (px, py) => f.data[(Math.floor(py / f.scale) * f.w + Math.floor(px / f.scale)) * 4 + 3]! >= 128,
      row: () => bottom,
    }];
  });
}

const cell = (x: number, y: number): number => Math.floor(x / ART_PX) * 1000 + Math.floor(y / ART_PX);
function bucket<T>(items: readonly T[], box: (t: T) => [number, number, number, number]): (x: number, y: number) => readonly T[] {
  const map = new Map<number, T[]>();
  for (const t of items) {
    const [x0, y0, x1, y1] = box(t).map((v) => Math.floor(v / ART_PX)) as [number, number, number, number];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = x * 1000 + y;
      const list = map.get(k);
      if (list) list.push(t);
      else map.set(k, [t]);
    }
  }
  return (x, y) => map.get(cell(x, y)) ?? [];
}

let bundle: Bundle;
let painted: Thing[];
beforeAll(async () => {
  bundle = loadBundle();
  painted = await paintedThings();
}, 60_000);

/** Every place of the walk where a thing covers her from behind her soles because a foot drew her row up; `only`: things looked at; `past`: how far under her body her soles count as past a thing's row (-Infinity: the rule off, as in the air). */
function pulled(b: Bundle, only?: readonly string[], footed: readonly string[] = FOOTED, past = SOLE_DRAWN): { places: number; finds: Find[] } {
  const start = step(b, newState(b, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y) => walkable(x, y, { restored: [], camp: [] });
  const discs = kitFeetOf(b, readFoot(b), {}, footed)({ tick: 0, state: start.state } as never, landDiscs(1, 1)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => scene.feet], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const things = [...painted, ...kitThings(b)].filter((t) => !only || only.includes(t.id));
  const beside = bucket(things, (t) => [t.x0 - HALF, t.y0, t.x0 + t.w + HALF, t.y0 + t.h + TALL]);
  const seen = new Set<number>();
  const queue: [number, number][] = [[(b.map.spawn.x + 0.5) * ART_PX, (b.map.spawn.y + 0.5) * ART_PX]];
  const finds: Find[] = [];
  let places = 0;
  while (queue.length) {
    const [bx, by] = queue.pop()!;
    const k = bx * 10_000 + by;
    if (seen.has(k)) continue;
    seen.add(k);
    const around = near(bx, by);
    if (!boxFree(bx, by, open, around)) continue;
    places++;
    queue.push([bx + STEP, by], [bx - STEP, by], [bx, by + STEP], [bx, by - STEP]);
    // the scene lies one tile up and left of the world
    const [x, soles, feet] = [bx - ART_PX, by + SOLE_DRAWN - ART_PX, by + FOOT_DRAWN - ART_PX];
    const cap = Math.max(feet, behindTrunk(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, past) + FOOT_DRAWN - ART_PX - 4, beforePiece(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, past) - ART_PX);
    if (soles <= cap) continue;
    const row = cap + 1;
    const pulls = around.filter((d) => by < d.y && d.y - by < FOOT_DRAWN && Math.abs(bx - d.x) < BODY_BOX.w / 2 + d.r);
    for (const t of beside(x, soles)) {
      if (t.line && t.foot + 1 > row - 2.6 && inFrontOfLine(t.line, Math.max(0, x - t.x0 - 16), Math.min(t.w, x - t.x0 + 16), Math.floor(row - 1 - t.y0))) continue;
      let covered = 0;
      for (let px = Math.max(0, x - HALF - t.x0); px <= Math.min(t.w - 1, x + HALF - t.x0); px++) {
        const footAt = t.footAt(px) ?? t.foot;
        for (let py = Math.max(0, soles - TALL - t.y0); py < Math.min(t.h, soles - t.y0); py++) {
          const r = t.row(px, py);
          if (r > row && (Number.isNaN(footAt) ? r - 1 : footAt) < soles - ON_ROW && t.solid(px, py)) covered++;
        }
      }
      if (covered < COVERED) continue;
      const own = pulls.some((d) => {
        const dx = d.x - ART_PX;
        if (dx < t.x0 - 4 || dx > t.x0 + t.w + 4) return false;
        return t.kit ? d.front !== undefined && Math.abs(d.front - ART_PX - t.foot) < 12 : Math.abs(d.y + FOOT_DRAWN - ART_PX - t.foot) <= 14;
      });
      finds.push({ id: t.id, at: [x, soles], under: soles - t.foot, own });
    }
  }
  return { places, finds };
}

/** the props the painted land gives a foot although the map keeps their tile open */
const FOOTED = side<{ feet: string[] }>('rests').feet;

test.skip('the two posts at the arch are not drawn over whoever stands in front of them, and without a foot of their own they are', () => {
  const now = pulled(bundle, POSTS).finds;
  expect(now.filter((f) => !f.own), 'drawn over her by a neighbour’s foot').toEqual([]);
  expect(now.filter((f) => f.under > BESIDE), 'held behind the post by its own foot further than beside it').toEqual([]);
  expect(pulled(bundle, POSTS, []).finds.filter((f) => !f.own).length).toBeGreaterThan(1);
}, 120_000);

/** The things that name their row and stood before her although her soles were past it; a sign's board hangs behind its post, and before the post's row it may cover her. */
const PAST: readonly (readonly [id: string, what: string, row: number])[] = [
  ['6a15227aab4d house', 'the corner of the small house by the square', 227], ['8156151fc07c rock', 'the west street lamp', 250], ['21d514131160 rock', 'the east street lamp', 250], ['core/town-sign-board', 'the board of the town’s sign', 256],
  ['core/ember-camp', 'the ring of the traveller’s fire', 960],
];
test('whoever has their soles past the row of the house, a street lamp, the sign or the fire is drawn before it, and with the rule off they are not', () => {
  const ids = PAST.map(([id]) => id);
  const covered = (past: number) => {
    const { finds } = pulled(bundle, ids, FOOTED, past);
    return PAST.map(([id, what, row]) => `${what}: ${finds.filter((f) => f.id === id && f.at[1] > row).length}`);
  };
  expect(covered(SOLE_DRAWN)).toEqual(PAST.map(([, what]) => `${what}: 0`));
  const off = covered(-Infinity);
  console.log(`with the rule off, ${off.join(', ')}`);
  for (const line of off) expect(line).not.toMatch(/: 0$/);
}, 120_000);

test('a neighbour’s foot draws no thing over her but the ones known, and at no more places', () => {
  const { places, finds } = pulled(bundle);
  expect(places).toBeGreaterThan(150_000);
  const others = finds.filter((f) => !f.own);
  const count = new Map<string, number>();
  for (const f of others) count.set(f.id, (count.get(f.id) ?? 0) + 1);
  const fresh = [...count].filter(([id]) => !KNOWN.includes(id)).map(([id, n]) => `${id}: ${n} places, one at ${others.find((f) => f.id === id)!.at}`);
  expect(fresh, 'look at each: a foot of its own, or a name on the list').toEqual([]);
  console.log(`${others.length} places at ${count.size} things`);
  expect(KNOWN.filter((id) => !count.has(id)), 'mended: take the name off the list').toEqual([]);
  expect(others.length).toBeLessThanOrEqual(PLACES);
}, 120_000);

describe.skip('the posts stop a body and leave the way through the arch open', () => {
  const setUp = (footed: readonly string[]) => {
    const start = step(bundle, newState(bundle, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!start.ok) throw new Error(start.error);
    const discs = kitFeetOf(bundle, readFoot(bundle), {}, footed)({ tick: 0, state: start.state } as never, trunkDiscsOf([...scene.feet, ...trees, ...lines], 1, 1));
    return { state: start.state, discs: discs.filter((d) => d.x > 1000 && d.x < 1900 && d.y > 400 && d.y < 1100) };
  };

  test('the map lets a jump from 20,11 land on 21,11, and the tile map goes from 20,11 to 23,11 in 5 steps at most', () => {
    const { state } = setUp(FOOTED);
    const tile = makeWalkable(bundle);
    // on the painted land the middle of 21,11 lies on the drawn feet of the ruin's ring, so the scene's own test refuses this hop there, with the posts' feet or without them
    expect(jumpTarget(bundle, tile, new Map(), { pos: [20, 11], tick: 0, state, facing: 'right' })).toEqual([21, 11]);
    const steps = new Map([['20,11', 0]]);
    for (const at of steps.keys()) {
      const [x, y] = at.split(',').map(Number) as [number, number];
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) if (!steps.has(`${nx},${ny}`) && tile(nx, ny, state.player)) steps.set(`${nx},${ny}`, steps.get(at)! + 1);
    }
    expect(steps.get('23,11')).toBeLessThanOrEqual(5);
  });

  test('a jump from a walk or a run loses no landing but those that end on a post or fly through one', () => {
    const [before, now] = [setUp([]), setUp(FOOTED)];
    const posts = now.discs.filter((d) => !before.discs.some((o) => o.x === d.x && o.y === d.y && o.r === d.r));
    expect(posts.length).toBeGreaterThan(1);
    const { state } = now;
    const feet = makeWalkable(bundle, true);
    const tile = makeWalkable(bundle);
    const under = (x: number, y: number) => feet(x, y, state.player);
    const s = { pos: [20, 11] as [number, number], tick: 0, state };
    const walk: Open = (x, y, from) => canEnter(bundle, feet, new Map(), s, x, y, from, true);
    const ground = (discs: readonly Disc[]): FlightGround => ({ rule: flightRule(bundle, under), air: (x, y) => under(x, y) || isGap(bundle, x, y), walk, land: (x, y) => tile(x, y, state.player), shut: () => false, discs });
    const odd: string[] = [];
    for (const gait of ['walk', 'run'] as const) {
      let [had, has, lost] = [0, 0, 0];
      for (let x = 1180; x <= 1560; x += 10) for (let y = 706; y <= 830; y += 6) {
        if (!boxFree(x, y, walk, now.discs)) continue;
        for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
          const way = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)] as const;
          const [a, b] = [before, now].map((l) => planFlight(ground(l.discs), [x, y], way, ART_PX / gaitStepMs(bundle, state, gait), bundle.params.jump.air_ms));
          if (a) had++;
          if (b) has++;
          if (!a || b) continue;
          lost++;
          const far = Math.hypot(a.to[0] - x, a.to[1] - y);
          const atPost = posts.some((d) => {
            const t = Math.max(0, Math.min(far, (d.x - x) * way[0] + (d.y - y) * way[1]));
            return Math.hypot(x + way[0] * t - d.x, y + way[1] * t - d.y) < d.r + FOOT_RADIUS;
          });
          if (!atPost) odd.push(`${gait} ${x},${y} by ${dx},${dy} landed ${a.to.map(Math.round)}`);
        }
      }
      console.log(`landings at a ${gait}: ${had} without the posts' feet, ${has} with them, ${lost} lost`);
      expect(had).toBeGreaterThan(300);
    }
    expect(odd).toEqual([]);
  });
});

/** RIG: standing places where a straight upright side of what is drawn over her crosses her. */
for (const plain of [false, true]) test(`RIG straight sides over her ${plain}`, () => {
  console.log(`RIG BODY ${plain ? 'a box 18 x 48 on the soles' : 'the drawn sheet'}`);
  const RUN = 12;
  // the body as the game draws and samples it: the first frame of the race's sheet at the body's factor (painted.ts figScale)
  const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_down.png'));
  const K = BODY_ART_PX;
  const PTS = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, K);
  let low = -1;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (sheet.data[(y * sheet.width + x) * 4 + 3]! > 0) low = y;
  const HALF = 15, TALL = 56;
  const W0 = 2 * HALF + 3;
  const bodyAt = Array.from({ length: W0 * TALL }, (_, q) => {
    if (plain) return Math.abs((q % W0) - HALF - 1) <= 9 && TALL - Math.floor(q / W0) <= 48;
    const sx = Math.floor(((q % W0) - HALF - 1 + 0.5) / K + 64), sy = Math.floor(low + 1 - (TALL - Math.floor(q / W0) - 0.5) / K);
    return sx >= 0 && sx < 128 && sy >= 0 && sy < 128 && sheet.data[(sy * sheet.width + sx) * 4 + 3]! > 0;
  });
  const bodyPx = bodyAt.filter(Boolean).length;
  const start = step(bundle, newState(bundle, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(bundle, true);
  const open: Open = (x, y) => walkable(x, y, { restored: [], camp: [] });
  const discs = kitFeetOf(bundle, readFoot(bundle), {}, FOOTED)({ tick: 0, state: start.state } as never, landDiscs(1, 1)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => scene.feet], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const things = [...painted, ...kitThings(bundle)];
  const beside = bucket(things, (t) => [t.x0 - HALF, t.y0, t.x0 + t.w + HALF, t.y0 + t.h + TALL]);
  const seen = new Set<number>();
  const queue: [number, number][] = [[(bundle.map.spawn.x + 0.5) * ART_PX, (bundle.map.spawn.y + 0.5) * ART_PX]];
  const W = 2 * HALF + 3;
  const mask = new Int32Array(W * TALL);
  let places = 0;
  let overAny = 0;
  const ends = new Map<string, [number, number, number, string[]]>();
  const missed = new Map<string, number>();
  const hits: { id: string; at: [number, number]; run: number; share: number; col: number }[] = [];
  while (queue.length) {
    const [bx, by] = queue.pop()!;
    const k = bx * 10_000 + by;
    if (seen.has(k)) continue;
    seen.add(k);
    const around = near(bx, by);
    if (!boxFree(bx, by, open, around)) continue;
    places++;
    queue.push([bx + STEP, by], [bx - STEP, by], [bx, by + STEP], [bx, by - STEP]);
    const [x, soles] = [bx - ART_PX, by + SOLE_DRAWN - ART_PX];
    const row = Math.min(soles, Math.max(by + FOOT_DRAWN - ART_PX, behindTrunk(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) + FOOT_DRAWN - ART_PX - 4, beforePiece(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) - ART_PX)) + 1;
    mask.fill(0);
    let any = false;
    for (const [ti, t] of beside(x, soles).entries()) {
      if (t.line && t.foot + 1 > row - 2.6 && inFrontOfLine(t.line, Math.max(0, x - t.x0 - 16), Math.min(t.w, x - t.x0 + 16), Math.floor(row - 1 - t.y0))) continue;
      for (let i = 0; i < W; i++) for (let j = 0; j < TALL; j++) {
        const [px, py] = [x - HALF - 1 + i - t.x0, soles - TALL + j - t.y0];
        if (px < 0 || py < 0 || px >= t.w || py >= t.h || t.row(px, py) <= row || !t.solid(px, py)) continue;
        mask[j * W + i] = ti + 1;
        any = true;
      }
    }
    if (!any) continue;
    overAny++;
    let body = 0;
    for (let j = 0; j < TALL; j++) for (let i = 1; i < W - 1; i++) if (mask[j * W + i] && bodyAt[j * W + i]) body++;
    const share = body / bodyPx;
    // the longest upright side of the whole cover, two columns or more inside her
    let best: { run: number; t: number; col: number } | undefined;
    for (let i = 3; i < W - 3; i++) {
      let run = 0;
      let was = 0;
      for (let j = 0; j < TALL; j++) {
        const [a, b] = [mask[j * W + i - 1]!, mask[j * W + i]!];
        const dir = !bodyAt[j * W + i - 1] || !bodyAt[j * W + i] ? 0 : a && !b ? 1 : b && !a ? 2 : 0;
        run = dir && dir === was ? run + 1 : dir ? 1 : 0;
        was = dir;
        if (run > (best?.run ?? 0)) best = { run, t: a || b, col: i };
      }
    }
    if (best && best.run >= RUN && share < 0.55) {
      const id = beside(x, soles)[best.t - 1]!.id.split(' ')[0]!;
      const listed = CUT_SIDES[id];
      const th = beside(x, soles)[best.t - 1]!;
      if (listed) {
        const e = ends.get(id) ?? [0, 0, 0, []];
        const edge = best.col + x - HALF - 1 === th.x0 || best.col + x - HALF - 1 === th.x0 + th.w;
        const foot = row - 1;
        const pts = PTS.map(([dx, up]): [number, number] => [x + dx, foot - up]);
        const n = pts.filter(([px, py]) => { const [a, b] = [Math.floor(px - th.x0), Math.floor(py - th.y0)]; return a >= 0 && b >= 0 && a < th.w && b < th.h && th.solid(a, b); }).length;
        const crosses = cutSideCrosses(listed, drawnBody(x, soles, 1, 1), th.x0, th.y0, th.w, 1);
        const before = n >= 2 && cutSideCrosses(listed, pointBox(pts), th.x0, th.y0, th.w, 1);
        const opens = crosses;
        if (edge && !before) missed.set(id, (missed.get(id) ?? 0) + 1);
        const why = `rows ${best.run} col ${best.col - HALF - 1} foot ${foot - soles} n ${n} ${crosses}`;
        e[0]++;
        if (edge) e[1]++;
        if (edge && !opens) { e[2]++; }
        if (edge) e[3].push(`${x},${soles}${opens ? '' : ` WHOLE (${why})`}`);
        ends.set(id, e);
      }
    }
    if (best && best.run >= RUN) hits.push({ id: beside(x, soles)[best.t - 1]!.id, at: [x, soles], run: best.run, share, col: best.col });
  }
  console.log(`RIG places ${places}, something over her at ${overAny}, a straight side of ${RUN} px or more at ${hits.length}; of those under 0.55 covered ${hits.filter((h) => h.share < 0.55).length}`);
  console.log(`RIG missed at e230b460e ${JSON.stringify([...missed])}`);
  for (const [id, e] of ends) console.log(`RIG listed ${id}: straight ${e[0]}, on the box side ${e[1]}, still whole with the mend ${e[2]} ${e[3].join(' | ')}`);
  for (const min of [12, 16, 20, 24, 30]) console.log(`RIG run >= ${min}: ${hits.filter((h) => h.run >= min).length}, not hidden ${hits.filter((h) => h.run >= min && h.share < 0.55).length}`);
  const by = new Map<string, { n: number; clear: number; run: number; at: [number, number] }>();
  for (const h of hits) {
    const q = by.get(h.id) ?? { n: 0, clear: 0, run: 0, at: h.at };
    q.n++;
    if (h.share < 0.55) q.clear++;
    if (h.run > q.run && h.share < 0.55) { q.run = h.run; q.at = h.at; }
    by.set(h.id, q);
  }
  for (const [id, q] of [...by].sort((a, b) => b[1].clear - a[1].clear)) console.log(`RIG cut ${id}: ${q.clear} places (${q.n} with the hidden ones), longest ${q.run}, at ${q.at}`);
}, 900_000);
