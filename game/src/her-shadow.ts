/**
 * Her shadows by night on a painted land (13.11, round four, figure presence #16, order 4: "she casts a moving shadow from each light near her").
 *
 * By day she has the one sun's shadow, the land's own (cast.ts). By night every light whose pool reaches her casts one, away from the light, longer the farther she stands from it, and nearer than two of them
 * are dropped. Of the lights she holds, the torch casts her shadow and the lantern casts none: it hangs on her centre line and its shadow would lie behind her body. Every other standing thing casts from either (track #1204).
 *
 * A shadow is a share of the strongest one (`alpha`, 0 to 1): it fades from half the light's radius to the pool's edge, and is fainter where a second light also reaches her (the other light lights what
 * this one shades). The shares are realised as an ordered dither on the art pixel, never a gradient, and two shadows are composed by union: where they overlap the ground is no darker than under one
 * of them, so the pass takes a light's strength away and never doubles it. All numbers are whole steps (a sixteenth of a turn, a tenth of a height, a quarter of a share), so a walk reuses few shadows.
 */
import { FALLOFF, type Shadow, type ShadowSpan, type Sun, shadowBox } from './cast';
import { SQUASH } from './ring';
import { CASTER_LIGHT, HELD_TORCH, type Hand, type PaintedLightKind, lampOf, paintedPoolTexel } from './light';

/** A light as the pool reports it, in world px: where it stands, how far it reaches now, how strongly it burns, and whether she holds it. */
export interface HerLight {
  x: number;
  y: number;
  radius: number;
  strength: number;
  held?: boolean;
  /** a light she holds: its flame's height and her sole as it was laid (light.ts heldLight) */
  hand?: Hand;
  /** which kind of light it is (PAINTED_LIGHTS): its colour is what its shadow takes away */
  kind?: PaintedLightKind;
  /** how high the light stands over its pool's centre, world px (a lamp's head on its post); a flame's height (`NIGHT_LIGHT_HIGH`) when left out. Read only for a caster whose height is given (a standing thing's) */
  high?: number;
}

/** A flame's height over the ground, world px, when a light gives none: the one the bodies read (light.ts CASTER_LIGHT.groundHigh, in the pool's art px, 4 a world px as `radius` below) */
export const NIGHT_LIGHT_HIGH = CASTER_LIGHT.groundHigh / 4;

/**
 * A standing thing's shadow length per height of it (cast.ts Sun.length) from a light `high` world px up, its feet `d` world px out on the ground of a pool `r` world px wide (track #1204, contact step 3; the
 * manager's ruling of 13.12 on #1277's "open for step 3"): a point light throws the top of a thing `height` tall to `d / (high - height)` heights out, and a thing as tall as its light or taller casts
 * to the pool's edge, where its light ends and a shadow has nothing left to take away. Never past the edge. In tenths, so a still piece keeps one shadow.
 */
export function heightLength(d: number, r: number, high: number, height: number): number {
  if (height <= 0) return 0;
  const edge = Math.max(0, (r - d) / height);
  const thrown = high > height ? d / (high - height) : Infinity;
  return Math.round(10 * Math.min(edge, thrown)) / 10;
}

/** One shadow of hers: the shear per art px of her height away from a light, and its share of the strongest shadow. */
export interface HerSun extends Sun {
  up: true;
  /** the light this lamp adds to the flat ground where she stands, per channel: its shadow takes it away (painted.ts turns it into a tint over the ground's flat light) */
  add: readonly [number, number, number];
  /** the index of the light that casts it in the list herSuns was given: the pool lays the shadow in that light's own box (painted-pool.ts, ruling A of 12.12) */
  light: number;
}

/** The steps her night shadow's share is laid in: a sixteenth of its strength each, too fine to read as rings (the lit pool steps 5 to 9% of its light, DECISIONS 2026-12-12). */
export const SHARE_STEPS = 16;

export const HER_SHADOW = {
  /** at most this many lights cast: the nearest by how far their pool reaches her */
  lights: 2,
  /** the share of a pool's radius, from the light, inside which a shadow is whole; it fades to nothing at the edge */
  whole: 0.5,
  /** how much of a light's share a second light's reach takes away (1 = the other's reach, fully) */
  other: 0.5,
  /** a light closer than this (world px) is her own post: nothing casts from it */
  post: 4,
  /** shares come in this many steps */
  steps: 4,
  /** the shadow's length in heights: from at the light to the pool's edge */
  length: [0.3, 1.1],
  /** art px her footprint is deep, laid across every row of the shadow (cast.ts `Sun.thick`), so a light level with her casts a band this thick, not a ruled line. About as deep as her torso is wide (a round column, 10 to 12 art px): the shadow's
   * area then stays over 60% of its largest as the light goes round her (bar H1; at 6 it fell to 49%, at 8 to 59%) */
  depth: 10,
  /** the share left at the tip of a shadow, as a fraction of its share at her feet: the share falls in a straight line along the shadow's length, so the band is a shadow and not a checker box (manager ruling 08.12, amending 13.11 #16 bar H1) */
  tip: 0.2,
  /** art px at the very end over which the share also runs down to nothing, so the end is not squared */
  taper: 4,
} as const;

/**
 * The shadows she casts standing at (x, y) in world px among `lights`, nearest reach first; none when the night is not down. Every other standing thing takes the same: given its `height` (world px,
 * feet to top), a shadow's length comes from the light's height (heightLength), and the lights she holds cast it too; without it, her table (`HER_SHADOW.length`), and her torch's length (HELD_TORCH.shadow).
 */
export function herSuns(x: number, y: number, lights: readonly HerLight[], night: number, height?: number): HerSun[] {
  if (night <= 0) return [];
  const reach: { d: number; r: number; dx: number; dy: number; f: number; add: [number, number, number]; k: number }[] = [];
  for (const [k, l] of lights.entries()) {
    // of what she holds, only the torch casts her own shadow (the owner, 14.12)
    const own = height === undefined && l.held === true;
    if (l.radius <= 0 || (own && l.kind !== 'torch')) continue;
    // hers from the torch is turned from her sole as the light was laid, so it turns with the hand and never with the sprite's anchor
    const [fx, fy] = own && l.hand ? l.hand.sole : [x, y];
    const dx = fx - l.x;
    const dy = fy - l.y;
    // the pool's reach on the ground, at the camera's slant (light.ts poolGroundDistance): she casts from a light whose pool holds her
    const d = Math.hypot(dx, dy / SQUASH);
    const r = l.radius / 4;   // the pool's radius is in art px, the world's in px
    // the torch stands a hand's width from her, inside the post's own bound
    if ((d < HER_SHADOW.post && !own) || d >= r) continue;
    // the pool's own step where she stands (art px about the pool's centre): the share of the core's light the ground holds there
    const c = Math.round(l.radius);
    const level = paintedPoolTexel(Math.round(c + (dx * 4) - 0.5), Math.round(c + (dy * 4) - 0.5), c, l.radius);
    const lamp = lampOf(l.kind ?? 'lantern', l.held);
    const add: [number, number, number] = [lamp[0]! * l.strength * level, lamp[1]! * l.strength * level, lamp[2]! * l.strength * level];
    reach.push({ d, r, dx, dy, f: Math.min(1, (1 - d / r) / (1 - HER_SHADOW.whole)) * Math.min(1, l.strength), add, k });
  }
  reach.sort((a, b) => b.f - a.f);
  const use = reach.slice(0, HER_SHADOW.lights);
  const out: HerSun[] = [];
  for (const [i, l] of use.entries()) {
    const other = use.length > 1 ? use[1 - i]!.f : 0;
    const share = l.f * (1 - HER_SHADOW.other * other);
    const alpha = Math.round(share * HER_SHADOW.steps) / HER_SHADOW.steps;
    if (alpha <= 0) continue;
    const [lo, hi] = HER_SHADOW.length;
    const from = lights[l.k]!;
    const up = from.hand ? from.hand.high / 4 : (from.high ?? NIGHT_LIGHT_HIGH);
    const length = height !== undefined ? heightLength(l.d, l.r, up, height) : from.held ? HELD_TORCH.shadow : Math.round(10 * (lo + (hi - lo) * (l.d / l.r))) / 10;
    if (length <= 0) continue;
    // a sixteenth of a turn, like a light's own sun (poolSun)
    const turn = Math.round((Math.atan2(l.dy, l.dx) / (2 * Math.PI)) * 16) * ((2 * Math.PI) / 16);
    // soft, as a night pool's sun is (cast.ts Sun.soft, #1277): the ground at her feet is the pool's own contact, so the shadow lays no slab of its own there and its rows lie a band
    // softer; a light level with her no longer lays her silhouette as a sharp checker block in the contact band (closes DECISIONS 2026-12-08's retry when, track #1204)
    out.push({ up: true, sx: Math.round(Math.cos(turn) * length * 1000) / 1000, sy: Math.round(Math.sin(turn) * length * 1000) / 1000, length, alpha, thick: HER_SHADOW.depth, soft: true, add: l.add, light: l.k });
  }
  return out;
}

/**
 * The share a pixel of a shadow keeps at `t` (0 at her feet, 1 at the tip) with `left` art px of the length still to go: the straight line from the whole share to `HER_SHADOW.tip` of it, and over the last
 * `HER_SHADOW.taper` art px down to nothing.
 */
export function fadeAlong(t: number, left: number): number {
  const line = 1 - (1 - HER_SHADOW.tip) * Math.min(1, Math.max(0, t));
  return line * Math.min(1, Math.max(0, (left + 0.5) / HER_SHADOW.taper));
}

/** Shadows laid as one on a grid of their own (`shadeGrid`): its corner, its size, the share each pixel is laid at (0: not in the shadow) and the lowest height that throws it. */
export interface ShadeGrid {
  x0: number;
  y0: number;
  w: number;
  h: number;
  on: Float32Array;
  zAt: Float32Array;
}

/**
 * The shares and heights `composeShadows` lays, per pixel. A pixel keeps the strongest share that reaches it, and of equal ones the lowest height, so the order the rows are taken in does not
 * matter: the lowest rows, the strongest, go first, and a row is passed over wherever what is laid already is as strong as the row can be. A footprint lays each row several times (cast.ts
 * `Sun.thick`), so most of them are.
 */
export function shadeGrid(shadows: readonly Shadow[], alphas: readonly number[], suns?: readonly Pick<Sun, 'sx' | 'sy' | 'soft'>[]): ShadeGrid {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of shadows) {
    const b = shadowBox(s);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  const w = x1 - x0;
  const h = y1 - y0;
  // the share each pixel is laid at, in steps of 1 / SHARE_STEPS (0: not in the shadow)
  const on = new Float32Array(w * h);
  // the lowest height that throws each pixel (FALLOFF): a run breaks where its height changes, so each keeps its band
  const zAt = new Float32Array(w * h).fill(Number.POSITIVE_INFINITY);
  // laid at its share, in steps, solid: no dot grid (the manager, 12.12; the lit pool's own rule, DECISIONS 2026-12-12); where two shadows meet the stronger holds
  const stepOf = (share: number) => Math.round(Math.min(1, share) * SHARE_STEPS) / SHARE_STEPS;
  shadows.forEach((s, i) => {
    const a = alphas[i] ?? 1;
    const sun = suns?.[i];
    const norm = sun ? Math.hypot(sun.sx, sun.sy) : 0;
    const ux = norm > 0 ? sun!.sx / norm : 0;
    const uy = norm > 0 ? sun!.sy / norm : 0;
    // the shadow's length along the sun's shear, from its first pixel to its last
    let lo = Infinity;
    let hi = -Infinity;
    if (norm > 0) {
      for (const span of s.spans) {
        const u0 = span.x * ux + span.y * uy;
        const u1 = (span.x + span.w - 1) * ux + span.y * uy;
        lo = Math.min(lo, u0, u1);
        hi = Math.max(hi, u0, u1);
      }
    }
    const run = hi - lo;
    // the height that throws a pixel is how far along the shadow it lies (the shear is per art px of height): the feet are the whole share, the head's end HER_SHADOW.tip of it.
    // A soft sun's rows carry their height a band up (cast.ts shadowOf); the fade reads the height over the ground, so it runs the same with the contact band left to the pool
    const zLow = sun?.soft ? FALLOFF.bands[1].to : 0;
    let zMost = 0;
    if (s.z) for (const z of s.z) if (Number.isFinite(z) && z > zMost) zMost = z;
    const zTop = zMost - zLow;
    const fades = norm > 0 && run >= 1 && zTop > 0;
    for (let j = s.spans.length - 1; j >= 0; j--) {
      const span = s.spans[j]!;
      const z = s.z?.[j] ?? 0;
      const t = fades ? (z - zLow) / zTop : 0;
      // the most this row lays anywhere: its share before the taper at the shadow's end
      const most = stepOf(fades ? a * fadeAlong(t, HER_SHADOW.taper) : a);
      if (most <= 0) continue;
      const from = (span.y - y0) * w - x0;
      const uRow = span.y * uy;
      for (let x = span.x; x < span.x + span.w; x++) {
        const at = from + x;
        const had = on[at]!;
        if (had > most || (had === most && zAt[at]! <= z)) continue;
        let step = most;
        if (fades) {
          const left = hi - (x * ux + uRow);
          if (left + 0.5 < HER_SHADOW.taper) step = stepOf(a * fadeAlong(t, left));
        }
        // the pixel's band is the stronger shadow's, so its softness is the one its share comes from
        if (step > 0 && (step > had || (step === had && z < zAt[at]!))) {
          on[at] = step;
          zAt[at] = z;
        }
      }
    }
  });
  return { x0, y0, w, h, on, zAt };
}

/**
 * The shadows laid as one: a pixel is in it when it lies in a shadow, laid solid at its share in steps of 1 / SHARE_STEPS (`Shadow.a`; the stronger where two meet), never as a dot grid. `shadows` and
 * `alphas` go in the same order; the result has the first shadow's feet and contact line and is a `Shadow` like any other. When the suns that cast them are given (`suns`, in the same order), each shadow's
 * share falls along its length (`fadeAlong`): how far along it lies is the height that throws the pixel over the tallest (so her feet keep the whole share), and the end is tapered along the sun's shear.
 */
export function composeShadows(shadows: readonly Shadow[], alphas: readonly number[], suns?: readonly Pick<Sun, 'sx' | 'sy' | 'soft'>[]): Shadow {
  const first = shadows[0];
  if (!first) return { spans: [], minX: 0, maxX: -1, height: 0, contact: [], base: 0, z: [] };
  const { x0, y0, w, h, on, zAt } = shadeGrid(shadows, alphas, suns);
  const spans: ShadowSpan[] = [];
  const zs: number[] = [];
  const as: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let height = 0;
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!on[y * w + x]) {
        x++;
        continue;
      }
      const a = x;
      const z = zAt[y * w + x]!;
      const share = on[y * w + x]!;
      while (x < w && on[y * w + x] === share && zAt[y * w + x] === z) x++;
      spans.push({ x: a + x0, y: y + y0, w: x - a });
      zs.push(z);
      as.push(share);
      minX = Math.min(minX, a + x0);
      maxX = Math.max(maxX, x - 1 + x0);
      height = Math.max(height, y + y0 + 1);
    }
  }
  return { spans, minX: spans.length ? minX : 0, maxX, height, contact: first.contact, base: first.base, z: zs, a: as };
}
