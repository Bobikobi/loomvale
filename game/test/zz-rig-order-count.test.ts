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
import { drawingAt } from '../src/nodedrawing';
import { mirroredAt } from '../src/plantlook';
import { silhouettePoints } from '../src/painted-silhouette';
import { beforeAll, expect, test } from 'vitest';
import { type Bundle, flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readLayer } from '../../tools/src/painted-plate';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { beforePiece, behindTrunk } from '../src/contact';
import { airRow } from '../src/prop-depth';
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


const FOOTED = side<{ feet: string[] }>('rests').feet;
type D = Disc & { front?: number; flat?: true };
/** the row her own may not pass: today's rule, and live's (5548c6127: every foot holds her, nothing names a row) */
const capNew = (bx: number, by: number, discs: readonly D[]): number =>
  Math.max(by + FOOT_DRAWN, behindTrunk(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) + FOOT_DRAWN - 4, beforePiece(bx, by, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN)) - ART_PX;
const capLive = (bx: number, by: number, discs: readonly D[]): number => {
  let row = Infinity;
  for (const d of discs) if (by < d.y && d.y - by < FOOT_DRAWN && Math.abs(bx - d.x) < BODY_BOX.w / 2 + d.r) row = Math.min(row, d.y);
  return Math.max(by + FOOT_DRAWN, row + FOOT_DRAWN - 4) - ART_PX;
};
test('order count', () => {
  const b = bundle;
  const start = step(b, newState(b, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y) => walkable(x, y, { restored: [], camp: [] });
  const land = landDiscs(1, 1)(standingBlocks(side<BlocksFile>('blocks'), [])!, [scene, () => scene.feet], [trees, () => trees]);
  const discs = kitFeetOf(b, readFoot(b), {}, FOOTED)({ tick: 0, state: start.state } as never, land) as readonly D[];
  const near = bucket(discs, (d) => [d.x - ART_PX, d.y - ART_PX, d.x + ART_PX, d.y + ART_PX]);
  const things = [...painted.map((t) => ({ ...t, plant: GREEN.test(t.id.split(' ')[1] ?? '') || / snag/.test(t.id) })), ...kitThings(b).map((t) => ({ ...t, plant: GREEN.test(t.id) }))].filter((t) => t.plant);
  const nodeTiles = Object.entries(b.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => ({ id, x: i.x, y: i.y, src: i.source }));
  for (const n of nodeTiles) {
    const ref = drawingAt(b, n.id)!;
    const foot = readFoot(b)(ref);
    if (!foot) continue;
    const f = frameOf(b, ref);
    const [w, h] = [Math.round(f.w * f.scale), Math.round(f.h * f.scale)];
    const flip = mirroredAt(b.resources[n.src]!.sprite.split('/').pop()!, n.x, n.y);
    const bottom = n.y * ART_PX;
    things.push({ id: `NODE ${n.id} ${ref.split('/').pop()}`, x0: Math.round((n.x + 0.5 - 1) * ART_PX - w / 2), y0: bottom - h, w, h, foot: bottom - foot.below, kit: true, plant: true, footAt: () => undefined,
      solid: (px, py) => f.data[(Math.floor(py / f.scale) * f.w + Math.floor((flip ? w - 1 - px : px) / f.scale)) * 4 + 3]! >= 128, row: () => bottom } as (typeof things)[number]);
  }
  const FELL = nodeTiles.filter((n) => n.src === 'core/oak-trees');
  console.log('ORDER oaks to fell', JSON.stringify(FELL));
  const felling: Record<string, string[]> = {};
  const beside = bucket(things, (t) => [t.x0 - HALF, t.y0, t.x0 + t.w + HALF, t.y0 + t.h + TALL]);
  console.log('ORDER things', things.length, 'thing 340', JSON.stringify(things.filter((t) => t.x0 === 1556 && t.y0 === 908).map((t) => [t.id, t.foot])));
  /** pixels of her drawing a thing covers from north of her soles, and pixels of a thing south of her soles she covers */
  const at = (bx: number, by: number, cap: number, t: Thing): { over: number; under: number } => {
    const [x, soles] = [bx - ART_PX, by + SOLE_DRAWN - ART_PX];
    const row = Math.min(soles, cap) + 1;
    const out = { over: 0, under: 0 };
    if (t.line && t.foot + 1 > row - 2.6 && inFrontOfLine(t.line, Math.max(0, x - t.x0 - 16), Math.min(t.w, x - t.x0 + 16), Math.floor(row - 1 - t.y0))) return out;
    for (let px = Math.max(0, x - HALF - t.x0); px <= Math.min(t.w - 1, x + HALF - t.x0); px++) for (let py = Math.max(0, soles - TALL - t.y0); py < Math.min(t.h, soles - t.y0); py++) {
      const r = t.row(px, py);
      if (r < 0 || !t.solid(px, py)) continue;
      const footAt = t.footAt(px) ?? t.foot;
      const f = Number.isNaN(footAt) ? r - 1 : footAt;
      if (r > row && f < soles - ON_ROW) out.over++;
      if (r <= row && f > soles + ON_ROW) out.under++;
    }
    return out;
  };
  const tell = (bx: number, by: number): string => {
    const around = near(bx, by);
    const t = things.find((q) => q.x0 === 1556 && q.y0 === 908)!;
    const show = (cap: number): string => { const [soles, r] = [by + SOLE_DRAWN - ART_PX, t.row(0, 0)]; const row = Math.min(soles, cap) + 1; return `${row} against ${r}: ${row >= r ? 'before' : 'behind'} ${JSON.stringify(at(bx, by, cap, t))}`; };
    return `body ${bx},${by} soles ${by + SOLE_DRAWN - ART_PX} free ${boxFree(bx, by, open, around)} new ${show(capNew(bx, by, around))} live ${show(capLive(bx, by, around))} discs ${JSON.stringify(around.filter((d) => Math.abs(d.x - bx) < 40 && Math.abs(d.y - by) < 40))}`;
  };
  for (const [x, y] of [[1632, 992], [1632, 998], [1632, 1004], [1632, 1010], [1648, 992], [1652, 992], [1608, 992], [1632, 976], [1632, 970]] as const) console.log('ORDER at', tell(x, y));
  // the window's question at every place: her points hung from the row she sorts by (before) or from her drawn soles with the kit's plants counted (after)
  const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_down.png'));
  const POINTS = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, 50 / 67);
  const TOP = Math.max(...POINTS.map((p) => p[1]));
  const headOf = POINTS.map((p) => p[1] >= TOP * 0.7);
  const HEADS = headOf.filter(Boolean).length;
  console.log('WINDOW points', POINTS.length, 'head', HEADS, 'top', TOP.toFixed(2));
  const opens = (x: number, foot: number, row: number, near: readonly Thing[], kit: boolean, up = 1): [boolean, number] => {
    const m = new Uint8Array(POINTS.length);
    let painted = 0;
    let most = 0;
    for (const t of near) {
      const node = t.id.startsWith('NODE');
      if (t.kit && !(node && kit)) continue;
      let n = 0;
      for (let k = 0; k < POINTS.length; k++) {
        const px = Math.floor(x + POINTS[k]![0] - t.x0);
        const py = Math.floor(foot - POINTS[k]![1] * up - t.y0);
        if (px < 0 || py < 0 || px >= t.w || py >= t.h || !(t.row(px, py) > row) || !t.solid(px, py)) continue;
        m[k] = 1;
        n++;
      }
      if (!t.kit) painted = Math.max(painted, n);
      most = Math.max(most, n);
    }
    let [h, b] = [0, 0];
    for (let k = 0; k < m.length; k++) if (m[k]) { b++; if (headOf[k]) h++; }
    const share = Math.max(h / HEADS, b / m.length);
    return [painted >= 2 && share >= 0.55, share];
  };
  const everything = [...painted, ...things.filter((t) => t.id.startsWith('NODE'))];
  const over = bucket(everything, (t) => [t.x0 - HALF, t.y0, t.x0 + t.w + HALF, t.y0 + t.h + TALL + 16]);
  const win = { before: 0, after: 0, gained: [] as string[], lost: [] as string[], gainedFree: 0, lostFree: 0, byPoints: 0, byKit: 0, reach: 0, where: '' };
  const kitGained: string[] = [];
  const fitted = { open: 0, near: 0, gained: [] as string[], lost: [] as string[], lostOf1016: [] as string[], shutAndWas: [] as string[] };
  const seen = new Set<number>();
  const queue: [number, number][] = [[(b.map.spawn.x + 0.5) * ART_PX, (b.map.spawn.y + 0.5) * ART_PX]];
  const by = new Map<string, { n: string[]; o: string[]; both: string[]; gone: string[]; rev: number; depth: number[] }>();
  let places = 0;
  while (queue.length) {
    const [bx, y] = queue.pop()!;
    const k = bx * 10_000 + y;
    if (seen.has(k)) continue;
    seen.add(k);
    const around = near(bx, y);
    if (!boxFree(bx, y, open, around)) continue;
    places++;
    queue.push([bx + STEP, y], [bx - STEP, y], [bx, y + STEP], [bx, y - STEP]);
    const [x, soles] = [bx - ART_PX, y + SOLE_DRAWN - ART_PX];
    const [cn, cl] = [capNew(bx, y, around), capLive(bx, y, around)];
    {
      const row = Math.min(soles, cn) + 1;
      const held = cn < soles;
      const list = over(x, soles).filter((t) => x + 16 > t.x0 && x - 16 < t.x0 + t.w && soles > t.y0 && soles - 70 < t.y0 + t.h);
      const plants = list.filter((t) => t.id.startsWith('NODE')).length;
      if (plants > win.reach) [win.reach, win.where] = [plants, `${bx},${y}`];
      const [was] = opens(x, Math.min(soles, cn), row, list, false);
      const [now] = opens(x, soles, row, list, true);
      // the points fitted to the idle sheet's drawn height (96 rows at 0.698 of the kit's scale)
      const [fit, share] = opens(x, soles, row, list, true, (95 * 0.698 * (50 / 67)) / TOP);
      if (fit) fitted.open++;
      if (Math.abs(share - 0.55) < 0.05) fitted.near++;
      if (fit && !now) fitted.gained.push(`${bx},${y}`);
      if (!fit && now) { fitted.lost.push(`${bx},${y}`); if (!was) fitted.lostOf1016.push(`${bx},${y}=${share.toFixed(2)}`); }
      if (!fit && was) fitted.shutAndWas.push(`${bx},${y}=${share.toFixed(2)}`);
      if (was) win.before++;
      if (now) win.after++;
      if (was !== now) {
        (now ? win.gained : win.lost).push(`${bx},${y}`);
        if (!held) now ? win.gainedFree++ : win.lostFree++;
        if (now && opens(x, soles, row, list, false)[0]) win.byPoints++;
        else if (now) { win.byKit++; kitGained.push(`${bx},${y}`); }
      }
    }
    for (const t of beside(x, soles)) {
      const [n, l] = [at(bx, y, cn, t), at(bx, y, cl, t)];
      if (n.over < COVERED && l.over < COVERED && n.under < COVERED) continue;
      const e = by.get(t.id) ?? { n: [], o: [], both: [], gone: [], rev: 0, depth: [] };
      by.set(t.id, e);
      for (const o of n.over >= COVERED || l.over >= COVERED ? FELL : []) if (Math.abs(Math.floor(bx / ART_PX) - o.x) <= 1 && Math.abs(Math.floor(y / ART_PX) - o.y) <= 1) (felling[`${o.id} at ${o.x},${o.y} behind ${t.id} ${n.over >= COVERED ? 'NOW' : 'live only'}`] ??= []).push(`${bx},${y}+${soles - t.foot}`);
      const s = `${x},${soles}`;
      if (n.over >= COVERED) { (l.over >= COVERED ? e.both : e.n).push(s); e.depth.push(soles - t.foot); } else if (l.over >= COVERED) e.gone.push(s);
      if (n.under >= COVERED) e.rev++;
    }
  }
  console.log(`WINDOW open at ${win.before} of ${places} places before, ${win.after} after; opens now and did not: ${win.gained.length} (by the points alone ${win.byPoints}, with the kit's plants ${win.byKit}; at places no trunk holds her row ${win.gainedFree}); shut now and was open: ${win.lost.length} (${win.lostFree} at places no trunk holds)`);
  console.log(`WINDOW most kit plants with a frame in reach at one place: ${win.reach} at ${win.where}; the list has ${nodeTiles.length}`);
  const some = (l: string[]): string => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / 25)) === 0).join(' ');
  console.log('WINDOW gained', some(win.gained));
  console.log(`WINDOW fitted: open at ${fitted.open}; over #2102 gained ${fitted.gained.length}, lost ${fitted.lost.length}, of them ones #2102 opened ${fitted.lostOf1016.length}; shut and open before #2102: ${fitted.shutAndWas.length}; within 0.05 of the line ${fitted.near}`);
  console.log('WINDOW fit gained', some(fitted.gained));
  console.log('WINDOW fit lost', some(fitted.lost));
  console.log('WINDOW fit lost of the 1016', fitted.lostOf1016.slice(0, 200).join(' '));
  console.log('WINDOW fit shut and was', fitted.shutAndWas.join(' '));
  console.log('WINDOW kit', some(kitGained));
  console.log('WINDOW lost', some(win.lost));
  const all = [...by];
  const sum = (f: (e: (typeof all)[number][1]) => number): string => `${all.reduce((s, [, e]) => s + f(e), 0)} places at ${all.filter(([, e]) => f(e) > 0).length} things`;
  console.log(`ORDER ${places} places walked; soles past the foot, drawn behind: new order ${sum((e) => e.n.length)}; old order too ${sum((e) => e.both.length)}; mended since live ${sum((e) => e.gone.length)}; soles short of the foot, drawn before: ${sum((e) => e.rev)}`);
  for (const [k, v] of Object.entries(felling)) console.log(`ORDER FELL ${k}: ${v.length} body places ${v.slice(0, 12).join(' ')}`);
  for (const [id, e] of all) if (id.startsWith('NODE')) console.log(`ORDER ${id}: now ${e.n.length + e.both.length} live only ${e.gone.length} rev ${e.rev}`);
  const depths = all.flatMap(([, e]) => e.depth);
  console.log('ORDER soles past the foot by', JSON.stringify([4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 48].map((d) => [d, depths.filter((v) => v >= d).length])));
  for (const [id, e] of all.filter(([, q]) => q.n.length + q.both.length).sort((p, q) => q[1].depth.length - p[1].depth.length)) console.log(`ORDER ${id}: new ${e.n.length} old ${e.both.length} mended ${e.gone.length} past by up to ${Math.max(...e.depth)}; ${[...e.n, ...e.both].slice(0, 6).join(' ')}`);
  expect(places).toBeGreaterThan(150_000);
}, 600_000);
