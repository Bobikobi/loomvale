/**
 * In the town the night pool lights the player and the small still things (public #1204, the speed of the town at night): the lamps and the windows light the ground, and a townsperson, an
 * animal, a house or a stall takes the light of the ground under each of its pixels. Outside the town every body is lit by its own relief as before.
 *
 * It is asked of the place a body stands on and never of where the player is, so walking in or out changes nothing on a thing that stands still. The player is lit whole everywhere. Another body that walks (an animal) goes
 * from one light to the other over the first tiles outside the last cobble: it is laid over the ground's light by a share, and the share is a smooth function of its place alone,
 * so it is the same in both directions and a step moves it by a little.
 *
 * Pure: no Phaser.
 */

/** Tiles from the nearest town tile's edge: a walking body takes the ground's light up to `from` and its own relief's whole light from `to` on. */
export const TOWN_FADE = { from: 0, to: 3, steps: 64 } as const;
/** A thing that stands still is on one side or the other, so nothing of it is worked for a part of its light: the houses at the town's rim stand within this of a town tile. */
export const TOWN_STANDS = 1.5;

/** The one switch for the town's large still things: true lights the houses, the stalls and the fire's bowl by their relief too, each filled once and kept. `?hold=townwhole` is the same for a measure. */
export const TOWN_STILL: boolean = false;

/** At most this wide, art px (one tile): a post, a sign, a barrel, a crate. */
export const SMALL_WIDE = 64;

/** Whether a standing thing stays lit in the town: it is filled once and kept, a burning lamp shows its glass and a sign its shadow. No house, hut or stall, whatever its width. */
export const smallThing = (kind: string, wide: number): boolean => wide <= SMALL_WIDE && !/house|hut|stall/.test(kind);

/** The town's tiles, as the kernel names them (isTownTile), and the tiles of the map near enough to one for a distance to matter: anywhere else the answer is known without asking. */
export interface TownTiles {
  readonly tiles: readonly (readonly [number, number])[];
  readonly width: number;
  /** by tile, row after row: 0 the town itself, 1 its rim, 2 out of its reach */
  readonly kind: Uint8Array;
}

export const NO_TOWN: TownTiles = { tiles: [], width: 0, kind: new Uint8Array(0) };

export function townTiles(map: { width: number; height: number }, isTown: (x: number, y: number) => boolean): TownTiles {
  const tiles: [number, number][] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (isTown(x, y)) tiles.push([x, y]);
  const kind = new Uint8Array(map.width * map.height).fill(2);
  // the nearest two points of two tiles lie (difference - 1) apart on each axis, so only the tiles round each town tile are looked at
  const gap = (d: number): number => Math.max(0, Math.abs(d) - 1);
  const far = Math.ceil(TOWN_FADE.to);
  for (const [tx, ty] of tiles) {
    for (let y = Math.max(0, ty - far); y <= Math.min(map.height - 1, ty + far); y++) {
      for (let x = Math.max(0, tx - far); x <= Math.min(map.width - 1, tx + far); x++) if (gap(tx - x) ** 2 + gap(ty - y) ** 2 < TOWN_FADE.to ** 2) kind[y * map.width + x] = 1;
    }
  }
  for (const [x, y] of tiles) kind[y * map.width + x] = 0;
  return { tiles, width: map.width, kind };
}

/** How far a point (in tiles, with a fraction) is from the nearest town tile: 0 on one; without a town, endless. */
export function fromTown(town: TownTiles, x: number, y: number): number {
  let d = Infinity;
  for (const [tx, ty] of town.tiles) {
    const dx = Math.max(tx - x, 0, x - tx - 1);
    const dy = Math.max(ty - y, 0, y - ty - 1);
    d = Math.min(d, dx * dx + dy * dy);
  }
  return Math.sqrt(d);
}

/** The share of its own light a body standing there takes from the pool, 0 (the ground's light alone) to 1 (as outside the town). */
export function bodyShare(town: TownTiles, x: number, y: number, still: boolean): number {
  const tx = Math.floor(x), ty = Math.floor(y);
  const kind = tx < 0 || ty < 0 || tx >= town.width ? undefined : town.kind[ty * town.width + tx];
  if (kind === 0) return 0;
  if (kind === 2) return 1;
  const d = fromTown(town, x, y);
  if (still) return d <= TOWN_STANDS ? 0 : 1;
  const t = Math.min(1, Math.max(0, (d - TOWN_FADE.from) / (TOWN_FADE.to - TOWN_FADE.from)));
  return Math.round(t * t * (3 - 2 * t) * TOWN_FADE.steps) / TOWN_FADE.steps;
}

/**
 * The part of a lamp's light a figure takes in the town, where the pool does not light it: the ground's whole light made it half again as bright as its own relief had. Read from two
 * places by the town's south lamps against the relief-lit figure (0.30 and 0.33 of the light over the night's).
 */
export const TOWN_TAKES = 0.32;

/**
 * The tint that leaves a figure TOWN_TAKES of the lamp's light under it: `base` the ground's own light, `lamp` the colour the lamp adds, `level` how much of it falls at the feet (0 to 1).
 * White where no lamp reaches, so the night's own dark is never darkened, and white at a whole `share` (outside the town).
 */
export function takenTint(base: readonly number[], lamp: readonly number[], level: number, share: number): number {
  let out = 0;
  for (let c = 0; c < 3; c++) {
    const b = Math.max(0.02, base[c]!), l = lamp[c]! * level;
    const kept = 1 - ((1 - TOWN_TAKES) * l * (1 - share)) / (b + l);
    out = out * 256 + Math.round(255 * kept);
  }
  return out;
}

/** Suns with their shadows at a share of themselves: what the pool lays of a body's shadow, and the rest the cast layer lays. */
export const sunsAt = <S extends { alpha: number }>(suns: readonly S[], share: number): readonly S[] =>
  share >= 1 ? suns : share <= 0 ? [] : suns.map((s) => ({ ...s, alpha: s.alpha * share }));
