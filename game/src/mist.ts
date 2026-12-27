/**
 * The mist (NEXT 16 a, DECISIONS 2026-10-10 "B2"): near-black, made of dots, clear around the places
 * the player has opened and thickening to solid beyond them. Pure: the raster of the whole map comes
 * from the clear discs and the map's size alone, so the client draws only what it is told and a
 * test can read the very pixels the game puts on screen.
 *
 * The style law allows only fully clear or fully solid pixels, so a density is shown as an ordered
 * 4x4 dither on game pixels (the world's own grid, not the screen's), and the lighter patches and the
 * shade are a second, coarser pattern in the same three colours.
 */
import { type Bundle, type PublicState, findSlot, spotOpen } from '@game/kernel';

/** A place the mist leaves clear: a centre in tiles and a radius in tiles. */
export interface Clear {
  x: number;
  y: number;
  r: number;
  /** Tiles a second the drawn radius opens at; left out: MIST_TILES_PER_S. A mend opens faster than a pocket (NEXT 16 d). */
  rate?: number;
}

/** B2's numbers: clear for 5 tiles, then 6 tiles of thickening to solid. */
export const MIST = { clear: 5, ramp: 6, band: 1, edgeRamp: 3 } as const;

/** The three colours of B2, as RGB: the body, the lighter patches and the shade. */
export const MIST_RGB = { base: [0x3a, 0x35, 0x54], light: [0x5d, 0x61, 0x77], shade: [0x1b, 0x1a, 0x2e] } as const;

/** The ordered 4x4 dither: a pixel is mist where the density is above its cell's threshold. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** B2's defaults for what content leaves out (schema: pocket.pocket, pocket.pocket_grown). */
const POCKET = MIST.clear;
const POCKET_GROWN = 7;

/** The ids of the quests a bundle offers to one wake pocket alone, per pocket: read from the bundle once, not from every quest on every frame. */
const POCKET_QUESTS = new WeakMap<Bundle, Map<string, string[]>>();
function pocketQuests(b: Bundle, pocket: string): readonly string[] {
  let byPocket = POCKET_QUESTS.get(b);
  if (!byPocket) POCKET_QUESTS.set(b, (byPocket = new Map()));
  let ids = byPocket.get(pocket);
  if (!ids) byPocket.set(pocket, (ids = Object.entries(b.quests).filter(([, q]) => q.pocket !== undefined && q.pocket === pocket).map(([id]) => id)));
  return ids;
}

/** Whether the character's own first task is done: a quest offered to their wake pocket alone, closed (NEXT 16 c). */
export function firstTaskDone(b: Bundle, s: PublicState): boolean {
  for (const id of pocketQuests(b, s.player.pocket)) if (s.player.quests[id] === 'done') return true;
  return false;
}

/**
 * The mist's clear places for a save, a pure function of it (so a reload keeps them): the pocket's wake,
 * clear for `pocket` tiles and for `pocket_grown` once the first task is done.
 */
export function mistClears(b: Bundle, s: PublicState): Clear[] {
  const pocket = b.pockets[s.player.pocket];
  const wake = pocket?.wake ?? b.map.spawn;
  const r = firstTaskDone(b, s) ? (pocket?.pocket_grown ?? POCKET_GROWN) : (pocket?.pocket ?? POCKET);
  const clears: Clear[] = [{ x: wake.x, y: wake.y, r }];
  // a mended place draws the mist back around its middle tile (NEXT 16 d); the order of the save's list is the order here
  for (const id of s.player.restored) {
    const def = b.restores[id];
    const slot = def?.mist === undefined ? undefined : findSlot(b.map, def.place.slot);
    if (def?.mist !== undefined && slot) {
      clears.push({ x: slot.x + Math.floor(slot.w / 2), y: slot.y + Math.floor(slot.h / 2), r: def.mist, rate: MIST_MEND_PER_S });
    }
  }
  return clears;
}

/** How fast a clear place opens when the save changes it: 2 tiles a second, so the first task's 5 to 7 takes 1 s. */
export const MIST_TILES_PER_S = 2;
/** How fast a mend's clearing opens: 7 tiles a second, so the bridge's 14 tiles take 2 s, inside the 3 s of criterion 4. */
export const MIST_MEND_PER_S = 7;
/** The radius is rasterised in steps of this many tiles, so a growing pocket costs one raster per step. */
export const MIST_STEP = 0.25;

/** One frame of a clear place's radius moving from what is drawn toward what the save says. */
export function mistRadius(shown: number, target: number, dtMs: number, rate: number = MIST_TILES_PER_S): number {
  const move = (rate * dtMs) / 1000;
  if (Math.abs(target - shown) <= move) return target;
  return shown + Math.sign(target - shown) * move;
}

/** A radius as it is rasterised: rounded to `MIST_STEP`, so a frame that moves it less than a step draws nothing new. */
export function mistStep(r: number): number {
  return Math.round(r / MIST_STEP) * MIST_STEP;
}

/** The star over a start's own tool on a painted land (world.ts `placeToolStars`), art pixels across: a small star beside a find a tile wide. */
export const MOTE_ART_PX = 15;

/**
 * What that star shows `dx`, `dy` art pixels from its middle: a heart of 3 x 3 white, one ring of gold round it, and four arms one art pixel wide that
 * fade to their tips. The gold is what tells it from a white petal by day.
 */
export function moteInk(dx: number, dy: number): { gold: boolean; alpha: number } {
  const near = Math.min(Math.abs(dx), Math.abs(dy));
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far <= 1) return { gold: false, alpha: 1 };
  if (far === 2) return { gold: true, alpha: near < 2 ? 1 : 0 };
  return { gold: true, alpha: near === 0 && far <= 7 ? 1 - (far - 2) * 0.17 : 0 };
}

/** How a find picked up by hand lies in the ground (senses.ts): the share of its picture that shows, from the top, and its tilt in degrees. */
export const FIND_LIES = { shown: 0.7, tilt: 35 } as const;

/**
 * That star's place from the middle of the tool it marks, tiles: at the top right edge of its picture as it lies. Most finds lie low in their tile; one that
 * rises high has the star higher, where it would touch it otherwise. mist.test.ts holds every find's star clear of it and within about 4 art px of it.
 */
const BESIDE_LOW: readonly [number, number] = [0.31, -0.08];
const BESIDE_HIGH: readonly [number, number] = [0.28, -0.27];
const LIES_HIGH: ReadonlySet<string> = new Set(['core/base-kit:items/axe']);
export const moteBeside = (sprite: string | undefined): readonly [number, number] => (sprite !== undefined && LIES_HIGH.has(sprite) ? BESIDE_HIGH : BESIDE_LOW);

/** A find a hand picks up from the ground: no tool digs it. */
const byHand = (b: Bundle, id: string): boolean => {
  const inst = b.instances[id];
  const t = inst?.kind === 'treasure' ? b.treasures[inst.source] : undefined;
  return t !== undefined && !t.tool;
};

/** The spots of a wake pocket's `ground`, the tools its file lays on the ground: read from the content once a bundle, not per frame. */
const GROUND_SPOTS = new WeakMap<Bundle, Map<string, readonly { id: string; item: string }[]>>();
function groundSpots(b: Bundle, pocket: string): readonly { id: string; item: string }[] {
  let byPocket = GROUND_SPOTS.get(b);
  if (!byPocket) GROUND_SPOTS.set(b, (byPocket = new Map()));
  let spots = byPocket.get(pocket);
  if (!spots) {
    const all = Object.keys(b.instances).filter((id) => byHand(b, id) && b.treasures[b.instances[id]!.source]!.pocket === pocket);
    spots = (b.pockets[pocket]?.ground ?? []).flatMap(({ item }) => {
      const id = all.find((spot) => b.treasures[b.instances[spot]!.source]!.finds.some((f) => f.item === item));
      return id === undefined ? [] : [{ id, item }];
    });
    byPocket.set(pocket, spots);
  }
  return spots;
}

/** Whether a find is one of its pocket's own tools, laid on the ground at the start, and no hidden find that only looks like one. */
export const startsTool = (b: Bundle, t: Bundle['treasures'][string]): boolean => t.pocket !== undefined && !t.tool && (b.pockets[t.pocket]?.ground ?? []).some(({ item }) => t.finds.some((f) => f.item === item));

/** A start's own tools that still lie on the ground, not yet picked up. Each carries a star of its own by day and by dark, and the tracker names them. */
export function toolsLying(b: Bundle, s: PublicState): readonly { id: string; item: string }[] {
  return groundSpots(b, s.player.pocket).filter((t) => spotOpen(b, s, t.id));
}

/** The mist's density at a point (tiles, a tile's own corner at its whole number): 0 clear to 1 solid. */
export function mistDensity(clears: readonly Clear[], width: number, height: number, tx: number, ty: number): number {
  const toBorder = Math.min(tx, ty, width - tx, height - ty);
  if (toBorder <= MIST.band) return 1;
  let near = Infinity;
  for (const c of clears) near = Math.min(near, Math.hypot(tx - (c.x + 0.5), ty - (c.y + 0.5)) - c.r);
  if (near <= 0) return 0;
  const ring = Math.min(1, near / MIST.ramp);
  // a border's mist thickens over its own few tiles, and stays out of the clear places
  const edge = Math.max(0, 1 - (toBorder - MIST.band) / MIST.edgeRamp);
  return Math.max(ring, edge);
}

/** A cheap hash of a cell to 0..1, so the patches are the same on every machine and every frame. */
function cellNoise(cx: number, cy: number): number {
  let h = Math.imul(cx, 0x27d4eb2d) ^ Math.imul(cy, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x100000000;
}

/** A pixel box of the mist's raster: `x0`,`y0` inclusive, `x1`,`y1` exclusive. */
export interface MistBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The pixels of the raster a change of the clear places can alter, as a box (undefined: none). A pixel's density is the least distance to a clear place's edge, thickened over
 * `MIST.ramp` tiles; a place that is in one list and not in the other (a centre or a radius that moved) therefore reaches no further than its larger radius plus the ramp, and past
 * that its term is 1 in both lists, as it is in every pixel the places that stayed decide alone. The box is that reach of every place that changed, a tile wider, cut to the map.
 */
export function mistChanged(before: readonly Clear[], after: readonly Clear[], width: number, height: number, tile: number): MistBox | undefined {
  const same = (a: Clear, b: Clear) => a.x === b.x && a.y === b.y && a.r === b.r;
  let box: MistBox | undefined;
  const add = (c: Clear) => {
    const reach = c.r + MIST.ramp + 1;
    const b = {
      x0: Math.max(0, Math.floor((c.x + 0.5 - reach) * tile)),
      y0: Math.max(0, Math.floor((c.y + 0.5 - reach) * tile)),
      x1: Math.min(width * tile, Math.ceil((c.x + 0.5 + reach) * tile)),
      y1: Math.min(height * tile, Math.ceil((c.y + 0.5 + reach) * tile)),
    };
    box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
  };
  for (const c of after) if (!before.some((o) => same(o, c))) add(c);
  for (const c of before) if (!after.some((o) => same(o, c))) add(c);
  return box;
}

/**
 * The mist of the pixels in `box` (the whole map when left out), written into `out`, a raster of the whole map's size: alpha 255 where a pixel is mist and 0 where it is clear, never in between,
 * and the colour bytes of a clear pixel 0. A pixel is a function of the pixel and the places alone (the dither and the patches are laid on the world's own pixel grid), so the box written is the
 * same bytes the whole raster holds there.
 */
export function mistFill(out: Uint8ClampedArray, clears: readonly Clear[], width: number, height: number, tile: number, box?: MistBox): void {
  const w = width * tile;
  const h = height * tile;
  const { x0, y0, x1, y1 } = box ?? { x0: 0, y0: 0, x1: w, y1: h };
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = 4 * (y * w + x);
      const d = mistDensity(clears, width, height, (x + 0.5) / tile, (y + 0.5) / tile);
      if (d <= (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
        continue;
      }
      const n = cellNoise(x >> 3, y >> 3);
      const rgb = n < 0.16 ? MIST_RGB.light : n > 0.84 ? MIST_RGB.shade : MIST_RGB.base;
      out[i] = rgb[0];
      out[i + 1] = rgb[1];
      out[i + 2] = rgb[2];
      out[i + 3] = 255;
    }
  }
}

/**
 * The mist of the whole map as RGBA bytes, one game pixel each (`tile` pixels a tile): alpha 255 where
 * a pixel is mist and 0 where it is clear, never in between.
 */
export function mistPixels(clears: readonly Clear[], width: number, height: number, tile: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(width * tile * height * tile * 4));
  mistFill(out, clears, width, height, tile);
  return out;
}
