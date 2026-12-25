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
import { beforePiece, behindTrunk } from '../src/contact';
import { drawingAt } from '../src/nodedrawing';
import { mirroredAt } from '../src/plantlook';
import { airRow, resourceRow } from '../src/prop-depth';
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
  'core/town-sign-board', 'bf4c46782006 rock', '4a68e83e3149 bush', 'b28877bf0d1e rock', 'b496c80983de bush',
  '2a86a1abd523 rock', 'e01231185d22 rock', 'fe96e6834095 bush',
  '64f30154408a ruin', 'c094cf6226f7 bush', 'fcf41da0b6f5 rock', '0b5fe6aed784 bush',
  '0dd395507a18 ruin', '5c9c54b21726 rock', '04bfb7f4c92f rock',
  '4ccd47cacfe1 ruin',
  'a2f5e5ac948c oak', 'core/base-kit:props/grass_tall 10,26', 'ee1b4744ea2a bush', 'ae20542de8d5 rock', '99d16a821ea1 rock',
  'a6b152951221 rock',
];
/** the places in all, of about 166,700 */
const PLACES = 77;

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

/** The trees to fell as they stand, each sorting by the row the game gives it (`resourceRow`). */
function treesToFell(b: Bundle): Thing[] {
  return Object.entries(b.instances).flatMap(([id, inst]): Thing[] => {
    const r = inst.kind === 'resource' ? b.resources[inst.source] : undefined;
    const ref = r?.solid ? drawingAt(b, id)! : undefined;
    const foot = ref && readFoot(b)(ref);
    if (!r || !ref || !foot) return [];
    const f = frameOf(b, ref);
    const [w, h] = [Math.round(f.w * f.scale), Math.round(f.h * f.scale)];
    const bottom = inst.y * ART_PX;
    const flip = mirroredAt(r.sprite.split('/').pop()!, inst.x, inst.y);
    const row = resourceRow(true, bottom, foot.below);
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
  Math.max(by + FOOT_DRAWN, behindTrunk(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, past) + FOOT_DRAWN - 4, beforePiece(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, past)) - ART_PX;

import { silhouettePoints } from '../src/painted-silhouette';
const FOOTED = side<{ feet: string[] }>('rests').feet;
const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_down.png'));
// art px at the drawn size (67 sheet rows are 50 art px), as tall as she stands (0.92)
const RAW = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, 50 / 67);
const TOP = Math.max(...RAW.map((p) => p[1]));
const PTS = RAW.map(([x, y]) => ({ x, y: y * 0.92, up: y / TOP }));
const HEADS = PTS.filter((p) => p.up >= 0.7).length;

test('count: a crown over the legs opened by a kit plant over the head', () => {
  const b = bundle;
  const start = step(b, newState(b, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y) => walkable(x, y, { restored: [], camp: [] });
  const discs = kitFeetOf(b, readFoot(b), {}, FOOTED)({ tick: 0, state: start.state } as never, landDiscs(1, 1)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => scene.feet], [trees, () => trees])) as readonly (Disc & { front?: number })[];
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const plants = new Set(treesToFell(b));
  const beside = bucket([...painted, ...plants], (t) => [t.x0 - HALF, t.y0, t.x0 + t.w + HALF, t.y0 + t.h + TALL]);
  const seen = new Set<number>();
  const queue: [number, number][] = [[(b.map.spawn.x + 0.5) * ART_PX, (b.map.spawn.y + 0.5) * ART_PX]];
  const n = { places: 0, hidden: 0, byPainted: 0, needsPlant: 0 };
  const cuts = [0.3, 0.4, 0.5, 0.58];
  const rows = cuts.map((h) => ({ h, all: { shut: 0, none: 0, lost10: 0, lost25: 0 }, plant: { shut: 0, none: 0, lost10: 0, lost25: 0 }, at: [] as string[] }));
  const hid = (m: Uint8Array): boolean => { let [hd, bd] = [0, 0]; PTS.forEach((p, k) => { if (m[k]) { bd++; if (p.up >= 0.7) hd++; } }); return Math.max(hd / HEADS, bd / PTS.length) >= 0.55; };
  while (queue.length) {
    const [bx, by] = queue.pop()!;
    const k = bx * 10_000 + by;
    if (seen.has(k)) continue;
    seen.add(k);
    const around = near(bx, by);
    if (!boxFree(bx, by, open, around)) continue;
    n.places++;
    queue.push([bx + STEP, by], [bx - STEP, by], [bx, by + STEP], [bx, by - STEP]);
    const [x, soles] = [bx - ART_PX, by + SOLE_DRAWN - ART_PX];
    const row = Math.min(soles, capAt(bx, by, around, SOLE_DRAWN)) + 1;
    const [own, all] = [new Uint8Array(PTS.length), new Uint8Array(PTS.length)];
    const pieces: number[][] = [];
    for (const t of beside(x, soles)) {
      if (t.line && t.foot + 1 > row - 2.6 && inFrontOfLine(t.line, Math.max(0, x - t.x0 - 16), Math.min(t.w, x - t.x0 + 16), Math.floor(row - 1 - t.y0))) continue;
      const hit: number[] = [];
      PTS.forEach((p, q) => {
        const [px, py] = [Math.floor(x + p.x - t.x0), Math.floor(soles - p.y - t.y0)];
        if (px < 0 || py < 0 || px >= t.w || py >= t.h || !(t.row(px, py) > row) || !t.solid(px, py)) return;
        hit.push(q); all[q] = 1; if (!plants.has(t)) own[q] = 1;
      });
      if (!plants.has(t) && hit.length >= 2) pieces.push(hit);
    }
    if (!hid(all)) continue;
    n.hidden++;
    const needs = !hid(own);
    if (needs) n.needsPlant++; else n.byPainted++;
    const covered = all.reduce((a, v) => a + v, 0) / PTS.length;
    for (const r of rows) {
      const kept = pieces.filter((h) => h.filter((q) => PTS[q]!.up >= r.h).length >= 2).length;
      if (kept === pieces.length) continue;
      for (const s of needs ? [r.all, r.plant] : [r.all]) { s.shut++; if (kept === 0) { s.none++; if (covered > 0.9) s.lost10++; if (covered > 0.75) s.lost25++; } }
      if (needs && r.at.length < 12 && n.needsPlant % 37 === 0) r.at.push(`${bx},${by} ${covered.toFixed(2)} ${kept}/${pieces.length}`);
    }
  }
  console.log('COUNT', JSON.stringify(n));
  for (const r of rows) console.log('COUNT', JSON.stringify(r));
  expect(n.places).toBeGreaterThan(150_000);
}, 600_000);
