/**
 * The sprites a painted land's night pool lights by their own normal maps (the depth track, #1204; DECISIONS 2026-12-07, the trial's pick C): pure, no Phaser.
 *
 * A caster is laid on the land's art grid (`rasterCaster`): its rectangle, which of its art pixels are opaque (the sheet's own alpha), and the normal under each (its normal
 * map, half the sheet's size). `lightCaster` then gives every opaque pixel one share of the core's light from all the lights at once: the pool's smooth level there
 * (poolSmoothLevel, no rings and no checker on a body) times how much more or less its normal takes the light than a flat card's would, each light falling off across the
 * body (CASTER_LIGHT). The pool (painted-pool.ts) turns the share into each light's colour and lays the caster over its map after the ground's pools, so a body never
 * refills a light's box: only its own rectangle is worked.
 */
import { type CoverOpening, isOpen } from './cover-open';
import { type CastBox, FALLOFF, ROUND, type Sun, bandOf, roundHalf } from './cast';
import type { GradeTop } from './grade-shader';
import { HER_SHADOW, SHARE_STEPS, fadeAlong } from './her-shadow';
import { SQUASH } from './ring';
import { CASTER_LIGHT, FLAME_LEVELS, bodyHigh, bodyMean, GLASS, type Hand, OWN_LIGHT, PAINTED_LIGHTS, type PaintedLightKind, lampOf, lightDepth, lightNow, noonBound, poolGain, poolSmoothLevel, poolTexelValue } from './light';
import type { LightRows, RowReach } from './painted-stand';
import { type SheetColours, coloursOf } from './sheet-colours';

export { type SheetColours, coloursOf, coloursSteps } from './sheet-colours';

/** A sheet's pixels as the casters read them: its normal map (RGBA, half the sheet's size) and the sheet's own alpha (one byte a pixel, the sheet's size). */
export interface SheetMaps {
  normal: Uint8ClampedArray;
  nw: number;
  nh: number;
  alpha: Uint8Array;
  aw: number;
  ah: number;
  /** the sheet's own colours (`aw` x `ah`, coloursOf): how pale each pixel is drawn, so the light never lifts it past white (`kneeTexel`); absent, no pixel is held back */
  colours?: SheetColours;
  /** the pixels that are a light themselves (`aw` x `ah`, 1 a pixel: a fire's flame, the sheet's emissive mask): they show as drawn, whatever light falls on them (`glowTexel`) */
  glow?: Uint8Array;
  /** a lamp's lit glass (`aw` x `ah`: 1 a pixel of the emitters file's box on a painted lamp, 2 one of its palest, the flame's heart): while its own light burns it shows at the light's colour by its painted lightness, its heart as painted (`glassTexel`) */
  glass?: Uint8Array;
  /** the normal map is the sheet's own size, a normal a pixel (a painted land's pieces: their relief, `objects-n`), not half of it */
  full?: boolean;
  /** the ground row each pixel stands over (`aw` x `ah`, rows from the body's one foot row: painted-stand.ts lightRows), for a piece whose parts stand on rows of their own; absent, the whole body stands on its foot */
  rows?: LightRows;
}

/** Every colour at five bits a channel (r, g, b), each at the middle of its step: the table `coloursNear` points into, made once. */
let near: Uint8Array | undefined;

/**
 * The colours of a picture that is painted, not drawn in a palette (a painted land's piece may show more colours than SheetColours holds): its own when they fit
 * (`coloursOf`), else each pixel's colour at five bits a channel, at most 4 levels off its own, which the knee reads as well.
 */
export function coloursNear(rgba: ArrayLike<number>, n: number): SheetColours {
  const own = coloursOf(rgba, n);
  if (own) return own;
  if (!near) {
    near = new Uint8Array(32768 * 3);
    for (let k = 0; k < 32768; k++) near.set([((k >> 10) << 3) | 4, (((k >> 5) & 31) << 3) | 4, ((k & 31) << 3) | 4], k * 3);
  }
  const idx = new Uint16Array(n);
  for (let i = 0; i < n; i++) idx[i] = ((rgba[i * 4]! >> 3) << 10) | ((rgba[i * 4 + 1]! >> 3) << 5) | (rgba[i * 4 + 2]! >> 3);
  return { idx, pal: near };
}

/**
 * The texel of a pixel that is a light itself: the lift that undoes the night's light on it (`base`, what the renderer gives a lit sprite), so the pool shows it at its
 * drawn colour, as a flame stood over the pool showed it before (#1204 step 4). A channel whose light is under 1 / (2^passes) is lifted as far as the map can.
 */
export function glowTexel(base: readonly number[], passes: number): number {
  const b = (c: number) => backLift(1, 1 / Math.max(1e-3, base[c]!), passes);
  return (0xff000000 | (b(2) << 16) | (b(1) << 8) | b(0)) >>> 0;
}

/** The light a flame's pixel is lifted from to its drawn colour (glowTexel): the flat ground's under what is multiplied over it, never the whole sun's, which a flame does not face. */
export function flameBase(base: readonly number[], veil: readonly number[] | undefined): readonly number[] {
  return veil ? base.map((v, c) => v * veil[c]!) : base;
}

/**
 * The texel of a lamp's lit glass while its light burns (the owner 13.12 23:0x; the manager's glass bars of 14.12): the glass shows its painted lightness at the light's colour,
 * `tint` (the light's colour over its brightest channel, times how far it burns, 0 to 1), never a flat fill, so its panes, bars and frame keep their drawing; at 0 it is the
 * night's colour as any surface. A pixel of the flame's heart (`heart`, GLASS.core) shows its painted colour instead. The lift per channel that turns the drawn colour `c` (three from `ci`) under the night's light `base` into that colour, as far as the map can.
 */
export function glassTexel(c: Float32Array, ci: number, base: readonly number[], tint: readonly number[], burn: number, passes: number, heart = false): number {
  const luma = 0.299 * c[ci]! + 0.587 * c[ci + 1]! + 0.114 * c[ci + 2]!;
  const b = (k: number) => {
    const night = c[ci + k]! * base[k]!;
    const lit = heart ? c[ci + k]! : Math.min(1, luma * GLASS.gain * tint[k]!);
    const want = night + (lit - night) * burn;
    return backLift(want, 1 / Math.max(1e-3, night), passes);
  };
  return (0xff000000 | (b(2) << 16) | (b(1) << 8) | b(0)) >>> 0;
}

/**
 * Of two texels for the drawn colour `c` (three from `ci`) under the night's light `base`, the one that shows it warmer (red less blue, through `lift`, liftTable): a lit glass
 * takes the light's colour only as far as its own lit painting falls short of it, so a glass already painted as a flame keeps its orange (the 14.12 probe).
 */
export function warmerTexel(a: number, b: number, c: Float32Array, ci: number, base: readonly number[], lift: Float32Array): number {
  const warm = (t: number) => c[ci]! * base[0]! * lift[t & 0xff]! - c[ci + 2]! * base[2]! * lift[(t >>> 16) & 0xff]!;
  return warm(b) > warm(a) ? b : a;
}

/** What the pool reads of a sprite in a frame: its bounds in world px, its frame's rectangle in the sheet, whether it is flipped, and its feet (world px). */
export interface CasterView {
  bx: number;
  by: number;
  bw: number;
  bh: number;
  cutX: number;
  cutY: number;
  cutW: number;
  cutH: number;
  flipX: boolean;
  footY: number;
  /** a figure's (the player, a townsperson, an animal on the ground): art px from its foot row (`footY`) down to the soles it is drawn on standing (kitart.ts feetBelow), where it takes a shade from (standsIn) */
  sole?: number;
  /** The x of a flying caster's registered ground point, at footY. */
  groundX?: number;
  /** a piece lying on the ground (a fire's ring of stones), not standing up from its feet: up the picture is further north on the ground, and a light stands over it (`shadeOf`) */
  lying?: boolean;
  /** the boxes (the piece's own px) of its parts that cast no shade and no contact (painted-stand.ts, cast: false): drawn and lit as ever */
  castless?: readonly CastBox[];
}

/**
 * The kit's pieces that lie on the ground and are seen from above, lit as lying (`CasterView.lying`): every camp fire sheet (its ring of stones) and the old bridge's
 * six pieces (#1204). A sheet key ends in the sprite's name; a normal map's name (`_n`) never matches.
 */
export const LYING_PIECES = /(?:props\/campfire_[a-z0-9_]+|tiles\/bridge(?:_broken)?(?:_north|_south)?)$(?<!_n)/;

/**
 * What a body's lit texels hang on besides the lights: its frame (`frame`, the sheet's key, frame and flip), its place and size on the land's art grid, its feet's row and the
 * things in front of it (each cover's key names its frame and place). Two equal keys under the same lights give the same texels, so the pool keeps the texture
 * (painted-pool.ts `fillCaster`): a standing body is filled again only when a flame steps, a moving one each art pixel it goes.
 */
export function casterKey(frame: string, v: CasterView, covers: readonly { key: string }[] | undefined, art: number, landOx: number, landOy: number): string {
  return `${frame},${Math.floor((v.bx - landOx) * art)},${Math.floor((v.by - landOy) * art)},${Math.ceil(v.bw * art)},${Math.ceil(v.bh * art)},${Math.round((v.footY - landOy) * art)}${v.groundX === undefined ? '' : `,g${Math.floor((v.groundX - landOx) * art)}`}${coverKeys(covers)}`;
}

/** The covers' keys, each after a plus, laid one on the other (no array of strings made and joined for each caster each frame). */
function coverKeys(covers: readonly { key: string }[] | undefined): string {
  let s = '';
  if (covers) for (let i = 0; i < covers.length; i++) s += `+${covers[i]!.key}`;
  return s;
}

/** The height the her-shade of a caster is cast from, world px: a flying body's rectangle is its picture lifted off its ground row, so its own height and not the lift with it (`groundX` is set for it). */
export function casterShadeHeight(view: Pick<CasterView, 'groundX'>, foot: number, top: number, rectH: number): number {
  return view.groundX === undefined ? foot - top : rectH;
}

/** Where a piece's parts stand, as the reach test reads them (LightRows). */
type Reach = Pick<LightRows, 'all' | 'reach'>;

/** One caster on the land's art grid: its rectangle (art px of the land), its feet's row, its opaque pixels, their normals (right, up, toward the viewer) and their centre. */
export interface CasterRaster {
  x: number;
  y: number;
  w: number;
  h: number;
  foot: number;
  /** a figure's rows from `foot` down to its standing soles (CasterView.sole) */
  sole?: number;
  /** the texels of the parts that cast nothing (CasterView.castless), 1 each; undefined when the whole body casts */
  noCast?: Uint8Array;
  mask: Uint8Array;
  n: Float32Array;
  cx: number;
  cy: number;
  /** how many pixels are opaque */
  count: number;
  /** each opaque texel's palest drawn colour, 0..1 a channel (three a texel; the most of the sheet's pixels it shows, per channel), when the sheet's colours are known (`SheetMaps.colours`) */
  c?: Float32Array;
  /** 1 where the texel's centre shows a pixel that is a light itself (`SheetMaps.glow`); absent on a sheet with none */
  glow?: Uint8Array;
  /** 1 where the texel's centre shows a lamp's lit glass (`SheetMaps.glass`); absent on a sheet with none */
  glass?: Uint8Array;
  /** it lies on the ground (CasterView.lying) */
  lying?: boolean;
  /** the ground row under each opaque texel (`SheetMaps.rows`, as `foot`): what the pool's light reads; absent on a body that stands whole on `foot`. Its shadows, its contact and its own lamp read `foot` */
  feet?: Int32Array;
  /** the body of its own each opaque texel belongs to (LightRows.body): lit against that body's own mean and centre, so a yard's light is not taken from the wall behind it; 0 baked ground, which takes the pool's level as the ground beside it does */
  body?: Uint8Array;
  /** each of them: its centre, the mean of its feet, its texels and the raster columns it spans (body 0's are not read) */
  bodies?: { cx: number; cy: number; foot: number; n: number; i0: number; i1: number }[];
  /** which of them stand where (`SheetMaps.rows`), from the raster's corner */
  rows?: Reach;
}

/** A light as the casters read it: its pool's centre (art px of the land), its full radius now, and whether she holds it. */
export interface CasterLight {
  x: number;
  y: number;
  R: number;
  held: boolean;
  /** a held light's flame: its height and how far in front of the pool's centre the bodies read it, art px (light.ts heldLight); the lantern's (CASTER_LIGHT) when left out */
  hand?: Pick<Hand, 'high' | 'ahead'>;
  /** how high over the pool's centre a light on the ground stands, art px (a lamp's head); CASTER_LIGHT.groundHigh when left out */
  high?: number;
  /** the scene piece whose own light it is (a lit window's house, light.ts houseWindowLights): only that piece takes it as its own (readyLights) */
  of?: number;
  /** a lit window's glass, half its width and height, art px, and how far its middle stands over `high` and right of `x` (painted-pool.ts glassOf): its own light lights the
   *  house under the glass and beside it, not the glass and its frame (readyLights) */
  glass?: readonly [number, number, number, number];
}

/** Where a texel is read across (in texels from its corner): its centre, and near each of its corners. */
const TAP_AT = [0.15, 0.5, 0.85] as const;
/** Four points near a texel's corners (column, row into TAP_AT): where it is read when its centre is off the body, and where the knee looks for its palest pixel. */
const EDGE_TAPS = [0, 0, 2, 0, 0, 2, 2, 2] as const;

/**
 * Lays a sprite on the land's art grid: `art` art px to the world px, `ox`, `oy` the land's corner in world px. Each art pixel reads the sheet pixel under its centre (the
 * sheet's alpha decides it is opaque at 128 and up) and the normal-map pixel under that (half the sheet's size). `into` is reused when it is big enough.
 */
export function rasterCaster(v: CasterView, maps: SheetMaps, art: number, ox: number, oy: number, into?: CasterRaster): CasterRaster {
  const x = Math.floor((v.bx - ox) * art);
  const y = Math.floor((v.by - oy) * art);
  const w = Math.ceil(v.bw * art) + 1;
  const h = Math.ceil(v.bh * art) + 1;
  const size = w * h;
  const r: CasterRaster =
    into && into.mask.length >= size
      ? into
      : // every field named at once and in one order, so a body of parts and a whole one stay one kind of object to the loops that read them texel by texel
        { x: 0, y: 0, w: 0, h: 0, foot: 0, sole: undefined, mask: new Uint8Array(size), n: new Float32Array(size * 3), cx: 0, cy: 0, count: 0, lying: false, noCast: undefined, c: undefined, glow: undefined, glass: undefined, rows: undefined, feet: undefined, body: undefined, bodies: undefined };
  r.x = x;
  r.y = y;
  r.w = w;
  r.h = h;
  r.foot = Math.round((v.footY - oy) * art);
  r.sole = v.sole;
  r.lying = v.lying === true;
  r.noCast = v.castless?.length ? new Uint8Array(size) : undefined;
  r.mask.fill(0, 0, size);
  const cIdx = maps.colours?.idx;
  const cPal = maps.colours?.pal;
  if (cIdx && (!r.c || r.c.length < size * 3)) r.c = new Float32Array(Math.max(size, r.mask.length) * 3);
  if (!cIdx) r.c = undefined;
  if (maps.glow) {
    if (!r.glow || r.glow.length < size) r.glow = new Uint8Array(Math.max(size, r.mask.length));
    r.glow.fill(0, 0, size);
  } else r.glow = undefined;
  if (maps.glass) {
    if (!r.glass || r.glass.length < size) r.glass = new Uint8Array(Math.max(size, r.mask.length));
    r.glass.fill(0, 0, size);
  } else r.glass = undefined;
  const rows = maps.rows;
  r.rows = rows;
  if (!rows) r.feet = r.body = r.bodies = undefined;
  else if (!r.feet || !r.body || r.feet.length < size) {
    r.feet = new Int32Array(Math.max(size, r.mask.length));
    r.body = new Uint8Array(r.feet.length);
  }
  // a body's texels: how many, their columns, rows and feet summed, their first and last column
  const sums = rows && new Float64Array(rows.bodies * 6);
  let ax = 0;
  let ay = 0;
  let an = 0;
  // the sheet's column under each texel column at each of TAP_AT, and its row under each texel row (-1 off the body's cut): the taps are worked out once a raster, not per texel
  const col = new Int32Array(w * 3);
  for (let i = 0; i < w; i++) {
    for (let t = 0; t < 3; t++) {
      let fu = (ox + (x + i + TAP_AT[t]!) / art - v.bx) / v.bw;
      if (v.flipX) fu = 1 - fu;
      const px = Math.floor(v.cutX + fu * v.cutW);
      col[i * 3 + t] = fu < 0 || fu >= 1 || px < 0 || px >= maps.aw ? -1 : px;
    }
  }
  const row = new Int32Array(h * 3);
  for (let j = 0; j < h; j++) {
    for (let t = 0; t < 3; t++) {
      const fv = (oy + (y + j + TAP_AT[t]!) / art - v.by) / v.bh;
      const py = Math.floor(v.cutY + fv * v.cutH);
      row[j * 3 + t] = fv < 0 || fv >= 1 || py < 0 || py >= maps.ah ? -1 : py;
    }
  }
  // the sheet pixel under tap (a, b) of texel (i, j), or -1 where the body does not cover it
  const under = (i: number, j: number, a: number, b: number): number => {
    const px = col[i * 3 + a]!;
    const py = row[j * 3 + b]!;
    if (px < 0 || py < 0) return -1;
    const at = py * maps.aw + px;
    return maps.alpha[at]! < 128 ? -1 : at;
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // a texel the body covers only in part is the body's too: the sheet's pixels do not fall on the land's grid (a sprite pixel is four thirds of a texel), and a texel left to
      // the ground beside a lit body takes the ground's full lift, past the knee, on the body's own edge
      let at = under(i, j, 1, 1);
      for (let e = 0; at < 0 && e < EDGE_TAPS.length; e += 2) at = under(i, j, EDGE_TAPS[e]!, EDGE_TAPS[e + 1]!);
      if (at < 0) continue;
      const px = at % maps.aw;
      const py = (at - px) / maps.aw;
      const nx = Math.min(maps.nw - 1, maps.full ? px : px >> 1);
      const ny = Math.min(maps.nh - 1, maps.full ? py : py >> 1);
      const q = (ny * maps.nw + nx) * 4;
      const k = j * w + i;
      r.mask[k] = 1;
      if (r.noCast && v.castless!.some((b) => px - v.cutX >= b[0] && px - v.cutX <= b[2] && py - v.cutY >= b[1] && py - v.cutY <= b[3])) r.noCast[k] = 1;
      if (rows) {
        const foot = (r.feet![k] = r.foot + rows.d[at]!);
        const b = (r.body![k] = rows.body[at]!) * 6;
        if (!sums![b]!++ || i < sums![b + 4]!) sums![b + 4] = i;
        if (i > sums![b + 5]!) sums![b + 5] = i;
        sums![b + 1]! += i;
        sums![b + 2]! += j;
        sums![b + 3]! += foot;
      }
      if (r.glow) r.glow[k] = maps.glow![at]!;
      if (r.glass) r.glass[k] = maps.glass![at]!;
      const sx = maps.normal[q]! / 127.5 - 1;
      r.n[k * 3] = v.flipX ? -sx : sx;
      r.n[k * 3 + 1] = maps.normal[q + 1]! / 127.5 - 1;
      r.n[k * 3 + 2] = maps.normal[q + 2]! / 127.5 - 1;
      if (cIdx) {
        // the palest of the sheet's pixels the texel shows (a texel spans parts of two sprite pixels): the knee holds the brightest of them under white
        let pi = cIdx[at]! * 3;
        let c0 = cPal![pi]!;
        let c1 = cPal![pi + 1]!;
        let c2 = cPal![pi + 2]!;
        for (let e = 0; e < EDGE_TAPS.length; e += 2) {
          const o = under(i, j, EDGE_TAPS[e]!, EDGE_TAPS[e + 1]!);
          if (o < 0) continue;
          pi = cIdx[o]! * 3;
          c0 = Math.max(c0, cPal![pi]!);
          c1 = Math.max(c1, cPal![pi + 1]!);
          c2 = Math.max(c2, cPal![pi + 2]!);
        }
        r.c![k * 3] = c0 / 255;
        r.c![k * 3 + 1] = c1 / 255;
        r.c![k * 3 + 2] = c2 / 255;
      }
      ax += i;
      ay += j;
      an++;
    }
  }
  r.count = an;
  if (sums) {
    r.bodies = [];
    for (let b = 0; b < sums.length; b += 6) {
      const m = sums[b]! || 1;
      r.bodies.push({ cx: x + sums[b + 1]! / m + 0.5, cy: y + sums[b + 2]! / m + 0.5, foot: sums[b + 3]! / m, n: sums[b]!, i0: sums[b + 4]!, i1: sums[b + 5]! });
    }
  }
  r.cx = x + (an ? ax / an : w / 2) + 0.5;
  r.cy = y + (an ? ay / an : h / 2) + 0.5;
  return r;
}

/**
 * A sprite drawn in front of a caster: its bounds and frame as a caster's (CasterView, no feet), and its frame's alpha (`aw` x `ah`, the frame's own cut at 0, 0): one byte a
 * pixel, or with `step` 4 the alpha byte of RGBA pixels.
 */
export interface CasterCover {
  view: Omit<CasterView, 'footY'>;
  alpha: ArrayLike<number>;
  aw: number;
  ah: number;
  step?: 1 | 4;
  /** the see-through opening in it, for the body it is thinned for: inside, that body keeps its own light (cover-open.ts); left out, none */
  open?: CoverOpening;
}

/**
 * Takes out of a laid caster every pixel a sprite drawn in front of it covers (its alpha 128 and up under the pixel's centre), so what stands before a lit body (a bush, the
 * grass over her feet) keeps the ground's light and does not take the body's. Run after readyLights, so the body's mean shade is still its whole body's. How many it took.
 */
export function coverCaster(r: CasterRaster, covers: readonly CasterCover[], art: number, ox: number, oy: number): number {
  let taken = 0;
  for (const c of covers) {
    const v = c.view;
    const hole = c.open;
    // the opening's corner in the raster's own texels
    const hx = hole ? Math.round((hole.x - ox) * art) - r.x : 0;
    const hy = hole ? Math.round((hole.y - oy) * art) - r.y : 0;
    const step = c.step ?? 1;
    const at = step - 1;
    const i0 = Math.max(0, Math.floor((v.bx - ox) * art) - r.x);
    const j0 = Math.max(0, Math.floor((v.by - oy) * art) - r.y);
    const i1 = Math.min(r.w, Math.ceil((v.bx + v.bw - ox) * art) - r.x + 1);
    const j1 = Math.min(r.h, Math.ceil((v.by + v.bh - oy) * art) - r.y + 1);
    for (let j = j0; j < j1; j++) {
      const fv = (oy + (r.y + j + 0.5) / art - v.by) / v.bh;
      if (fv < 0 || fv >= 1) continue;
      const py = Math.floor(v.cutY + fv * v.cutH);
      if (py < 0 || py >= c.ah) continue;
      for (let i = i0; i < i1; i++) {
        const k = j * r.w + i;
        if (!r.mask[k]) continue;
        let fu = (ox + (r.x + i + 0.5) / art - v.bx) / v.bw;
        if (fu < 0 || fu >= 1) continue;
        if (v.flipX) fu = 1 - fu;
        const px = Math.floor(v.cutX + fu * v.cutW);
        if (px < 0 || px >= c.aw) continue;
        if (c.alpha[(py * c.aw + px) * step + at]! < 128) continue;
        if (hole && isOpen(hole, i - hx, j - hy)) continue;
        r.mask[k] = 0;
        taken++;
      }
    }
  }
  return taken;
}

/** The smooth level at every quarter art px of the distance, per radius (poolSmoothLevel, made once per radius). */
const SMOOTH = new Map<number, Float32Array>();
function smoothOf(R: number): Float32Array {
  let t = SMOOTH.get(R);
  if (!t) {
    t = new Float32Array(Math.ceil(R * 4) + 2);
    for (let i = 0; i < t.length; i++) t[i] = poolSmoothLevel(i / 4, R);
    SMOOTH.set(R, t);
  }
  return t;
}

/** What a texture holds of the smooth level (light.ts poolTexelValue) at every quarter art px of the distance, per radius: a texel is not bright in proportion to its level. */
const SMOOTH_VALUE = new Map<number, Float32Array>();
function smoothValueOf(R: number): Float32Array {
  let t = SMOOTH_VALUE.get(R);
  if (!t) SMOOTH_VALUE.set(R, (t = smoothOf(R).map((v) => poolTexelValue(v))));
  return t;
}

/** Where pieceLevel reads a box, as shares of its sides (not its corners: a tree's box is empty there, and read with them its light stepped more on a walk). */
const LEVEL_AT = [0.1, 0.3, 0.5, 0.7, 0.9] as const;
/** The strongest light at each of pieceLevel's points, kept between calls. */
const LEVEL_BEST = new Float64Array(LEVEL_AT.length ** 2);

/**
 * How much light the pool lays over a piece's box now, 0 to about 1: at 25 points of it what a texture holds of the strongest light there (its distance as `lightCaster` reads it, by the piece's foot row)
 * times that light's gain (`most`: each light's largest channel); their mean, and the brightest of them. Read against the same numbers at the piece's last fill, it tells how far its held texture is from
 * the light that falls on it now (painted-pool.ts CasterTex.level, turnOf).
 */
export function pieceLevel(b: SteadyBounds, lying: boolean, lights: readonly CasterLight[], most: readonly number[]): { mean: number; peak: number } {
  const n = LEVEL_AT.length;
  LEVEL_BEST.fill(0);
  for (let k = 0; k < lights.length; k++) {
    const L = lights[k]!;
    const table = smoothValueOf(L.R);
    const gain = most[k]!;
    for (let i = 0; i < n; i++) {
      const y = b.y0 + LEVEL_AT[i]! * (b.y1 - b.y0);
      const ground = lying ? (y - L.y) / SQUASH : (b.foot - L.y) / SQUASH + (y - b.foot);
      if (Math.abs(ground) >= L.R) continue;
      for (let j = 0; j < n; j++) {
        const px = b.x0 + LEVEL_AT[j]! * (b.x1 - b.x0) - L.x;
        const q = Math.round(Math.sqrt(px * px + ground * ground) * 4);
        if (q >= table.length) continue;
        const v = table[q]! * gain;
        if (v > LEVEL_BEST[i * n + j]!) LEVEL_BEST[i * n + j] = v;
      }
    }
  }
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < LEVEL_BEST.length; i++) {
    sum += LEVEL_BEST[i]!;
    if (LEVEL_BEST[i]! > peak) peak = LEVEL_BEST[i]!;
  }
  return { mean: sum / LEVEL_BEST.length, peak };
}

/** A light made ready for one caster: where it stands in three dimensions (art px of the land), its distance to the body's centre, its smooth level's table, and the body's mean shade under it. */
export interface ReadyLight {
  x: number;
  y: number;
  gx: number;
  gy: number;
  gh: number;
  dc: number;
  table: Float32Array;
  /** the mean over the body's opaque pixels of what each takes from this light (`shadeOf`): the share a pixel's own shade is measured against */
  mean: number;
  /** Even opaque texels' contribution to the mean, borrowed by this fill's texel loop. */
  samples?: Float64Array;
  /** no pixel of the body lies inside the light's pool (`outOfReach`): its level is 0 at every pixel, so its mean shade is not made and `lightCaster` does not read it */
  out?: boolean;
  /** the light is this body's own (a lamp on its post, a lit window on its house): `table` runs from the flame (OWN_LIGHT), whose row is `fy` */
  own?: boolean;
  /** the own light's row, art px: a lamp's flame over the post's foot, a window's glass over its pool */
  fy?: number;
  /** a window's own light: the row of its glass's top (its frame's top ring), under which it fades in over its glass's half height; the glass's half size (art px); how much
   *  faster it falls off sideways than down (`sx`, OWN_LIGHT.side); and the level the ground's pool lights the house with (`base`), which no pixel of the house takes less than */
  top?: number;
  half?: readonly [number, number];
  /** the glass's middle row and column (`fy` and `x` with their parts of an art px) */
  mid?: number;
  midx?: number;
  sx?: number;
  base?: Float32Array;
  /** `dc` and `mean` of each body the piece holds (CasterRaster.bodies), read in their place */
  parts?: { gx: number; gy: number; gh: number; dc: number; mean: number; n: number }[];
}

/** The night's relief normal of pixel `k` (the map's slope times CASTER_LIGHT.relief), into `out`. */
function reliefOf(r: CasterRaster, k: number, out: Float64Array): void {
  const rx = r.n[k * 3]! * CASTER_LIGHT.relief;
  const ry = r.n[k * 3 + 1]! * CASTER_LIGHT.relief;
  const rz = r.n[k * 3 + 2]!;
  const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
  out[0] = rx / rl;
  out[1] = ry / rl;
  out[2] = rz / rl;
}

/**
 * What pixel (sx, sy) of a caster with the relief normal `n` takes from the light over (gx, gy) at height `gh`, `dc` its distance to the middle of the body: a half Lambert (0 facing straight away, 1 facing it, so a light beside or behind turns the
 * body smoothly with no seam where the normal crosses it), times the light's fall-off across the body (the square of the body centre's distance to it over this pixel's, clamped).
 */
function shadeOf(r: CasterRaster, foot: number, sx: number, sy: number, n: Float64Array, gx: number, gy: number, gh: number, dc: number): number {
  const T = CASTER_LIGHT;
  // its direction from this pixel in the sprite's frame: right, up, toward the viewer (a light standing south of the feet is in front); for a piece lying on the ground, up
  // the picture is north on the ground and the light stands over it toward the viewer (a ring's inner faces turn to the flame in its middle)
  const lx = gx - sx;
  const ly = r.lying ? sy - gy : gh - (foot - sy);
  const lz = r.lying ? gh : gy - foot;
  const d = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
  const q = dc / d;
  const fo = Math.max(T.foLow, Math.min(T.foHigh, q * q));
  return fo * (0.5 + 0.5 * ((n[0]! * lx + n[1]! * ly + n[2]! * lz) / d));
}

/**
 * The texels on a painted piece's rim, `width` rings deep: an opaque texel with a side (left, right, up or down) on a clear texel, off the raster, or on an outer ring. A painted
 * land's piece is cut from the painting with a pixel or two of what was painted round it (the ground, a halo: the valley lamps' outermost pixel is drawn twice as pale as the
 * dark outline inside it, 13.12 probe): lit as the body, that pixel took the body's light and showed as a pale line round the silhouette (the owner's ring round the valley's
 * lamps, 13.12 22:05). The pool leaves a built piece's rim the ground's light (hasRim). `into` is reused when large enough.
 */
export function rimOf(r: CasterRaster, into?: Uint8Array, width = PIECE_RIM): Uint8Array {
  const { w, h, mask } = r;
  const rim = into && into.length >= w * h ? into : new Uint8Array(w * h);
  rim.fill(0, 0, w * h);
  // ring by ring inward: a texel is on ring d when a side touches clear, off the raster, or ring d - 1
  for (let d = 1; d <= width; d++) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (!mask[k] || rim[k]) continue;
        const out = (q: number) => !mask[q] || (rim[q] !== 0 && rim[q]! < d);
        if (i === 0 || j === 0 || i === w - 1 || j === h - 1 || out(k - 1) || out(k + 1) || out(k - w) || out(k + w)) rim[k] = d;
      }
    }
  }
  return rim;
}

/**
 * Whether a piece of the painting keeps the ground's light on its rim (rimOf): what is built or lies there (`built`, a lamp, a house, a stone), never a plant. The wood's trees are cut from the painting along
 * straight lines where two of them meet, so by a dark crown the ground's light stood on each cut as a bright line across the leaves (24.12). The one answer the CPU's fill, the card's and their check read.
 */
export const hasRim = (maps: { full?: boolean }, built: boolean | undefined): boolean => maps.full === true && built === true;

/** How many art px of a painted piece's edge are the painting's ground the cut kept (rimOf): one all round, two in places on the valley's lamps (13.12 probe; one left a dotted line on their posts). */
const PIECE_RIM = 2;
const NORMAL = new Float64Array(3);
const SINGLE_PLAIN = new Float64Array(2);
/** A part of a piece under this many texels has its mean shade read from each of them. */
const SMALL_PART = 400;
/** A quarter tile in art px: a lamp's pool centre this close to a lamp post's foot is that post's own lamp. */
const OWN_POST = 16;
/** The art px past a light's radius the reach test of `steadyKeyFor` still counts it in (the table runs `ceil(4R) + 2` quarter steps, its last ones 0): a rounding margin, no more. */
const REACH_EDGE = 1;

/**
 * True when no pixel of the body lies inside the light's pool: the body's nearest pixel is at least `R` + REACH_EDGE art px from the light (sideways to the raster's bounds, down by the
 * ground distance counting 1 / SQUASH: the reach `steadyKeyFor` reads for a piece, without its lamp margin), and the pool's table is 0 from `R` out (`smoothOf`), so `lightCaster` gives every
 * pixel level 0 for it.
 */
export function outOfReach(r: CasterRaster, L: CasterLight): boolean {
  return !withinReach(L, { x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, foot: r.foot, rows: r.rows }, r.lying === true, L.R + REACH_EDGE);
}

/** How near a texel in the box x0..x1, y0..y1 standing over the ground rows f0..f1 can lie to light `L`: sideways to the box, down by the ground distance (lying: all ground). */
function nearestIn(L: { x: number; y: number }, x0: number, x1: number, y0: number, y1: number, f0: number, f1: number, lying: boolean): number {
  const dx = Math.max(0, x0 - 1 - L.x, L.x - (x1 + 1));
  const g0 = lying ? (y0 - L.y) / SQUASH : (f0 - L.y) / SQUASH + (y0 - f0);
  const g1 = lying ? (y1 + 1 - L.y) / SQUASH : (f1 - L.y) / SQUASH + (y1 + 1 - f1);
  const dy = g0 <= 0 && g1 >= 0 ? 0 : Math.min(Math.abs(g0), Math.abs(g1)) - 1;
  return Math.hypot(dx, Math.max(0, dy));
}

/** `nearestIn` for one part of a piece at `b`: a texel past the piece's last column or row reads the pixel beside it (EDGE_TAPS), so its box ends a texel later. */
function partWithin(L: { x: number; y: number }, b: SteadyBounds, p: RowReach, R: number): boolean {
  return nearestIn(L, b.x0 + p.x0, b.x0 + p.x1 + 2, b.y0 + p.y0, b.y0 + p.y1 + 2, b.foot + p.g0, b.foot + p.g1, false) < R;
}

/**
 * Whether a texel of a body in bounds `b` can lie within `R` of light `L`: the one reach both the fill (outOfReach) and a piece's key (steadyKeyFor) read. A piece whose parts stand on rows
 * of their own (`b.rows`) is within when one of its parts is; a light past the bounds of them all is past each, so most lights cost one test. Read every frame: it makes nothing.
 */
export function withinReach(L: { x: number; y: number }, b: SteadyBounds, lying: boolean, R: number): boolean {
  const rows = lying ? undefined : b.rows;
  if (!rows) return nearestIn(L, b.x0, b.x1, b.y0, b.y1, b.foot, b.foot, lying) < R;
  if (!partWithin(L, b, rows.all, R)) return false;
  for (const p of rows.reach) if (partWithin(L, b, p, R)) return true;
  return false;
}

/**
 * The lights as one caster reads them: the held one an arm's length in front of her feet at the hip, one on the ground a flame's height up (CASTER_LIGHT); and under each,
 * the body's mean shade (every other opaque pixel read). A pixel's light is its own shade against that mean, so the body keeps the pool's light on the whole and only
 * shares it out by which way each part faces, whether the light stands in front of her, beside her or behind her. A light whose pool reaches no pixel of the body (`outOfReach`; the body's own
 * lamp or window never) gives every pixel level 0, so its mean is not made and it is flagged `out`: equal texels, and the fill of a town body (nine lights of ten out of reach) pays for the ones that count.
 */
export function readyLights(r: CasterRaster, lights: readonly CasterLight[], post = false, piece?: number, scratch?: Float64Array): ReadyLight[] {
  const T = CASTER_LIGHT;
  const px = r.w * r.h;
  const samples = lights.length === 1 && !r.feet && !r.bodies && scratch && scratch.length >= Math.ceil(px / 2) ? scratch : undefined;
  return lights.map((Lt) => {
    const gx = Lt.x;
    // a held light's pool lies on the ground under it (heldPoolAt): the lantern stands `heldAhead` in front of it, the torch over it (light.ts heldLight)
    const gy = Lt.held ? Lt.y + (Lt.hand?.ahead ?? T.heldAhead) : Lt.y;
    const gh = Lt.held ? (Lt.hand?.high ?? T.heldHigh) : (Lt.high ?? T.groundHigh);
    const ex = gx - r.cx;
    const ey = r.lying ? r.cy - gy : gh - (r.foot - r.cy);
    const ez = r.lying ? gh : gy - r.foot;
    const L = { gx, gy, gh, dc: Math.sqrt(ex * ex + ey * ey + ez * ez) || 1 };
    let sum = 0;
    let n = 0;
    const own = Lt.high !== undefined && (Lt.of !== undefined ? Lt.of === piece : post && Math.abs(Lt.x - r.cx) <= OWN_POST && Math.abs(Lt.y - r.foot) <= OWN_POST);
    const away = !own && outOfReach(r, Lt);
    const parts = r.bodies?.map((b) => ({ gx, gy, gh, dc: Math.hypot(gx - b.cx, gh - (b.foot - b.cy), gy - b.foot) || 1, mean: 0, n: 0 }));
    if (!away && !parts) {
      for (let k = 0; k < px; k += 2) {
        if (!r.mask[k]) continue;
        reliefOf(r, k, NORMAL);
        const shade = shadeOf(r, r.foot, r.x + (k % r.w), r.y + Math.floor(k / r.w), NORMAL, gx, gy, gh, L.dc);
        if (samples) samples[k >> 1] = shade;
        sum += shade;
        n++;
      }
    } else if (!away && parts) {
      // every other texel, as a whole body's; a small part (a post, a pale) by every one of its own, and none of the baked ground's, whose mean nothing reads
      const small = r.bodies!.map((b) => b.n < SMALL_PART);
      const mask = r.mask;
      const body = r.body!;
      const feet = r.feet!;
      for (let k = 0; k < px; k++) {
        if (!mask[k]) continue;
        const b = body[k]!;
        if (b === 0 || ((k & 1) !== 0 && !small[b])) continue;
        const p = parts[b]!;
        reliefOf(r, k, NORMAL);
        p.mean += shadeOf(r, feet[k]!, r.x + (k % r.w), r.y + Math.floor(k / r.w), NORMAL, gx, gy, gh, p.dc);
        p.n++;
      }
    }
    if (parts) for (const p of parts) p.mean /= p.n || 1;
    // a lamp lights its own post (`post`: a lamp's post, its foot within a quarter tile of the lamp's pool centre) from its glass, bounded (OWN_LIGHT): its level falls off from
    // the flame over the flame's height, so the foot takes none of it; any other body standing there takes the lamp's light as the pool lights the ground
    // a lit window lights its own house the same way, from its glass (`of`, the house's `piece`; queue 413, the owner 13.12 23:0x): only the house that draws it, never by
    // where it stands, so a lamp by a house's door or a neighbour's window is not the house's own
    // a window lights no roof above or beside it: it lights nothing over its glass's top (with its frame's ring, one art px outside the glass's box), fading in down to the
    // glass's middle, and reaches OWN_LIGHT.side x its glass's half width to each side, and the house never takes less than the ground's pool gave it, so a roof slope beside a gable window keeps develop's light; its
    // painted frame keeps the ground's light, so it shows its grain as painted and no even ring rounds the glass (queue 413's second pair)
    const fy = (Lt.of !== undefined ? gy : r.foot) - gh;
    if (own) {
      // its reach is the flame's height; a window's never past its own pool radius (a gable window stands higher over its pool than its light reaches: queue 413's
      // first pair); a lamp's stays the flame's height, as on develop
      const reach = Math.max(1, (Lt.of !== undefined ? Math.min(gh, Lt.R) : gh) * OWN_LIGHT.reach);
      const glass = Lt.of !== undefined && Lt.glass ? { top: fy - Lt.glass[2] - Lt.glass[1] - 1, half: [Lt.glass[0], Lt.glass[1]] as const, mid: fy - Lt.glass[2], midx: Lt.x + Lt.glass[3], sx: Math.max(1, reach / (OWN_LIGHT.side * Math.max(1, Lt.glass[0]))), base: smoothOf(Lt.R) } : {};
      return { x: Lt.x, y: Lt.y, ...L, table: smoothOf(reach), mean: n ? sum / n : 0, own: true, fy, ...glass, parts, samples };
    }
    return { x: Lt.x, y: Lt.y, ...L, table: smoothOf(Lt.R), mean: n ? sum / n : 0, out: away || undefined, parts, samples: away ? undefined : samples };
  });
}

/** The brightest light's level `top` times 1 + gain x (the pixel's shade over the body's mean, each light weighted by its level: `ssum` / `wsum`, less 1), clamped (lightCaster). */
function liftOf(top: number, wsum: number, ssum: number, high: number): number {
  const T = CASTER_LIGHT;
  return wsum <= 1e-6 ? top : top * Math.max(T.low, Math.min(high, 1 + T.gain * (ssum / wsum - 1)));
}

/**
 * The share of the core's light the opaque pixel `k` of a caster takes from all the lights (0 where none reaches it), and in `levels` each light's smooth level there (the
 * pool colours the share by the lights that reach the pixel). `lights` from readyLights for this caster: the brightest light's smooth level times 1 + gain x (the pixel's
 * shade over the body's mean shade, each light weighted by its level there, less 1), clamped to CASTER_LIGHT.low..`high` (light.ts bodyHigh).
 */
export function lightCaster(r: CasterRaster, k: number, lights: readonly ReadyLight[], levels: Float32Array, plain?: { top: number; share: number }, high = bodyHigh()): number {
  const plainLevels = plain && SINGLE_PLAIN;
  const share = lightAt(r, k, r.x + (k % r.w), r.y + Math.floor(k / r.w), r.feet ? r.feet[k]! : r.foot, r.body ? r.body[k]! : -1, lights, levels, plainLevels, high);
  if (plain && plainLevels) {
    const top = plainLevels[0]!;
    const share = plainLevels[1]!;
    plain.top = top;
    plain.share = share;
  }
  return share;
}

/** `lightCaster` for the texel `k` at column `sx`, row `sy` of the land, standing over the row `foot`; `own` its body of the piece (CasterRaster.body), -1 where the piece is one body. */
function lightAt(r: CasterRaster, k: number, sx: number, sy: number, foot: number, own: number, lights: readonly ReadyLight[], levels: Float32Array, plain: Float64Array | undefined, high: number, windows = true, levelOff = 0): number {
  let normal = false;
  let top = 0;
  let wsum = 0;
  let ssum = 0;
  // the same without any window's own light (`plain`): what develop's pool gives the pixel, which a body's mean lift is held to (lightBody)
  let top0 = 0;
  let wsum0 = 0;
  let ssum0 = 0;
  // a pixel on any lit window's glass or frame ring keeps the ground's light from every window of the house, its own and its neighbours' (the review of #1333)
  let rung = false;
  for (let i = 0; windows && i < lights.length; i++) {
    const L = lights[i]!;
    if (L.own && L.base && Math.abs(sx + 0.5 - L.midx!) < L.half![0] + 1 && Math.abs(sy + 0.5 - L.mid!) < L.half![1] + 1) {
      rung = true;
      break;
    }
  }
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i]!;
    if (L.out) {
      levels[levelOff + i] = 0;
      continue;
    }
    const px = sx + 0.5 - L.x;
    // the ground's distance down from the light to the body's foot counts 1 / SQUASH (the pool lies at the camera's slant, light.ts poolGroundDistance); a standing body's own
    // height over its foot does not lie on the ground and counts as it is, so a body drawn r x SQUASH above the light is lit as one r to its side; a lying one is all ground
    // its own light runs from the flame, its height over the foot, across the body as drawn (OWN_LIGHT)
    const ground = r.lying ? (sy + 0.5 - L.y) / SQUASH : (foot - L.y) / SQUASH + (sy + 0.5 - foot);
    let lev: number;
    let lev0: number;
    if (L.own && L.base) {
      // a window's own light on its house (readyLights): the ground pool's level, or the window's where it is more; the window's falls off from one art px outside the glass
      // (the glass and its frame's ring keep the ground's: no even, bright ring round the glass), `sx` times faster sideways, and fades in from the glass's top down to its middle
      const qb = Math.round(Math.sqrt(px * px + ground * ground) * 4);
      const below = qb < L.base.length ? L.base[qb]! : 0;
      const py = sy + 0.5 - L.fy!;
      const hw = L.half![0];
      const hh = L.half![1];
      const side = Math.abs(sx + 0.5 - L.midx!);
      // the fade starts a row lower for every art px out from the frame, so the band beside the glass rounds off at its outer top corner (the manager, pair 2)
      const fade = Math.min(1, Math.max(0, (sy + 0.5 - L.top! - Math.max(0, side - hw - 1)) / Math.max(1, hh)));
      const qo = Math.round(Math.sqrt((px * L.sx!) ** 2 + py * py) * 4);
      const mine = rung ? 0 : fade * (qo < L.table.length ? L.table[qo]! : 0);
      lev = Math.max(mine, below);
      lev0 = below;
    } else {
      const py = L.own ? sy + 0.5 - L.fy! : ground;
      const q = Math.round(Math.sqrt(px * px + py * py) * 4);
      lev = q < L.table.length ? L.table[q]! : 0;
      lev0 = lev;
    }
    levels[levelOff + i] = lev;
    if (lev <= 0) continue;
    // against the body the texel belongs to, where the piece holds more than one
    const at = own < 0 ? L : L.parts![own]!;
    let shade: number;
    if (L.samples && (k & 1) === 0) shade = L.samples[k >> 1]!;
    else {
      if (!normal) {
        reliefOf(r, k, NORMAL);
        normal = true;
      }
      shade = shadeOf(r, foot, sx, sy, NORMAL, L.gx, L.gy, L.gh, at.dc);
    }
    if (lev > top) top = lev;
    wsum += lev * at.mean;
    ssum += lev * shade;
    if (windows && plain && lev0 > 0) {
      if (lev0 > top0) top0 = lev0;
      wsum0 += lev0 * at.mean;
      ssum0 += lev0 * shade;
    }
  }
  if (!windows) {
    const share = own === 0 ? top : liftOf(top, wsum, ssum, high);
    if (plain) {
      plain[0] = top;
      plain[1] = share;
    }
    return share;
  }
  // baked ground lies in the pool as the ground beside it: the level, turned by nothing
  if (own === 0) {
    if (plain) plain[0] = plain[1] = top0;
    return top;
  }
  if (plain) {
    plain[0] = top0;
    plain[1] = liftOf(top0, wsum0, ssum0, high);
  }
  return liftOf(top, wsum, ssum, high);
}

/**
 * The colour of a lit body's pixel (0xAABBGGRR, opaque) from its share (`lightCaster`) and each light's level there (`levels`, the first `n`): every light that reaches
 * it coloured at its own level, turned by the same factor the share turns the brightest level by, the brightest per channel (the MAX the pool's boxes are laid with).
 * `levels` may hold many pixels' levels: this pixel's start at `off`. `luts[l]` is light l's colour per 1/255 of a share, three bytes a step, up to `lutMax`. A fire that barely reaches a body lit by a lantern's core gives its faint outer
 * colour there, as on the ground beside it, never its core's (review of #1213).
 */
export function casterTexel(share: number, levels: Float32Array, n: number, luts: readonly Uint8Array[], lutMax: number, off = 0, keep?: Float32Array): number {
  if (n === 1) {
    const lev = levels[off]!;
    if (!(lev > 0)) return 0xff000000;
    const turn = share / lev;
    const q = Math.round(Math.min(lutMax, lev * turn * (keep ? keep[off]! : 1)) * 255) * 3;
    const lut = luts[0]!;
    return (0xff000000 | (lut[q + 2]! << 16) | (lut[q + 1]! << 8) | lut[q]!) >>> 0;
  }
  let top = 0;
  for (let l = 0; l < n; l++) if (levels[off + l]! > top) top = levels[off + l]!;
  if (top <= 0) return 0xff000000;
  const turn = share / top;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (let l = 0; l < n; l++) {
    const lev = levels[off + l]!;
    if (lev <= 0) continue;
    // her shadow on the body keeps a share of this light only (bodyKeep), after the turn: the other lights' strength is not raised to make up for it
    const q = Math.round(Math.min(lutMax, lev * turn * (keep ? keep[off + l]! : 1)) * 255) * 3;
    const lut = luts[l]!;
    red = Math.max(red, lut[q]!);
    green = Math.max(green, lut[q + 1]!);
    blue = Math.max(blue, lut[q + 2]!);
  }
  return (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
}

/** Where the roll-off starts and the most a lit pixel is let reach (0..1 of white): the shine's headroom (no glint clips to white) holds for the pool's light too. */
export const KNEE = { from: 0.78, top: 0.96 };

/** The pool's lift on one channel for each texel byte: the map is laid `passes` times with `dst x (1 + src)` (painted-pool.ts). */
export function liftTable(passes: number): Float32Array {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = (1 + i / 255) ** passes;
  return t;
}

/** The graded brightness of a texel's channels (unlifted q, lifts l) lit by the factor s on the light, never under no lift: kneeTexel's `at`, a function of its own so no closure is made a texel. */
function kneeAt(top: GradeTop, q0: number, q1: number, q2: number, l0: number, l1: number, l2: number, s: number): number {
  return top(q0 * Math.max(1, l0 * s), q1 * Math.max(1, l1 * s), q2 * Math.max(1, l2 * s));
}

/**
 * A lit pixel's texel held back so the pixel never passes white: the pixel shows its drawn colour `c` (0..1, three from `ci`) times the night's light `base` times the lift
 * (`lift`, liftTable), and then the frame's grade when one is on (`top`, grade-shader.ts gradeTopOf: the evening's grade runs into the first night hours and lifts the light end). Where the brightest
 * channel of that would pass KNEE.from it rolls off smoothly toward KNEE.top, every channel's lift scaled by the same factor so the hue holds; below KNEE.from the texel is as
 * it was. A lift is never taken under 1 (the pool only adds light). The grade is read at its strongest round the figure (its pool weight 1), so no body anywhere passes it.
 * With a grade the factor is found by false position on the graded brightness, which only rises with the light: a few calls a bright texel, and the texel kept at or under
 * the roll-off's value.
 */
export function kneeTexel(texel: number, c: Float32Array, ci: number, base: readonly number[], lift: Float32Array, passes: number, top?: GradeTop): number {
  const l0 = lift[texel & 0xff]!;
  const l1 = lift[(texel >>> 8) & 0xff]!;
  const l2 = lift[(texel >>> 16) & 0xff]!;
  const p0 = c[ci]! * base[0]! * l0;
  const p1 = c[ci + 1]! * base[1]! * l1;
  const p2 = c[ci + 2]! * base[2]! * l2;
  const most = Math.max(p0, p1, p2);
  // a texel no grade can lift past the roll-off's start costs one comparison (the bound is worked out once a grade)
  if (most <= (top ? (top.calm ??= top.below(KNEE.from)) : KNEE.from)) return texel;
  const m = top ? top(p0, p1, p2) : most;
  if (m <= KNEE.from) return texel;
  const room = KNEE.top - KNEE.from;
  const want = KNEE.from + room * (1 - Math.exp(-(m - KNEE.from) / room));
  // the scale on the light that shows `want`: exact without a grade (the light is linear)
  let k = want / m;
  if (top) {
    // false position (Illinois) on s between the unlifted body (a, every channel's lift taken back to 1, as backLift clamps it: under want, or taken as it is) and the light
    // now (b, over want); each channel's light at s is its lift times s, never under no lift
    const q0 = p0 / l0;
    const q1 = p1 / l1;
    const q2 = p2 / l2;
    let a = 1 / Math.max(l0, l1, l2);
    let fa = kneeAt(top, q0, q1, q2, l0, l1, l2, a) - want;
    k = a;
    if (fa < 0) {
      let b = 1;
      let fb = m - want;
      let side = 0;
      for (let it = 0; it < 8; it++) {
        const s = (a * fb - b * fa) / (fb - fa);
        const fs = kneeAt(top, q0, q1, q2, l0, l1, l2, s) - want;
        if (fs <= 0) {
          a = s;
          fa = fs;
          if (side === 1) fb /= 2;
          side = 1;
          if (fs > -KNEE_EPS) break;
        } else {
          b = s;
          fb = fs;
          if (side === -1) fa /= 2;
          side = -1;
        }
      }
      k = a;
    }
  }
  return (0xff000000 | (backLift(l2, k, passes) << 16) | (backLift(l1, k, passes) << 8) | backLift(l0, k, passes)) >>> 0;
}

/**
 * A lit body's texels into `out` (0xAABBGGRR, `stride` a row; the texels off the mask and on the rim left as they are): a flame's pixel as drawn (glowTexel, from `flame`, the light it stands in; left out, `base`), else every
 * light's colour at the body's share (casterTexel, her shade's `keep`), a lamp's lit glass (`lit`: glassTexel, warmerTexel), then held under white (kneeTexel over `kneeBase`,
 * the evening's grade `top`) where the sheet's colours are known. `base` is the pool's night light; `lift` liftTable(passes). The CPU fill, and the GPU body light's oracle.
 */
export function bodyTexels(r: CasterRaster, body: BodyLight, luts: readonly Uint8Array[], lutMax: number, base: readonly number[], kneeBase: readonly number[], lift: Float32Array, passes: number, top: GradeTop | undefined, more: { rim?: Uint8Array; lit?: { tint: readonly number[]; burn: number }; keep?: Float32Array; flame?: readonly number[] }, out: Uint32Array, stride: number): void {
  const { rim, lit, keep } = more;
  const n = body.n;
  let glow: number | undefined;
  for (let j = 0; j < r.h; j++) {
    for (let i = 0; i < r.w; i++) {
      const k = j * r.w + i;
      if (!r.mask[k] || rim?.[k]) continue;
      // a flame's pixel shows as drawn: a light takes neither the hour nor the knee, which reads a body by the whole sun and left a flame none of its lift at dusk
      let t: number;
      if (r.glow?.[k]) t = glow ??= glowTexel(more.flame ?? base, passes);
      else {
        t = casterTexel(body.share[k]!, body.levels, n, luts, lutMax, k * n, keep);
        // a lamp's lit glass: its heart as painted, the rest the warmer of its lit painting and the light's colour (glassTexel, warmerTexel)
        if (lit && r.glass![k]) {
          const g = glassTexel(r.c!, k * 3, base, lit.tint, lit.burn, passes, r.glass![k] === 2);
          t = r.glass![k] === 2 ? g : warmerTexel(t, g, r.c!, k * 3, base, lift);
        }
      }
      out[j * stride + i] = r.c && !r.glow?.[k] ? kneeTexel(t, r.c, k * 3, kneeBase, lift, passes, top) : t;
    }
  }
}

/** How close under the roll-off's value the graded search stops (a quarter of one 8-bit step). */
const KNEE_EPS = 0.25 / 255;

/** The texel byte whose lift through `passes` is `l x k`, never under no lift. */
function backLift(l: number, k: number, passes: number): number {
  return Math.min(255, Math.max(0, Math.round(255 * (Math.max(1, l * k) ** (1 / passes) - 1))));
}

/** A body the pool may light by its normal map: its bounds in world px and the depth it is drawn at. */
export interface CasterBody {
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
}

/**
 * How much the night pool lights a person standing with his feet at (`x`, `y`) world px: the strongest light's smooth level at his ground distance (the pool lies at the camera's
 * slant, SQUASH), times how far that light burns now (`night`, its own hours) and its strength, at most 1; 0 away from every pool. The pool's flame is read at its steady level so
 * a flicker does not move it. `art` the pool's art pixels a world px. A person's twin lift fades out by this (world.ts: the lamp adds its own light once, the 15% bar of 20.12).
 */
export function poolLevelAt(x: number, y: number, lights: readonly { x: number; y: number; kind: PaintedLightKind; held?: boolean; share?: number }[], night: number, art: number): number {
  let best = 0;
  for (const l of lights) {
    const row = PAINTED_LIGHTS[l.kind];
    const R = lightNow(row, 0).radius;
    const d = Math.hypot(x - l.x, (y - l.y) / SQUASH) * art;
    if (d >= R) continue;
    const burn = Math.min(1, lightDepth(l, night) * row.strength);
    best = Math.max(best, poolSmoothLevel(d, R) * burn);
  }
  return best;
}

export type ReachLight = { x: number; y: number; kind: PaintedLightKind };

const maxReach = Object.fromEntries(Object.entries(PAINTED_LIGHTS).map(([kind, row]) =>
  [kind, lightNow(row, FLAME_LEVELS).radius],
)) as Record<PaintedLightKind, number>;

/** Whether a light's widest pool touches these bounds. */
export function bodyInReach(x: number, y: number, w: number, h: number, lights: readonly ReachLight[], art: number): boolean {
  const right = x + w;
  const bottom = y + h;
  for (const l of lights) {
    const R = maxReach[l.kind] / art;
    const dx = Math.max(x - l.x, 0, l.x - right);
    // The pool lies at the camera's slant (light.ts poolGroundDistance).
    const dy = Math.max(y - l.y, 0, l.y - bottom) / SQUASH;
    if (dx * dx + dy * dy < R * R) return true;
  }
  return false;
}

/**
 * The bodies some light's pool reaches (its widest flicker included), back to front by depth, so a nearer body is laid over a farther one where they overlap. A body no pool
 * reaches takes the night's darkness as a flat card does and costs the pool nothing. `art` is the pool's art pixels a world px.
 */
export function bodiesInReach<B extends CasterBody>(bodies: readonly B[], lights: readonly ReachLight[], art: number): B[] {
  const out: B[] = [];
  for (const b of bodies) {
    if (bodyInReach(b.x, b.y, b.w, b.h, lights, art)) out.push(b);
  }
  return out.sort((p, q) => p.depth - q.depth);
}

/** A body's light: every opaque pixel's share (`share[k]`) and each light's level there (`levels[k * n + l]`), for `n` lights. */
export interface BodyLight {
  share: Float32Array;
  levels: Float32Array;
  n: number;
}

/**
 * Lights every opaque pixel of a caster (`lightCaster`) and scales the shares so the whole body's mean share is `bodyMean()` (CASTER_LIGHT.mean, 0.5) of the mean pool level under it: the body takes the pool's
 * light on the whole at that share, however wide it is (measured against the ground's, 22:00 beside a lamp: person x1.03, a bush x1.01; fires and the held light unmeasured). Without it a long body close to a light (a wolf beside the fire) lost up to a fifth of its light, because the fall-off across it
 * compounds with the pool's own slope and the clamps cut its bright side more than its dark one (4a stills, #1204). Read before what stands in front is taken out
 * (`coverCaster`), so a body half behind a log keeps its whole body's shading. `built`: a house, a post, a log of the painting takes the pool whole (CASTER_LIGHT.built). `into` is reused when large enough.
 */
export function lightBody(r: CasterRaster, lights: readonly ReadyLight[], into?: BodyLight, twin = 1, built = false): BodyLight {
  const n = lights.length;
  const high = bodyHigh(built);
  const size = r.w * r.h;
  const share = into && into.share.length >= size ? into.share : new Float32Array(size);
  const levels = into && into.levels.length >= size * n ? into.levels : new Float32Array(size * Math.max(1, n));
  // the sums a body: one for the whole piece, or one for each body it holds (CasterRaster.body)
  const nb = r.bodies?.length ?? 1;
  const sumTop = new Float64Array(nb);
  const sumShare = new Float64Array(nb);
  // the body's mean lift is held to the plain levels as develop's pool gives them, without a window's own light (lightCaster `plain`), so the window lifts only its own reach
  const plain = new Float64Array(2); // top, share
  const feet = r.feet;
  const body = r.body;
  let windows = false;
  for (const l of lights) if (l.own && l.base) { windows = true; break; }
  for (let j = 0, k = 0; j < r.h; j++) {
    for (let i = 0; i < r.w; i++, k++) {
      if (!r.mask[k]) continue;
      const own = body ? body[k]! : -1;
      share[k] = lightAt(r, k, r.x + i, r.y + j, feet ? feet[k]! : r.foot, own, lights, levels, plain, high, windows, k * n);
      const b = own < 0 ? 0 : own;
      sumTop[b]! += plain[0]!;
      sumShare[b]! += plain[1]!;
    }
  }
  // a body's mean takes `mean` (CASTER_LIGHT) of the plain levels: 1 holds it to the ground's pool as develop's did
  const f = sumShare.map((s, b) => (s > 1e-6 ? (sumTop[b]! / s) * (r.bodies && b === 0 ? 1 : bodyMean(twin, built)) : 1));
  if (f.some((v) => Math.abs(v - 1) > 1e-9)) for (let k = 0; k < size; k++) if (r.mask[k]) share[k] = share[k]! * f[r.bodies ? r.body![k]! : 0]!;
  return { share, levels, n };
}

/**
 * The colour a lit body takes per share of a light's core: the box's colour (painted-pool.ts `lutOf`), `steps` steps of 1/255, up to the share where its first channel is full, and past it the same colour, scaled
 * down whole so that channel stays full. A body's lit side goes past the core (CASTER_LIGHT.high); the box's colour there fills red first and then grows only in green
 * and blue, so a fire's orange turned yellow and grey fur turned olive on the side toward it (4a stills, #1204). The light's colour holds instead.
 */
export function casterLut(gain: readonly number[], steps: number): Uint8Array {
  const lut = new Uint8Array(steps * 3);
  for (let i = 0; i < steps; i++) {
    const v = poolTexelValue(i / 255, false);
    const top = Math.max(1, v * gain[0]!, v * gain[1]!, v * gain[2]!);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round((255 * v * gain[c]!) / top);
  }
  return lut;
}

/** A caster's key without its covers (casterKey): its frame, bounds and feet, which are all its raster and its shadow are made from. What stands in front of it comes after. */
export function keyHead(key: string): string {
  const i = key.indexOf('+');
  return i < 0 ? key : key.slice(0, i);
}

/**
 * Which texture each caster is filled into: the one that held the same caster last time (the same key), else the one that held it under other covers (`keyHead`), else a free one, else a new one. `held` (a texture's last caster's
 * key, by texture) is brought up to date. A standing tree keeps its texture when an animal walks into the light before it in the list, so it is not filled again.
 */
export function casterSlots(keys: readonly string[], held: string[]): number[] {
  const out = new Array<number>(keys.length).fill(-1);
  const taken = new Uint8Array(Math.max(held.length, keys.length));
  const at = new Map<string, number>();
  for (let s = held.length - 1; s >= 0; s--) at.set(held[s]!, s);
  for (let c = 0; c < keys.length; c++) {
    const s = at.get(keys[c]!);
    if (s !== undefined && !taken[s]) {
      out[c] = s;
      taken[s] = 1;
    }
  }
  // a body whose covers moved keeps its own texture, so its outline and its contact are still there to take back
  let heads: Map<string, number> | undefined;
  for (let c = 0; c < keys.length; c++) {
    if (out[c]! >= 0) continue;
    if (!heads) {
      heads = new Map();
      for (let s = held.length - 1; s >= 0; s--) if (!taken[s]) heads.set(keyHead(held[s]!), s);
    }
    const s = heads.get(keyHead(keys[c]!));
    if (s === undefined || taken[s]) continue;
    out[c] = s;
    taken[s] = 1;
    held[s] = keys[c]!;
  }
  let free = 0;
  for (let c = 0; c < keys.length; c++) {
    if (out[c]! >= 0) continue;
    while (taken[free]) free++;
    out[c] = free;
    taken[free] = 1;
    held[free] = keys[c]!;
  }
  return out;
}


/** A light as a steady body reads it: kind, place on the land's art grid, whether she holds it, and its share of the row's strength (a fire's burn stage). */
export interface SteadyLightIn {
  kind: PaintedLightKind;
  x: number;
  y: number;
  held?: boolean;
  /** as CasterLight.hand */
  hand?: CasterLight['hand'];
  share?: number;
  /** art px, as CasterLight.high */
  high?: number;
  /** as CasterLight.of */
  of?: number;
  /** as CasterLight.glass */
  glass?: readonly [number, number, number, number];
}

/**
 * The lights a piece that never moves (a plate piece, `PoolCaster.steady`) is lit by: each light at its steady level (flame level 0), so a flame's flicker never lights the piece
 * again; the flicker stays on the ground's pool (#1204 step 4c, the manager's ruling of 12.12). `key` changes only when a light comes or goes, moves an art pixel, its burn stage
 * (share) or the hour's light (`base`, `night` for the lights she holds, light.ts lightDepth; `noon` bounds the gain) moves the gain a step of 255, or the tail (the grade, the body's top) changes.
 */
export function steadyLights(lights: readonly SteadyLightIn[], base: readonly number[], night: number, tail: string, noon?: readonly number[]): { all: CasterLight[]; gains: [number, number, number][]; key: string; parts: string[]; tail: string } {
  const all: CasterLight[] = [];
  const gains: [number, number, number][] = [];
  const parts: string[] = [];
  for (const l of lights) {
    const row = PAINTED_LIGHTS[l.kind];
    const now = lightNow(row, 0);
    const g = poolGain(base, lightDepth(l, night) * now.strength, lampOf(l.kind, l.held), noonBound(l.kind) ? noon : undefined);
    all.push({ x: l.x, y: l.y, R: now.radius, held: l.held === true, ...(l.hand === undefined ? {} : { hand: l.hand }), ...(l.high === undefined ? {} : { high: l.high }), ...(l.of === undefined ? {} : { of: l.of }), ...(l.glass === undefined ? {} : { glass: l.glass }) });
    gains.push(g);
    parts.push(`${l.kind}${l.held ? '!' : ''}${l.hand ? `h${l.hand.high}.${l.hand.ahead}` : ''},${l.x},${l.y}${l.high === undefined ? '' : `^${l.high}`}${l.of === undefined ? '' : `@${l.of}`}${l.glass === undefined ? '' : `[${l.glass.join('x')}]`},${now.radius},${g.map((v) => Math.round(v * 255)).join('.')}`);
  }
  return { all, gains, key: `${parts.join(';')}|${tail}`, parts, tail };
}

/** A steady piece's art-px bounds on the land's grid (as rasterCaster lays it) and its foot row, for the reach test of `steadyKeyFor`. */
export interface SteadyBounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  foot: number;
  /** as CasterRaster.rows */
  rows?: Reach;
}

/**
 * The key a steady piece is lit under: the parts of the lights whose pool can reach it, in the order of `s.all`, and the tail. A light whose pool does not reach the piece gives none of its
 * texels a level (lightCaster: `lev` is 0 past the table, `R` art px out from the light, its ground distance counting 1 / SQUASH), so where it stands, comes or goes cannot change the piece's
 * lit texture: the key leaves it out, and a torch walking through a wood no longer lights every piece of it again each step, only those in its reach (#1204, F). The reach is the pool's own: the
 * fill reads a light's level from its place (`lightCaster`: the distance to `x`, `y`, nothing ahead of it; `ahead` only turns the shade), which is 0 from `R` out. A window's own light (`of`) is always in,
 * and a light with a head (`high`: a lamp) keeps OWN_POST more, so its own light on its post is in whenever the post is within a quarter tile of the lamp. Tested against the fill itself
 * (pool-casters.test.ts): a light the key leaves out changes no texel.
 */
export function steadyKeyFor(s: { all: readonly CasterLight[]; parts: readonly string[]; tail: string }, b: SteadyBounds, lying = false): string {
  const out: string[] = [];
  for (let i = 0; i < s.all.length; i++) {
    const L = s.all[i]!;
    if (L.of !== undefined || withinReach(L, b, lying, L.R + REACH_EDGE + (L.high !== undefined ? OWN_POST : 0))) out.push(s.parts[i]!);
  }
  return `${out.join(';')}|${s.tail}`;
}

/**
 * A cover's key as a steady piece reads it: a leaning piece's lean frame on the wind sheet (`painted:wind@<unit>#<piece>:<lean>`), a grass blade's lean frame and its own cut copy at that lean (`painted:blades:<kind>:<lean>[:c<T|S><x>:<y>]`, the pixels a placed thing stands in cleared, painted-blades.ts bladeTex) left out, so a blade swaying in front of a plate piece does not light the
 * piece again each lean. The cut is the blade's frame at the piece's last fill; a lean moves a blade's edge by an art pixel at most (painted-blades-core.ts).
 */
export function steadyCoverKey(key: string): string {
  return key.replace(/^painted:blades:(\d+):-?\d+(?::c[TS]\d+:\d+)?/, 'painted:blades:$1:~').replace(/^(painted:wind@[^#]*#\d+):-?\d+/, '$1:~');
}

/**
 * The frame a leaning piece of the wind sheet stands on at rest, from its cover's key: the sheet's texture, the frame's name and the piece's number; undefined for any other cover. A steady piece reads its covers so,
 * for a tree's light lies where the tree stands at rest: a pixel given up to the lean was in no tree's light, and showed the ground's as a bright line along the cut between two crowns.
 */
export function restFrameOf(key: string): { texture: string; frame: string; piece: number } | undefined {
  const m = /^(painted:wind@[^#]*)#(\d+):-?\d+#/.exec(key);
  return m ? { texture: m[1]!, frame: `${m[2]}:0`, piece: Number(m[2]) } : undefined;
}

/**
 * The night's contact (track #1204, contact-shadows step 1): the ground under a standing body's feet keeps less of the pool's lift, so it stands on the ground and does not
 * float in the light. `share` the lift taken away at the feet, fading to none `reach` art px out (counted half as far down the ground as along it, the shade lies flat);
 * `lean` art px the shade leans away from the light that holds the feet; `band` how far over the lowest foot row a column's lowest pixel may be and still stand on the ground.
 */
export const CONTACT = { share: 0.7, reach: 6, lean: 2, band: 3 } as const;

/** A body's contact shade on the land's art grid: `keep` the share of the pool's lift each texel keeps, 0..255, row by row over `w` x `h` from (x, y). */
export interface ContactShade {
  x: number;
  y: number;
  w: number;
  h: number;
  keep: Uint8Array;
  /** the light it leans from, in whole eighths of a turn (-1: straight down, a held light), for the cache */
  turn: number;
}

/**
 * The contact shade of body `r` (its whole mask, `mask`, before what stands in front took pixels away) under `lights`, or undefined: a lying body has none (it hugs the ground,
 * the manager's ruling of 12.12), nor a body whose feet no light's pool reaches. The feet are each column's lowest opaque pixel within CONTACT.band of the body's lowest; the
 * shade is darkest on them and fades out to CONTACT.reach, moved CONTACT.lean art px away from the nearest light that holds them.
 */
export function contactShade(r: CasterRaster, lights: readonly CasterLight[], mask: Uint8Array = r.mask): ContactShade | undefined {
  const f = contactFeet(r, lights, mask);
  return f && contactGrid(r, f);
}

/** Where a body's contact stands (contactShade's first half, cheap: its feet and the light it leans from), or undefined when it casts none. */
export interface ContactFeet {
  foot: Int16Array;
  low: number;
  turn: number;
}

/** The lowest solid pixel of each column of a body's mask, and the lowest of all: what contactFeet reads of the mask, kept while the mask is as it was (no light is read). */
export interface ContactFoot {
  foot: Int16Array;
  low: number;
}

export function contactFoot(r: Pick<CasterRaster, 'w' | 'h' | 'lying' | 'count' | 'noCast'>, mask: Uint8Array): ContactFoot | undefined {
  if (r.lying || !r.count) return undefined;
  const foot = new Int16Array(r.w);
  let low = -1;
  // a texel of a part that casts nothing is not a foot
  const nc = r.noCast;
  for (let i = 0; i < r.w; i++) {
    let j = r.h - 1;
    while (j >= 0 && (!mask[j * r.w + i] || nc?.[j * r.w + i])) j--;
    foot[i] = j;
    if (j > low) low = j;
  }
  return low < 0 ? undefined : { foot, low };
}

/**
 * `pre`: the body's feet as contactFoot read them from this very mask (kept by the caller while the mask stands; null when it has none), else they are read here.
 * `drop`: how many rows under the lowest foot the ground lies (painted-pool.ts dropOf): the light and the lean are the ground's, so a foot in the air changes neither.
 */
export function contactFeet(r: CasterRaster, lights: readonly CasterLight[], mask: Uint8Array = r.mask, pre?: ContactFoot | null, drop = 0): ContactFeet | undefined {
  const own = pre === undefined ? contactFoot(r, mask) : pre;
  if (!own) return undefined;
  const { foot, low } = own;
  // the nearest light whose pool holds the feet (the body's foot centre, art px of the land)
  const fx = r.cx;
  const fy = r.y + low + drop;
  let near = Infinity;
  let from: CasterLight | undefined;
  for (const L of lights) {
    // the pool's reach on the ground, at the camera's slant (light.ts poolGroundDistance)
    const d = Math.hypot(fx - L.x, (fy - L.y) / SQUASH);
    if (d < L.R && d < near) [near, from] = [d, L];
  }
  if (!from) return undefined;
  const turn = from.held || near < 1 ? -1 : (Math.round(Math.atan2(fy - from.y, fx - from.x) / (Math.PI / 4)) + 8) % 8;
  return { foot, low, turn };
}

/**
 * The contact shade's grid from its feet (contactShade's second half). A texel is darkened by its nearest foot within `CONTACT.reach`; a foot that far or farther to the side cannot be
 * nearer than the reach, so each column asks only the feet within the reach of it (the feet run left to right, one per column). The same grid as asking every foot (`contactGridAll`,
 * `hold=oldcontact`): the nearest foot inside the reach is always among them, and outside it the texel keeps all.
 */
export function contactGrid(r: CasterRaster, f: ContactFeet): ContactShade {
  const T = CONTACT;
  const { foot, low, turn } = f;
  const lx = turn < 0 ? 0 : Math.round(Math.cos((turn * Math.PI) / 4) * T.lean);
  const ly = turn < 0 ? 0 : Math.round(Math.sin((turn * Math.PI) / 4) * T.lean);
  const fx: number[] = [];
  const fy: number[] = [];
  for (let i = 0; i < r.w; i++) {
    if (foot[i]! >= 0 && foot[i]! >= low - T.band) {
      fx.push(r.x + i + lx);
      fy.push(r.y + foot[i]! + ly);
    }
  }
  const pad = T.reach;
  const x = r.x - pad + Math.min(0, lx);
  const y = r.y + low - T.band - pad + Math.min(0, ly);
  const w = r.w + 2 * pad + Math.abs(lx);
  const h = T.band + 2 * pad + 1 + Math.abs(ly);
  const keep = new Uint8Array(w * h).fill(255);
  const n = fx.length;
  for (let j = 0; j < h; j++) {
    const gy = y + j;
    let lo = 0;
    for (let i = 0; i < w; i++) {
      const gx = x + i;
      // the first foot not a reach or more to the left (gx only grows along the row)
      while (lo < n && fx[lo]! <= gx - T.reach) lo++;
      let d = Infinity;
      for (let k = lo; k < n && fx[k]! < gx + T.reach; k++) {
        const e = Math.hypot(gx - fx[k]!, (gy - fy[k]!) * 2);
        if (e < d) d = e;
      }
      if (d >= T.reach) continue;
      keep[j * w + i] = Math.round(255 * (1 - T.share * (1 - d / T.reach)));
    }
  }
  return { x, y, w, h, keep, turn };
}

/** The contact shade's grid asking every foot for every texel: the way before `contactGrid`, kept as `hold=oldcontact` and as its test's oracle. */
export function contactGridAll(r: CasterRaster, f: ContactFeet): ContactShade {
  const T = CONTACT;
  const { foot, low, turn } = f;
  const lx = turn < 0 ? 0 : Math.round(Math.cos((turn * Math.PI) / 4) * T.lean);
  const ly = turn < 0 ? 0 : Math.round(Math.sin((turn * Math.PI) / 4) * T.lean);
  const feet: [number, number][] = [];
  for (let i = 0; i < r.w; i++) if (foot[i]! >= 0 && foot[i]! >= low - T.band) feet.push([r.x + i + lx, r.y + foot[i]! + ly]);
  const pad = T.reach;
  const x = r.x - pad + Math.min(0, lx);
  const y = r.y + low - T.band - pad + Math.min(0, ly);
  const w = r.w + 2 * pad + Math.abs(lx);
  const h = T.band + 2 * pad + 1 + Math.abs(ly);
  const keep = new Uint8Array(w * h).fill(255);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const gx = x + i;
      const gy = y + j;
      let d = Infinity;
      for (const [px, py] of feet) {
        const dy = gy - py;
        const e = Math.hypot(gx - px, dy * 2);
        if (e < d) d = e;
      }
      if (d >= T.reach) continue;
      keep[j * w + i] = Math.round(255 * (1 - T.share * (1 - d / T.reach)));
    }
  }
  return { x, y, w, h, keep, turn };
}

/**
 * Her night shadow laid in the pool's own light (track #1204, the manager's ruling A of 12.12). Her shadow used to be a multiply under the pool (cast-layer.ts, depth 2.5), and the pool's
 * lift over it was read from the ground's flat light: the near half could not be darker than about 6 luma under the lit ground beside it. Now each shadow takes away a share of
 * the light that casts it, inside that light's own box, before the boxes meet: where another light also reaches the ground, that light still lights it.
 *
 * `herShade` lays one shadow on the land's art grid: her whole mask (before what stands in front of her took pixels away) cast by the light's sun (her-shadow.ts herSuns: away from
 * the light, soft, its footprint `thick`), each texel the share of that light it takes away in sixteenths (`s`, 0..SHARE_STEPS): the shadow's share, falling along its length (the
 * 12-08 fade, composeShadows). Row 0 of the shadow is her lowest row, as the cast layer lays it (cast.ts footRows). undefined for a lying body or one with no pixel.
 * `small`: a tiny plant's rows each sweep an oval as deep as that row is wide, so its shadow follows the plant and starts at its stem.
 * `oval` (`rooted`, or the torch in her hand): the footprint swept along the shadow is an oval as wide as each foot in a row of the body, not a block (a `round` thing follows its own outline and is left as it was). A light level with a wide thing lays every row on the same `thick` ground rows, and a tree's
 * roots came out as a bar with square ends (#1204, the dead trees). A leafy crown's row is deeper, up to CROWN_DEEP, and whole. Only a tree on spread roots asks for it (PoolCaster.roots): under a straight front an oval let light in at the corners.
 * `blur` is the cast layer's edge blur (painted.ts edgeBlur, a Gaussian's sigma in art px): each pixel is spread by its band's share of it (FALLOFF.bands, L15), so the shadow is sharp
 * near the ground and soft away from it as every other shadow of the land; 0 lays it unblurred.
 */
export interface HerShade {
  x: number;
  y: number;
  w: number;
  h: number;
  s: Uint8Array;
}

/** A texel no height reaches, in `lowestAt` (over every height a mask can hold). */
const NO_HEIGHT = 0x7fff;
/** How deep a rooted tree's row lies on the ground, as a share of its width: a crown is round, so a light level with it throws an oval, not a bar with straight ends (#1204). A full circle at the camera's slant would be half (ring.ts SQUASH); this much already reads as a crown's shade and darkens less ground. */
const CROWN_SHARE = 0.3;
/** The deepest such row, art px. */
const CROWN_DEEP = 28;
/** The drawn share of a tree between the first and last pixel of its rows from which it is in leaf (the valley's oaks 0.80 to 1.00, the kit's 0.93 up); under it, bare limbs (the dead tree 0.63), which keep the shallow foot. */
const LEAFY = 0.72;

/** `herShade`'s two grids, kept between casts and grown when a shadow needs more: the lowest height that reaches each texel, and its share in sixteenths. */
let lowestAt = new Int16Array(0);
let shareAt = new Uint8Array(0);

/**
 * One pass over the mask lays the lowest height that reaches each texel, and the share is read from it once a texel. That height is the only one that counts: a share only falls with
 * height (`fadeAlong`), and the taper at the end depends on the texel alone, so the strongest share at a texel is always its lowest height's. The heights, rows and shares are those of
 * `shadowOf` and `composeShadows` for a hard sun, to the byte: game/test/her-shade-one-pass.test.ts holds them beside that way (game/test/helpers/her-shade-spans.ts).
 */
export function herShade(r: Pick<CasterRaster, 'x' | 'y' | 'w' | 'h' | 'count' | 'lying'>, sun: Sun, mask: Uint8Array, blur = 0, groundFoot?: number, round = false, rooted = false, small = false): HerShade | undefined {
  const oval = rooted || small || sun.heel === true;
  if (r.lying || !r.count) return undefined;
  const mw = r.w;
  let feet = -1;
  let top = -1;
  let spans = 0;
  let drawn = 0;
  for (let y = 0; y < r.h; y++) {
    const row = y * mw;
    let x = 0;
    while (x < mw && !mask[row + x]) x++;
    if (x === mw) continue;
    if (top < 0) top = y;
    feet = y;
    if (!rooted) continue;
    let last = mw - 1;
    while (!mask[row + last]) last--;
    spans += last - x + 1;
    for (let g = x; g <= last; g++) if (mask[row + g]) drawn++;
  }
  if (feet < 0) return undefined;
  const leafy = rooted && !small && !round && drawn >= LEAFY * spans;
  // her shadow meets her feet: the contact band's rows cast too (a soft sun leaves them out of the cast layer's shadows, where the pool's contact stood in for them), laid one band
  // softer below, so no sharp slab of her own lies at her feet (#1277)
  const tall = feet - top;
  const thick = Math.max(0, Math.round(sun.thick ?? 0));
  const most = leafy ? Math.max(thick, CROWN_DEEP) : thick;
  // from her own torch the footprint ends at the soles, not half its depth before them
  const k0 = sun.heel ? 1 - Math.max(1, most) : -(most >> 1);
  const k1 = k0 + Math.max(1, most) - 1;
  // a round thing casts from each column's own foot, no higher than `line`, and presses a seam into the ground along it (cast.ts ROUND)
  const line = round ? feet - Math.round((tall + 1) * ROUND.base) : feet;
  const seam = round ? Math.round((tall + 1) * ROUND.seam) : 0;
  const farX = roundHalf(tall * sun.sx);
  const farY = roundHalf(tall * sun.sy);
  // the grid holds every texel the shadow can reach; shadow row 0 is the lowest row of the mask
  const gx0 = Math.min(0, farX);
  const gy0 = line - feet + Math.min(0, farY) + k0;
  const gw = mw + Math.abs(farX);
  const gh = Math.max(Math.max(0, farY) + k1, seam) + 1 - gy0;
  const size = gw * gh;
  if (lowestAt.length < size) {
    lowestAt = new Int16Array(size);
    shareAt = new Uint8Array(size);
  }
  const low = lowestAt;
  const share = shareAt;
  low.fill(NO_HEIGHT, 0, size);

  // the shadow's ends along the sun's shear, for the fade and the taper
  const norm = Math.hypot(sun.sx, sun.sy);
  const ux = norm > 0 ? sun.sx / norm : 0;
  const uy = norm > 0 ? sun.sy / norm : 0;
  let near = Infinity;
  let far = -Infinity;
  /** a run of the shadow, `x` to `last` on the rows `y` to `end`: its two ends along the shear are two of its corners */
  const reach = (x: number, last: number, y: number, end: number): void => {
    near = Math.min(near, (ux > 0 ? x : last) * ux + (uy > 0 ? y : end) * uy);
    far = Math.max(far, (ux > 0 ? last : x) * ux + (uy > 0 ? end : y) * uy);
  };
  let zTop = tall;
  if (!round) {
    // from the top row down the height only falls, so what is laid last at a texel is its lowest
    for (let y = top; y <= feet; y++) {
      const z = feet - y;
      const dx = roundHalf(z * sun.sx);
      const dy = roundHalf(z * sun.sy);
      const row = y * mw;
      let x = 0;
      // the part of the row this run belongs to: runs no more than twice the footprint's depth apart are one foot (a tree's roots), a table's legs are two
      let left = 0;
      let right = -1;
      while (x < mw) {
        while (x < mw && !mask[row + x]) x++;
        if (x === mw) break;
        const start = x;
        while (x < mw && mask[row + x]) x++;
        if (!oval) {
          for (let k = k0; k <= k1; k++) {
            const at = (dy + k - gy0) * gw + dx - gx0;
            low.fill(z, at + start, at + x);
          }
          reach(start + dx, x - 1 + dx, dy + k0, dy + k1);
          continue;
        }
        if (start > right) {
          left = start;
          right = x - 1;
          for (let g = x; g < mw && g - right <= 2 * thick; g++) if (mask[row + g]) right = g;
        } else if (leafy) continue;
        // a crown is round, so its row sweeps an oval that grows with it (no deeper than twice the row's height: a trunk and low roots keep `thick`), and its gaps are laid too: the light between
        // two boughs of one crown is no stripe on the ground. Bare limbs keep `thick`, and every gap of theirs stays lit. A tiny plant's foot is a pixel or three under a wider crown: each of its
        // rows is as deep as it is wide
        const wide = right + 1 - left;
        const deep = small ? Math.min(thick, wide) : leafy ? Math.min(most, Math.max(thick, Math.min(Math.round(wide * CROWN_SHARE), 2 * z))) : Math.max(1, thick);
        const d0 = sun.heel && !small ? 1 - deep : -(deep >> 1);
        for (let n = 0; n < deep; n++) {
          if (d0 + n > k1) break;
          const off = Math.floor((wide / 2) * (1 - Math.sqrt(1 - ((2 * n + 1 - deep) / deep) ** 2)));
          const from = (leafy ? left + off : Math.max(start, left + off)) + dx;
          const to = (leafy ? right + 1 - off : Math.min(x, right + 1 - off)) + dx;
          if (from >= to) continue;
          const at = (dy + d0 + n - gy0) * gw - gx0;
          low.fill(z, at + from, at + to);
          reach(from, to - 1, dy + d0 + n, dy + d0 + n);
        }
      }
    }
  } else {
    zTop = 0;
    for (let x = 0; x < mw; x++) {
      let bottom = feet;
      while (bottom >= top && !mask[bottom * mw + x]) bottom--;
      if (bottom < top) continue;
      const foot = Math.max(bottom, line);
      for (let y = top; y <= bottom; y++) {
        if (!mask[y * mw + x]) continue;
        const z = foot - y;
        if (z > zTop) zTop = z;
        const gx = x + roundHalf(z * sun.sx);
        const gy = foot - feet + roundHalf(z * sun.sy);
        let at = (gy + k0 - gy0) * gw + gx - gx0;
        for (let k = k0; k <= k1; k++, at += gw) if (z < low[at]!) low[at] = z;
        reach(gx, gx, gy + k0, gy + k1);
      }
      if (bottom < line || seam < 1) continue;
      for (let k = 1; k <= seam; k++) {
        const z = k === 1 ? 0 : FALLOFF.bands[0].to + 1;
        if (z > zTop) zTop = z;
        const at = (bottom - feet + k - gy0) * gw + x - gx0;
        if (z < low[at]!) low[at] = z;
      }
      reach(x, x, bottom - feet + 1, bottom - feet + seam);
    }
  }

  // each texel's share, in sixteenths, from its height and how much of the shadow is left past it; and the rectangle that holds one
  const fades = norm > 0 && far - near >= 1 && zTop > 0;
  const steps = (v: number): number => Math.round(Math.min(1, v) * SHARE_STEPS);
  const whole = new Uint8Array(zTop + 1);
  for (let z = 0; z <= zTop; z++) whole[z] = steps(fades ? sun.alpha * fadeAlong(z / zTop, HER_SHADOW.taper) : sun.alpha);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let j = 0; j < gh; j++) {
    const row = j * gw;
    const v = (j + gy0) * uy;
    for (let i = 0; i < gw; i++) {
      const z = low[row + i]!;
      let q = 0;
      if (z !== NO_HEIGHT) {
        const left = fades ? far - ((i + gx0) * ux + v) : HER_SHADOW.taper;
        q = left < HER_SHADOW.taper ? steps(sun.alpha * fadeAlong(z / zTop, left)) : whole[z]!;
        if (q > 0) {
          if (i < x0) x0 = i;
          if (i >= x1) x1 = i + 1;
          if (j < y0) y0 = j;
          y1 = j + 1;
        }
      }
      share[row + i] = q;
    }
  }
  if (x1 < 0) return undefined;

  // room round the shadow for the softest band's spread
  const pad = blur > 0 ? Math.ceil(3 * FALLOFF.bands[FALLOFF.bands.length - 1]!.blur * blur) : 0;
  const w = x1 - x0 + 2 * pad;
  const h = y1 - y0 + 2 * pad;
  const s = new Uint8Array(w * h);
  if (blur > 0) {
    // each texel's share, and the band of the lowest height that throws it
    const bands = new Int8Array(zTop + 1);
    for (let z = 0; z <= zTop; z++) bands[z] = Math.max(sun.soft ? 1 : 0, bandOf(z));
    const a = new Float32Array(w * h);
    const band = new Int8Array(w * h);
    for (let j = y0; j < y1; j++) {
      const from = j * gw;
      const to = (j - y0 + pad) * w + pad - x0;
      for (let i = x0; i < x1; i++) {
        const q = share[from + i]!;
        if (!q) continue;
        a[to + i] = q / SHARE_STEPS;
        band[to + i] = bands[low[from + i]!]!;
      }
    }
    const out = spreadShade(a, band, w, h, blur);
    for (let i = 0; i < s.length; i++) s[i] = Math.round(Math.min(1, out[i]!) * SHARE_STEPS);
  } else for (let j = y0; j < y1; j++) s.set(share.subarray(j * gw + x0, j * gw + x1), (j - y0) * w);
  return { x: r.x + gx0 + x0 - pad, y: (groundFoot ?? r.y + feet) + gy0 + y0 - pad, w, h, s };
}

/**
 * The 1-D Gaussian weights of a sigma, out to three sigmas and normalised (made once per sigma). The 2-D Gaussian kernel is exactly their outer product (the Gaussian is separable and its
 * sum is the 1-D sum squared), so a spread done as a row pass and a column pass gives the same shares as the scatter over the 2-D kernel.
 */
const KERNELS_1D = new Map<number, { r: number; k: Float32Array }>();
function kernel1Of(sigma: number): { r: number; k: Float32Array } {
  const key = Math.round(sigma * 100);
  let t = KERNELS_1D.get(key);
  if (!t) {
    const r = Math.ceil(3 * sigma);
    const k = new Float32Array(2 * r + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
    for (let i = 0; i < k.length; i++) k[i]! /= sum;
    t = { r, k };
    KERNELS_1D.set(key, t);
  }
  return t;
}

/**
 * Each pixel's share spread over a Gaussian of its band's sigma (FALLOFF.bands[b].blur x `blur`); a band under a tenth of a pixel stays where it is. One row pass and one column pass per band
 * (the Gaussian is separable: the same shares as spreading each pixel over the 2-D kernel, `(2r+1)` times fewer steps a pixel), the pixels of a band alone in its pass, from the box they lie in; what falls outside the grid is dropped.
 */
export function spreadShade(a: Float32Array, band: Int8Array, w: number, h: number, blur: number): Float32Array {
  const out = new Float32Array(w * h);
  const n = FALLOFF.bands.length;
  // the box each band's own pixels lie in, found in one look: a band is spread from its box alone
  const box = new Int32Array(n * 4);
  for (let b = 0; b < n; b++) box.set([w, h, -1, -1], b * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      if (!(a[q]! > 0)) continue;
      const o = band[q]! * 4;
      if (x < box[o]!) box[o] = x;
      if (y < box[o + 1]!) box[o + 1] = y;
      if (x > box[o + 2]!) box[o + 2] = x;
      if (y > box[o + 3]!) box[o + 3] = y;
    }
  }
  let mid: Float32Array | undefined;
  for (let b = 0; b < n; b++) {
    const bx0 = box[b * 4]!;
    const by0 = box[b * 4 + 1]!;
    const bx1 = box[b * 4 + 2]!;
    const by1 = box[b * 4 + 3]!;
    if (bx1 < 0) continue;
    const sigma = FALLOFF.bands[b]!.blur * blur;
    if (sigma < 0.1) {
      for (let y = by0; y <= by1; y++) for (let q = y * w + bx0; q <= y * w + bx1; q++) if (band[q] === b && a[q]! > 0) out[q]! += a[q]!;
      continue;
    }
    const { r, k } = kernel1Of(sigma);
    // the rows spread along x, in the rows the band holds and as far as they reach: the one buffer, cleared there for each band
    const mx0 = Math.max(0, bx0 - r);
    const mx1 = Math.min(w - 1, bx1 + r);
    if (!mid) mid = new Float32Array(w * h);
    else for (let y = by0; y <= by1; y++) mid.fill(0, y * w + mx0, y * w + mx1 + 1);
    for (let y = by0; y <= by1; y++) {
      const row = y * w;
      for (let x = bx0; x <= bx1; x++) {
        const q = row + x;
        if (band[q] !== b) continue;
        const v = a[q]!;
        if (!(v > 0)) continue;
        const i1 = Math.min(r, w - 1 - x);
        for (let i = Math.max(-r, -x); i <= i1; i++) mid[q + i]! += v * k[i + r]!;
      }
    }
    // then down y, a whole row at a time: each pixel takes the rows over it in the same order as before, so the sums are the same to the bit
    for (let y = by0; y <= by1; y++) {
      const row = y * w;
      const j1 = Math.min(r, h - 1 - y);
      for (let j = Math.max(-r, -y); j <= j1; j++) {
        const f = k[j + r]!;
        const to = j * w;
        for (let q = row + mx0; q <= row + mx1; q++) out[q + to]! += mid[q]! * f;
      }
    }
  }
  return out;
}

/**
 * For each share in sixteenths (0..SHARE_STEPS) and each texel byte: the byte whose lift through `passes` keeps 1 - share of the light the byte adds (liftTable: the lift L becomes
 * 1 + (L - 1)(1 - share)). The share is of the light added, not of the byte: the map is laid `passes` times, so halving a byte keeps less than half its light.
 */
export function shadeLut(passes: number): Uint8Array {
  const lut = new Uint8Array((SHARE_STEPS + 1) * 256);
  for (let q = 0; q <= SHARE_STEPS; q++) {
    for (let b = 0; b < 256; b++) {
      const l = (1 + b / 255) ** passes;
      const kept = 1 + (l - 1) * (1 - q / SHARE_STEPS);
      lut[q * 256 + b] = Math.min(255, Math.max(0, Math.round(255 * (kept ** (1 / passes) - 1))));
    }
  }
  return lut;
}

/** One light's box as the map is composed of it: its texels (`size` square, ABGR) and its centre on the map's texels. */
export interface PoolBoxTexels {
  u32: Uint32Array;
  at: readonly [number, number];
  /** the pieces' shadows already laid into the box (contact step 3): their share per texel, and the texel before it */
  share?: Uint8Array;
  clean?: Uint32Array;
}

/**
 * The map's texels over her shades, composed again: per channel the most of every box there, a box whose light casts a shade there (`k`, its index; the shade on the map's texels)
 * taken down by the shade's share first (`lut`, shadeLut). Laid over the map in place of what the boxes gave it, before the contacts and the bodies. undefined with no shade.
 */
export function shadePatch(boxes: readonly PoolBoxTexels[], size: number, shades: readonly (HerShade & { k: number })[], lut: Uint8Array): { x: number; y: number; w: number; h: number; u32: Uint32Array } | undefined {
  if (!shades.length) return undefined;
  let x = Infinity;
  let y = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of shades) {
    x = Math.min(x, s.x);
    y = Math.min(y, s.y);
    x1 = Math.max(x1, s.x + s.w);
    y1 = Math.max(y1, s.y + s.h);
  }
  const w = x1 - x;
  const h = y1 - y;
  // each light's share over the patch, the most of its shades at a texel: laid once per shade, so a texel reads one byte per light however many shades lie on it (every standing thing casts, step 3)
  const q: (Uint8Array | undefined)[] = [];
  for (const s of shades) {
    if (s.k >= boxes.length) continue;
    const g = (q[s.k] ??= new Uint8Array(w * h));
    for (let j = 0; j < s.h; j++) {
      const row = (s.y - y + j) * w + (s.x - x);
      for (let i = 0; i < s.w; i++) {
        const v = s.s[j * s.w + i]!;
        if (v > g[row + i]!) g[row + i] = v;
      }
    }
  }
  const ks = q.flatMap((g, k) => (g ? [k] : []));
  const u32 = new Uint32Array(w * h);
  const half = size / 2;
  for (let j = 0; j < h; j++) {
    const gy = y + j;
    for (let i = 0; i < w; i++) {
      // a texel no shade lies on stays clear: laid over the map, it leaves the map's own texel (the boxes as they met there)
      let any = false;
      for (const k of ks) if (q[k]![j * w + i]) any = true;
      if (!any) continue;
      const gx = x + i;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < boxes.length; k++) {
        const box = boxes[k]!;
        const bx = gx - (box.at[0] - half);
        const by = gy - (box.at[1] - half);
        if (bx < 0 || by < 0 || bx >= size || by >= size) continue;
        const bi = by * size + bx;
        // over a piece's shadow in the same light the shares do not add: the most of the two, on the texel as it was before the piece's
        const ps = box.share?.[bi] ?? 0;
        const t = ps ? box.clean![bi]! : box.u32[bi]!;
        const o = Math.max(q[k]?.[j * w + i] ?? 0, ps) * 256;
        r = Math.max(r, lut[o + (t & 0xff)]!);
        g = Math.max(g, lut[o + ((t >>> 8) & 0xff)]!);
        b = Math.max(b, lut[o + ((t >>> 16) & 0xff)]!);
      }
      u32[j * w + i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    }
  }
  return { x, y, w, h, u32 };
}

/**
 * The shades in groups whose rectangles touch, each group's indices in `shades`: a patch is composed per group (shadePatch), so the ground between two pieces' shadows far apart is not composed again
 * (step 3: every standing thing in a pool casts, and one patch over them all spanned the pool).
 */
export function shadeGroups(shades: readonly Pick<HerShade, 'x' | 'y' | 'w' | 'h'>[]): number[][] {
  const up = shades.map((_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let a = 0; a < shades.length; a++) {
    const p = shades[a]!;
    for (let b = a + 1; b < shades.length; b++) {
      const o = shades[b]!;
      if (p.x < o.x + o.w && o.x < p.x + p.w && p.y < o.y + o.h && o.y < p.y + p.h) up[root(a)] = root(b);
    }
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < shades.length; i++) {
    const r = root(i);
    const g = groups.get(r);
    if (g) g.push(i);
    else groups.set(r, [i]);
  }
  return [...groups.values()];
}

/**
 * A body standing in her shadow takes it (ruling A of 12.12): a body whose feet (`r.foot`, the land's row) lie within the rows of one of her shades stands on the ground the shadow lies on,
 * so each of its texels under the shade keeps 1 - share of the light that casts it (`li`, its index in the body's lights), and every other light as it was: per texel and light the share
 * kept (`n` lights a texel, as BodyLight.levels), for casterTexel. A body whose feet lie in front of the shadow, nearer the viewer, stands between her and the viewer and keeps its own
 * light. undefined when no shade reaches the body.
 * A figure (`r.sole` set) takes a shade by the ground about its soles alone (soleShare), the same share on its whole body: the shade lies on the ground, so its own edge drew a line across a chest (#1204).
 */
export function bodyKeep(r: Pick<CasterRaster, 'x' | 'y' | 'w' | 'h' | 'foot' | 'mask' | 'sole'>, n: number, shades: readonly { li: number; sh: HerShade }[]): Float32Array | undefined {
  let keep: Float32Array | undefined;
  for (const { li, sh: s } of shades) {
    if (li >= n || !standsIn(r, s)) continue;
    if (r.sole !== undefined) {
      const kept = 1 - soleShare(r, s) / SHARE_STEPS;
      keep ??= new Float32Array(r.w * r.h * n).fill(1);
      for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) keep[k * n + li] = Math.min(keep[k * n + li]!, kept);
      continue;
    }
    const i0 = Math.max(0, s.x - r.x);
    const j0 = Math.max(0, s.y - r.y);
    const i1 = Math.min(r.w, s.x + s.w - r.x);
    const j1 = Math.min(r.h, s.y + s.h - r.y);
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const k = j * r.w + i;
        if (!r.mask[k]) continue;
        const q = s.s[(r.y + j - s.y) * s.w + (r.x + i - s.x)]!;
        if (!q) continue;
        keep ??= new Float32Array(r.w * r.h * n).fill(1);
        keep[k * n + li] = Math.min(keep[k * n + li]!, 1 - q / SHARE_STEPS);
      }
    }
  }
  return keep;
}

/** A key for the share each light keeps per texel (`bodyKeep`): none where no shade touches the body, else a hash of every share (two shares that differ never key alike by chance in practice: two 32-bit hashes over the whole array, and a body is filled again at the next change). */
export function keepKeyOf(keep: Float32Array | undefined): string {
  if (!keep) return '';
  const w = new Uint32Array(keep.buffer, keep.byteOffset, keep.length);
  let a = 2166136261;
  let b = 5381;
  for (let i = 0; i < w.length; i++) {
    a = Math.imul(a ^ w[i]!, 16777619);
    b = Math.imul(b, 33) ^ w[i]!;
  }
  return `;k${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}.${keep.length}`;
}

/**
 * Whether a body's feet stand on the ground a shade lies on: its foot row among the shade's rows, its columns over the shade's. A figure (`sole`: rows from its foot row down to its standing soles) is asked at
 * its soles, and only where the shade holds a share there: the rectangle's soft margin is no shade, and a figure's place lies over the soles it is drawn on (#1204: an oak's shade behind her lay on her chest).
 */
export function standsIn(r: Pick<CasterRaster, 'x' | 'w' | 'foot' | 'sole'>, s: HerShade): boolean {
  const row = r.foot + (r.sole ?? 0);
  const soft = r.sole === undefined ? 0 : SOLE_ROWS >> 1;
  if (row < s.y - soft || row >= s.y + s.h + soft || r.x >= s.x + s.w || r.x + r.w <= s.x) return false;
  return r.sole === undefined || soleShare(r, s) > 0;
}

/** The ground rows about its soles a figure's share of a shade is the mean of: a walk crosses them in some 150 ms, so its body darkens over nine or ten pictures and does not flash at a shade's hard edge */
const SOLE_ROWS = 24;

/** The share of its light a shade takes at a figure's soles, in whole sixteenths: the mean over SOLE_ROWS ground rows about them, in the middle half of the figure's columns, where the feet are. */
function soleShare(r: Pick<CasterRaster, 'x' | 'w' | 'foot' | 'sole'>, s: HerShade): number {
  const from = r.x + (r.w >> 2);
  const to = Math.max(from + 1, r.x + r.w - (r.w >> 2));
  const x0 = Math.max(from, s.x) - s.x;
  const x1 = Math.min(to, s.x + s.w) - s.x;
  const top = r.foot + (r.sole ?? 0) - (SOLE_ROWS >> 1) - s.y;
  let sum = 0;
  for (let j = Math.max(0, top); j < Math.min(s.h, top + SOLE_ROWS); j++) for (let x = x0; x < x1; x++) sum += s.s[j * s.w + x]!;
  return Math.round(sum / ((to - from) * SOLE_ROWS));
}
