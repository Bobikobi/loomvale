/**
 * The figure's contact patch, the pure parts (figure presence, step A of the lane `presence`, 11.11):
 * how strong the patch is on a given ground, and how its strength moves so it never pops while the figure walks.
 * No Phaser here, so the rules are tested alone (test/contact.test.ts).
 */

/**
 * The painted lands' camera (figure presence, owner 11.11: zoom 3 stays, zoom 4 dropped): screen pixels per art pixel.
 * The one named number; the camera zoom is `ART_PX_WORLD * this` (a whole number, so every art pixel is a whole block of screen pixels).
 */
export const PAINTED_SCREEN_PX_PER_ART_PX = 3;

/** The screen height (CSS px) the owner's zoom 3 was picked on: a full screen. */
export const PAINTED_ZOOM_REF_HEIGHT = 1080;

/**
 * The phone camera (`zoom=auto`, private #33, manager's ruling of 21.11): the CSS pixels one art pixel gets so the figure keeps the share of
 * the screen's height she has at zoom 3 on a 1080 px high screen: max(1, round(3 x height / 1080)). 1080 gives 3, 390 gives 1.
 */
export function phoneArtPx(cssHeight: number): number {
  return Math.max(1, Math.round((PAINTED_SCREEN_PX_PER_ART_PX * cssHeight) / PAINTED_ZOOM_REF_HEIGHT));
}

/**
 * The camera zoom of the phone camera: whole CSS pixels per art pixel turned into whole canvas (device) pixels, so every art pixel is a whole block
 * of device pixels (no half pixels, no smoothing). `canvasPerCss` is the canvas's device pixels per CSS pixel (view.ts pixelRatio()).
 */
export function phoneCameraZoom(artPxWorld: number, cssHeight: number, canvasPerCss = 1): number {
  const ratio = canvasPerCss > 0 ? canvasPerCss : 1;
  return artPxWorld * Math.max(1, Math.round(phoneArtPx(cssHeight) * ratio));
}

/**
 * The figure's height in art pixels on a painted land: the yardstick the lantern's pool, the contact patch's ring and the 16 px people are sized in. 50 is the owner's word of
 * 16.12 ("אז 50", after the stills 67, 58 and 50 at the plaza, DECISIONS 2026-12-16); it was 67 from 07.12 (the kit's native sheets one to one) and 50 before it (his pick of 29.11).
 */
export const FIGURE_ART_H = 50;

/** The round foot's diameter as a share of the standing figure's height. */
export const FOOT_DIAMETER_PER_HEIGHT = 0.25;

/**
 * The kit's native sheets on a painted land (the owner, 07.12): one sheet pixel is one art pixel, so every device pixel scale of the painting draws the kit in whole blocks and no sheet is
 * reduced at build time. From 06.12 it was 3/4 (the adult 50.25). A clip's own fit (`fit_permille`) still comes on top of it. The hand-cut objects below keep the size they had, except the
 * town's people, who grow with it.
 */
export const KIT_ART_PX = 1;

/** The adult's height in art pixels as the kit's native sheets draw it, one sheet pixel to one art pixel (the human base body's walk sheet and its clips at their fit: 96 rows of an idle clip at fit 0.698, DECISIONS 2026-11-28). */
export const FIGURE_NATIVE_ART_H = 67;

/**
 * What a person's body (the human, elf and skeleton sheets: walk, clips and every dress of them) is shown at on a painted land, art pixels a sheet pixel, on top of `KIT_ART_PX`: the
 * figure's height over the adult's native one (50 over 67, DECISIONS 2026-12-16). A clip's own fit comes on top of it as before, so every body keeps its size beside her; the town's
 * people below take it too, and so do the creatures (`isCreaturePath`, the manager's ruling of 16.12: the 06.12 ratio back). Props and items do not.
 */
export const BODY_ART_PX = FIGURE_ART_H / FIGURE_NATIVE_ART_H;

/** The adult's height in art pixels as the kit draws him on a painted land: his native height at the body's factor (50). Until 06.12 the cast was reduced by `FIGURE_ART_H` over this. */
export const FIGURE_DRAWN_ART_H = Math.round(FIGURE_NATIVE_ART_H * BODY_ART_PX);

/** Whether a kit path (`chars/human_down`, no pack prefix) is a person's body: the sheets of the races, which take `BODY_ART_PX`. The elder and the trader are hand-cut and take it through `townPerson`. */
export const isBodyPath = (path: string): boolean => /^chars\/(human|elf|skeleton)_/.test(path);

/** Whether a kit path is a creature (`creatures/roe_walk`): the animals take `BODY_ART_PX` too, so each keeps its size beside her (the manager's ruling of 16.12: the 06.12 ratio back, x0.746). */
export const isCreaturePath = (path: string): boolean => /^creatures\//.test(path);

/** Whether a kit path is a sheet of a town person drawn on their own (townsfolk.ts: `chars/maru_idle_front`, `chars/pell_show_front`); its factor is `townPersonFactor`. */
export const isTownPersonPath = (path: string): boolean => /^chars\/(maru|pell)_/.test(path);

/** Whether a kit path is a figure the owner's pick of 16.12 12:4x ("3", full resolution) draws smooth at the screen's pixels: a person's body, a creature, the elder and the trader (and their blink). */
export const isFigurePath = (path: string): boolean => isBodyPath(path) || isCreaturePath(path) || isTownPersonPath(path) || /^chars\/(elder|trader)(_blink)?$/.test(path);

/** A town person's height: picked on 07.12 at a kit factor of 3/4 (hub card people-town-0712b), carried by the kit's factor and the body's (`BODY_ART_PX`, 16.12) so the person keeps their size beside the figure. */
const townPerson = (pickedAtThreeQuarters: number): number => (pickedAtThreeQuarters * KIT_ART_PX * BODY_ART_PX) / (3 / 4);

/**
 * The people who play sheets of their own (townsfolk.ts) stand as tall as the still they replace: Maru as the elder (46) and Pell as the trader's neighbour (49: DECISIONS of the
 * townsfolk lane, the heights the owner's looks were drawn to), through `townPerson`. Every sheet of one person has ONE factor, the height over the rows their idle front draws (soles to crown,
 * measured on the cut sheets), so an arm raised in an action does not shrink them the way a height cut to the tallest drawing of its sheet would. Each sheet's cell has the soles on its bottom row.
 */
const TOWN_PEOPLE = { maru: { height: townPerson(46), rows: 65 }, pell: { height: townPerson(49), rows: 66 } } as const;

/** Art px a sheet px of a town person's own sheet stands at, or undefined for any other path. */
export function townPersonFactor(path: string): number | undefined {
  const who = /^chars\/(maru|pell)_/.exec(path)?.[1] as keyof typeof TOWN_PEOPLE | undefined;
  return who === undefined ? undefined : TOWN_PEOPLE[who].height / TOWN_PEOPLE[who].rows;
}

/**
 * Placed kit objects that do NOT follow the kit's factor (KIT_ART_PX; before 06.12 the figure's, FIGURE_ART_H over FIGURE_DRAWN_ART_H), by path in the kit: the height in art
 * pixels the opaque drawing of each stands at (its native sheet shown at that height over its own, nearest: not a whole number of device pixels a sheet pixel, an open
 * question for the owner, 06.12). The painting is not reduced, so an object that stands beside a painted twin must match the twin, not the figure; the table (lane valley-scale-59, 29.11, from the owner's
 * "objects too small or too big in every picture") names the twin or the real proportion of each. The lantern post (78, the small painted lamp posts) and the old sign (32) are
 * the owner's own cuts of 29.11 19:55; every other path here is the table's proposal. A path left out follows the factor. The camp fires and rubble heap keep their pre-table
 * heights this way.
 * Read by the cast step (tools/src/kit/cast-scale.ts).
 */
export const CAST_OBJECT_ART_H: Readonly<Record<string, number>> = {
  // owner's cuts (29.11 19:55)
  'props/lantern_post': 78,
  'props/sign': 32, // kept for a creator's slot sign (SIGN_SPRITE in world.ts): no core placement uses it since the hanging sign
  // trees and stones: the painted oaks are 90-100 tall; a standing stone is about 2 m
  // the oak and the statue stand at a whole number of device px a sheet pixel at the 2K camera (x4), owner's pick 06.12 11:12 'B on 2K': the oak at 1 art px a sheet pixel (4 device px, its 104 rows), the statue at 3/4 (3 device px, its 153 rows)
  'props/tree_oak': 104,
  'props/dead_tree': 95,
  'props/young_tree': 67,
  'props/sapling': 55,
  'props/standing_stone': 60,
  'props/broken_statue': 114.75,
  // bushes: the painted bushes are 55-60 wide x 35-45 tall; the fruiting bush stands at the height of its emptied twin (the owner, 06.12: "the round bush with the red fruit is too big", 50 against the young trees' 29-45)
  'props/bush_berry': 36,
  'props/bush_empty': 36,
  'props/fig_bush': 50,
  'props/fig_bush_empty': 50,
  // rocks, stones, stump, logs: the painted twins and the style card's 0.58-0.74 x figure for rocks
  'props/rock_mossy': 32,
  'props/rock_small': 30,
  'props/rock_stones': 30,
  'props/pebbles': 20,
  'props/stump': 22,
  'props/log_fallen': 40,
  'props/log_mossy': 35,
  'props/hazard_pit': 40,
  // the town's people (the owner's pick of 07.12, hub card people-town-0712b): the trader as tall as an adult, the elder an old man a little shorter (88 rows to 96); the figure's edge is drawn round each on a painted land
  'chars/elder': townPerson(46),
  'chars/elder_blink': townPerson(46),
  'chars/trader': townPerson(50),
  'chars/trader_blink': townPerson(50),
  // the painted hanging sign, cut from the plate at its own size (1 painted px = 1 art px)
  'props/sign_hanging': 73,
  'props/sign_hanging_r': 73,
};

/**
 * A find lying on the ground (fallen fruit, a half-buried find, what was dropped or put down) is drawn at most this share of the berry bush's width (the manager, 07.12: with the kit one to one a
 * fallen cluster came out wider than the bush it fell from). The item in the bag, in a shop and in the hand keeps its own size, and so does what is lifted as it lies (the stones).
 */
export const GROUND_FIND = { ofWidth: 0.5, source: 'props/bush_berry' } as const;

/** The camera zoom of a painted land: `figzoom` (a whole number of screen px per art px, for tests) when asked, else the default above. */
export function paintedCameraZoom(artPxWorld: number, figZoom = 0): number {
  const k = figZoom > 0 ? Math.round(figZoom) : PAINTED_SCREEN_PX_PER_ART_PX;
  return artPxWorld * k;
}

/** CIE lightness L* (0-100) of an sRGB colour given as 0-255 */
export function lstar(r: number, g: number, b: number): number {
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

/**
 * How far under the ring's median L* the band under her feet is aimed (the contact patch, painted.ts CONTACT.aim). 10.5 until 19.12: with the grey ground circle gone it left her patch
 * at 0.60 of the ground beside it where the elder's shade reads 0.50-0.54 (measured at noon, in rain and at 22:00, DECISIONS 2026-12-19); 17 puts her in his range in all three.
 */
export const CONTACT_AIM_L = 17;

export interface ContactAim {
  /** L* the band under the feet should sit below the surrounding ring's median */
  aim: number;
  /** nothing is drawn where the band is already this far (or more) under the ring */
  skip: number;
  /** the strongest alpha the patch may have */
  max: number;
  /** the share of the measured band the patch covers (the band is wider than the patch), so the patch aims a little deeper */
  cover: number;
}

/** the alpha of a multiply patch in `tint` that takes the band's mean colour to the aimed lightness; 0 where the ground is dark enough already */
export function aimAlpha(band: readonly [number, number, number], bandL: number, ringL: number, tint: number, a: ContactAim): number {
  if (bandL <= ringL - a.skip) return 0;
  const target = bandL - (bandL - (ringL - a.aim)) / a.cover;
  const tr = (tint >> 16) & 255, tg = (tint >> 8) & 255, tb = tint & 255;
  const at = (alpha: number): number =>
    lstar(band[0] * (1 - alpha * (1 - tr / 255)), band[1] * (1 - alpha * (1 - tg / 255)), band[2] * (1 - alpha * (1 - tb / 255)));
  if (at(0) <= target) return 0;
  if (at(a.max) > target) return a.max;
  let lo = 0, hi = a.max;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) > target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** the time constant of the strength's easing, ms, and the most it may move in one 16 ms frame */
export const CONTACT_TAU_MS = 150;
export const CONTACT_SLEW_PER_16MS = 0.05;

/** moves the drawn alpha toward its target: an exponential ease, never faster than the slew limit, so a jump of the target never pops */
export function easeAlpha(current: number, target: number, deltaMs: number): number {
  const k = 1 - Math.exp(-Math.max(0, deltaMs) / CONTACT_TAU_MS);
  const slew = (CONTACT_SLEW_PER_16MS * Math.max(0, deltaMs)) / 16;
  const step = Math.max(-slew, Math.min(slew, (target - current) * k));
  return current + step;
}

/**
 * The sole a light she holds lays its pool at, for one sheet (one facing): the median of its frames' soles, held while she walks. An old walk sheet's lowest row moves by up to
 * 16 sheet px from frame to frame (11 art px on the land), and a pool read per frame would bob with her steps; her contact shadow keeps the per-frame read (the manager, #1204).
 */
export function standSole(frameSoles: readonly number[]): number {
  return median(frameSoles);
}

/** the median of numbers (the middle one, the mean of the two middle ones when even) */
export function median(v: readonly number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** the lowest opaque row of one frame (-1 when it is empty) */
export function bottomRow(f: number, w: number, h: number, alphaAt: (f: number, x: number, y: number) => number): number {
  for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (alphaAt(f, x, y) > 32) return y;
  return -1;
}

/**
 * Where the drawn feet are across a frame: for each frame the middle of the opaque columns in its lowest three opaque rows, the median over
 * the frames, in art pixels from the frame's middle (negative = left). `alphaAt(frame, x, y)` reads one pixel of one frame.
 */
export function feetOffset(frames: number, w: number, h: number, alphaAt: (f: number, x: number, y: number) => number): number {
  const mids: number[] = [];
  for (let f = 0; f < frames; f++) {
    const bottom = bottomRow(f, w, h, alphaAt);
    if (bottom < 0) continue;
    let lo = w, hi = -1;
    for (let y = bottom; y > bottom - 3 && y >= 0; y--) for (let x = 0; x < w; x++) if (alphaAt(f, x, y) > 32) { if (x < lo) lo = x; if (x > hi) hi = x; }
    if (hi >= 0) mids.push((lo + hi + 1) / 2 - w / 2);
  }
  return median(mids);
}

/** the drawn sole of a frame whose lowest opaque row is `bottom`: the sheets' feet sit 0.7 art px under their lowest row (FIGURE_SOLE 94.7 on row 94) */
export const SOLE_BELOW_BOTTOM = 0.7;

/**
 * How many rows under a sheet's named ground point its figure is drawn standing: the drawn sole of its standing frame (`bottom` its lowest opaque row, -1 when empty)
 * less the point's row. A character's stride and clip anchors stand over the drawn feet (a creature's stand on them), so the point is not where she is seen to stand.
 */
export function feetBelowAnchor(bottom: number, anchorRow: number): number {
  return bottom < 0 ? 0 : bottom + SOLE_BELOW_BOTTOM - anchorRow;
}

/**
 * The disc row (the disc's own y, in the discs' units) of the trunk a body stands against from the north, or Infinity. The walk stops the box at the disc while the
 * drawn feet hang under the box, past the foot painted `reach` under the disc: by the feet alone she would be drawn over the whole tree she is behind. `halfW` is the
 * box's half width; a body `reach` or more north of the disc has its feet above the foot already.
 */
export function behindTrunk(x: number, y: number, discs: readonly { x: number; y: number; r: number }[], halfW: number, reach: number): number {
  let row = Infinity;
  for (const d of discs) if (y < d.y && d.y - y < reach && Math.abs(x - d.x) < halfW + d.r) row = Math.min(row, d.y);
  return row;
}
