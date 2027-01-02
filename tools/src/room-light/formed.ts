/**
 * The sheet a lit house is drawn from (`<id>.formed.png`): the painted one, and under it every thing again as its flames find it by its form (form.ts), at the painting's own size. One factor goes to all
 * three colours of a pixel, so a thing keeps its own colour (its lit side takes a little of the flame's). They are apart from the light and the dark on purpose: those lie over people, and a jug's round side would show on whoever stands before it.
 */
import { PNG } from 'pngjs';
import type { Colour, Formed } from './bake';
import type { Rings } from './form';

const GAP = 1;
/** Clear px between two things that are worth two pictures. */
const APART = 10;
/** A ring is lit no more than this beside the flat light: the brightest place of a round thing is on its body. */
const RING_MOST = 1.3;

type Box = readonly [x: number, y: number, w: number, h: number];
/** The boxes of what is in a box, cut again and again where a clear strip runs all the way through it. */
function boxes(has: (x: number, y: number) => boolean, [x, y, w, h]: Box): Box[] {
  const runs = (n: number, any: (i: number) => boolean): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) if (any(i)) { const last = out.at(-1); if (last && i - last[1] <= APART) last[1] = i; else out.push([i, i]); }
    return out;
  };
  const across = runs(w, (i) => { for (let v = 0; v < h; v++) if (has(x + i, y + v)) return true; return false; });
  const down = runs(h, (i) => { for (let u = 0; u < w; u++) if (has(x + u, y + i)) return true; return false; });
  if (!across.length) return [];
  const [x0, x1, y0, y1] = [across[0]![0], across.at(-1)![1], down[0]![0], down.at(-1)![1]];
  if (across.length === 1 && down.length === 1) return [[x + x0, y + y0, x1 - x0 + 1, y1 - y0 + 1]];
  return across.length > 1 ? across.flatMap(([a, b]) => boxes(has, [x + a, y, b - a + 1, h])) : down.flatMap(([a, b]) => boxes(has, [x, y + a, w, b - a + 1]));
}

export function sheetWith(sheet: PNG, formed: Formed, names: readonly string[], [W, H]: readonly [number, number], painted: Colour, rings?: Rings): { png: PNG; frames: Record<string, readonly [number, number, number, number, number, number]> } {
  const { takes, found, front } = formed;
  const [of, over] = [formed.of.slice(), formed.over.slice()];
  // the ring goes with the thing it stands round, a pixel outside its shape too
  const at = (i: number): number => (rings && rings.ring[i]! > 0 && rings.of[i]! >= 0 ? rings.of[i]! : i);
  for (let i = 0; i < W * H; i++) { of[i] = formed.of[at(i)]!; over[i] = formed.over[at(i)]!; }
  /** What a pixel is by the flames' light: its own colour as far as the light finds it; the ring of the lit side is the thing's own colour in its shade, and that of the far side stays nearly as dark as it was drawn. */
  const night = (i: number): number[] => {
    const c = painted(i % W, Math.floor(i / W));
    const ring = rings?.ring[i] ?? 0;
    const k = takes[at(i)]! - ring * Math.max(0, takes[at(i)]! - RING_MOST);
    // the side turned to a flame has a little more of its yellow; the far side keeps its own colour
    const tone = [1, 1 - 0.05 * Math.min(1, Math.max(0, k - 1)), 1 - 0.2 * Math.min(1, Math.max(0, k - 1))];
    if (!ring) return c.map((v, n) => v * k * tone[n]!);
    const f = found[at(i)]!;
    const [mix, deep] = [Math.min(0.95, Math.max(0.35, 0.45 + 0.6 * (f - 0.45))), Math.min(0.85, Math.max(0.34, 0.36 + 0.32 * f))];
    return c.map((v, n) => k * tone[n]! * (v * (1 - ring) + ring * (rings!.painted[i * 3 + n]! * (1 - mix) + rings!.body[i * 3 + n]! * deep * mix)));
  };
  const parts: { name: string; box: Box; has: (i: number) => boolean }[] = [];
  names.forEach((name, n) => [-1, ...front.keys()].forEach((s) => {
    const has = (i: number): boolean => of[i] === n && over[i] === s;
    boxes((x, y) => has(y * W + x), [0, 0, W, H]).forEach((box, k) => parts.push({ name: `form:${name}${s < 0 ? '' : `@${front[s]!.id}`}/${k}`, box, has }));
  }));
  const spots = new Map<string, [number, number]>();
  let [x, y, row] = [GAP, sheet.height + GAP, 0];
  for (const { name, box: [, , w, h] } of [...parts].sort((a, b) => b.box[3] - a.box[3])) {
    if (x + w + GAP > sheet.width) [x, y, row] = [GAP, y + row + GAP, 0];
    spots.set(name, [x, y]);
    x += w + GAP;
    row = Math.max(row, h);
  }
  const png = new PNG({ width: sheet.width, height: y + row + GAP });
  png.data.fill(0);
  png.data.set(sheet.data);
  const frames: Record<string, readonly [number, number, number, number, number, number]> = {};
  for (const { name, box: [bx, by, w, h], has } of parts) {
    const [fx, fy] = spots.get(name)!;
    frames[name] = [fx, fy, w, h, bx, by];
    for (let i = 0; i < w * h; i++) {
      const [px, py] = [bx + (i % w), by + Math.floor(i / w)];
      if (!has(py * W + px)) continue;
      const to = ((fy + Math.floor(i / w)) * png.width + fx + (i % w)) * 4;
      const c = night(py * W + px);
      // no channel may stop at white before the others: the colour would turn
      const most = Math.min(1, 255 / Math.max(...c, 1));
      for (let v = 0; v < 3; v++) png.data[to + v] = Math.round(c[v]! * most);
      png.data[to + 3] = 255;
    }
  }
  return { png, frames };
}
