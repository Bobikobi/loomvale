/**
 * Where the walls, the yard and the parts of a standing piece meet the ground, pixel by pixel. The land's file (`game/painted/<scene>.stand.json`, written from the object
 * library's index, where each piece was read by eye) names a piece by its id (painted-pieces.ts) and gives, in the piece's own art px (origin at the top left of its box):
 * - `parts`: boxes (inclusive) that stand on their own ground row: eaves, an awning, a fence or a lamp in a yard;
 * - `flat`: polygons of baked ground (a yard, the ground seen through an arch), which never cover anybody;
 * - `base`: the foot of the walls, a polyline with x rising;
 * Anything else stands on the piece's one foot row. A piece that needs only that one row is not listed.
 *
 * The rule of who covers whom stays the one of painted-depth.ts and painted-heights.ts: a pixel is drawn over a body when the ground row it stands over is in front of the
 * body's feet. This file only says which row that is. Pure, so a test can hold it with no scene.
 */

/** A part of a piece that stands on its own ground row. */
export interface StandPart {
  box: [number, number, number, number];
  ground: number;
  /** `false`: what this part draws throws no shade and no contact (a yard fence drawn into a house piece); it is still drawn, lit, and covers bodies by its ground row */
  cast?: false;
}

/** One piece's reading. */
export interface PieceStand {
  base?: [number, number][];
  parts?: StandPart[];
  flat?: [number, number][][];
}

/** The boxes (piece px, inclusive) of the parts that cast nothing. */
export function castlessBoxes(st: PieceStand | undefined): [number, number, number, number][] {
  return (st?.parts ?? []).filter((p) => p.cast === false).map((p) => p.box);
}

/** The lowest ground row a piece's parts and walls stand on; -1 for a piece the file does not name. */
export function lowestRow(st: PieceStand | undefined): number {
  return Math.max(-1, ...(st?.parts ?? []).map((p) => p.ground), ...(st?.base ?? []).map((p) => p[1]));
}

/** The land's file: piece id to its reading. */
export interface Stands {
  format: 1;
  scene: string;
  pieces: Record<string, PieceStand>;
}

const ID = /^[0-9a-f]{12}$/;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const point = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && whole(p[0]) && whole(p[1]);

function part(v: unknown): v is StandPart {
  const p = v as Partial<StandPart> | null;
  if (!p || !whole(p.ground) || !Array.isArray(p.box) || p.box.length !== 4 || !p.box.every(whole)) return false;
  if (p.cast !== undefined && p.cast !== false) return false;
  return p.box[0] <= p.box[2]! && p.box[1]! <= p.box[3]!;
}

function entry(v: unknown): PieceStand | undefined {
  const e = v as Partial<PieceStand> | null;
  if (!e || typeof e !== 'object') return undefined;
  if (e.base !== undefined && !(Array.isArray(e.base) && e.base.length > 0 && e.base.every((p, k, a) => point(p) && (k === 0 || p[0] > a[k - 1]![0])))) return undefined;
  if (e.parts !== undefined && !(Array.isArray(e.parts) && e.parts.every(part))) return undefined;
  if (e.flat !== undefined && !(Array.isArray(e.flat) && e.flat.every((poly) => Array.isArray(poly) && poly.length >= 3 && poly.every(point)))) return undefined;
  if (!e.base && !e.parts && !e.flat) return undefined;
  return { ...(e.base && { base: e.base }), ...(e.parts && { parts: e.parts }), ...(e.flat && { flat: e.flat }) };
}

/**
 * The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's, no map of pieces). An entry that is not a piece id with a
 * sound reading is left out on its own: that piece keeps its one foot row.
 */
export function parseStands(raw: unknown, scene: string): Stands | undefined {
  const r = raw as Partial<Stands> | null;
  if (!r || r.format !== 1 || r.scene !== scene || !r.pieces || typeof r.pieces !== 'object' || Array.isArray(r.pieces)) return undefined;
  const pieces: Record<string, PieceStand> = {};
  for (const [id, v] of Object.entries(r.pieces)) {
    const e = ID.test(id) ? entry(v) : undefined;
    if (e) pieces[id] = e;
  }
  return { format: 1, scene, pieces };
}

/** The base row at column `x`: linear between the points, halves rounded up; undefined outside the base. */
function baseAt(base: [number, number][], x: number): number | undefined {
  if (x < base[0]![0] || x > base[base.length - 1]![0]) return undefined;
  for (let k = 1; k < base.length; k++) {
    const [x0, y0] = base[k - 1]!;
    const [x1, y1] = base[k]!;
    if (x <= x1) return Math.floor(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + 0.5);
  }
  return base[0]![1];
}

/** Even-odd test of the pixel's centre against a polygon. */
function inside(poly: [number, number][], x: number, y: number): boolean {
  const px = x + 0.5;
  const py = y + 0.5;
  let yes = false;
  for (let k = 0; k < poly.length; k++) {
    const [x0, y0] = poly[k]!;
    const [x1, y1] = poly[(k + 1) % poly.length]!;
    if (y0 > py !== y1 > py && px < x0 + ((py - y0) * (x1 - x0)) / (y1 - y0)) yes = !yes;
  }
  return yes;
}

/**
 * The ground row pixel (x, y) of a piece stands over, in the piece's art px; undefined for baked ground, which never covers. The first match wins: a part's box, then a
 * flat polygon, then the base at the column, then the piece's one foot row `foot`. Parts come before the baked ground because they stand on it.
 */
export function groundAt(st: PieceStand | undefined, foot: number, x: number, y: number): number | undefined {
  for (const p of st?.parts ?? []) {
    const [x0, y0, x1, y1] = p.box;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return p.ground;
  }
  for (const poly of st?.flat ?? []) if (inside(poly, x, y)) return undefined;
  return (st?.base && baseAt(st.base, x)) ?? foot;
}

/** One rectangle of a piece (its own art px) whose drawn pixels all stand over one ground row `g`. */
export interface StandRect {
  x: number;
  y: number;
  w: number;
  h: number;
  g: number;
}

/** The ground row of every pixel of a `w` x `h` piece, row by row; -1 for baked ground. */
export function groundMap(st: PieceStand | undefined, foot: number, w: number, h: number): Int16Array {
  const out = new Int16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = groundAt(st, foot, x, y) ?? -1;
  return out;
}

/** A box of a piece's picture (its own px, inclusive) and the lowest and highest ground row its pixels stand over, as rows from the piece's one foot row. */
export interface RowReach {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  g0: number;
  g1: number;
}

/**
 * Named pieces the night still lights whole, from their one foot row; who covers whom keeps their reading.
 * House 403 (tile 32,18): the wall behind its post lantern goes dark on its own row, until a wall behind a light has a sum of its own (decisions/2026-12-23-wall-behind-a-light.md).
 * The six trunk ends with a skirt of ferns (547, 556, 558, 559, 560, 567): lit from its trunk's row, 559 was brighter by a torch than its neighbours (41 of 255 to 24 and 30; from its foot, 23), with an upright line at its picture's edge.
 */
export const LIT_FROM_FOOT: ReadonlySet<string> = new Set(['a7d128923c96', '92e5ee649eab', '85afcada23d2', 'f26639113d5b', '89d80a75b9ce', '7687ee8cdbfe', '272c6193b741']);

/** A cut crown's reading (CUT_CROWNS). */
export interface CutCrown {
  /** the piece whose foot row lights it */
  under: string;
  boxes?: StandPart['box'][];
  fade?: StandPart['box'];
}

/** How much further down each row of a `fade` stands than the row over it: at most SAME_FACE, so the crown and its fade are one body of light. */
const FADE_STEP = 3;

/**
 * Crowns the painting's cut parted from the tree under them, each with the piece it was cut from: the piece ends on a level row in mid leaf and the next one goes on. Lit from its own last row,
 * the upper half took the light of a tree a body's length nearer than the lower half (392 over 424 at the lake, tile 12,18). It is lit from the foot row of the piece under it (cutCrown). `boxes`
 * (piece px, inclusive): where the crown lies in a picture that holds another tree too. Tree 385 holds the left half of the small tree 340 in its top right corner, 104 art px over its own foot: by a
 * torch the half was dark along an upright line down the small crown's middle. `fade`: the leaves under it, where the light goes over from the one foot to the other row by row (FADE_STEP); ending
 * on one row, it drew a level line there.
 * The night's light only: how they sway and whom they cover stays as drawn.
 * Pine 279 is cut so too and is not here: the piece under it goes on 59 px below the trunk as grass, and that row lit the pine far brighter than its neighbours.
 */
export const CUT_CROWNS: Readonly<Record<string, CutCrown>> = {
  a31e8ce5b926: { under: '9d08d6b4f419', boxes: [[0, 0, 68, 61]] },
  ecf026458109: { under: 'e4e2bb74bb36' },
  ebb4d5f89638: { under: 'e4d645d38815' },
  c117f81e669f: { under: '9829937b6fe5' },
  '57f4efa84749': { under: 'b4e84ab37e17' },
  d2087fd41516: { under: 'b4e84ab37e17' },
  '111af98acc4f': { under: 'b4e84ab37e17' },
  ea3be4bff697: { under: '6fb7f0480a9d', boxes: [[118, 0, 154, 29], [123, 30, 154, 39]], fade: [118, 40, 154, 67] },
};

/** The night light's reading of a cut crown `o` (land px): its whole picture, or the `boxes` the crown lies in, on the foot row of the piece `under` it, and its `fade` a step further down each row. */
export function cutCrown(o: { y0: number; w: number; h: number }, under: { fy: number }, { boxes, fade }: Omit<CutCrown, 'under'> = {}): PieceStand {
  const ground = under.fy - o.y0;
  const parts: StandPart[] = (boxes ?? [[0, 0, o.w - 1, o.h - 1]]).map((box) => ({ box, ground }));
  if (fade) for (let y = fade[1]; y <= fade[3]; y++) parts.push({ box: [fade[0], y, fade[2], y], ground: ground + (y - fade[1] + 1) * FADE_STEP });
  return { parts };
}

/**
 * The night light's reading of piece `o` of a painted tree that stands on `trunk` (the land's trees file: leaves the cut made a piece of their own): lit from the tree's foot row, as the crown round it.
 * From its own last row the clump at the lake stood 82 art px nearer the torch than its oak, a bright patch with a hard edge. None for the trunk, and none for a part that ends where the tree
 * does (a root): it stands there itself.
 */
export function treePart(o: { y0: number; w: number; h: number; fy: number }, trunk: { fy: number }): PieceStand | undefined {
  return Math.abs(trunk.fy - o.fy) > SAME_FACE ? cutCrown(o, trunk) : undefined;
}

/**
 * Parts of a tree or a bush that the painting's cut named as stone, wall or dead wood, each with the piece it was cut from: by night a part is the plant, lit as one and from that piece's foot row
 * (`treePart`). null: a plant too, but it stands on a row of its own (620 is a bush beside an oak, 401 the leaves over a ruin).
 * The night's light only. The trees file joins parts too, but a tree it names can be felled, and these trees share a piece with a neighbour. So whoever wants a part lit right, and no more, names it
 * here. Found by going over every piece that is built by its kind, and named by looking: a real stump or stone is never here, nor a picture that holds stone and leaves together.
 */
export const PLANT_PARTS: Readonly<Record<string, string | null>> = {
  // the oak of trunk 231 (tile 15,17): crown 218, leaves 216, the middle of its trunk 229, its roots 233
  '3570431a75db': '5a6c9c90588f',
  f8a3b537ecc4: '5a6c9c90588f',
  a418d0312e7c: '5a6c9c90588f',
  '58de7ab551ac': '5a6c9c90588f',
  e10ce596eb80: '1d9d9fb87013', // 215, the right half of oak 232's crown
  '2886d7a62e64': '2e2893bf5429', // 79, the top of oak 106
  '9b90a41b193f': '9c781f78fb1b', // 23, a root of oak 26
  d40dde5fe23b: '08900a96be67', // 581, the foot of fir 576
  edbce22a526a: '08900a96be67', // 577, its low branch
  '30dfe5be2c76': 'de60230f8403', // 358, the lower half of a bush in piece 354
  af6a9f77d0ff: null, // 620
  aa4924da2c16: null, // 401
};

/** The reading the night's light takes for piece `id`: none for a piece the file does not name, or one of LIT_FROM_FOOT. */
export function litStand(stands: Stands | undefined, id: string | undefined): PieceStand | undefined {
  return id === undefined || LIT_FROM_FOOT.has(id) ? undefined : stands?.pieces[id];
}

/** The ground row under every pixel of a piece as the night's light reads it (pool-casters.ts SheetMaps.rows). */
export interface LightRows {
  /** `w` x `h`: each pixel's ground row less the piece's one foot row (0 where it stands on that row) */
  d: Int16Array;
  /** `w` x `h`: the body of its own each pixel belongs to: 0 baked ground, 1 the walls (and what stands on the one foot row), 2 on a part, or parts that touch on one row (SAME_FACE) */
  body: Uint8Array;
  /** how many bodies, the baked ground's 0 counted */
  bodies: number;
  /** the bounds of `reach`: a light past them is past every part */
  all: RowReach;
  /** which rows stand where, few enough to test each light against */
  reach: RowReach[];
  /** a piece that stands whole on one other row (a crown cut from its tree): that row less the piece's one foot row */
  whole?: number;
}

/** Picture rows made between two yields of lightRowSteps: a slice well under a millisecond on the widest piece. */
const ROW_SLICE = 8;

/**
 * The rows the night's light falls on a named piece by: every pixel lit as far from the light as the ground it stands over is, so a yard drawn in one picture with the wall behind it is
 * not lit as if it all stood on the picture's lowest row. Baked ground lies on the ground, so each of its pixels takes its own row: this is the one place that says so, and
 * no reader meets a -1. `g` is the piece's ground map where one is made already (painted-stand-draw.ts). undefined where every pixel stands on the one foot row. In slices, a yield
 * every ROW_SLICE picture rows (painted.ts stepLightRows).
 */
export function* lightRowSteps(st: PieceStand, foot: number, w: number, h: number, g?: Int16Array): Generator<void, LightRows | undefined, void> {
  const parts = st.parts ?? [];
  // each part a body of its own; parts that touch on one row are one body (a fence cut into its pales), and one that touches the walls on their row is the walls'
  const of: number[] = [];
  let bodies = 2;
  parts.forEach((p, k) => {
    const [x0, y0, x1, y1] = p.box;
    const near = (row: number | undefined): boolean => row !== undefined && Math.abs(row - p.ground) <= SAME_FACE;
    const met = new Set(parts.slice(0, k).flatMap(({ box, ground }, q) => (near(ground) && box[0] <= x1 + 1 && box[2] >= x0 - 1 && box[1] <= y1 + 1 && box[3] >= y0 - 1 ? [of[q]!] : [])));
    // where no foot line runs beside it, the walls there stand on the one foot row: only a pixel of the picture that is neither a part's nor baked ground is a wall's
    const wall = (x: number): boolean => {
      const row = st.base && baseAt(st.base, x);
      if (row !== undefined) return near(row);
      if (x < 0 || x >= w || !near(foot)) return false;
      for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) if (!parts.some(({ box }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) && groundAt(st, foot, x, y) !== undefined) return true;
      return false;
    };
    if (wall(x0 - 1) || wall(x1 + 1)) met.add(1);
    const to = met.size ? Math.min(...met) : bodies++;
    for (let q = 0; q < k; q++) if (met.has(of[q]!)) of[q] = to;
    of.push(to);
  });
  const d = new Int16Array(w * h);
  const body = new Uint8Array(w * h);
  let any = false;
  let one = true;
  for (let y = 0; y < h; y++) {
    if (y && y % ROW_SLICE === 0) yield;
    for (let x = 0, k = y * w; x < w; x++, k++) {
      const row = g ? g[k]! : (groundAt(st, foot, x, y) ?? -1);
      d[k] = (row < 0 ? y : row) - foot;
      body[k] = row < 0 ? 0 : 1;
      if (d[k] !== 0) any = true;
      if (d[k] !== d[0] || row < 0) one = false;
    }
    // the first box that holds a pixel wins (groundAt), so the boxes are laid last to first
    for (let q = parts.length - 1; q >= 0; q--) {
      const [x0, y0, x1, y1] = parts[q]!.box;
      if (y >= y0 && y <= y1 && x0 < w) body.fill(of[q]!, y * w + x0, y * w + Math.min(x1, w - 1) + 1);
    }
  }
  if (!any) return undefined;
  const reach: RowReach[] = parts.map(({ box: [x0, y0, x1, y1], ground }) => ({ x0, y0, x1, y1, g0: ground - foot, g1: ground - foot }));
  for (const poly of st.flat ?? []) {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    reach.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0, y1, g0: y0 - foot, g1: y1 - foot });
  }
  // the walls' foot line and, past its ends, the one foot row
  const base = (st.base ?? []).map((p) => p[1] - foot);
  reach.push({ x0: 0, y0: 0, x1: w - 1, y1: h - 1, g0: Math.min(0, ...base), g1: Math.max(0, ...base) });
  const least = (f: (r: RowReach) => number) => Math.min(...reach.map(f));
  const most = (f: (r: RowReach) => number) => Math.max(...reach.map(f));
  const all: RowReach = { x0: least((r) => r.x0), y0: least((r) => r.y0), x1: most((r) => r.x1), y1: most((r) => r.y1), g0: least((r) => r.g0), g1: most((r) => r.g1) };
  return { d, body, bodies, all, reach, ...(one && { whole: d[0]! }) };
}

/** `lightRowSteps` run to its end. */
export function lightRows(st: PieceStand | undefined, foot: number, w: number, h: number, g?: Int16Array): LightRows | undefined {
  if (!st) return undefined;
  const job = lightRowSteps(st, foot, w, h, g);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/** The rows of a part of a tree that stands at `size` of its full height (it grows again after it was felled): the part hangs that much nearer its tree's foot. */
export function grownRows(rows: LightRows, size: number): LightRows {
  const at = (row: number): number => Math.round(row * size);
  const near = (r: RowReach): RowReach => ({ ...r, g0: at(r.g0), g1: at(r.g1) });
  return { ...rows, d: rows.d.map(at), all: near(rows.all), reach: rows.reach.map(near), ...(rows.whole !== undefined && { whole: at(rows.whole) }) };
}

/**
 * The drawn pixels of a piece that may cover somebody, as few rectangles as a greedy sweep finds, each of one ground row: every drawn pixel with a ground row lies in
 * exactly one, and no rectangle holds a drawn pixel of another row or of baked ground. An undrawn pixel may lie in any (it shows nothing), so neighbours that share a
 * row join across it. `drawn(x, y)` says whether the picture has a pixel there.
 */
export function standRects(g: Int16Array, w: number, h: number, drawn: (x: number, y: number) => boolean): StandRect[] {
  const left = new Uint8Array(w * h);   // 1: a drawn pixel with a ground row, not yet in a rectangle; 2: any other drawn pixel
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (drawn(x, y)) left[y * w + x] = g[y * w + x]! < 0 ? 2 : 1;
  const out: StandRect[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (left[k] !== 1) continue;
      const row = g[k]!;
      const free = (i: number, j: number): boolean => left[j * w + i] === 0 || (left[j * w + i] === 1 && g[j * w + i] === row);
      const across = (j: number, a: number, b: number): boolean => { for (let i = a; i < b; i++) if (!free(i, j)) return false; return true; };
      const column = (i: number, a: number, b: number): boolean => { for (let j = a; j < b; j++) if (!free(i, j)) return false; return true; };
      // two ways to grow from here, across then down and down then across: the one that takes more drawn pixels
      const grow = (acrossFirst: boolean): { x0: number; x1: number; y1: number; n: number } => {
        let [x0, x1, y1] = [x, x + 1, y + 1];
        if (!acrossFirst) while (y1 < h && free(x, y1)) y1++;
        while (x1 < w && column(x1, y, y1)) x1++;
        while (x0 > 0 && column(x0 - 1, y, y1)) x0--;
        if (acrossFirst) while (y1 < h && across(y1, x0, x1)) y1++;
        let n = 0;
        for (let j = y; j < y1; j++) for (let i = x0; i < x1; i++) if (left[j * w + i] === 1) n++;
        return { x0, x1, y1, n };
      };
      const a = grow(true);
      const b = grow(false);
      const best = b.n > a.n ? b : a;
      // trimmed to the drawn pixels it takes
      let [ax, bx, by] = [w, 0, y];
      for (let j = y; j < best.y1; j++) {
        for (let i = best.x0; i < best.x1; i++) {
          if (left[j * w + i] !== 1) continue;
          left[j * w + i] = 3;
          ax = Math.min(ax, i);
          bx = Math.max(bx, i);
          by = j;
        }
      }
      out.push({ x: ax, y, w: bx - ax + 1, h: by - y + 1, g: row });
    }
  }
  return out;
}

/** Ground rows no further apart than this, one after another under a box, belong to one face; a step larger than this is another thing standing nearer. */
const SAME_FACE = 3;

/**
 * The ground row a light laid on a box of a piece's picture takes (x1 and y1 exclusive): the frontmost row of the face under the box's middle. A nearer thing that only
 * clips the box (a yard wall before a window) keeps its own row and so is drawn over the light, and a body between the two stands in front of the light. -1 when no
 * rectangle meets the box.
 */
export function faceRow(rects: readonly StandRect[], x0: number, y0: number, x1: number, y1: number): number {
  const cx = (x0 + x1) >> 1;
  const cy = (y0 + y1) >> 1;
  const area = new Map<number, number>();
  let start = -1;
  for (const r of rects) {
    const w = Math.min(x1, r.x + r.w) - Math.max(x0, r.x);
    const h = Math.min(y1, r.y + r.h) - Math.max(y0, r.y);
    if (w <= 0 || h <= 0) continue;
    area.set(r.g, (area.get(r.g) ?? 0) + w * h);
    if (cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h) start = r.g;
  }
  if (!area.size) return -1;
  // nothing drawn at the middle: the row that holds most of the box
  if (start < 0) start = [...area].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  let row = start;
  for (const g of [...area.keys()].sort((a, b) => a - b)) if (g > row && g - row <= SAME_FACE) row = g;
  return row;
}
