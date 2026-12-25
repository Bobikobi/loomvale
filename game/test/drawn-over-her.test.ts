/**
 * Whoever stands with her soles below a thing's drawn foot is drawn before it. Every place she can reach on the painted valley is walked, her sort row is worked out by the game's own rules
 * (`behindTrunk`, `beforePiece`), and a thing whose pixels cover her there although it stands north of her soles is a find. One cause is counted here: the pull of a NEIGHBOUR's foot. A foot
 * south of her body draws her row up to its own, for the tree she stands behind, and so puts her behind the other things there too.
 * Bad case: the two stone posts at the arch without a foot of their own.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';
import { type Bundle, flightRule, gaitStepMs, isGap, campTile, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readLayer } from '../../tools/src/painted-plate';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { beforePiece, behindTrunk } from '../src/contact';
import { type FlightGround, planFlight } from '../src/flight';
import { drawingAt } from '../src/nodedrawing';
import { mirroredAt } from '../src/plantlook';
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
/** Beside a thing, the thing's own foot may hold her behind it until her soles are this far below it: the walk's own rule at every kit thing, art px. */
const BESIDE = 6;
/** a painted piece under this height sorts by its box and lets her stand in it (scenes/painted.ts) */
const LOW = 26;
const POSTS = ['core/arch-bowl-west', 'core/arch-bowl-east'];
const GREEN = /oak|pine|tree|bush|flower|reed|grass|fern|birch|willow|shrub|plant/;

/** The things a neighbour's pull draws over her today, most of them at one to four places: a foot's width in a corner between two things. A painted thing is named by its picture's id (painted-pieces.ts), which stays when the land is cut again. */
const KNOWN: readonly string[] = [
  'core/town-sign-board', 'bf4c46782006 rock', '4a68e83e3149 bush', 'b28877bf0d1e rock', 'af6a9f77d0ff terrace', '5e3810db742d bush', 'b496c80983de bush',
  'ae7e7be4c14e pine', '8c44c9e53b4e pine', '01836339b7d7 oak', '2a86a1abd523 rock', '21d514131160 rock', '088a28a0ac6b oak', 'e01231185d22 rock', 'fe96e6834095 bush',
  '0a3f1871f1e6 bush', '609ca31b4558 bush', '64f30154408a ruin', 'c094cf6226f7 bush', '631bc3545271 bush', 'fcf41da0b6f5 rock', '0b5fe6aed784 bush', '1171afa2c011 bush',
  '0dd395507a18 ruin', '3a5eb4f95d48 bush', 'e4d645d38815 pine', '5c9c54b21726 rock', '6a15227aab4d house', '04bfb7f4c92f rock', 'core/stag', '5e6387693c21 pine',
  '36f57c8203ee oak', 'ccb4dec087d8 bush', '4ccd47cacfe1 ruin', '37395a1d9281 oak', 'b6ce350b6188 bush', '811750fa0c6a bush', '9d9d67f64a48 bush', 'd90244f13228 bush',
  'a2f5e5ac948c oak', 'core/base-kit:props/grass_tall 10,26', 'eb6c6dcb1c17 oak', 'ee1b4744ea2a bush', 'ae20542de8d5 rock', '8156151fc07c rock', '99d16a821ea1 rock',
  '51d92d735b9a bush', '88018af1cc37 bush', '3d666e38d08d bush', 'f838b384414b bush', 'a6b152951221 rock', 'd860395b2f89 pine', '9e0c31fc5c94 bush',
];
/** the places in all, of about 166,700 */
const PLACES = 165;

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
const readFoot = (b: Bundle) => (ref: string, lying = false): Foot | undefined => {
  const f = frameOf(b, ref);
  return footOf(f.data, f.w, f.h, f.scale, lying);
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

/** the camp's fire in the painted ring, burning: the loop's first frame on its own row (world.ts layRingFire), the ring's stones being painted pieces */
const HEARTH = side<{ hearth: { pieces: string[]; foot: [number, number]; whole: { fire: [number, number] } } }>('rests').hearth;
function ringFire(id: string, k: number, x: number, y: number, row: number): Thing {
  const png = readPng(join(GAME, 'public', 'fx', 'pvfx', 'campfire.png'));
  return { id, x0: Math.round(x - 20 * k), y0: Math.round(y - 50 * k), w: Math.round(40 * k), h: Math.round(56 * k), foot: row, kit: true, footAt: () => undefined, solid: (px, py) => png.data[(Math.floor(py / k) * png.width + Math.floor(px / k)) * 4 + 3]! >= 128, row: () => row };
}
/** what the camp has built adds: its pieces on their tiles, its fire in the ring, and the map's fire burning */
function campThings(b: Bundle, camp: readonly string[]): Thing[] {
  const props = camp.flatMap((id) => { const c = b.camps[id]!; const t = campTile(b, c.slot)!; return c.slot === 'fire' ? [] : [{ id: `camp ${id}`, sprite: c.sprite, x: t[0], y: t[1], w: 1, h: 1 }]; });
  const own = kitThings({ ...b, instances: {}, map: { ...b.map, props: props as never } });
  if (!camp.length) return own;
  const ember = b.map.props.find((p) => p.id === 'core/ember-camp')!;
  const [ex, ey] = [(ember.x + 0.5 - 1) * ART_PX, ember.y * ART_PX];
  return [...own, ringFire('camp core/campfire', 1, ...HEARTH.whole.fire, HEARTH.foot[1]), ringFire('ember-camp burning', 51 / 40, ex, ey, ey)];
}

function kitThings(b: Bundle): Thing[] {
  const nodes = Object.entries(b.instances).flatMap(([id, i]) => {
    const res = i.kind === 'resource' ? b.resources[i.source] : undefined;
    return res ? [{ id: `node ${id}`, sprite: drawingAt(b, id)!, x: i.x, y: i.y, w: 1, h: 1, hazard: undefined, flip: mirroredAt(res.sprite.split('/').pop()!, i.x, i.y) }] : [];
  });
  return [...b.map.props.map((p) => ({ ...p, flip: mirroredAt(p.sprite.split('/').pop()!, p.x, p.y) })), ...nodes].filter((p) => !p.hazard && !/crossing_mark|berries_fallen/.test(p.sprite)).flatMap((p): Thing[] => {
    const f = frameOf(b, p.sprite);
    const foot = readFoot(b)(p.sprite);
    if (!foot) return [];
    const [w, h] = [Math.round(f.w * f.scale), Math.round(f.h * f.scale)];
    const bottom = (p.y + (p.h ?? 1) - 1) * ART_PX;
    return [{
      id: p.id ?? `${p.sprite} ${p.x},${p.y}`, x0: Math.round((p.x + (p.w ?? 1) / 2 - 1) * ART_PX - w / 2), y0: bottom - h, w, h, foot: bottom - foot.below, kit: true,
      footAt: () => undefined,
      solid: (px, py) => f.data[(Math.floor(py / f.scale) * f.w + (p.flip ? f.w - 1 - Math.floor(px / f.scale) : Math.floor(px / f.scale))) * 4 + 3]! >= 128,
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

/** the lines as develop has them: none names a row */
const unmarked = (): BlocksFile => { const f = side<BlocksFile>('blocks'); return { ...f, lines: f.lines.map(({ front: _, ...l }) => l) }; };

/** Every place of the walk where a thing covers her from behind her soles because a foot drew her row up; `only`: things looked at. */
function pulled(b: Bundle, only?: readonly string[], footed: readonly string[] = FOOTED, mode: 'old' | 'data' | 'rule' = 'rule', camp: readonly string[] = []): { places: number; finds: Find[]; rows: Map<string, number>; over(x: number, soles: number, row: number, under?: true): { id: string; n: number; foot: number }[]; tags: Map<string, string> } {
  const start = step(b, newState(b, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y) => walkable(x, y, { restored: [], camp: [...camp] });
  const pieces = side<{ pieces: Record<string, string> }>('pieces').pieces;
  const stones = scene.objects.filter((_, i) => HEARTH.pieces.includes(pieces[String(i)]!));
  if (stones.length !== 2) throw new Error(`ring of ${stones.length}`);
  const hearth = { foot: [HEARTH.foot[0] + ART_PX, HEARTH.foot[1] + ART_PX] as const, ring: { left: ART_PX + Math.min(...stones.map((o) => o.x0)), right: ART_PX + Math.max(...stones.map((o) => o.x0 + o.w)), top: ART_PX + Math.min(...stones.map((o) => o.y0)), bottom: ART_PX + Math.max(...stones.map((o) => o.y0 + o.h)) } };
  const state = { ...start.state, player: { ...start.state.player, camp: [...camp] } };
  const discs = kitFeetOf(b, readFoot(b), hearth, footed)({ tick: 0, state } as never, landDiscs(1, 1)(standingBlocks(mode === 'old' ? unmarked() : side<BlocksFile>('blocks'), [])!, [scene, () => scene.feet], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const deep = mode === 'rule' ? SOLE_DRAWN : -Infinity;
  const rows = new Map<string, number>();
  const tags = new Map<string, string>();
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const things = [...painted, ...kitThings(b), ...campThings(b, camp)].filter((t) => !only || only.includes(t.id));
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
    const cap = Math.max(feet, behindTrunk(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, deep) + FOOT_DRAWN - ART_PX - 4, beforePiece(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, deep) - ART_PX);
    rows.set(`${x},${soles}`, Math.min(soles, cap) + 1);
    if (behindTrunk(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, deep) < Infinity) tags.set(`${x},${soles}`, beforePiece(bx, by, around, BODY_BOX.w / 2, FOOT_DRAWN, deep) > -Infinity ? 'both' : 'behind');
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
      finds.push({ id: t.id, at: [x, soles], under: soles - t.foot, own, covered } as Find);
    }
  }
  const over = (x: number, soles: number, row: number, under?: true) => beside(x, soles).flatMap((t) => {
    if (t.line && t.foot + 1 > row - 2.6 && inFrontOfLine(t.line, Math.max(0, x - t.x0 - 16), Math.min(t.w, x - t.x0 + 16), Math.floor(row - 1 - t.y0))) return [];
    let n = 0;
    for (let px = Math.max(0, x - HALF - t.x0); px <= Math.min(t.w - 1, x + HALF - t.x0); px++) for (let py = Math.max(0, soles - TALL - t.y0); py < Math.min(t.h, soles - t.y0); py++) if ((under ? t.row(px, py) >= 0 && t.row(px, py) <= row : t.row(px, py) > row) && t.solid(px, py)) n++;
    return n < COVERED ? [] : [{ id: t.id, n, foot: t.foot }];
  });
  return { places, finds, rows, over, tags };
}

/** the props the painted land gives a foot although the map keeps their tile open */
const FOOTED = side<{ feet: string[] }>('rests').feet;

test('the two posts at the arch are not drawn over whoever stands in front of them, and without a foot of their own they are', () => {
  const now = pulled(bundle, POSTS).finds;
  expect(now.filter((f) => !f.own), 'drawn over her by a neighbour’s foot').toEqual([]);
  expect(now.filter((f) => f.under > BESIDE), 'held behind the post by its own foot further than beside it').toEqual([]);
  expect(pulled(bundle, POSTS, []).finds.filter((f) => !f.own).length).toBeGreaterThan(1);
}, 120_000);

test('a neighbour’s foot draws no thing over her but the ones known, and at no more places', () => {
  const { places, finds } = pulled(bundle);
  expect(places).toBeGreaterThan(150_000);
  const others = finds.filter((f) => !f.own);
  const count = new Map<string, number>();
  for (const f of others) count.set(f.id, (count.get(f.id) ?? 0) + 1);
  const fresh = [...count].filter(([id]) => !KNOWN.includes(id)).map(([id, n]) => `${id}: ${n} places, one at ${others.find((f) => f.id === id)!.at}`);
  expect(fresh, 'look at each: a foot of its own, or a name on the list').toEqual([]);
  expect(others.length).toBeLessThanOrEqual(PLACES);
}, 120_000);

describe('the posts stop a body and leave the way through the arch open', () => {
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

const FULL = ['core/campfire', 'core/storage-chest'];
test.each([['no camp', []], ['camp with workshop', [...FULL, 'core/workshop']], ['camp with workbench', [...FULL, 'core/workbench']], ['camp with work stone', [...FULL, 'core/work-stone']]] as [string, string[]][])('rig count %s', (name, camp) => {
  const [was, data, now] = [pulled(bundle, undefined, FOOTED, 'old', camp), pulled(bundle, undefined, FOOTED, 'data', camp), pulled(bundle, undefined, FOOTED, 'rule', camp)];
  // the same numbers of the camp's own pieces, and that the walk reaches both sides of each
  for (const t of [...campThings(bundle, camp), ...kitThings(bundle).filter((q) => q.id === 'core/ember-camp')]) {
    const n = (r: typeof was) => r.finds.filter((f) => f.id === t.id);
    const at = [...now.rows].filter(([k]) => { const [x, y] = k.split(',').map(Number) as [number, number]; return Math.abs(x - t.x0 - t.w / 2) < t.w / 2 + HALF && Math.abs(y - t.foot) < 64; });
    const over = (r: typeof was, k: string) => r.over(...(k.split(',').map(Number) as [number, number]), r.rows.get(k)!).some((q) => q.id === t.id);
    console.log(`RIGCAMP ${name} | ${t.id} foot ${t.foot} x ${t.x0}-${t.x0 + t.w}: places near ${at.length}, covers her at ${at.filter(([k]) => over(was, k)).length} -> ${at.filter(([k]) => over(now, k)).length}; finds ${n(was).length} -> ${n(now).length}; ${JSON.stringify(n(was).map((f) => [...f.at, f.under]).slice(0, 12))} -> ${JSON.stringify(n(now).map((f) => [...f.at, f.under]).slice(0, 12))}`);
  }
  const key = (f: Find) => `${f.id} ${f.at}`;
  const had = new Set(was.finds.map(key));
  const out: string[] = [];
  for (const [n, r] of [['was', was], ['data', data], ['now', now]] as const) {
    out.push(`RIG ${n}: places ${r.places}, neighbour ${r.finds.filter((f) => !f.own).length}, own ${r.finds.filter((f) => f.own).length}`);
    for (const id of ['6a15227aab4d house', '93', '94', 'core/town-lantern', 'core/stag', 'core/ember-camp', 'core/town-sign-board', 'core/town-sign']) {
      const f = r.finds.filter((q) => q.id === id || (/^9/.test(id) && q.id.endsWith(' rock') && Math.abs(q.at[0] - (id === '93' ? 1341 : 1533)) < 32 && q.at[1] > 240 && q.at[1] < 290));
      out.push(`RIG ${n} ${id}: ${f.length} ${JSON.stringify(f.map((q) => [q.id.slice(0, 12), ...q.at, q.under, q.own ? 'own' : 'nb', (q as Find & { covered: number }).covered]))}`);
    }
  }
  out.push(`RIG fresh finds: ${JSON.stringify(now.finds.filter((f) => !had.has(key(f))))}`);
  for (const [n, r] of [['data', data], ['now', now]] as const) {
    const changed: string[] = [];
    const odd: string[] = [];
    const tie: string[] = [];
    let rowsOnly = 0;
    for (const [at, row] of r.rows) {
      const before = was.rows.get(at)!;
      if (before === row) continue;
      const [x, soles] = at.split(',').map(Number) as [number, number];
      const [a, b] = [was.over(x, soles, before), r.over(x, soles, row)];
      const gone = a.filter((t) => !b.some((q) => q.id === t.id));
      const come = b.filter((t) => !a.some((q) => q.id === t.id));
      if (!gone.length && !come.length) { rowsOnly++; continue; }
      changed.push(...gone.map((t) => t.id));
      // a thing whose foot is at or below her soles no longer covers her, or one comes over her: wrong
      for (const t of gone) if (t.foot > soles) odd.push(`${t.id} foot ${t.foot} at ${at} no longer covers her (${t.n})`);
      for (const t of gone) if (t.foot <= soles && t.foot >= soles - ON_ROW) tie.push(`${t.id} foot ${t.foot} at ${at} (${t.n})`);
      for (const t of come) odd.push(`${t.id} foot ${t.foot} at ${at} covers her now (${t.n})`);
    }
    const by = new Map<string, number>();
    for (const id of changed) by.set(id, (by.get(id) ?? 0) + 1);
    out.push(`RIG changed ${n}: ${changed.length} thing-places, row moved with no picture change at ${rowsOnly}; odd ${odd.length}: ${JSON.stringify(odd.slice(0, 30))}; on the row itself ${tie.length}: ${JSON.stringify(tie.slice(0, 40))}`, `RIG changed ${n} by thing: ${JSON.stringify([...by].sort((a, b) => b[1] - a[1]))}`);
  }
  // the owner's rule of 13.11: never drawn over a tree whose trunk stands south of her soles
  const tree = new Set(painted.filter((t) => /oak|pine|tree/.test(t.id)).map((t) => t.id));
  for (const [n, r] of [['was', was], ['data', data], ['now', now]] as const) {
    let places = 0;
    const by = new Map<string, number>();
    for (const [at, row] of r.rows) {
      const [x, soles] = at.split(',').map(Number) as [number, number];
      const bad = r.over(x, soles, row, true).filter((t) => (tree.has(t.id) || /oak|pine|dead_tree|-trees/.test(t.id)) && t.foot > soles);
      if (bad.length) places++;
      for (const t of bad) by.set(t.id, (by.get(t.id) ?? 0) + 1);
    }
    out.push(`RIG over a tree ${n}: ${places} places ${JSON.stringify([...by])}`);
  }
  // places right today, to be looked at: behind a trunk, between two things, at a wall
  const pick = (tag: string, want: RegExp) => [...was.tags].filter(([, t]) => t === tag).map(([at]) => at).filter((at) => { const [x, y] = at.split(',').map(Number) as [number, number]; return was.over(x, y, was.rows.get(at)!).some((t) => want.test(t.id) && t.foot >= y - ON_ROW && t.n > 150); });
  for (const [n, tag, want] of [['trunk', 'behind', /oak|pine|tree/], ['tree and rock', 'both', /oak|pine|tree/], ['rock', 'both', /rock/], ['wall', 'behind', /ruin|house|terrace/]] as const) {
    const all = pick(tag, want);
    out.push(`RIG right ${n}: ${all.length} ${JSON.stringify(all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 8)) === 0).slice(0, 9).map((at) => { const [x, y] = at.split(',').map(Number) as [number, number]; return [at, was.over(x, y, was.rows.get(at)!).map((t) => `${t.id}:${t.foot}:${t.n}`)]; }))}`);
  }
  console.log(out.map((l) => l.replace(/^RIG/, `RIG [${name}]`)).join('\n'));
}, 900_000);
