/**
 * What a burst of the effect layer (effect-layer.ts `burst`) is on a painted land. The layer's own bits are 16 px squares there and stay cut
 * (idle-air.ts), so each is thrown by the painted air instead: a medium (dust, smoke, a spark's or a mote's light, a drop) smooth at the screen's
 * pixels, a body (a leaf, a splinter, a stone, a clod) in art px, cut from a kit sprite (DECISIONS 2026-12-09 and 2026-12-12). Pure: which spec
 * a burst flies on; painted-air.ts draws it. The flights follow the layer's (`BURST_FLIGHT`), so both doors throw the same moment.
 */
import { EMBER, LEAF, SMOKE, type AirSpec, type FlightSpec } from './air-core';
import type { AIR_PREFIX } from './idle-air';
import { BURST_FLIGHT, type BurstStyle, type BurstTexture } from './effects';
import { RAMPS } from './light';
import { SQUASH } from './ring';

/** A thrown body: its frames are cut from the kit sprite `ref`, each `[x, y, w, h]` in art px, laid in the middle of a `cell`. */
export interface BitSpec extends FlightSpec {
  key: `${typeof AIR_PREFIX}${string}`;
  ref: string;
  cell: readonly [number, number];
  cuts: readonly (readonly [number, number, number, number])[];
  /** the outline of each cut, a row of `x` (kept) and `.` (left out) for each of its rows: a bit cut square reads as a tile. A cut without one is kept whole */
  shapes?: readonly (readonly string[])[];
  /** cut from the piece as the land draws it (painted.ts `skinOf`), not from the kit's own picture */
  skinned?: boolean;
  /** quarter turns a second while it is in the air; it lies still once it is down */
  spin: number;
}

/** Shade in the ground's own colour at night. A step stays flat on its birth row. */
export type BurstMedium = AirSpec & { nightGround?: 'step' | 'flight' };
export type BurstLook = { kind: 'medium'; spec: BurstMedium } | { kind: 'body'; spec: BitSpec };

const PAPER = RAMPS[0]![5]!;
const GREY_PALE = RAMPS[0]![4]!;
const GREY = RAMPS[0]![3]!;
const GREY_DEEP = RAMPS[0]![2]!;
const SAND = RAMPS[2]![3]!;
const CREAM = RAMPS[2]![4]!;
const WATER = RAMPS[3]![3]!;
const WATER_PALE = RAMPS[3]![4]!;
const GOLD_DEEP = RAMPS[5]![0]!;
const GOLD = RAMPS[5]![1]!;
const YELLOW = RAMPS[5]![2]!;

const KIT = 'core/base-kit:props/';

/** A flight of the layer as the air reads one: the angles' fan as the box of speeds it spans (world px a second, down positive). */
export function flightOf(style: BurstStyle): Pick<FlightSpec, 'life' | 'vx' | 'vy' | 'ay' | 'lift'> {
  const f = BURST_FLIGHT[style];
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const [a, b] = f.angle;
  const fast = f.speed[1];
  const slow = f.speed[0];
  // the highest a fan throws is straight up when the angles hold it, else at the nearer end
  const ups = [Math.sin(rad(a)), Math.sin(rad(b)), ...(a <= 270 && b >= 270 ? [-1] : [])];
  return { life: f.lifespan, vx: [Math.cos(rad(a)) * fast, Math.cos(rad(b)) * fast], vy: [Math.min(...ups) * fast, Math.max(...ups) * slow], ay: f.gravityY, lift: [0, 0] };
}

/** a puff of dry ground: soft, opening and gone; pale over the ground it came from */
const PUFF_GLOW: AirSpec['glow'] = { across: 7, core: 0.3, ink: [CREAM, SAND], add: false, lobes: true };
const puff = (style: BurstStyle, size: number): BurstMedium => ({
  ...flightOf(style), key: 'fx-air-puff', glow: PUFF_GLOW, alpha: [0.75, 0.45, 0], lit: false, size, grow: 2, spread: [1, 0.5],
  // it hangs low over the ground and does not fall back: a puff thrown at the bits' speed would stand as high as her knees
  life: style === 'step' ? [320, 520] : [380, 640], ay: 0, ...(style === 'step' ? {} : { vy: [-8, -1] }), dusk: { tint: SAND, alpha: 0.6 },
  nightGround: style === 'step' ? 'step' : 'flight',
});
/** the dust of stone and of a heavy thing coming down: greyer than the path's */
const dust = (style: BurstStyle): BurstMedium => ({
  ...puff(style, 1.3), key: 'fx-air-stone-dust', glow: { ...PUFF_GLOW, ink: [PAPER, GREY_PALE] }, alpha: [0.6, 0.4, 0], life: [420, 760], dusk: { tint: GREY_PALE, alpha: 0.6 },
});
/** what a blow knocks off a stone: low, thin and in the stone's own greys, so it never reads as smoke */
const rockDust = (style: BurstStyle): BurstMedium => ({
  ...dust(style), key: 'fx-air-rock-dust', glow: { ...PUFF_GLOW, across: 5, ink: [GREY, GREY_DEEP] }, alpha: [0.5, 0.3, 0], grow: 1.6, life: [260, 480], dusk: { tint: GREY, alpha: 0.5 },
});
/** a point of light laid over the ground and not added to it, so it holds by day as at night */
const SPARK_GLOW: AirSpec['glow'] = { across: 5, core: 0.35, ink: [PAPER, PAPER], add: false };
const spark = (style: BurstStyle): AirSpec => ({
  ...EMBER, ...flightOf(style), key: 'fx-air-spark', glow: SPARK_GLOW, alpha: [1, 0.9, 0], ax: [0, 0], grow: 0.4,
  // struck sparks are light, not matter: they do not fall (as the layer's)
  ay: style === 'fan' ? 0 : BURST_FLIGHT[style].gravityY,
  tints: style === 'rise' ? [YELLOW, GOLD] : [PAPER, YELLOW, GOLD],
  spread: style === 'rise' ? [5, 3] : [1, 1],
});
const motes = (style: BurstStyle): AirSpec => ({
  ...spark(style), key: 'fx-air-lift', glow: { ...SPARK_GLOW, across: 3.5 }, grow: 0.8,
  // motes that part start as one cluster, a point's in the sparks' gold; scattered and white, so few of them read as fireflies
  tints: style === 'part' ? [YELLOW, GOLD] : [PAPER, CREAM],
  ...(style.startsWith('part') && { spread: [0.9, 0.6] }),
});
/**
 * A new level's sparks and motes by day, over the light it lays: lit grass comes up to the plain spark's own yellow and hid it. As wide as the plain ones; a white heart in deep gold holds against it, by its colour and not by its
 * brightness.
 */
const LIT_GLOW: AirSpec['glow'] = { ...SPARK_GLOW, core: 0.6, ink: [GOLD, GOLD_DEEP], heart: { across: 1.5, ink: PAPER } };
const litSpark = (style: BurstStyle): AirSpec => ({ ...spark('rise'), ...flightOf(style), key: 'fx-air-lit-spark', glow: LIT_GLOW, tints: undefined });
const litMotes = (style: BurstStyle): AirSpec => ({ ...motes('rise'), ...flightOf(style), key: 'fx-air-lit-mote', glow: { ...LIT_GLOW, across: 3.5, heart: { across: 1.1, ink: PAPER } }, tints: undefined });
const drops = (style: BurstStyle): BurstMedium => ({
  ...flightOf(style), key: 'fx-air-drop', glow: { across: 3, core: 0.55, ink: [WATER_PALE, WATER], add: false, heart: { across: 0.7, ink: PAPER } }, alpha: [1, 1, 0.6], lit: false, spread: [2, 0.5], nightGround: 'flight',
});
/**
 * A ring on the water: one soft line, twice as wide as high as the camera sees a flat ring, opening and fading where it was born. Two spreads: a thing
 * that breaks the water (a catch, a sunk stone, a float) and a fish that only touches it, slower. With motion off the ring keeps its size and fades.
 * It is brightest as it is born and well short of the paper's white even then: brighter, the first small oval reads as a drawn outline.
 */
const RING: BurstMedium = {
  key: 'fx-air-ring', glow: { across: 44, core: 0.3, ink: [PAPER, WATER_PALE], add: false, ring: SQUASH }, life: [900, 900], vx: [0, 0], vy: [0, 0], lift: [0, 0],
  alpha: [0.6, 0.5, 0.28, 0], lit: false, size: 0.2, grow: 5, dusk: { tint: WATER, alpha: 0.6 }, nightGround: 'flight',
};
export const WATER_RINGS = {
  splash: RING,
  rise: { ...RING, life: [1200, 1200], size: 0.15, grow: 5 },
  /** an animal's muzzle comes down to drink: small and faint, one each time it begins to drink */
  drink: { ...RING, size: 0.1, grow: 3.4, alpha: [0.5, 0.4, 0.2, 0] },
  still: { ...RING, life: [1200, 1200], size: 0.5, grow: 1, alpha: [0.6, 0.6, 0.6, 0] },
} as const satisfies Readonly<Record<string, BurstMedium>>;
export type WaterRing = keyof typeof WATER_RINGS;
/** how long after a ring the next one of the same splash starts, ms */
export const WATER_RING_GAP_MS = 220;

const smoke = (): BurstMedium => ({ ...SMOKE, life: [1100, 2000], vy: [-14, -7], alpha: [0.2, 0.6, 0.35, 0], spread: [2.5, 1], size: 0.9, nightGround: 'flight' });

const bit = (key: BitSpec['key'], ref: string, cell: BitSpec['cell'], cuts: BitSpec['cuts'], spin: number) => (style: BurstStyle): BitSpec => ({
  ...flightOf(style), key, ref: `${KIT}${ref}`, cell, cuts, spin, alpha: [1, 1, 1, 0], spread: [1.5, 0.5], life: [480, 820],
});
/** the grove's own falling leaf (air-core.ts `LEAF`), kicked up instead of falling */
const leaf = (style: BurstStyle): BitSpec => ({ ...bit(LEAF.key, 'air_leaf', LEAF.cell, [[0, 0, 8, 8], [8, 0, 8, 8], [16, 0, 8, 8]], 4)(style), ay: 22, life: [600, 1000] });
/** At night the leaf's centre disappears against the path while its ink reads as a ring. Kick only the solid interior. */
const stepLeaf = (): BitSpec => ({
  ...leaf('step'), key: 'fx-air-step-leaf', cell: [3, 2], cuts: [[2, 3, 3, 2], [10, 3, 3, 2], [18, 3, 3, 2]],
  shapes: [['xxx', '.xx'], ['.xx', 'xxx'], ['xxx', 'xx.']],
});
// cut from inside the sprites, clear of their ink edge: at this size the edge is most of a bit, and it reads as a dark fleck
const chip = bit('fx-air-splinter', 'fallen_branches', [5, 3], [[13, 24, 5, 2], [8, 26, 3, 2]], 8);
/** the sandstone crumbs a foot sends off a ruin's floor */
const grit = (style: BurstStyle): BitSpec => ({ ...bit('fx-air-grit', 'rubble', [4, 3], [[97, 53, 3, 3], [81, 21, 4, 3], [96, 51, 2, 2]], 6)(style), shapes: [['.xx', 'xxx', 'xx.'], ['.xx.', 'xxxx', '.xx.'], ['xx', '.x']] });
/** the chips a pick strikes off a stone, in the stone's own greys */
const stoneChip = (style: BurstStyle): BitSpec => ({ ...bit('fx-air-stone-chip', 'rock_stones', [4, 3], [[39, 44, 4, 3], [7, 42, 3, 3], [52, 41, 3, 2]], 6)(style), skinned: true, shapes: [['.xx.', 'xxxx', 'xxx.'], ['.xx', 'xxx', 'x..'], ['xx.', '.xx']] });
/** what a hand strips off a plant: a long pointed straw leaf with no dark ring (the grove's own leaf, in a handful, reads as nuts) */
const blade = (style: BurstStyle): BitSpec => ({ ...bit('fx-air-blade', 'log_fallen', [7, 3], [[8, 41, 7, 3], [11, 57, 7, 3]], 4)(style), ay: 22, life: [600, 1000], shapes: [['....xx.', '..xxxxx', 'xxxx...'], ['.xxx...', 'xxxxxx.', '....xxx']] });
const clod = bit('fx-air-clod', 'dig_spot', [4, 3], [[13, 23, 4, 3], [13, 27, 3, 3]], 4);

const LOOKS: Readonly<Record<BurstTexture, (style: BurstStyle) => BurstLook>> = {
  'fx-puff': (s) => ({ kind: 'medium', spec: puff(s, 1) }),
  'fx-dust': (s) => ({ kind: 'medium', spec: s === 'fan' ? rockDust(s) : dust(s) }),
  'fx-smoke': () => ({ kind: 'medium', spec: smoke() }),
  'fx-spark': (s) => ({ kind: 'medium', spec: s === 'rise-lit' ? litSpark(s) : spark(s) }),
  'fx-mote': (s) => ({ kind: 'medium', spec: s === 'rise-lit' ? litMotes(s) : motes(s) }),
  'fx-drop': (s) => ({ kind: 'medium', spec: drops(s) }),
  'fx-leaf': (s) => ({ kind: 'body', spec: s === 'fan' ? blade(s) : leaf(s) }),
  'fx-chip': (s) => ({ kind: 'body', spec: chip(s) }),
  'fx-grit': (s) => ({ kind: 'body', spec: s === 'fan' ? stoneChip(s) : grit(s) }),
  'fx-dirt': (s) => ({ kind: 'body', spec: clod(s) }),
};

const made = new Map<string, BurstLook>();

/** What a burst is on a painted land: one object for each texture and flight, kept, so its pool is found by the pair. */
export function burstLook(texture: BurstTexture, style: BurstStyle, night = false): BurstLook {
  const nightLeaf = night && texture === 'fx-leaf' && style === 'step';
  const id = nightLeaf ? 'fx-leaf|step|night' : `${texture}|${style}`;
  let look = made.get(id);
  if (!look) made.set(id, (look = nightLeaf ? { kind: 'body', spec: stepLeaf() } : LOOKS[texture](style)));
  return look;
}

/**
 * How long after its birth (s) a thrown thing comes down on its ground row, from its height over it, its speed and its fall; Infinity when it
 * never does. A body lies where it came down and a drop is gone there.
 */
export function landsAt(up: number, vy: number, ay: number): number {
  if (up < 0) return 0;
  if (ay <= 0) return vy > 0 ? up / vy : Infinity;
  return (-vy + Math.sqrt(vy * vy + 2 * ay * up)) / ay;
}
