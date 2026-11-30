/**
 * The shadows check's measures (public #1071): the owner's light rules L2, L10, L11 and L12 (his notes of 10-11 November) as numbers on the engine's own frames.
 *
 * What it reads. For each view and hour the capture (capture.ts) holds three frames and the page's own record of every piece in view:
 *   C  the frame as drawn      K  the same with the shadow pass out (cover shade on)      N  the same with the cover's shade out too: the plates alone
 * so `K - C` is the engine's cast alone (a reference that costs nothing, because the engine has a lever for it), and `N` is where a PAINTED shadow can only come from the plate.
 * The sun is the page's own (a painted land replaces the bundle's sun table with the rows of its light), read at the held minute through game/src/cast.ts: the one place the
 * engine's shear, length cap and rounding live.
 *
 * What each rule is measured as, per standing piece in view (frame pixels, 1920 x 1080: the camera draws 3 frame pixels to an art pixel):
 *   L2  a cast is present: the part of the piece's expected shadow that no piece covers and no other piece's expected shadow reaches (its exclusive region) is darker in C than in K by
 *       `castDrop` levels over at least `recallMin` of its area, at every hour with a sun where that region is at least `areaMin` pixels.
 *   L11 one sun: the dark that is the piece's (the engine's cast inside its expected shadow, the cast no piece expects and the plate's own persistent dark, the last two taken to the piece
 *       whose base is nearest in units of its zone) starts at the base (some of it within `footReach`) and lies where the sun puts a shadow: no more than a quarter of it (and under
 *       `areaMin` pixels) outside every piece's expected shadow grown by `tol`. The owner's "within 15 degrees" is this region, not an angle: a shadow's visible part is shaped by what stands over it,
 *       so its middle does not point the sun's way, but the engine's own rule says exactly where the sun puts every pixel of it, and `tol` (2 art pixels) is wider than 15 degrees out to 8 art pixels.
 *   L10 the shadow moved: the dark that is the piece's at 10:00 and at 16:00 is no more the same pixels than the sun's own motion makes the expected shadows (plus `stayTol`), where the sun
 *       moves the expected shadow by at least 40 percent of it.
 *   L12 nothing dark stays: a region of the PLATES (N) that is darker than the lit ground round it at both 10:00 and 16:00, in the same place, beside a piece's foot, outside every piece,
 *       `areaMin` pixels or more, and no plate join (joins.ts). The count is of pieces.
 * A piece the rules cannot read at an hour (its expected shadow is too small, shared with its neighbours', or off the frame) is `na` for that rule, left out of the percentages, whose
 * denominators are printed. Trees (oak, pine, bush) are listed but not counted in the headline L12: their dark under the crown is cover shade by design (the grade lane's audit did the same).
 * The figure stands in every view as the control: an actor's engine cast, which must pass.
 */
import { components, dilate, erode, boxMean, nearestOffsets, type Gray, type Rgba } from './image';
import { canopyPatches, groundPatches } from './ground';
import { expectedCast, piecesMask, sunOf, type Piece, START_UNDER } from './geometry';
import { findJoins, joinMaskOf, type Join } from './joins';

/** the numbers the measures are held to; every one is a pixel count, a share or an angle at the game's zoom (the camera draws 3 frame pixels to an art pixel) */
export const BARS = {
  /** levels of luma the frame is darker by with the cast on than with it off, for a pixel to be the engine's cast */
  castDrop: 6,
  /** a plate pixel is dark when its 9-pixel neighbourhood is less than this share of the lit ground's light round it (the mean of the non-piece pixels in a (2 * litRadius + 1) square) */
  darkShare: 0.9,
  litRadius: 60,
  /** a dark region must be wider than 2 * openRadius + 1 pixels (4 art pixels) to count: a thin dark line is texture */
  openRadius: 6,
  /** an expected shadow with fewer exclusive visible pixels than this at an hour cannot be read there, and a dark region of fewer is not a shadow (about 11 art pixels) */
  areaMin: 100,
  /** share of the expected region that must be darkened for the cast to be present: set under what the figure's own engine cast reads (0.49 to 0.57 on the door frame: the cast's rim is soft), so the control passes */
  recallMin: 0.4,
  /** a shadow starts at the foot when some of it is this close to the foot (3 art pixels a foot row, and the foot's own width) */
  footReach: 24,
  /** the expected shadow is grown by this many pixels (2 art pixels) before dark outside it counts as stray: the owner's 15 degrees, as the region the engine's rule gives */
  tol: 6,
  /** share of a piece's dark that may lie outside the grown expected shadow */
  strayMax: 0.25,
  /** a shadow may share this much more of its pixels between 10:00 and 16:00 than the sun's own motion makes the expected ones share */
  stayTol: 0.25,
  /** L10 is readable when the sun's motion between the two hours moves at least this share of the expected shadow (its overlap with itself is at most 1 minus this) */
  moveMin: 0.4,
  /**
   * what the picture marks: a wrong or missing shadow (dark that stays, dark that does not move, dark off the sun's direction, dark no piece owns) of at least this many frame pixels, the
   * biggest first, at most `rings` of them in a spot. 2500 frame pixels is 280 art pixels, about 17 x 17: a small stone's shadow is under it, a wall's is over. OPEN: the owner judges it.
   */
  ringMin: 2500,
  /** the same cut-off for the small standing pieces (a sign post, a hanging sign, a lamp post, a small stall, a crate: standing non-tree pieces up to `smallHeight` frame pixels tall) and for the trees and the canopy: their shadows are small, a cut-off made for a wall hides them. OPEN: the owner judges it. */
  smallMin: 250,
  treeMin: 1000,
  smallHeight: 300,
  /** at most this many rings a class (ground, small pieces, trees) in a spot, so a big patch does not swallow the small ones */
  rings: 5,
} as const;

/** the two hours L12 and L10 compare: 10:00 and 16:00 */
export const PAIR: readonly [number, number] = [600, 960];
/**
 * the hours the verdicts are read at: morning, the golden hour and late afternoon. The capture also holds 18:30, where the sun is low and the engine's own cast fades under the bar of
 * `castDrop`; it is there for the calibration against the grade lane's audit (which read 13:24 and 18:30), and is listed, not judged.
 */
export const CHECK_HOURS: readonly number[] = [600, 804, 960];

export type Verdict = 'pass' | 'fail' | 'na';

export interface Frame {
  w: number;
  h: number;
}

export interface HourData {
  minute: number;
  /** the page's own minute at the capture (it must be the held one) */
  pageMinute: number;
  pieces: Piece[];
  C: Gray;
  K: Gray;
  /** the plates alone; only the two hours of PAIR need it */
  N?: Gray;
  /** the same frame in colour (the ground shadow class tells a shadow from a change of material by it); optional */
  Nrgb?: Rgba;
}

export interface ViewData {
  name: string;
  frame: Frame;
  /** frame pixels to the art pixel (the camera's zoom over the painting's) */
  zoom: number;
  sun: { alpha: number; cap: number; keys: { at: string; right: number; down: number }[] };
  hours: HourData[];
}

export interface HourRead {
  minute: number;
  /** whether the verdicts are read at this hour (see CHECK_HOURS) */
  judged: boolean;
  /** pixels of the expected shadow no piece covers, and those no other piece's expected shadow reaches */
  expected: number;
  exclusive: number;
  /** share of the exclusive region the cast darkens, null when it is too small to read */
  recall: number | null;
  /** pixels of dark that are the piece's, those of them outside the expected shadow grown by `tol`, and how near the base the nearest comes, in pixels (null when there is none) */
  dark: number;
  stray: number;
  reach: number | null;
  L2: Verdict;
  L11: Verdict;
}

export interface PieceRow {
  /** `oak 107`, `kit <sprite>`, `figure` */
  name: string;
  kind: Piece['rec']['kind'];
  objKind: string | null;
  id: number | null;
  /** a tree or a bush: its dark under the crown is cover shade by design, so it is listed and not counted in the headline L12 */
  tree: boolean;
  /** a mass of the painting (a cliff, a wall of wood): it has no cast by design and shades by cover, so it is listed and not counted */
  mass: boolean;
  foot: [number, number];
  height: number;
  box: [number, number, number, number];
  hours: HourRead[];
  L2: Verdict;
  L10: Verdict;
  L11: Verdict;
  L12: Verdict;
  /** persistent dark pixels that belong to the piece (L12), not counting joins */
  stays: number;
  /** the same pixels in a region that is a join: left out */
  joinPx: number;
  /** what failed, then the pixels that fail it: to rank the worst first */
  failed: string[];
  severity: number;
  /** whether the piece takes part in the headline percentages and the count */
  counted: boolean;
}

export type GapClass = 'ground' | 'small' | 'tree';

/** The wrong dark of one piece, as pixel indices of the frame (only kept for the picture): what stays, what does not move, and what lies off the sun's direction. */
export interface Gap {
  name: string;
  tree: boolean;
  foot: [number, number];
  /** frame pixels in the union of the three sets: the area a player sees wrong */
  area: number;
  /** the class the picture ranks it in: dark ground (patches and the big pieces), small standing pieces, trees (and the canopy's own dark) */
  cls: GapClass;
  stay: number[];
  still: number[];
  stray: number[];
}

export interface ViewResult {
  view: string;
  rows: PieceRow[];
  joins: Join[];
  /** persistent dark regions of `areaMin` pixels or more that no piece's zone holds: painted shadow of something the scene has no object for, or a cut of the plate */
  orphans: { x: number; y: number; px: number }[];
  warnings: string[];
  /** the masks behind the numbers, for a picture: only when asked (`keep`) */
  /** the ground shadow class: every patch of dark ground at both hours, told a shadow or a change of material */
  ground: { x: number; y: number; px: number; shadow: boolean; ratio: [number, number, number] }[];
  /** INFO only, not counted, not ringed, in no pass or fail: dark inside the crowns at both hours (ground.ts canopyPatches). The owner (30.11, crop 6): a tree with a dark top is no shadow. */
  canopy: { x: number; y: number; px: number; idx?: number[] }[];
  gaps?: Gap[];
  maps?: { baked: Uint8Array; joined: Uint8Array; owner: Int32Array; stay: Uint8Array; markStay: Uint8Array; still: Uint8Array; orphan: Uint8Array; persist: Uint8Array };
}

const TREES = new Set(['oak', 'pine', 'bush']);

/** how far round a foot a piece's shadow is looked for: half its height (the engine's shadow is about 0.4 of it), and at least a figure's feet */
export function zoneRadius(p: Piece): number {
  return Math.round(Math.min(160, Math.max(40, 0.55 * p.height)));
}

/** a mask of the pixels where `b - a >= drop` */
function darker(a: Gray, b: Gray, drop: number): Uint8Array {
  const out = new Uint8Array(a.w * a.h);
  for (let i = 0; i < out.length; i++) out[i] = b.data[i]! - a.data[i]! >= drop ? 1 : 0;
  return out;
}

/** a mask opened: eroded and grown back by r, so a region narrower than 2r + 1 is gone */
function opened(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  return dilate(erode(m, w, h, r), w, h, r);
}

/** the plate's dark: a pixel whose small neighbourhood is under `darkShare` of the lit ground round it, the lit ground being the mean of the pixels no piece covers */
export function plateDark(n: Gray, covered: Uint8Array): Uint8Array {
  const { w, h } = n;
  const small = boxMean(n, 4).data;
  const v = new Float32Array(w * h);
  const m = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!covered[i]) {
      v[i] = n.data[i]!;
      m[i] = 1;
    }
  }
  const a = boxMean({ w, h, data: v }, BARS.litRadius).data;
  const b = boxMean({ w, h, data: m }, BARS.litRadius).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (covered[i] || b[i]! < 0.2) continue;
    if (small[i]! < BARS.darkShare * (a[i]! / b[i]!)) out[i] = 1;
  }
  return out;
}

const keyOf = (p: Piece): string => `${p.rec.kind}|${p.rec.id}|${p.rec.tex}|${Math.round(p.foot.x / 9)}|${Math.round(p.foot.y / 9)}`;


/** the box round a piece's base that its shadow is looked for in, and for each pixel of it the vector to the nearest pixel of the base */
interface Field {
  x0: number;
  y0: number;
  w: number;
  h: number;
  dx: Int16Array;
  dy: Int16Array;
  r: number;
}

function fieldOf(p: Piece, frame: Frame): Field | undefined {
  const r = zoneRadius(p);
  const base = p.base.filter((b) => b.x >= 0 && b.y >= 0 && b.x < frame.w && b.y < frame.h);
  if (base.length < 3) return undefined;
  let bx0 = Infinity;
  let by0 = Infinity;
  let bx1 = -Infinity;
  let by1 = -Infinity;
  for (const b of base) {
    bx0 = Math.min(bx0, b.x);
    by0 = Math.min(by0, b.y);
    bx1 = Math.max(bx1, b.x);
    by1 = Math.max(by1, b.y);
  }
  const x0 = Math.max(0, bx0 - r);
  const y0 = Math.max(0, by0 - r);
  const x1 = Math.min(frame.w - 1, bx1 + r);
  const y1 = Math.min(frame.h - 1, by1 + r);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const src = new Uint8Array(w * h);
  for (const b of base) src[(b.y - y0) * w + (b.x - x0)] = 1;
  const { dx, dy } = nearestOffsets(src, w, h);
  return { x0, y0, w, h, dx, dy, r };
}

/** The pixels of a piece's box that `pick` takes, with how near the base the nearest comes. */
function pixelsOf(f: Field | undefined, pick: (i: number) => boolean, frame: Frame): { idx: number[]; reach: number | null } {
  const idx: number[] = [];
  if (!f) return { idx, reach: null };
  let reach = Infinity;
  for (let ly = 0; ly < f.h; ly++) {
    const y = f.y0 + ly;
    for (let lx = 0; lx < f.w; lx++) {
      const j = ly * f.w + lx;
      const i = y * frame.w + f.x0 + lx;
      if (f.dx[j] === 9999 || !pick(i)) continue;
      idx.push(i);
      reach = Math.min(reach, Math.hypot(f.dx[j]!, f.dy[j]!));
    }
  }
  return { idx, reach: idx.length ? reach : null };
}

/** how much of the smaller of two pixel sets lies in the other */
function overlap(a: readonly number[], b: readonly number[]): number {
  if (!a.length || !b.length) return 0;
  const small = a.length <= b.length ? a : b;
  const big = new Set(a.length <= b.length ? b : a);
  let n = 0;
  for (const i of small) if (big.has(i)) n++;
  return n / small.length;
}

/** a tree's dark under the crown is cover shade by design: the plate's trees, and the kit's */
/** The small standing pieces: signs, lamp posts, stalls, crates (the engine's kinds snag and stall); rocks, stairs, walls and houses are ground. */
export const BIG_KINDS = new Set(['rock', 'stair', 'wall', 'house', 'hut']);
export const isSmall = (p: Piece): boolean => !isTree(p) && !BIG_KINDS.has(p.rec.objKind ?? '') && p.height <= BARS.smallHeight;
const classOf = (p: Piece): GapClass => (isTree(p) ? 'tree' : isSmall(p) ? 'small' : 'ground');
const isTree = (p: Piece): boolean => TREES.has(p.rec.objKind ?? '') || /(^|[/_-])(tree|bush)_/.test(p.rec.tex);

/** Measures one view: every piece in view at the hours of `view.hours`. */
export function measureView(view: ViewData, opts: { keep?: boolean } = {}): ViewResult {
  const { frame } = view;
  const warnings: string[] = [];
  const suns = view.hours.map((h) => {
    if (Math.abs(h.pageMinute - h.minute) > 1) warnings.push(`the page's clock read ${h.pageMinute.toFixed(1)} at the held minute ${h.minute}`);
    return sunOf(view.sun, h.minute);
  });
  const ia = view.hours.findIndex((h) => h.minute === PAIR[0]);
  const ib = view.hours.findIndex((h) => h.minute === PAIR[1]);
  if (ia < 0 || ib < 0 || !view.hours[ia]!.N || !view.hours[ib]!.N) throw new Error(`the capture has no plate frame at ${PAIR.join(' and ')}`);

  // the pieces of the view, by key (a view's pieces differ a little by hour: the frame scrolls with a held sprite)
  const first = new Map<string, Piece>();
  for (const h of view.hours) for (const p of h.pieces) if (!first.has(keyOf(p))) first.set(keyOf(p), p);
  const keys = [...first.keys()];
  const pieces0 = keys.map((k) => first.get(k)!);

  // the plates' dark that holds at both hours, outside every piece, its thin lines opened away
  const coveredA = piecesMask(view.hours[ia]!.pieces, frame);
  const coveredB = piecesMask(view.hours[ib]!.pieces, frame);
  const coveredAB = new Uint8Array(frame.w * frame.h);
  for (let i = 0; i < coveredAB.length; i++) coveredAB[i] = coveredA[i]! | coveredB[i]!;
  const skipAB = dilate(coveredAB, frame.w, frame.h, 2);
  const darkA = plateDark(view.hours[ia]!.N!, skipAB);
  const darkB = plateDark(view.hours[ib]!.N!, skipAB);
  const persist = new Uint8Array(frame.w * frame.h);
  for (let i = 0; i < persist.length; i++) persist[i] = darkA[i]! & darkB[i]!;
  const persistOpen = opened(persist, frame.w, frame.h, BARS.openRadius);
  const cc = components(persistOpen, frame.w, frame.h);
  // plate joins: straight steps of the plates that do not lie beside a piece's base, and the dark beside them, which is the plate's cut and no shadow
  const baseMask = new Uint8Array(frame.w * frame.h);
  for (const p of pieces0) for (const b of p.base) if (b.x >= 0 && b.y >= 0 && b.x < frame.w && b.y < frame.h) baseMask[b.y * frame.w + b.x] = 1;
  const near = nearestOffsets(baseMask, frame.w, frame.h);
  const baseDist = new Float32Array(frame.w * frame.h);
  for (let i = 0; i < baseDist.length; i++) baseDist[i] = near.dx[i] === 9999 ? 1e6 : Math.hypot(near.dx[i]!, near.dy[i]!);
  const joins = findJoins({ w: frame.w, h: frame.h, lumas: [view.hours[ia]!.N!, view.hours[ib]!.N!], covered: coveredAB, baseDist });
  const joinMask = joinMaskOf(joins, frame.w, frame.h);
  // the baked shadow: the persistent dark of regions big enough to be one, the dark beside a join taken out and counted on its own
  const baked = new Uint8Array(frame.w * frame.h);
  const joined = new Uint8Array(frame.w * frame.h);
  for (let i = 0; i < baked.length; i++) {
    const l = cc.labels[i]!;
    if (!l || cc.sizes[l]! < BARS.areaMin) continue;
    if (joinMask[i]) joined[i] = 1;
    else baked[i] = 1;
  }

  // each plate piece's field, and the owner of every pixel: the plate piece whose base is nearest in units of its zone (the figure and the kit's props own nothing: they stand on the plate)
  const fields = pieces0.map((p) => fieldOf(p, frame));
  const owner = new Int32Array(frame.w * frame.h).fill(-1);
  const nearest = new Float32Array(frame.w * frame.h).fill(1);
  fields.forEach((f, k) => {
    if (!f || pieces0[k]!.rec.kind !== 'piece') return;
    for (let ly = 0; ly < f.h; ly++) {
      for (let lx = 0; lx < f.w; lx++) {
        const j = ly * f.w + lx;
        if (f.dx[j] === 9999) continue;
        const d = Math.hypot(f.dx[j]!, f.dy[j]!) / f.r;
        const i = (f.y0 + ly) * frame.w + f.x0 + lx;
        if (d < nearest[i]!) {
          nearest[i] = d;
          owner[i] = k;
        }
      }
    }
  });

  // per hour: the engine's cast (C darker than K), the pieces' pixels, and how many pieces' expected shadows reach each pixel (two passes over the pieces, so no frame-sized map is kept for each)
  const hourMaps = view.hours.map((h, hi) => {
    const covered = piecesMask(h.pieces, frame);
    const cast = darker(h.C, h.K, BARS.castDrop);
    const reach = new Uint8Array(frame.w * frame.h);
    if (suns[hi]!.up) {
      for (const p of h.pieces) {
        const x = expectedCast(p, suns[hi]!, frame, view.zoom);
        for (let i = 0; i < x.length; i++) if (x[i] && reach[i]! < 255) reach[i]!++;
      }
    }
    // where some piece's expected shadow, grown by `tol`, lies: dark outside it is stray (the engine's cast is laid on the art-pixel grid, so its rim lies a pixel or two off the rule's)
    const sunny = new Uint8Array(frame.w * frame.h);
    for (let i = 0; i < sunny.length; i++) sunny[i] = reach[i] ? 1 : 0;
    return { covered, coveredNear: dilate(covered, frame.w, frame.h, 1), cast, reach, explained: dilate(sunny, frame.w, frame.h, BARS.tol) };
  });

  // the regions of baked dark that touch each plate piece's base (within `footReach`): a painted shadow beside a foot; dark that touches no base is something else that is dark (a post, a stone, a pool)
  const touches = fields.map((f, k) => {
    const set = new Set<number>();
    if (!f || pieces0[k]!.rec.kind !== 'piece') return set;
    for (let ly = 0; ly < f.h; ly++) {
      for (let lx = 0; lx < f.w; lx++) {
        const j = ly * f.w + lx;
        if (f.dx[j] === 9999 || Math.hypot(f.dx[j]!, f.dy[j]!) > BARS.footReach) continue;
        const i = (f.y0 + ly) * frame.w + f.x0 + lx;
        if (baked[i]) set.add(cc.labels[i]!);
      }
    }
    return set;
  });
  const bakedOf = (kk: number, i: number): boolean => !!baked[i] && owner[i] === kk && touches[kk]!.has(cc.labels[i]!);

  const stayMask = new Uint8Array(frame.w * frame.h);
  const gaps: Gap[] = [];
  const stillMask = new Uint8Array(frame.w * frame.h);
  const markStay = new Uint8Array(frame.w * frame.h);
  const rows: PieceRow[] = [];
  keys.forEach((key, kk) => {
    const p0 = pieces0[kk]!;
    const f = fields[kk];
    const plate = p0.rec.kind === 'piece';
    // per hour: the dark that is the piece's and the shadow the sun puts at its base, as pixel sets (L10 compares them across hours)
    const mineAt: number[][] = [];
    const expAt: number[][] = [];
    const strayAt: number[][] = [];
    const hours: HourRead[] = view.hours.map((h, hi) => {
      const k = h.pieces.findIndex((q) => keyOf(q) === key);
      const sun = suns[hi]!;
      const judged = CHECK_HOURS.includes(h.minute);
      const empty: HourRead = { minute: h.minute, judged, expected: 0, exclusive: 0, recall: null, dark: 0, stray: 0, reach: null, L2: 'na', L11: 'na' };
      mineAt[hi] = [];
      expAt[hi] = [];
      strayAt[hi] = [];
      if (k < 0 || !sun.up) return empty;
      const m = hourMaps[hi]!;
      const p = h.pieces[k]!;
      const X = expectedCast(p, sun, frame, view.zoom);
      let expected = 0;
      let exclusive = 0;
      let hit = 0;
      const r = zoneRadius(p);
      const y0 = Math.max(0, Math.floor(p.foot.y - 2 * r));
      const y1 = Math.min(frame.h, Math.ceil(p.foot.y + 12 + Math.round(view.zoom) * Math.trunc((p.height / Math.round(view.zoom)) * START_UNDER)));
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < frame.w; x++) {
          const i = y * frame.w + x;
          if (!X[i] || m.covered[i]) continue;
          expected++;
          if (m.reach[i] === 1) {
            exclusive++;
            if (m.cast[i]) hit++;
          }
        }
      }
      const recall = exclusive >= BARS.areaMin ? hit / exclusive : null;
      // the dark that is the piece's: the engine's cast inside its expected shadow, the cast no piece expects and the baked shadow that lie nearest its base (the figure and the kit's props: the cast alone)
      const mine = pixelsOf(f, (i) => !m.coveredNear[i] && ((!!m.cast[i] && (!!X[i] || (m.reach[i] === 0 && owner[i] === kk))) || (plate && bakedOf(kk, i))), frame);
      const exp = pixelsOf(f, (i) => !!X[i] && !m.covered[i], frame);
      mineAt[hi] = mine.idx;
      expAt[hi] = exp.idx;
      const strayIdx = mine.idx.filter((i) => !m.explained[i]);
      strayAt[hi] = strayIdx;
      const stray = strayIdx.length;
      let L11: Verdict = 'na';
      // the shadow's start under another piece (a tree's crown over a foot): nothing there to read, so no verdict
      const hid = pixelsOf(f, (i) => !!X[i] && !!m.covered[i], frame);
      const hidden = hid.idx.length >= BARS.areaMin && hid.reach !== null && hid.reach <= BARS.footReach && (exp.reach === null || exp.reach > BARS.footReach);
      if (!hidden && mine.idx.length >= BARS.areaMin) L11 = mine.reach! <= BARS.footReach && !(stray >= BARS.areaMin && stray > BARS.strayMax * mine.idx.length) ? 'pass' : 'fail';
      return {
        minute: h.minute,
        judged,
        expected,
        exclusive,
        recall,
        dark: mine.idx.length,
        stray,
        reach: mine.reach,
        L2: recall === null ? 'na' : recall >= BARS.recallMin ? 'pass' : 'fail',
        L11,
      };
    });
    const verdict = (f2: (h: HourRead) => Verdict): Verdict => {
      const v = hours.filter((h) => h.judged).map(f2).filter((x) => x !== 'na');
      return v.length === 0 ? 'na' : v.includes('fail') ? 'fail' : 'pass';
    };
    let L10: Verdict = 'na';
    if (mineAt[ia]!.length >= BARS.areaMin && mineAt[ib]!.length >= BARS.areaMin && expAt[ia]!.length >= BARS.areaMin && expAt[ib]!.length >= BARS.areaMin) {
      const sunMoves = overlap(expAt[ia]!, expAt[ib]!);
      if (sunMoves <= 1 - BARS.moveMin) L10 = overlap(mineAt[ia]!, mineAt[ib]!) <= sunMoves + BARS.stayTol ? 'pass' : 'fail';
    }
    const marked = plate && !p0.rec.mass && !isTree(p0);
    if (marked && L10 === 'fail') {
      const at = new Set(mineAt[ia]!);
      for (const i of mineAt[ib]!) if (at.has(i)) stillMask[i] = 1;
    }
    let stays = 0;
    let joinPx = 0;
    const stayIdx: number[] = [];
    if (plate && f) {
      for (let ly = 0; ly < f.h; ly++) {
        for (let lx = 0; lx < f.w; lx++) {
          const i = (f.y0 + ly) * frame.w + f.x0 + lx;
          if (owner[i] !== kk) continue;
          if (bakedOf(kk, i)) {
            stays++;
            stayIdx.push(i);
            stayMask[i] = 1;
          } else if (joined[i]) joinPx++;
        }
      }
    }
    const L12: Verdict = !plate ? 'na' : stays >= BARS.areaMin ? 'fail' : 'pass';
    if (marked && L12 === 'fail') for (const i of stayIdx) markStay[i] = 1;
    if (opts.keep && plate && !p0.rec.mass) {
      const hrsFail = (k: 'L11') => hours.some((h) => h.judged && h[k] === 'fail');
      const strayU = new Set<number>();
      if (hrsFail('L11')) for (const hi of [ia, ib]) for (const i of strayAt[hi]!) strayU.add(i);
      const still: number[] = [];
      if (L10 === 'fail') {
        const at = new Set(mineAt[ia]!);
        for (const i of mineAt[ib]!) if (at.has(i)) still.push(i);
      }
      const stay = L12 === 'fail' ? stayIdx : [];
      const union = new Set<number>([...stay, ...still, ...strayU]);
      if (union.size) gaps.push({ name: p0.rec.kind === 'piece' ? `${p0.rec.objKind} ${p0.rec.id}` : p0.name, tree: isTree(p0), cls: classOf(p0), foot: [Math.round(p0.foot.x), Math.round(p0.foot.y)], area: union.size, stay, still, stray: [...strayU] });
    }
    rows.push({
      name: p0.rec.kind === 'piece' ? `${p0.rec.objKind} ${p0.rec.id}` : p0.name,
      kind: p0.rec.kind, objKind: p0.rec.objKind, id: p0.rec.id, tree: isTree(p0), mass: p0.rec.mass,
      foot: [Math.round(p0.foot.x), Math.round(p0.foot.y)], height: p0.height, box: p0.rec.box, hours,
      L2: verdict((h) => h.L2), L10, L11: verdict((h) => h.L11), L12, stays, joinPx, failed: [], severity: 0,
      counted: plate && !p0.rec.mass,
    });
  });
  rank(rows);

  // persistent dark no piece owns: the plate's own shadows of nothing the scene knows, and the cuts of the plate that are no shadow at all
  const orphanMask = new Uint8Array(frame.w * frame.h);
  for (let i = 0; i < orphanMask.length; i++) orphanMask[i] = persistOpen[i]! && !(baked[i]! && owner[i]! >= 0 && touches[owner[i]!]!.has(cc.labels[i]!)) ? 1 : 0;
  const oc = components(orphanMask, frame.w, frame.h);
  const sums = new Float64Array(oc.sizes.length * 2);
  for (let i = 0; i < orphanMask.length; i++) {
    const l = oc.labels[i]!;
    if (l) {
      sums[l * 2]! += i % frame.w;
      sums[l * 2 + 1]! += Math.floor(i / frame.w);
    }
  }
  const orphans: ViewResult['orphans'] = [];
  for (let l = 1; l < oc.sizes.length; l++) {
    if (oc.sizes[l]! < BARS.areaMin * 4) continue;
    orphans.push({ x: Math.round(sums[l * 2]! / oc.sizes[l]!), y: Math.round(sums[l * 2 + 1]! / oc.sizes[l]!), px: oc.sizes[l]! });
  }
  // ground shadow as its own class: dark ground at both hours, whoever owns it (ground.ts). A piece's gap loses the pixels a ground patch has.
  const ha = view.hours[ia]!;
  const hb = view.hours[ib]!;
  const patches = groundPatches({ w: frame.w, h: frame.h, lumas: [ha.N!, hb.N!], colours: ha.Nrgb && hb.Nrgb ? [ha.Nrgb, hb.Nrgb] : undefined, covered: coveredAB });
  const treeMask = new Uint8Array(frame.w * frame.h);
  for (const hi of [ia, ib]) for (const p of view.hours[hi]!.pieces) if (isTree(p) && p.rec.kind === 'piece' && !p.rec.mass) { const m = piecesMask([p], frame); for (let i = 0; i < m.length; i++) if (m[i]) treeMask[i] = 1; }
  const canopy = canopyPatches({ w: frame.w, h: frame.h, lumas: [ha.N!, hb.N!], colours: ha.Nrgb && hb.Nrgb ? [ha.Nrgb, hb.Nrgb] : undefined, trees: treeMask });
  // INFO only (the owner, 30.11: a tree with a dark top is not a shadow): the canopy read is reported, never counted, never ringed, in no verdict
  const canopyInfo: ViewResult['canopy'] = canopy.filter((p) => p.shadow).map((p) => ({ x: p.x, y: p.y, px: p.idx.length, idx: opts.keep ? p.idx : undefined }));
  const ground: ViewResult['ground'] = patches.map((p) => ({ x: p.x, y: p.y, px: p.idx.length, shadow: p.shadow, ratio: p.ratio.map((v) => Math.round(v * 100) / 100) as [number, number, number] }));
  if (opts.keep) {
    for (const p of patches) if (p.shadow) gaps.push({ name: 'ground shadow', tree: false, cls: 'ground', foot: [p.x, p.y], area: p.idx.length, stay: p.idx, still: [], stray: [] });
  }
  return { view: view.name, rows, joins, orphans, warnings, ground, canopy: canopyInfo, gaps: opts.keep ? gaps : undefined, maps: opts.keep ? { baked, joined, owner, stay: stayMask, markStay, still: stillMask, orphan: orphanMask, persist: persistOpen } : undefined };
}

/** Fills `failed` and `severity` of each row, and orders nothing: `worst` does that. Severity is the pixels that fail: the dark that stays, and the cast that is missing. */
export function rank(rows: PieceRow[]): void {
  for (const r of rows) {
    r.failed = (['L2', 'L10', 'L11', 'L12'] as const).filter((k) => r[k] === 'fail');
    const missing = r.hours.reduce((n, h) => (h.L2 === 'fail' ? n + h.exclusive * (1 - (h.recall ?? 0)) : n), 0);
    r.severity = Math.round(r.stays + missing);
  }
}

/** The worst pieces first: most rules failed, then the most pixels failing them. Only counted pieces that failed something rank. */
export function worst(rows: readonly PieceRow[], n = 10): PieceRow[] {
  return rows
    .filter((r) => r.counted && r.failed.length > 0)
    .sort((a, b) => b.failed.length - a.failed.length || b.severity - a.severity)
    .slice(0, n);
}

export interface Summary {
  /** pieces that passed, and the pieces the rule could be read on (the denominator) */
  L2: { pass: number; of: number };
  L10: { pass: number; of: number };
  L11: { pass: number; of: number };
  /** pieces that fail L12, over the plate pieces the rule is read on; trees counted apart */
  L12: { fail: number; of: number; trees: number; treesOf: number };
  pieces: number;
  unmeasurable: number;
  /** the plate trees (oaks, pines, bushes) of the spots: all of them, those whose foot is in view, and those a rule could read there */
  treesScored: { all: number; inView: number; L2: number; L10: number; L11: number };
  joins: number;
  orphans: number;
}

/** The four numbers of a set of rows: pass shares over the pieces each rule could read, the L12 count over the pieces that are not trees. */
export function summarize(results: readonly ViewResult[]): Summary {
  const rows = results.flatMap((r) => r.rows).filter((r) => r.counted);
  const share = (k: 'L2' | 'L10' | 'L11'): { pass: number; of: number } => {
    const read = rows.filter((r) => r[k] !== 'na');
    return { pass: read.filter((r) => r[k] === 'pass').length, of: read.length };
  };
  const plate = rows.filter((r) => !r.tree);
  const trees = rows.filter((r) => r.tree);
  return {
    L2: share('L2'),
    L10: share('L10'),
    L11: share('L11'),
    L12: { fail: plate.filter((r) => r.L12 === 'fail').length, of: plate.length, trees: trees.filter((r) => r.L12 === 'fail').length, treesOf: trees.length },
    pieces: rows.length,
    treesScored: {
      all: trees.filter((r) => r.kind === 'piece').length,
      inView: trees.filter((r) => r.kind === 'piece' && r.foot[0] >= 0 && r.foot[0] < 1920 && r.foot[1] >= 0 && r.foot[1] < 1080).length,
      L2: trees.filter((r) => r.kind === 'piece' && r.L2 !== 'na').length,
      L10: trees.filter((r) => r.kind === 'piece' && r.L10 !== 'na').length,
      L11: trees.filter((r) => r.kind === 'piece' && r.L11 !== 'na').length,
    },
    unmeasurable: rows.filter((r) => r.L2 === 'na' && r.L10 === 'na' && r.L11 === 'na').length,
    joins: results.reduce((n, r) => n + r.joins.length, 0),
    orphans: results.reduce((n, r) => n + r.orphans.length, 0),
  };
}
