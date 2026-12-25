/**
 * `pnpm kit:hours`: writes the sheet of a flower that opens and closes with the hour (a node's `sprite_hours`), from the flower's own drawing.
 * Frame 0 is the closed bud with the petals' tips showing, the last frame the drawing itself, and the frames between fold the petals in toward the middle.
 * Every pixel comes from the drawing: its own colours, on its own grid, nearest-neighbour, no smoothing. The bud is the drawing's green foot turned upward.
 * The tool also writes the sheet's frame count into its entry of kit.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';

/** What the tool has to know of one drawing to take it apart: there is no telling a petal from a leaf by the pixels alone. */
export interface Flower {
  /** the point the petals turn round, in the drawing's pixels */
  heart: readonly [number, number];
  /** the dark ring's colour */
  ink: string;
  /** the colours of the petals; everything else but the ring is the stalk over the heart, which goes back into the closed flower, or the green foot under it, which stays */
  petals: readonly string[];
  /** the bud's lowest row in the closed flower */
  budBottom: number;
}

export const FLOWERS: Record<string, Flower> = {
  herb_plant: {
    heart: [15.5, 21.5],
    ink: '1b1a2e',
    petals: ['8f94a8', '5d6177', '5b3373', '3a3554', '9a5bb0', 'c6cad6', 'f3c7a0'],
    budBottom: 26,
  },
};

/**
 * How far each of the later frames is folded (1 = the petals straight up): spreading, wide, the lower ones half down. Before them come the bud with the
 * petals' tips showing (an all-green bud reads as a leaf, so there is none) and the petals up and narrow. No step may jump (the owner's standing word on smooth motion).
 */
const FOLDS = [0.7, 0.36, 0.18] as const;

export const FRAMES = FOLDS.length + 3;

type Px = string | undefined;
type Grid = Px[][];

const hex = (n: number): string => n.toString(16).padStart(2, '0');

function read(data: Uint8Array, w: number, h: number): Grid {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
    const i = (y * w + x) * 4;
    return data[i + 3]! > 127 ? `${hex(data[i]!)}${hex(data[i + 1]!)}${hex(data[i + 2]!)}` : undefined;
  }));
}

const blank = (w: number, h: number): Grid => Array.from({ length: h }, () => Array<Px>(w).fill(undefined));

/** Lays `part` over `out` with its own dark ring round it, as the drawing rings each petal and leaf. */
function lay(out: Grid, part: Grid, ink: string): void {
  part.forEach((row, y) => row.forEach((c, x) => {
    if (c !== undefined) return;
    if (part[y - 1]?.[x] !== undefined || part[y + 1]?.[x] !== undefined || row[x - 1] !== undefined || row[x + 1] !== undefined) out[y]![x] = ink;
  }));
  part.forEach((row, y) => row.forEach((c, x) => { if (c !== undefined) out[y]![x] = c; }));
}

interface Parts {
  /** the four petals: upper two first, so the lower two lie over them */
  petals: Grid[];
  foot: Grid;
  bud: Grid;
}

function takeApart(src: Grid, f: Flower): Parts {
  const h = src.length;
  const w = src[0]!.length;
  const [cx, cy] = f.heart;
  const petals = [blank(w, h), blank(w, h), blank(w, h), blank(w, h)];
  const foot = blank(w, h);
  const bud = blank(w, h);
  src.forEach((row, y) => row.forEach((c, x) => {
    if (c === undefined || c === f.ink) return;
    if (f.petals.includes(c)) petals[(y < cy ? 0 : 2) + (x < cx ? 0 : 1)]![y]![x] = c;
    else if (y > cy) foot[y]![x] = c;
  }));
  // the foot points down; turned over, it is a closed tip that points up
  const rows = foot.map((r, y) => (r.some((c) => c !== undefined) ? y : -1)).filter((y) => y >= 0);
  const top = rows[0]!;
  const last = rows[rows.length - 1]!;
  for (let y = top; y <= last; y++) foot[y]!.forEach((c, x) => { if (c !== undefined) bud[f.budBottom - (y - top)]![x] = c; });
  return { petals, foot, bud };
}

/** A petal turned up toward the middle and drawn in, `k` of the way: each pixel of the new petal takes the old pixel it comes from. */
function fold(petal: Grid, heart: readonly [number, number], k: number): Grid {
  const [cx, cy] = heart;
  const turn = 1 - 0.8 * k;
  const reach = 1 - 0.3 * k;
  const side = petal.flatMap((r, y) => r.flatMap((c, x) => (c === undefined ? [] : [{ x: x - cx, y: y - cy }])));
  if (side.length === 0) return petal;
  const right = side[0]!.x > 0 ? 1 : -1;
  return petal.map((row, y) => row.map((_, x) => {
    const dx = x - cx;
    const dy = y - cy;
    if (dx * right < 0) return undefined;
    const r = Math.hypot(dx, dy) / reach;
    const a = Math.atan2(Math.abs(dx), -dy) / turn;
    if (a > Math.PI) return undefined;
    return petal[Math.round(cy - r * Math.cos(a))]?.[Math.round(cx + right * r * Math.sin(a))];
  }));
}

/** The frames of one flower, the closed one first, each w x h as RGBA. */
export function hourFrames(data: Uint8Array, w: number, h: number, f: Flower): Uint8Array[] {
  const src = read(data, w, h);
  const { petals, foot, bud } = takeApart(src, f);
  // the bud and the foot under it are one green body with one ring round it
  const body = foot.map((r, y) => r.map((c, x) => c ?? bud[y]![x]));
  // the green foot is the same pixels in every frame: it goes on last, over whatever a petal or a ring laid there
  const keepFoot = (out: Grid): Grid => out.map((r, y) => r.map((c, x) => foot[y]![x] ?? c));
  const budded = (): Grid => {
    const out = blank(w, h);
    lay(out, body, f.ink);
    // the bud splits at its tip: the petals' own colour shows in its top rows
    const count = new Map<string, number>();
    for (const c of petals.flatMap((p) => p.flat())) if (c !== undefined) count.set(c, (count.get(c) ?? 0) + 1);
    const [light, mid] = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    const tip = bud.findIndex((r) => r.some((c) => c !== undefined));
    for (let y = tip; y < tip + 3; y++) bud[y]!.forEach((c, x) => { if (c !== undefined) out[y]![x] = y === tip ? light : mid; });
    return keepFoot(out);
  };
  // the petals up and narrow: the bud's upper half parts into two petals, leaning a little out, in the green lower half
  const narrow = (): Grid => {
    const out = blank(w, h);
    const tip = bud.findIndex((r) => r.some((c) => c !== undefined));
    const [light, dark] = [f.petals[0]!, f.petals[1]!];
    lay(out, body.map((r, y) => (y < tip + 5 ? r.map(() => undefined) : r)), f.ink);
    for (const side of [-1, 1]) {
      const petal = blank(w, h);
      for (let y = tip; y < tip + 6; y++) {
        const lean = y < tip + 2 ? 3 : y < tip + 4 ? 2 : 1;
        bud[y]!.forEach((c, x) => {
          if (c === undefined || (x - f.heart[0]) * side < 0) return;
          // lit along its outer edge, shaded toward the middle, both alike
          petal[y]![x + side * lean] = Math.abs(x - f.heart[0]) < 2 ? dark : light;
        });
      }
      lay(out, petal, f.ink);
    }
    return keepFoot(out);
  };
  const folded = (k: number, cup: boolean): Grid => {
    const out = blank(w, h);
    lay(out, foot, f.ink);
    // the two upper petals, then the two lower over them: one ring a pair, or the small middle fills with ring
    for (const pair of [petals.slice(0, 2), petals.slice(2)]) {
      const [left, right] = pair.map((p) => fold(p, f.heart, k));
      lay(out, left!.map((r, y) => r.map((c, x) => c ?? right![y]![x])), f.ink);
    }
    // the lower half of the bud still cups the petals as they first part
    if (cup) {
      const tip = bud.findIndex((r) => r.some((c) => c !== undefined));
      lay(out, body.map((r, y) => (y < tip + 4 ? r.map(() => undefined) : r)), f.ink);
    }
    return keepFoot(out);
  };
  const grids = [budded(), narrow(), ...FOLDS.map((k, i) => folded(k, i === 0)), src];
  return grids.map((g) => {
    const px = new Uint8Array(w * h * 4);
    g.forEach((row, y) => row.forEach((c, x) => {
      if (c === undefined) return;
      const i = (y * w + x) * 4;
      px.set([0, 2, 4].map((at) => parseInt(c.slice(at, at + 2), 16)), i);
      px[i + 3] = 255;
    }));
    return px;
  });
}

/** The sheet of one flower: its frames in a row, the closed one first. */
export function hourSheet(src: PNG, f: Flower): PNG {
  const { width: w, height: h } = src;
  const sheet = new PNG({ width: w * FRAMES, height: h });
  hourFrames(src.data, w, h, f).forEach((px, i) => {
    for (let y = 0; y < h; y++) sheet.data.set(px.subarray(y * w * 4, (y + 1) * w * 4), (y * sheet.width + i * w) * 4);
  });
  return sheet;
}

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'content', 'kit', 'core');
const PROPS = join(KIT, 'props');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, f] of Object.entries(FLOWERS)) {
    const to = join(PROPS, `${name}_hours.png`);
    writeFileSync(to, PNG.sync.write(hourSheet(PNG.sync.read(readFileSync(join(PROPS, `${name}.png`))), f)));
    console.log(to);
    // only the number in this sheet's own entry: the rest of the file stays as it is written
    const kit = join(KIT, 'kit.json');
    const entry = new RegExp(`("props/${name}_hours": \\{[^{}]*?"frames": )\\d+`);
    const text = readFileSync(kit, 'utf8');
    if (!entry.test(text)) throw new Error(`kit.json has no entry "props/${name}_hours" with "frames"`);
    writeFileSync(kit, text.replace(entry, `$1${FRAMES}`));
  }
}
