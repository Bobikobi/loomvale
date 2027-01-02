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
import { bodyGroundOf } from '../src/body-ground';
import { beforePiece, behindTrunk } from '../src/contact';
import { T } from '../src/config';
import { FIRE_LOOKS } from '../src/fires';
import { drawingAt, emptyOf } from '../src/nodedrawing';
import { firstRow } from '../src/map-shift';
import { mirroredAt } from '../src/plantlook';
import { ROW_HELD, airRow, resourceRow, rowRise } from '../src/prop-depth';
import { type FlightGround, flightAt, planFlight } from '../src/flight';
import { type Foot, footOf, kitFeetOf, trunkRef } from '../src/kit-feet';
import { type BlocksFile, blockFeet, landDiscs, plateFeet, standingBlocks } from '../src/painted-blocks';
import { type PieceHeight, footRowAt, heightOf, inFrontOfLine, parseHeights } from '../src/painted-heights';
import { groundMap, parseStands } from '../src/painted-stand';
import type { StreamUnitMeta } from '../src/painted-stream';
import { ART_PX, BODY_BOX, type Disc, FOOT_DRAWN, type Open, FOOT_RADIUS, SOLE_DRAWN, boxFree, canEnter, jumpTarget, trunkDiscsOf } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { paintedOakAt } from './helpers/painted-oaks';

/** the world row the scene's first row lies on, px */
const TOP = (1 + PAINTED_TOP_ROWS) * ART_PX;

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
  'core/town-sign-board', 'bf4c46782006 rock', '4a68e83e3149 bush', 'b496c80983de bush',
  '2a86a1abd523 rock', 'e01231185d22 rock', 'fe96e6834095 bush',
  '64f30154408a ruin', 'fcf41da0b6f5 rock',
  '0dd395507a18 ruin', '04bfb7f4c92f rock',
  '4ccd47cacfe1 ruin',
  'a2f5e5ac948c oak', 'core/base-kit:props/grass_tall 10,31', 'ee1b4744ea2a bush', 'ae20542de8d5 rock', '99d16a821ea1 rock',
  // the hall's east wall, over the arm of whoever stands behind the loose block beside it (26.12)
  'a10c0da12af2 ruin',
  // cut whole (28.12), each covered her at the same place before: the stone by the log 25 px of her and 51 now, the ruin's stones 91 and 121, their foot 18 px lower
  'ab51e77660d5 rock', '61cdf0a31e5b ruin',
];
/** the places in all, of about 166,700 */
const PLACES = 64;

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
  // the trees taken out of the land are not drawn
  const out = new Set(side<BlocksFile>('blocks').gone?.pieces);
  return scene.objects.flatMap((o, i): Thing[] => {
    const [u, sx, sy] = scene.tiles.pieces[i]!;
    const sheet = sheets[u];
    if (!sheet || o.masspart) return [];
    const id = pieces.pieces[String(i)]!;
    if (out.has(id)) return [];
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
    const look = FIRE_LOOKS[p.sprite];
    const bottom = (p.y + (p.h ?? 1)) * ART_PX - TOP + (look?.dy ?? 0) * (ART_PX / T);
    const cx = (p.x + (p.w ?? 1) / 2 - 1) * ART_PX + (look?.dx ?? 0) * (ART_PX / T);
    return [{
      id: p.id ?? `${p.sprite} ${p.x},${p.y}`, x0: Math.round(cx - w / 2), y0: bottom - h, w, h, foot: bottom - foot.below, kit: true,
      footAt: () => undefined,
      solid: (px, py) => f.data[(Math.floor(py / f.scale) * f.w + Math.floor(px / f.scale)) * 4 + 3]! >= 128,
      row: () => bottom,
    }];
  });
}

/** The trees to fell as they stand, or in the drawing `stage` names (a stump, a young tree), each sorting by the row the game gives it (`resourceRow`). */
function treesToFell(b: Bundle, stage?: (r: Bundle['resources'][string], standing: string) => string | undefined): Thing[] {
  return Object.entries(b.instances).flatMap(([id, inst]): Thing[] => {
    const r = inst.kind === 'resource' ? b.resources[inst.source] : undefined;
    const standing = r?.solid ? drawingAt(b, id)! : undefined;
    const ref = r && standing && stage ? stage(r, standing) : standing;
    const foot = r && standing && ref && readFoot(b)(trunkRef(r, standing, ref));
    if (!r || !ref || !foot) return [];
    const f = frameOf(b, ref);
    const [w, h] = [Math.round(f.w * f.scale), Math.round(f.h * f.scale)];
    const bottom = (inst.y + 1) * ART_PX - TOP;
    const flip = mirroredAt(r.sprite.split('/').pop()!, inst.x, inst.y - firstRow(b.map));
    const row = resourceRow(true, bottom, rowRise(id, foot.below));
    return [{
      id, x0: Math.round((inst.x - 0.5) * ART_PX - w / 2), y0: bottom - h, w, h, foot: bottom - foot.below, kit: true, footAt: () => undefined, row: () => row,
      solid: (px, py) => f.data[(Math.floor(py / f.scale) * f.w + Math.floor((flip ? w - 1 - px : px) / f.scale)) * 4 + 3]! >= 128,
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

/** The row her own may not pass at a body point, on the scene's rows, by the game's own rules (`sortPlayer`): she sorts by her soles, or by this where it is less. */
const capAt = (bx: number, by: number, discs: readonly (Disc & { front?: number })[], past: number): number =>
  Math.max(by + FOOT_DRAWN, behindTrunk(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, past) + FOOT_DRAWN - 4, beforePiece(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, past)) - TOP;

/** Every place of the walk where a thing covers her from behind her soles because a foot drew her row up; `only`: things looked at; `past`: how far under her body her soles count as past a thing's row (-Infinity: the rule off). */
function pulled(b: Bundle, only?: readonly string[], footed: readonly string[] = FOOTED, past = SOLE_DRAWN, stand?: readonly Thing[], onBodyGround = false): { places: number; finds: Find[] } {
  const start = step(b, newState(b, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(b, true);
  const land: Open = (x, y) => walkable(x, y, { restored: [], camp: [] });
  const ground = onBodyGround ? bodyGroundOf(b, walkable) : undefined;
  const open: Open = (x, y, from) => land(x, y, from) || ground?.beside(x, y) !== undefined;
  const discs = kitFeetOf(b, readFoot(b), {}, footed, paintedOakAt(b))({ tick: 0, state: start.state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => plateFeet(side<BlocksFile>('blocks'), scene.feet)], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const things = stand ?? [...painted, ...kitThings(b)].filter((t) => !only || only.includes(t.id));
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
    const [x, soles] = [bx - ART_PX, by + SOLE_DRAWN - TOP];
    const cap = capAt(bx, by, around, past);
    // of the trees to fell (`stand`) also where nothing holds her: her own soles are her row there
    if (soles <= cap && !stand) continue;
    const row = Math.min(soles, cap) + 1;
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
        return t.kit ? d.front !== undefined && Math.abs(d.front - TOP - t.foot) < 12 : Math.abs(d.y + FOOT_DRAWN - TOP - t.foot) <= 14;
      });
      finds.push({ id: t.id, at: [x, soles], under: soles - t.foot, own });
    }
  }
  return { places, finds };
}

/** the props the painted land gives a foot although the map keeps their tile open */
const FOOTED = side<{ feet: string[] }>('rests').feet;

test('the two posts at the arch are not drawn over whoever stands in front of them, and without a foot of their own they are', () => {
  const now = pulled(bundle, POSTS).finds;
  expect(now.filter((f) => !f.own), 'drawn over her by a neighbour’s foot').toEqual([]);
  expect(now.filter((f) => f.under > BESIDE), 'held behind the post by its own foot further than beside it').toEqual([]);
  expect(pulled(bundle, POSTS, []).finds.filter((f) => !f.own).length).toBeGreaterThan(1);
}, 120_000);

test('a tree to fell is not drawn over whoever has their soles past its drawn foot', () => {
  const trees = treesToFell(bundle);
  expect(trees.length).toBeGreaterThan(10);
  const { finds } = pulled(bundle, undefined, FOOTED, SOLE_DRAWN, trees);
  const at = new Map<string, string[]>();
  for (const f of finds) at.set(f.id, [...(at.get(f.id) ?? []), `${f.at}+${f.under.toFixed(0)}`]);
  console.log(`trees to fell drawn over her with her soles past their foot: ${finds.length} places at ${at.size} of ${trees.length}; ${[...at].map(([id, l]) => `${id} ${l.length} ${l.slice(0, 4).join(' ')}`).join('; ')}`);
  // the one left: a painted trunk beside core/oak-trees#12 holds her row up there, as with the things in KNOWN
  expect(finds.filter((f) => ROW_HELD[f.id] === undefined).length).toBeLessThanOrEqual(1);
  // beside the trees whose row is held (ROW_HELD) she is covered as before the rule, at fewer places
  expect(finds.length).toBeLessThanOrEqual(20);
}, 120_000);

test('a tree to fell keeps its place before what stands in front of its drawn foot: ROW_HELD is what the land says', () => {
  const trees = treesToFell(bundle);
  const others = [...painted, ...kitThings(bundle), ...trees];
  const held: Record<string, number> = {};
  for (const t of trees) {
    const [foot, edge] = [t.foot, t.y0 + t.h];
    let high = foot;
    for (const p of others) {
      if (p === t) continue;
      for (let y = Math.max(t.y0, p.y0); y < Math.min(edge, p.y0 + p.h); y++) for (let x = Math.max(t.x0, p.x0); x < Math.min(t.x0 + t.w, p.x0 + p.w); x++) {
        const r = p.row(x - p.x0, y - p.y0);
        if (r > high && r <= edge && t.solid(x - t.x0, y - t.y0) && p.solid(x - p.x0, y - p.y0)) high = r;
      }
    }
    // the tree's row lies at least one px past the other's, or on its own edge as before
    if (high > foot) held[t.id] = Math.max(0, edge - Math.floor(high) - 1);
  }
  expect(held).toEqual(ROW_HELD);
  // and its stump and every stage of its way back, in the row the game gives them: nothing it stood before on its tile's edge is drawn over it now
  const cut: string[] = [];
  let seen = 0;
  for (const stage of [emptyOf, ...[0, 1, 2, 3].map((i) => (r: Bundle['resources'][string]) => r.growth?.[i])]) {
    for (const t of treesToFell(bundle, stage)) {
      seen++;
      const [row, edge] = [t.row(0, 0), t.y0 + t.h];
      for (const p of others) {
        if (p.id === t.id) continue;
        let n = 0;
        for (let y = Math.max(t.y0, p.y0); y < Math.min(edge, p.y0 + p.h); y++) for (let x = Math.max(t.x0, p.x0); x < Math.min(t.x0 + t.w, p.x0 + p.w); x++) {
          const r = p.row(x - p.x0, y - p.y0);
          if (r > row && r <= edge && t.solid(x - t.x0, y - t.y0) && p.solid(x - p.x0, y - p.y0)) n++;
        }
        if (n) cut.push(`${t.id} ${t.w}x${t.h} under ${p.id}: ${n} px`);
      }
    }
  }
  expect(seen).toBeGreaterThan(trees.length);
  expect(cut).toEqual([]);
}, 120_000);

/** The things that name their row and stood before her although her soles were past it; a sign's board hangs behind its post, and before the post's row it may cover her. */
const PAST: readonly (readonly [id: string, what: string, row: number])[] = [
  ['6a15227aab4d house', 'the corner of the small house by the square', 229], ['8156151fc07c rock', 'the west street lamp', 250], ['21d514131160 rock', 'the east street lamp', 250], ['core/town-sign-board', 'the board of the town’s sign', 256],
];
test('whoever has their soles past the row of the house, a street lamp or the sign is drawn before it, and with the rule off they are not', () => {
  const ids = PAST.map(([id]) => id);
  const covered = (past: number) => {
    // the ground before the small house by the square is a shut tile her body walks on (body-ground.json)
    const { finds } = pulled(bundle, ids, FOOTED, past, undefined, true);
    return PAST.map(([id, what, row]) => `${what}: ${finds.filter((f) => f.id === id && f.at[1] > row).length}`);
  };
  expect(covered(SOLE_DRAWN)).toEqual(PAST.map(([, what]) => `${what}: 0`));
  const off = covered(-Infinity);
  console.log(`with the rule off, ${off.join(', ')}`);
  for (const line of off) expect(line).not.toMatch(/: 0$/);
}, 120_000);

/**
 * Every jump from a walk or a run (eight ways, from an 8 px grid of the free places round the things `ids`), frame by frame at 60 a second: how often a thing that touches her drawing changes from
 * before her to behind her or back. `back`: jumps that leave and land on one side of the thing's row and still change; `twice`: jumps across the row that change more than once. `held`: her row goes from the
 * take-off's to the landing's and never back (`airRow`), as in the game; without it her row in the air is the feet's alone, which was the rule before.
 */
function jumps(ids: readonly string[], held: boolean): { flights: number; back: string[]; twice: string[]; crossed: number } {
  const start = step(bundle, newState(bundle, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const { state } = start;
  const [feet, tile] = [makeWalkable(bundle, true), makeWalkable(bundle)];
  const under = (x: number, y: number) => feet(x, y, state.player);
  const s = { pos: [0, 0] as [number, number], tick: 0, state };
  const walk: Open = (x, y, from) => canEnter(bundle, feet, new Map(), s, x, y, from, true);
  const discs = kitFeetOf(bundle, readFoot(bundle), {}, FOOTED, paintedOakAt(bundle))({ tick: 0, state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => plateFeet(side<BlocksFile>('blocks'), scene.feet)], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const FAR = 3 * ART_PX;
  const out = { flights: 0, back: [] as string[], twice: [] as string[], crossed: 0 };
  for (const t of [...painted, ...kitThings(bundle)].filter((q) => ids.includes(q.id))) {
    const [cx, cy] = [t.x0 + t.w / 2 + ART_PX, t.foot + TOP - SOLE_DRAWN];
    const around = discs.filter((d) => Math.abs(d.x - cx) < t.w / 2 + 2 * FAR && Math.abs(d.y - cy) < 2 * FAR);
    const ground: FlightGround = { rule: flightRule(bundle, under), air: (x, y) => under(x, y) || isGap(bundle, x, y), walk, land: (x, y) => tile(x, y, state.player), shut: () => false, discs: around };
    const row = Math.max(...Array.from({ length: t.w * t.h }, (_, i) => (t.solid(i % t.w, Math.floor(i / t.w)) ? t.row(i % t.w, Math.floor(i / t.w)) : -1)));
    const touches = (x: number, soles: number): boolean => {
      let n = 0;
      for (let px = Math.max(0, Math.ceil(x - HALF - t.x0)); px <= Math.min(t.w - 1, x + HALF - t.x0); px++) for (let py = Math.max(0, Math.ceil(soles - TALL - t.y0)); py < Math.min(t.h, soles - t.y0); py++) if (t.solid(px, py) && ++n >= COVERED) return true;
      return false;
    };
    const rowAt = (x: number, y: number, past = SOLE_DRAWN): number => Math.min(y + SOLE_DRAWN - TOP, capAt(x, y, around, past));
    const before = (at: number): boolean => at + 1 >= row;
    for (const gait of ['walk', 'run'] as const) {
      const speed = ART_PX / gaitStepMs(bundle, state, gait);
      for (let x = STEP * Math.floor((cx - t.w / 2 - ART_PX) / STEP); x <= cx + t.w / 2 + ART_PX; x += 2 * STEP) for (let y = STEP * Math.floor((cy - 1.5 * ART_PX) / STEP); y <= cy + 1.5 * ART_PX; y += 2 * STEP) {
        if (!boxFree(x, y, walk, around)) continue;
        for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
          const f = planFlight(ground, [x, y], [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)], speed, bundle.params.jump.air_ms);
          if (!f) continue;
          out.flights++;
          const land = rowAt(...f.to);
          let air = rowAt(x, y);
          const first = before(air);
          let [was, changes, seen] = [first, 0, false];
          for (let gone = 1000 / 60; ; gone += 1000 / 60) {
            const landed = gone >= f.ms;
            const [bx, by] = flightAt(f, gone);
            const k = Math.min(1, gone / f.ms);
            air = held ? airRow(air, rowAt(bx, by), land) : rowAt(bx, by, -Infinity);
            const now = before(landed ? land : air);
            // the drawing rides the arc, 18 art px high at its top
            if (now !== was) {
              changes++;
              seen ||= touches(bx - ART_PX, by + SOLE_DRAWN - TOP - 18 * 4 * k * (1 - k));
            }
            was = now;
            if (landed) break;
          }
          // an end on the row itself lies on neither side
          if (!seen || [y, f.to[1]].some((v) => Math.abs(v + SOLE_DRAWN - TOP - row) < ON_ROW_ITSELF)) continue;
          const sides = [y, f.to[1]].map((v) => v + SOLE_DRAWN - TOP > row - 1);
          const at = `${t.id}: ${gait} from ${x},${y} by ${dx},${dy} to ${f.to.map(Math.round)}, ${changes} changes`;
          if (sides[0] !== sides[1]) {
            out.crossed++;
            if (changes > 1) out.twice.push(at);
          } else if (first === was || changes > 1) out.back.push(at);
        }
      }
    }
  }
  return out;
}
test('the row held between the take-off and the landing mends what the feet alone changed back and forth beside the lamps, the house, the sign and the statue', () => {
  const ids = [...PAST.map(([id]) => id), 'core/stag'];
  const [off, now] = [jumps(ids, false), jumps(ids, true)];
  console.log(`${now.flights} jumps; to one side and back in the air: ${off.back.length} with the rule off in the air, ${now.back.length} with it; across: ${off.crossed} and ${now.crossed}, more than one change ${off.twice.length} and ${now.twice.length}`);
  expect(now.flights).toBeGreaterThan(1000);
  expect(off.back.length).toBeGreaterThan(0);
  expect(now.back).toEqual([]);
  expect(now.twice).toEqual([]);
}, 240_000);

/** Held there by a neighbour the trunk rule does not reach: a drawn line (5345's rock, 4696's scarecrow fence, 3ffd's hut rail), or a kit oak or plant, whose row is its tile's lower edge and not its drawn foot. */
const BY_A_NEIGHBOUR: readonly string[] = ['5345f076efef oak', '9d08d6b4f419 oak', '46965e905219 oak', '3ffdf8c06d95 bush'];
/** the whole land walked with nothing left out, once for the two tests that read it */
let whole: ReturnType<typeof pulled> | undefined;
const wholeLand = (): ReturnType<typeof pulled> => (whole ??= pulled(bundle));

/** Close beside a trunk her body can be north of its circle with her soles past its foot; the tree was drawn over her there, as at the small oak at tile 25,15. Up to 4 px past it a second trunk right in front may still hold her. */
test('beside a painted trunk whoever has their soles past its foot is drawn before the tree', () => {
  const held = wholeLand().finds.filter((f) => f.own && f.under > 4 && /^[0-9a-f]{12} (oak|pine|snag|bush)$/.test(f.id));
  const count = new Map<string, number>();
  for (const f of held) count.set(f.id, (count.get(f.id) ?? 0) + 1);
  console.log(`behind their own trunk with the soles past its foot: ${held.length} places at ${count.size} things; ${[...count].slice(0, 30).map(([id, n]) => `${id} ${n} ${held.find((f) => f.id === id)!.at}`).join('; ')}`);
  expect([...count.keys()].filter((id) => !BY_A_NEIGHBOUR.includes(id)), 'behind a tree by its own trunk').toEqual([]);
  expect(BY_A_NEIGHBOUR.filter((id) => !count.has(id)), 'mended: take the name off the list').toEqual([]);
  expect(held.length).toBeLessThanOrEqual(13);
}, 120_000);

test('a neighbour’s foot draws no thing over her but the ones known, and at no more places', () => {
  const { places, finds } = wholeLand();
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

describe('the posts stop a body and leave the way through the arch open', () => {
  const setUp = (footed: readonly string[]) => {
    const start = step(bundle, newState(bundle, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!start.ok) throw new Error(start.error);
    const discs = kitFeetOf(bundle, readFoot(bundle), {}, footed, paintedOakAt(bundle))({ tick: 0, state: start.state } as never, trunkDiscsOf([...plateFeet(side<BlocksFile>('blocks'), scene.feet), ...trees, ...lines], 1, 1 + PAINTED_TOP_ROWS));
    return { state: start.state, discs: discs.filter((d) => d.x > 1000 && d.x < 1900 && d.y > 720 && d.y < 1420) };
  };

  test('the map lets a jump from 20,16 land on 21,16, and the tile map goes from 20,16 to 23,16 in 5 steps at most', () => {
    const { state } = setUp(FOOTED);
    const tile = makeWalkable(bundle);
    // on the painted land the middle of 21,16 lies on the drawn feet of the ruin's ring, so the scene's own test refuses this hop there, with the posts' feet or without them
    expect(jumpTarget(bundle, tile, new Map(), { pos: [20, 16], tick: 0, state, facing: 'right' })).toEqual([21, 16]);
    const steps = new Map([['20,16', 0]]);
    for (const at of steps.keys()) {
      const [x, y] = at.split(',').map(Number) as [number, number];
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) if (!steps.has(`${nx},${ny}`) && tile(nx, ny, state.player)) steps.set(`${nx},${ny}`, steps.get(at)! + 1);
    }
    expect(steps.get('23,16')).toBeLessThanOrEqual(5);
  });

  test('a jump from a walk or a run loses no landing but those that end on a post or fly through one', () => {
    const [before, now] = [setUp([]), setUp(FOOTED)];
    const posts = now.discs.filter((d) => !before.discs.some((o) => o.x === d.x && o.y === d.y && o.r === d.r));
    expect(posts.length).toBeGreaterThan(1);
    const { state } = now;
    const feet = makeWalkable(bundle, true);
    const tile = makeWalkable(bundle);
    const under = (x: number, y: number) => feet(x, y, state.player);
    const s = { pos: [20, 16] as [number, number], tick: 0, state };
    const walk: Open = (x, y, from) => canEnter(bundle, feet, new Map(), s, x, y, from, true);
    const ground = (discs: readonly Disc[]): FlightGround => ({ rule: flightRule(bundle, under), air: (x, y) => under(x, y) || isGap(bundle, x, y), walk, land: (x, y) => tile(x, y, state.player), shut: () => false, discs });
    const odd: string[] = [];
    for (const gait of ['walk', 'run'] as const) {
      let [had, has, lost] = [0, 0, 0];
      for (let x = 1180; x <= 1560; x += 10) for (let y = 1026; y <= 1150; y += 6) {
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
