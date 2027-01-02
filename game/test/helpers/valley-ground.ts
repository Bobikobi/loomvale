/**
 * The painted valley as a walking body meets it and as a player sees it, both from the game's own files: the ground her body walks on with every foot that stops it, and a mask of what is drawn.
 * The checks that hold the one to the other (`seen-stops`, `walk-sweep`) read them here, so a stop and a drawing are measured one way.
 *
 * Two kinds of px: the painting's own (`scene`), and the world's art px the body walks in, one tile right and `TOP` tiles down of it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { type Bundle, type PublicState, makeWalkable, newState, step } from '@game/kernel';

import { CONTENT_DIR } from '../../../tools/src/load';
import { TEXEL, type WaterAlpha, wetMask } from '../../../tools/src/painted-shore';
import { readPng } from '../../../tools/src/pngcache';
import { loadCoreBundle } from '../../../tools/test/helpers/world';
import { type BodyGround, type Names, bodyGroundOf } from '../../src/body-ground';
import named from '../../src/body-ground.json';
import { FIGURE_ART_H } from '../../src/contact';
import { type Foot, footOf, kitFeetOf } from '../../src/kit-feet';
import { PAINTED_TOP_ROWS } from '../../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../../src/painted-blocks';
import { type Disc, type Open, SOLE_DRAWN, Walker, boxFree, canEnter } from '../../src/walking';

import { GAME, LAND, blocks, fixture, painted, valleyScene } from './valley-files';

export { LAND, blocks, fixture, painted } from './valley-files';
export const scene = valleyScene();
export const names: Names = named;
/** The tiles the world has over the painting and at its left. */
export const TOP = 1 + PAINTED_TOP_ROWS;

/** A thing of the land's own sheet, laid beside what the painting holds (painted-woods.ts). */
interface Laid { id: string; x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number; r: number }
const woods = painted<{ stones: Laid[]; trees: Laid[] }>('woods');
const footed = painted<{ feet: string[] }>('rests').feet;

/** Masks of the painting's size, 1 where something is drawn. */
export interface Ink {
  /** every cut thing but the crowns and the bushes, with the walls and the stones laid beside them */
  drawn: Uint8Array;
  /** the crowns and the bushes: no reason for a line to stop anybody */
  leaves: Uint8Array;
  /** `drawn` without the stones laid on the painting */
  plate: Uint8Array;
  /** `drawn` without the stones that go with a restore: what a line that stays is held to */
  stays: Uint8Array;
}

let fullInk: Ink | undefined;

/** What is drawn on the painting. `without`: stones left off it, by id. */
export function valleyInk(without: ReadonlySet<string> = new Set()): Ink {
  if (!without.size && fullInk) return fullInk;
  const drawn = new Uint8Array(scene.width * scene.height);
  const leaves = new Uint8Array(scene.width * scene.height);
  const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
  scene.objects.forEach((o, i) => {
    const on = /^(oak|pine|bush)$/.test(o.kind) ? leaves : drawn;
    const [unit, sx, sy] = scene.tiles.pieces[i]!;
    const { wide, alpha } = sheets[unit]!;
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const [px, py] = [o.x0 + x, o.y0 + y];
      if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) on[py * scene.width + px] = 1;
    }
  });
  for (const [x, y, n] of fixture<{ runs: [x: number, y: number, n: number][] }>('valley-walls-alpha.json').runs) drawn.fill(1, y * scene.width + x, y * scene.width + x + n);
  const plate = drawn.slice();
  const sheet = readPng(join(GAME, 'painted', 'valley-v1.woods.png'));
  const lay = (s: Laid, on: Uint8Array): void => {
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      if (sheet.data[((s.sy + y) * sheet.width + s.sx + x) * 4 + 3]! > 127) on[(Math.round(s.y - s.fy) + y) * scene.width + Math.round(s.x - s.fx) + x] = 1;
    }
  };
  const going = new Set(blocks.lines.filter((l) => l.until).flatMap((l) => l.pieces ?? []));
  const stays = plate.slice();
  for (const s of woods.stones) if (!without.has(s.id)) {
    lay(s, drawn);
    if (!going.has(s.id)) lay(s, stays);
  }
  for (const t of woods.trees) lay(t, leaves);
  const ink = { drawn, leaves, plate, stays };
  if (!without.size) fullInk = ink;
  return ink;
}

/** What her body walks on. */
export interface ValleyGround {
  b: Bundle;
  state: PublicState;
  walkable: ReturnType<typeof makeWalkable>;
  body: BodyGround;
  open: Open;
  /** every foot that stops her, and those within a tile of a place */
  discs: readonly Disc[];
  by: (x: number, y: number) => readonly Disc[];
  free: (x: number, y: number) => boolean;
  /** a body at a place that takes over the outline of the land's feet, made once as in the game */
  walker: (x: number, y: number) => Walker;
}

export interface GroundOptions {
  blocks?: BlocksFile;
  names?: Names;
  /** the tiles her body may cross into by the map's rule: the game's own when none is given */
  land?: (b: Bundle, walkable: ReturnType<typeof makeWalkable>, state: PublicState) => Open;
  /** false: her body keeps to the map's open tiles, as before `body-ground.json` */
  wide?: boolean;
  /** the class that walks: the game's own when none is given */
  walker?: new () => Walker;
}

let core: Bundle | undefined;
export const valleyCore = (): Bundle => (core ??= loadCoreBundle());

type CollisionGround = Omit<ValleyGround, 'walker'>;
let homeGround: CollisionGround | undefined;

/** A newcomer's valley by day, the old bridge restored and the arch shut. Core content alone: a creator's townsperson is drawn, so a stop at them is seen, and a pinned list does not grow with them. */
export function valleyGround({ blocks: file = blocks, names: tiles = names, land: rule, wide = true, walker: Body = Walker }: GroundOptions = {}): ValleyGround {
  const ground = file === blocks && tiles === names && !rule && wide
    ? (homeGround ??= buildGround(file, tiles, wide))
    : buildGround(file, tiles, wide, rule);
  return { ...ground, walker: walkerOn(ground.discs, Body) };
}

function buildGround(file: BlocksFile, tiles: Names, wide: boolean, rule?: GroundOptions['land']): CollisionGround {
  const b = valleyCore();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const nodes = new Map<string, string>();
  const at = { tick: 0, pos: [23, 16] as [number, number], state };
  const land: Open = rule?.(b, walkable, state) ?? ((x, y, from) => canEnter(b, walkable, nodes, at, x, y, from, true));
  const body = bodyGroundOf(b, walkable, tiles);
  const open: Open = wide ? (x, y, from) => body.open(land, x, y, from) : land;
  const footIn = (ref: string): Foot => {
    const info = b.sprites[ref]!;
    const [, creator, , ...path] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...path));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    return footOf(data, info.w, info.h, 4 / info.density!)!;
  };
  const trees = woods.trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = kitFeetOf(b, footIn, {}, footed)({ tick: 0, state } as never, landDiscs(1, TOP)(standingBlocks(file, ['core/old-bridge'])!, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  const cell = (tx: number, ty: number): number => ty * 1000 + tx;
  for (const d of discs) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const k = cell(Math.floor(d.x / 64) + i, Math.floor(d.y / 64) + j);
    const has = near.get(k);
    if (has) has.push(d);
    else near.set(k, [d]);
  }
  const by = (x: number, y: number): readonly Disc[] => near.get(cell(Math.floor(x / 64), Math.floor(y / 64))) ?? [];
  return {
    b, state, walkable, body, open, discs, by,
    free: (x, y) => boxFree(x, y, open, by(x, y)),
  };
}

function walkerOn(discs: readonly Disc[], Body: new () => Walker): ValleyGround['walker'] {
  let first: { outline: unknown } | undefined;
  return (x, y) => {
    const w = new Body();
    if (!first) {
      // a walker that has an outline of the land's feet makes it here
      w.learn?.(discs);
      first = w as unknown as { outline: unknown };
    } else if (first.outline) (w as unknown as { outline: unknown }).outline = first.outline;
    [w.x, w.y] = [x, y];
    return w;
  };
}

/** The side of the flood's squares, art px. */
export const STEP = 4;
/** The ground a walk from a place reaches, in points `STEP` px apart (world art px). `box`: a walk inside it alone. Undefined when nobody stands free at the place. */
export function flood({ b, free }: Pick<ValleyGround, 'b' | 'free'>, from: readonly [number, number], box?: readonly [number, number, number, number]): { each: (visit: (x: number, y: number) => void) => void; reached: (x: number, y: number) => boolean } | undefined {
  const [W, H] = [b.map.width * 64 / STEP, b.map.height * 64 / STEP];
  const seen = new Uint8Array(W * H);
  const order: number[] = [];
  const visit = (k: number): void => {
    if (k < 0 || k >= W * H || seen[k]) return;
    const [x, y] = [(k % W) * STEP, Math.floor(k / W) * STEP];
    seen[k] = 2; // examined and rejected unless the point is accepted below
    if ((box && (x < box[0] || y < box[1] || x >= box[2] || y >= box[3])) || !free(x, y)) return;
    seen[k] = 1;
    order.push(k);
  };
  visit((from[1] / STEP) * W + from[0] / STEP);
  if (order.length === 0) return undefined;
  for (const k of order) for (const n of [k - 1, k + 1, k - W, k + W]) visit(n);
  return {
    each: (on) => { for (const k of order) on((k % W) * STEP, Math.floor(k / W) * STEP); },
    reached: (x, y) => seen[Math.round(y / STEP) * W + Math.round(x / STEP)] === 1,
  };
}

const homeWalks = new WeakMap<ValleyGround['free'], NonNullable<ReturnType<typeof flood>>>();

/** The same unbounded walk from spawn for all probes of this collision ground. */
export function spawnFlood(ground: ValleyGround): NonNullable<ReturnType<typeof flood>> {
  const previous = homeWalks.get(ground.free);
  if (previous) return previous;
  const { x, y } = ground.b.map.spawn;
  const walk = flood(ground, [x * 64 + 32, y * 64 + 32])!;
  homeWalks.set(ground.free, walk);
  return walk;
}

/** How far from her lowest sole the thing that stops her may be drawn, art px. */
export const SEEN = 16;
/**
 * The painting's end is something she sees: the camera's bounds are the painting (painted.ts `frame`), so it is the edge of her screen. Her box is 28 px wide and stops with its side on the end, which
 * leaves her middle 14 px before it, left and right (measured in the held walks of seen-stops); at the top her head, FIGURE_ART_H over her soles, reaches it, and at the bottom her soles do. (x, y): her sole in the painting's px.
 */
const atPaintingsEnd = (x: number, y: number): boolean => x <= SEEN || scene.width - x <= SEEN || y <= FIGURE_ART_H + SEEN || scene.height - y <= SEEN;
/** Her lowest sole in the painting's px, for a body at a place in the world's. */
export const soleAt = (x: number, y: number): [number, number] => [x - 64, y + SOLE_DRAWN - 64 * TOP];

function readShoreInk() {
  const water = fixture<WaterAlpha>('valley-shore-alpha.json');
  return { water, wet: wetMask(water) };
}

let shoreInk: ReturnType<typeof readShoreInk> | undefined;

/** Whether something is drawn within `SEEN` px of the sole of a body at a place (world art px): a cut thing, a wall, a crown, the drawn water or the painting's end. */
export function inkNear({ drawn, leaves }: Ink): (x: number, y: number) => boolean {
  const { water, wet } = (shoreInk ??= readShoreInk());
  const ink = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < scene.width && y < scene.height &&
    (drawn[y * scene.width + x] === 1 || leaves[y * scene.width + x] === 1 || wet[Math.floor(y / TEXEL) * water.w + Math.floor(x / TEXEL)] === 1);
  return (x, y) => {
    const [sx, sy] = soleAt(x, y);
    if (atPaintingsEnd(sx, sy)) return true;
    const [cx, cy] = [Math.round(sx), Math.round(sy)];
    for (let dy = -SEEN; dy <= SEEN; dy++) for (let dx = -SEEN; dx <= SEEN; dx++) if (dx * dx + dy * dy <= SEEN * SEEN && ink(cx + dx, cy + dy)) return true;
    return false;
  };
}
/**
 * The same, and a foot of a drawn thing counts as drawn: that every foot of a line lies at something drawn is `seen-stops`' own first test, and a painted thing has no pixels of its own.
 * A disc stands FOOT_DRAWN over its drawn foot and that drawing lies up to 12 px under it, together SOLE_DRAWN: from her sole to it is the disc's own row.
 */
export const seenFrom = (near: (x: number, y: number) => boolean, by: ValleyGround['by']) => (x: number, y: number): boolean =>
  by(x, y).some((d) => Math.hypot(d.x - x, d.y - y) <= SEEN + d.r) || near(x, y);
