/**
 * The kit objects that stand on a painted land, harmonised with the painting at bundle time (lane valley-scale-59, step F7 of #1028, public #1013). Two passes over a
 * placed prop's reduced sheet (`harmoniseSheet`), run by `buildCast` after the area reduction of `cast-scale.ts`; the kit's own sheets under `content/kit/` are never
 * touched, so the pixel game and `pnpm check` see what they saw.
 *
 *  A. Outline from fill. The kit draws every edge in one near-black navy (the owner's ink rule, 23.10); the painting outlines each object in a dark shade of that
 *     object's own colour. An edge pixel the reduction left as ink takes the darkest colour of the sheet's own palette that is darker than the fill beside it and nearest
 *     to half of it (a darker green beside a leaf, a darker brown beside wood). A pixel whose fill is already as dark as any colour of the sheet keeps its ink, and the
 *     ink inside a drawing (an eye, a line of shade) is never touched. The colours stay the sheet's own.
 *  B. Land ramps. The kit's greens, browns and greys are brighter and cleaner than the painting's. A colour of the sheet that belongs to a hue family the land has (green,
 *     warm wood and earth, stone) takes the colour of the land's ramp for that family at its own lightness (`land-ramps.json`, measured once from the plate's own object
 *     pieces by `tools/kit-harmonise/land-ramps.py`; the bundle never reads the plate). Reds, fire, lantern glow, water and the ink are outside the three families and stay.
 *
 * Pure and deterministic: the same sheet gives the same bytes. Tested alone (tools/test/harmonise.test.ts).
 */
import { readFileSync } from 'node:fs';
import type { Rgba } from './cast-scale';

export type Rgb = readonly [number, number, number];

export interface LandRamps {
  /** per hue family, the steps of the land's ramp from dark to light (6 colours) */
  families: Record<string, { steps: Rgb[] }>;
}

/** the land's ramps, measured from the painted valley's own object pieces and kept as data */
export const LAND_RAMPS: LandRamps = JSON.parse(readFileSync(new URL('./land-ramps.json', import.meta.url), 'utf8')) as LandRamps;

/** a pixel this dark (luma 0-255) is ink: the same limit as the reduction's `INK.luma` and the scale audit's */
const INK_LUMA = 75;

const luma = (c: Rgb): number => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/** the hue family of a colour, or undefined for one the land does not have (red, fire, glow, water, ink) */
export function familyOf(c: Rgb): 'green' | 'wood' | 'stone' | undefined {
  const r = c[0] / 255;
  const g = c[1] / 255;
  const b = c[2] / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx > 0 ? (mx - mn) / mx : 0;
  if (sat <= 0.18) return 'stone';
  const d = mx - mn;
  const hue = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  const h = (hue + 360) % 360;
  if (h >= 65 && h < 170) return 'green';
  if (h >= 15 && h < 55 && sat <= 0.5) return 'wood';
  return undefined;
}

/** a colour of the land's ramp for a family at a lightness: the ramp's steps are dark to light, the colour is read between the two steps the lightness falls between */
export function landColour(ramps: LandRamps, family: string, l: number): Rgb | undefined {
  const steps = ramps.families[family]?.steps;
  if (!steps?.length) return undefined;
  const ls = steps.map(luma);
  if (l <= ls[0]!) return steps[0]!;
  const last = steps.length - 1;
  if (l >= ls[last]!) return steps[last]!;
  let i = 0;
  while (ls[i + 1]! < l) i++;
  const t = (l - ls[i]!) / (ls[i + 1]! - ls[i]!);
  const a = steps[i]!;
  const b = steps[i + 1]!;
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}

/** the palette colour that serves as an edge beside `fill`: darker than it by at least 6 luma and nearest to half of it, or undefined when the sheet has none */
export function shadeOf(pal: readonly Rgb[], fill: Rgb): Rgb | undefined {
  const fl = luma(fill);
  const target: Rgb = [fill[0] * 0.5, fill[1] * 0.5, fill[2] * 0.5];
  let best: Rgb | undefined;
  let bestD = Infinity;
  const ff = familyOf(fill);
  for (const c of pal) {
    if (luma(c) > fl - 6) continue;
    if (ff && familyOf(c) !== ff) continue;
    const d = 0.299 * (c[0] - target[0]) ** 2 + 0.587 * (c[1] - target[1]) ** 2 + 0.114 * (c[2] - target[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function paletteColours(img: Rgba): Rgb[] {
  const seen = new Set<number>();
  for (let i = 0; i < img.width * img.height; i++) {
    if ((img.data[i * 4 + 3] ?? 0) === 0) continue;
    seen.add((img.data[i * 4]! << 16) | (img.data[i * 4 + 1]! << 8) | img.data[i * 4 + 2]!);
  }
  return [...seen].sort((a, b) => a - b).map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as Rgb);
}

/** Pass A over one frame cell: the edge pixels that are ink take the shade of the fill beside them. Returns how many it changed. */
export function outlineFromFill(img: Rgba, cx: number, cy: number, w: number, h: number, pal: readonly Rgb[]): number {
  const at = (x: number, y: number): number => ((cy + y) * img.width + cx + x) * 4;
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && (img.data[at(x, y) + 3] ?? 0) > 0;
  const colour = (x: number, y: number): Rgb => [img.data[at(x, y)]!, img.data[at(x, y) + 1]!, img.data[at(x, y) + 2]!];
  const next = new Map<number, Rgb>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y) || luma(colour(x, y)) >= INK_LUMA) continue;
      if (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) continue; // inside the drawing: an eye, a line of shade
      let n = 0;
      const sum = [0, 0, 0];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || !solid(x + dx, y + dy)) continue;
          const c = colour(x + dx, y + dy);
          if (luma(c) < INK_LUMA) continue;
          n++;
          sum[0] = sum[0]! + c[0];
          sum[1] = sum[1]! + c[1];
          sum[2] = sum[2]! + c[2];
        }
      }
      if (n === 0) continue;
      const shade = shadeOf(pal, [sum[0]! / n, sum[1]! / n, sum[2]! / n]);
      if (shade) next.set(y * w + x, shade);
    }
  }
  for (const [k, c] of next) {
    const p = at(k % w, Math.floor(k / w));
    img.data[p] = c[0];
    img.data[p + 1] = c[1];
    img.data[p + 2] = c[2];
  }
  return next.size;
}

/** How far pass B pulls a colour toward the land's ramp (0 = none, 1 = a full remap). A manager trial setting (F7, 30.11): the final strength is the owner's. `CAST_PULL` overrides it for the full-versus-half numbers. */
export const LAND_PULL = process.env.CAST_PULL !== undefined ? Number(process.env.CAST_PULL) : 0.5;

/** Pass B over a whole sheet: every colour of a land hue family moves LAND_PULL of the way to the land ramp's colour at its lightness (one mapping per distinct colour, so equal colours stay equal). The lightest colour of each family in the sheet stays as drawn, so a canopy keeps its highlight; a colour lighter than the ramp's top step and a dark neutral (ink) stay too. */
export function landRemap(img: Rgba, ramps: LandRamps, pull: number = LAND_PULL): number {
  const map = new Map<number, number>();
  const lightest = new Map<string, Rgb>();
  const fams = new Map<string, string>();
  const cols = paletteColours(img);
  for (const c of cols) {
    const fam = familyOf(c);
    if (!fam) continue;
    fams.set(c.join(','), fam);
    const best = lightest.get(fam);
    if (!best || luma(c) > luma(best)) lightest.set(fam, c);
  }
  for (const c of cols) {
    const fam = fams.get(c.join(','));
    if (!fam) continue;
    const top = lightest.get(fam)!;
    if (pull < 1 && c[0] === top[0] && c[1] === top[1] && c[2] === top[2]) continue;
    if (fam === 'stone' && luma(c) < INK_LUMA) continue;
    const steps = ramps.families[fam]?.steps;
    if (steps?.length && luma(c) > luma(steps[steps.length - 1]!)) continue;
    const full = landColour(ramps, fam, luma(c));
    if (!full) continue;
    const to = [0, 1, 2].map((k) => Math.round(c[k]! + (full[k]! - c[k]!) * pull));
    map.set((c[0] << 16) | (c[1] << 8) | c[2], (to[0]! << 16) | (to[1]! << 8) | to[2]!);
  }
  let changed = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    if ((img.data[i * 4 + 3] ?? 0) === 0) continue;
    const to = map.get((img.data[i * 4]! << 16) | (img.data[i * 4 + 1]! << 8) | img.data[i * 4 + 2]!);
    if (to === undefined) continue;
    img.data[i * 4] = (to >> 16) & 255;
    img.data[i * 4 + 1] = (to >> 8) & 255;
    img.data[i * 4 + 2] = to & 255;
    changed++;
  }
  return changed;
}

/** Both passes over a sheet of `frames` cells of `w` x `h` in `cols` columns, in place: the outline from the fill first (it reads the sheet's own palette), then the land ramps. */
export function harmoniseSheet(img: Rgba, w: number, h: number, cols: number, frames: number, ramps: LandRamps = LAND_RAMPS): { outline: number; remapped: number } {
  const pal = paletteColours(img);
  let outline = 0;
  for (let f = 0; f < frames; f++) outline += outlineFromFill(img, (f % cols) * w, Math.floor(f / cols) * h, w, h, pal);
  return { outline, remapped: landRemap(img, ramps) };
}
