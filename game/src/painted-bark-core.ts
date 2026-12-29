/**
 * The kit's bark and leaf on a painted land, pure (no Phaser, no browser). The owner's pick of 06.12 22:12 (S2b, "Take 2"): the kit's oaks, logs, dead tree and berry bush stand in the
 * painting's own colours. Each pixel of a kit piece is ranked by its own lightness (blended with its neighbours') among the pixels of its class, and drawn in the plate's colour at the
 * same rank (`painted-bark.json`: the plate's own leaf and wood ramps, harvested by docs/art/reuse/painted-bark/ramps.py). Alpha is never touched, so the piece's silhouette, and the
 * shadow it casts, stay what they were. The statue keeps its own grey (the manager's ruling of 06.12 22:09); the standing stone took the plate's own stone colours from the owner's note of 19.12 (public #1553), ranked the same way from the `stone` ramp (the colours of the plate's boulders); the loose stones, the mossy rock, the stone heap and the rubble followed (public #1660), a kind of their own (`loose`), darker and greyer; no kit piece is changed on a land with no ramps.
 *
 * The owner's notes on that pick (06.12 22:12 and 22:4x): "an oak trunk has a colour slightly different from other trees; it needs variety, not full uniformity, and no extreme gaps" and "it is
 * part of the geography that tree kinds have their own tones: not realism, a difference between the kinds". So a place names its tree kinds (`painted-bark.json`, `kinds`: each one's bark
 * position inside the place's wood ramp, a small lightness and hue offset, stylised and never outside the ramp), which kit piece is which kind (`pieces`), and the measured trunk of each kind
 * the painting itself shows (`plate`). Inside a kind each tree takes one of nine small shifts of its trunk (`VARIANTS`: at most 4 L* and 5 degrees, half the painting's own oaks' spread),
 * chosen by the tree's place, so the same tree is the same on every run, and its leaves, its outline and its shadow are the kit's. Leaves take no kind offset: a crown differs between kinds
 * only where the plate's own does (none this round).
 */

export type Rgb = readonly [number, number, number];
export type Ramp = readonly Rgb[];
export interface BarkRamps {
  leaf: Ramp;
  wood: Ramp;
  /** the plate's boulders' greys: a place that gives none leaves the kit's stone as it is */
  stone?: Ramp;
}
/** A place's bark data as the file holds it: the ramps as hex strings, rrggbb a step. */
export interface RawBarkSet extends Omit<BarkSet, 'ramps' | 'kinds'> {
  ramps: { leaf: string; wood: string; stone?: string };
  kinds: Record<string, Omit<Kind, 'ramps'> & { ramps?: { leaf: string; wood: string } }>;
}

/** The ramp a hex string holds (rrggbb a step). */
export function decodeRamp(hex: string): Ramp {
  const out: Rgb[] = [];
  for (let i = 0; i + 6 <= hex.length; i += 6) out.push([parseInt(hex.slice(i, i + 2), 16), parseInt(hex.slice(i + 2, i + 4), 16), parseInt(hex.slice(i + 4, i + 6), 16)]);
  return out;
}

/** One tree kind's signature in a place: its bark's offset inside the place's wood ramp ([L*, hue degrees]), the share of the ramp its ranks span, a final dim, and how much of the per-tree spread it takes. */
export interface Kind {
  bark: readonly [number, number];
  /** a multiplier on the chroma of the bark, or of the stone (1 keeps the ramp's; a young tree's smooth bark is greyer) */
  chroma: number;
  scale: number;
  dim: number;
  spread: number;
  /**
   * the kind's own ramps in place of the place's, averaged ahead by docs/art/reuse/painted-bark/even.py. The place's ramp is the plate's pixels sorted by lightness, so two steps side by
   * side may be a blue green and a brown green: on a crown of broad even leaves that reads as grain.
   */
  ramps?: { leaf: Ramp; wood: Ramp };
  /** the share of the leaf ramp a crown's ranks span (0.88 when none is given: the ramp's palest leaves are left to the painting) */
  crown?: number;
  /** the plate's own kind this one stands beside and is drawn to match (a kit oak among the painting's oaks): the one kind it need not sit apart from */
  plate?: string;
  /**
   * The share of the leaf or stone ramp (0 to 1) below which no pixel of this kind is drawn; absent is 0, the ramp whole; more than `INK_KNEE` is read as `INK_KNEE`. The kit's ink line and its
   * creases are a piece's darkest pixels, so the ranking sends them to the ramp's first steps and the piece keeps a near-black ring the painting's own bushes and boulders do not have. Only the
   * ranks under the knee are lifted, in their order; the body above it is as the ranking gave it (public #1553, #1660).
   */
  inkFloor?: number;
  /**
   * How far a stone's body is set down the ramp, its brightest pixels staying: a pixel's place in the ranking is drawn at the mean of itself and its power `tone`; absent is 1, the ranking as
   * it is. The kit's round stones are one broad lit face, so ranked evenly most of the piece lands on the ramp's palest and yellowest steps; over 1 more of it takes the middle and dark steps,
   * as the painting's shaded boulders do (public #1660).
   */
  tone?: number;
  /**
   * The highest share of the stone ramp a crack is drawn at: a line of the kit's ink inside the piece's outline, which the ranking (it blends a pixel with its neighbours) washes out into the lit face. The same
   * reading calms the kit's specks, dark dots of up to `SPECK_MAX` pixels on that face: each is drawn a little darker than what lies round it. Absent leaves both as ranked; the piece's outer edge
   * is never touched by it (public #1671).
   */
  crack?: number;
}
/** A place's bark data: its ramps, its tree kinds, which kit piece is which kind, and the trunks the painting itself shows (a record, measured by ramps.py: L*, hue, chroma of each plate kind's trunk). */
export interface BarkSet {
  ramps: BarkRamps;
  kinds: Record<string, Kind>;
  pieces: Record<string, string>;
  plate?: Record<string, { L: number; hue: number; C: number }>;
}
export type BarkClass = 'leaf' | 'wood' | 'stone';
/** The rank (share of the class, 0 to 1) under which a kind's `inkFloor` lifts its pixels, and the largest floor a kind may ask for. */
export const INK_KNEE = 0.5;
/** The lowest rank `recolour` gives (it keeps off the ramp's two ends). */
const RANK_MIN = 0.03;

/** A rank with the ink lifted: the lowest starts at the floor and the rest rise to meet the ranking at the knee; from the knee up nothing moves. */
export function liftInk(q: number, floor: number): number {
  const f = Math.min(INK_KNEE, Math.max(0, floor));
  return f <= RANK_MIN || q >= INK_KNEE ? q : f + ((q - RANK_MIN) / (INK_KNEE - RANK_MIN)) * (INK_KNEE - f);
}

const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const delin = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
/** `lin` of the 256 values a channel can have */
const LIN = Float64Array.from({ length: 256 }, (_, c) => lin(c / 255));
const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const finv = (t: number): number => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);

/** CIELAB (D65) of an sRGB colour, 0 to 255 per channel. */
export function labOf(r: number, g: number, b: number): [number, number, number] {
  const R = LIN[r] ?? lin(r / 255);
  const G = LIN[g] ?? lin(g / 255);
  const B = LIN[b] ?? lin(b / 255);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** sRGB (0 to 255, rounded, clamped) of a CIELAB colour. */
export function rgbOf(L: number, a: number, b: number): [number, number, number] {
  const y = (L + 16) / 116;
  const X = finv(y + a / 500) * 0.95047;
  const Y = finv(y);
  const Z = finv(y - b / 200) * 1.08883;
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(delin(Math.max(0, Math.min(1, v))) * 255)));
  return [ch(3.2406 * X - 1.5372 * Y - 0.4986 * Z), ch(-0.9689 * X + 1.8758 * Y + 0.0415 * Z), ch(0.0557 * X - 0.204 * Y + 1.057 * Z)];
}

/** What a pixel is by its colour: the plate's reading (red fruit, a leaf's green, a wood's brown, a stone's grey, else other). */
export function classOf(r: number, g: number, b: number): 'red' | 'leaf' | 'wood' | 'stone' | 'other' {
  const [, a, bb] = labOf(r, g, b);
  return classOfLab(a, bb);
}

/** The same reading from the colour's a* and b*, for a caller that has them. */
function classOfLab(a: number, bb: number): 'red' | 'leaf' | 'wood' | 'stone' | 'other' {
  const C = Math.hypot(a, bb);
  const h = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  if (C > 30 && (h < 40 || h > 340)) return 'red';
  if (C > 10 && h >= 85 && h < 200) return 'leaf';
  if (C > 8 && h >= 30 && h < 85) return 'wood';
  if (C <= 16) return 'stone';
  return 'other';
}

type Pick = (cls: ReturnType<typeof classOf>, L: number, y: number) => BarkClass | null;

/** Which pixels of a kit piece are leaf and which are wood (the plate's reading); the kind's signature (`Kind`) says where in the ramps they land. */
const oakPick: Pick = (k, L, y) => (k === 'leaf' ? 'leaf' : k === 'wood' || (L < 14 && y > 0.68) ? 'wood' : 'leaf');
/** the stone only: its moss and grass tufts (leaf green) keep their own colours (manager 20.12) */
const stonePick: Pick = (k) => (k === 'leaf' || k === 'red' ? null : 'stone');
/** A felled tree's stump: its bark is wood, and the fresh cut on top (lighter than any bark of the drawing, L*) is no bark; ranked with it, the cut took the bark's brown. */
const stumpPick: Pick = (_k, L) => (L > 60 ? null : 'wood');
/** The fresh cut's brightest tone: the cut wood of a fallen log on the valley's grass, a little fresher, and by a torch no brighter than the face over it. Its rings keep their own share of the light. */
export const FRESH_CUT: Rgb = [213, 154, 73];
const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The cut takes FRESH_CUT, each pixel by its lightness against the cut's lightest (in place). */
function* dressCut(out: Uint8ClampedArray, cls: readonly (BarkClass | null)[], L0: Float32Array, band: number): Generator<void> {
  const at: [number, number][] = [];
  let top = 1;
  for (let i = 0; i < cls.length; i++) {
    if (i % band === 0) yield;
    if (cls[i] !== null || L0[i]! < 0) continue;
    const p = i * 4;
    const light = luma(out[p]!, out[p + 1]!, out[p + 2]!);
    at.push([p, light]);
    top = Math.max(top, light);
  }
  for (let i = 0; i < at.length; i++) {
    if (i % band === 0) yield;
    const [p, light] = at[i]!;
    FRESH_CUT.forEach((c, k) => { out[p + k] = Math.round((c * light) / top); });
  }
}
export const BARK_PLANS: Readonly<Record<string, Pick>> = {
  tree_oak: oakPick,
  young_tree: oakPick,
  sapling: oakPick,
  stump: stumpPick,
  oak_stump: stumpPick,
  log_fallen: () => 'wood',
  dead_tree: () => 'wood',
  bush_berry: (k) => (k === 'red' ? null : 'leaf'),
  // the glade's fig tree: leaves and bark in the painting's colours, its purple figs in their own. The kit's dark leaf edges are near-black violet (L under 19): they are leaf in the crown, bark at the foot.
  fig_tree: (k, L, y) => (k === 'red' || (k === 'other' && L > 19) ? null : y > 0.8 || (k === 'wood' && y > 0.55) || (k !== 'leaf' && y > 0.72) ? 'wood' : 'leaf'),
  fig_tree_empty: (k, _L, y) => (y > 0.8 || (k === 'wood' && y > 0.55) || (k !== 'leaf' && y > 0.72) ? 'wood' : 'leaf'),
  // the berry bush once it is picked: the same bush, so it does not turn back to the kit's colours until it bears again
  bush_empty: (k) => (k === 'red' ? null : 'leaf'),
  standing_stone: stonePick,
  rock_mossy: stonePick,
  rock_stones: stonePick,
  rubble: stonePick,
  // the loose stones on the ground, a large one and a small one: item pictures that lie in the land as its boulders do
  stone: stonePick,
  stone_small: stonePick,
};
/** The plans that are item pictures: every other plan is a prop, and an item of a prop's name keeps its own colours. */
export const ITEM_PLANS: ReadonlySet<string> = new Set(['stone', 'stone_small']);

/** A place's bark data from the file's own form. */
export function readBarkSet(raw: RawBarkSet): BarkSet {
  const kinds = Object.fromEntries(Object.entries(raw.kinds).map(([name, { ramps, ...k }]): [string, Kind] => [name, ramps ? { ...k, ramps: { leaf: decodeRamp(ramps.leaf), wood: decodeRamp(ramps.wood) } } : k]));
  return { ...raw, kinds, ramps: { leaf: decodeRamp(raw.ramps.leaf), wood: decodeRamp(raw.ramps.wood), ...(raw.ramps.stone ? { stone: decodeRamp(raw.ramps.stone) } : {}) } };
}

/** The plan's name for a texture key ("core/base-kit:props/tree_oak" -> "tree_oak"), or undefined for a piece that keeps its own colours. */
export function barkNameOf(key: string): string | undefined {
  const name = key.slice(key.lastIndexOf('/') + 1);
  return Object.prototype.hasOwnProperty.call(BARK_PLANS, name) && key.includes(ITEM_PLANS.has(name) ? 'items/' : 'props/') ? name : undefined;
}

/** The kind a kit piece is in a place, with its signature; undefined where the place names none (the piece keeps its own colours). */
export function kindOf(set: BarkSet, piece: string): Kind | undefined {
  const k = set.pieces[piece];
  return k ? set.kinds[k] : undefined;
}

/** The kit dithers its trunk's browns into the foliage, one pixel at a time; drawn from the wood ramp each is a bright red dot in the crown. A wood pixel with no wood among its 8 neighbours and leaf
 * colour on half of them or more is such a speck. Only for the pieces that hold a crown (`oakPick` and the figs); `group` is each pixel's class by the plan. Each speck comes with the leaf pixels beside it. */
function* specks(data: Uint8ClampedArray, w: number, h: number, group: readonly (BarkClass | null)[], band: number): Generator<void, Map<number, number[]>> {
  const out = new Map<number, number[]>();
  for (let i = 0; i < w * h; i++) {
    if (i % band === 0) yield;
    if (group[i] !== 'wood') continue;
    let wood = 0;
    let green = 0;
    let opaque = 0;
    const beside: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const u = (i % w) + dx;
        const v = Math.floor(i / w) + dy;
        if ((!dx && !dy) || u < 0 || v < 0 || u >= w || v >= h) continue;
        const q = v * w + u;
        if (data[q * 4 + 3]! < 8) continue;
        opaque++;
        if (group[q] === 'wood') wood++;
        else if (classOf(data[q * 4]!, data[q * 4 + 1]!, data[q * 4 + 2]!) === 'leaf') {
          green++;
          beside.push(q);
        }
      }
    }
    if (wood === 0 && green > 0 && 2 * green >= opaque) out.set(i, beside);
  }
  return out;
}

/** The most pixels a dark mark on a stone's face may hold and be a speck and not a crack. */
export const SPECK_MAX = 3;
/** How many pixels in from the piece's edge its face starts (nearer is its outline), and how much darker than the 5 x 5 pixels round it (L*) a speck is. */
const MARK_IN = 2;
const SPECK_DROP = 3;
/** The kit draws a crack in its ink (L*), darker than any shade of a stone's face. */
const CRACK_INK = 21;
/** How much darker (L*) than the face round it a calmed speck is drawn. */
const SPECK_STEP = 3;

/** The dark marks on a stone's face, inside its outline: the pixels of its cracks, and each speck with the pixels beside it (the ranking blends the speck
 * into them) and the pixel of the face round them whose colour they take. */
function marksOf(L0: Float32Array, w: number, h: number, cls: readonly (BarkClass | null)[]): { crack: Set<number>; specks: { dot: number[]; halo: number[]; face: number }[] } {
  const near = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  const dark = new Set<number>();
  const crack = new Set<number>();
  for (let y = MARK_IN; y < h - MARK_IN; y++) {
    for (let x = MARK_IN; x < w - MARK_IN; x++) {
      const i = y * w + x;
      if (cls[i] !== 'stone') continue;
      let sum = 0;
      let inside = true;
      for (let dy = -MARK_IN; dy <= MARK_IN; dy++) {
        for (let dx = -MARK_IN; dx <= MARK_IN; dx++) {
          const q = L0[i + dy * w + dx]!;
          if (q < 0) inside = false;
          sum += q;
        }
      }
      if (!inside) continue;
      if (L0[i]! < CRACK_INK) crack.add(i);
      else if (L0[i]! < sum / (2 * MARK_IN + 1) ** 2 - SPECK_DROP) dark.add(i);
    }
  }
  const specks: { dot: number[]; halo: number[]; face: number }[] = [];
  const seen = new Set<number>();
  for (const start of dark) {
    if (seen.has(start)) continue;
    const mark = [start];
    seen.add(start);
    for (let n = 0; n < mark.length; n++) {
      for (const d of near) {
        const q = mark[n]! + d;
        if (dark.has(q) && !seen.has(q)) {
          seen.add(q);
          mark.push(q);
        }
      }
    }
    if (mark.length > SPECK_MAX || mark.some((i) => near.some((d) => crack.has(i + d)))) continue;
    const halo = [...new Set(mark.flatMap((i) => near.map((d) => i + d)))].filter((q) => !dark.has(q));
    const round = [...new Set(halo.flatMap((i) => near.map((d) => i + d)))].filter((q) => L0[q]! >= 0 && !dark.has(q) && !halo.includes(q)).sort((a, b) => L0[a]! - L0[b]!);
    const face = round[round.length >> 1];
    // the halo takes the face's colour only where the kit drew the face's own shade there: a glint or a shaded edge beside a speck stays
    if (face !== undefined) specks.push({ dot: mark, halo: halo.filter((q) => Math.abs(L0[q]! - L0[face]!) < 1), face });
  }
  return { crack, specks };
}

export interface Recoloured {
  data: Uint8ClampedArray;
  /** the pixels (indices, not offsets) drawn from the wood ramp: the ones a kind's offset and a tree's variant shift */
  trunk: Int32Array;
}

/**
 * The piece in the painting's colours. `data` is RGBA, w x h; the result is a new array, alpha untouched. `trunk` lists the pixels drawn from the wood ramp.
 */
export function recolour(data: Uint8ClampedArray, w: number, h: number, piece: string, set: BarkSet): Recoloured {
  return whole(recolourSteps(data, w, h, piece, set, false));
}

function whole<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

type Ranked = [number, number];

/** Stable merge of small sorted runs, preserving pixel order for equal ranks. */
function* sortRanks(group: Ranked[]): Generator<void, Ranked[]> {
  const run = 1024;
  const compare = (a: Ranked, b: Ranked): number => a[0] - b[0];
  for (let i = 0; i < group.length; i += run) {
    yield;
    const sorted = group.slice(i, i + run).sort(compare);
    for (let j = 0; j < sorted.length; j++) group[i + j] = sorted[j]!;
  }
  if (group.length <= run) return group;
  let next = new Array<Ranked>(group.length);
  for (let width = run; width < group.length; width *= 2) {
    for (let i = 0; i < group.length; i += 2 * width) {
      const mid = Math.min(i + width, group.length);
      const end = Math.min(i + 2 * width, group.length);
      let a = i;
      let b = mid;
      for (let j = i; j < end; j++) {
        if (j % run === 0) yield;
        next[j] = b >= end || (a < mid && compare(group[a]!, group[b]!) <= 0) ? group[a++]! : group[b++]!;
      }
    }
    [group, next] = [next, group];
  }
  return group;
}

export function* recolourSteps(data: Uint8ClampedArray, w: number, h: number, piece: string, set: BarkSet, sliced = true): Generator<void, Recoloured> {
  const band = w * 4;
  const pick = BARK_PLANS[piece];
  const kind = kindOf(set, piece);
  if (!pick || !kind) return { data: data.slice(), trunk: new Int32Array(0) };
  const out = data.slice();
  const L0 = new Float32Array(w * h).fill(-1);
  const group: Record<BarkClass, [number, number][]> = { leaf: [], wood: [], stone: [] };
  const cls: (BarkClass | null)[] = [];
  for (let i = 0; i < w * h; i++) {
    if (i % band === 0) yield;
    const p = i * 4;
    if (data[p + 3]! < 8) {
      cls.push(null);
      continue;
    }
    const [L, a, b] = labOf(data[p]!, data[p + 1]!, data[p + 2]!);
    L0[i] = L;
    cls.push(pick(classOfLab(a, b), L0[i]!, Math.floor(i / w) / h));
  }
  if (pick === stumpPick) yield* dressCut(out, cls, L0, band);
  // a speck stays in the bark's ranking, so every other pixel keeps the tone it had; only its own colour is replaced, below
  const marks = kind.crack === undefined ? undefined : marksOf(L0, w, h, cls);
  const dotted = pick === oakPick || piece.startsWith('fig_tree') ? yield* specks(data, w, h, cls, band) : new Map<number, number[]>();
  for (let i = 0; i < w * h; i++) {
    if (i % band === 0) yield;
    const k = cls[i];
    if (!k) continue;
    const X = i % w;
    const Y = Math.floor(i / w);
    let sum = 0;
    let n = 0;
    for (let yy = -1; yy <= 1; yy++) {
      for (let xx = -1; xx <= 1; xx++) {
        const u = X + xx;
        const v = Y + yy;
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        const q = L0[v * w + u]!;
        if (q < 0) continue;
        sum += q;
        n++;
      }
    }
    group[k].push([0.65 * L0[i]! + (0.35 * sum) / n, i]);
  }
  const trunk: number[] = [];
  for (const k of ['leaf', 'wood', 'stone'] as const) {
    const g = sliced ? yield* sortRanks(group[k]) : group[k].sort((a, b) => a[0] - b[0]);
    const ramp = (k === 'stone' ? undefined : kind.ramps?.[k]) ?? set.ramps[k];
    if (!ramp) continue; // a place with no stone ramp keeps the kit's stone
    let i = 0;
    while (i < g.length) {
      let j = i;
      while (j < g.length && g[j]![0] - g[i]![0] < 0.01) {
        if (j % band === 0) yield;
        j++;
      }
      const place = (i + j) / 2 / g.length;
      // half the ranking and half its power: the power alone laid the darkest fifth of a stone, its creases and its edge, on one step
      let q = RANK_MIN + 0.94 * (k === 'stone' ? (place + place ** (kind.tone ?? 1)) / 2 : place);
      if (k !== 'wood') q = liftInk(q, kind.inkFloor ?? 0);
      if (k === 'leaf') q *= kind.crown ?? 0.88;
      else if (k === 'wood') q *= kind.scale;
      const tone = (share: number): Rgb => {
        const c = ramp[Math.min(ramp.length - 1, Math.floor(share * ramp.length))]!;
        if (k !== 'stone' || kind.chroma === 1) return c;
        const [L, a, b] = labOf(...c);
        return rgbOf(L, a * kind.chroma, b * kind.chroma);
      };
      const m = tone(q);
      const low = marks && k === 'stone' ? tone(Math.min(q, kind.crack!)) : m;
      const dim = k === 'wood' ? kind.dim : 1;
      for (let n = i; n < j; n++) {
        if (n % band === 0) yield;
        const px = g[n]![1];
        const c = marks?.crack.has(px) ? low : m;
        out[px * 4] = c[0] * dim;
        out[px * 4 + 1] = c[1] * dim;
        out[px * 4 + 2] = c[2] * dim;
        if (k === 'wood' && !dotted.has(px)) trunk.push(px);
      }
      i = j;
    }
  }
  for (const { dot, halo, face } of marks?.specks ?? []) {
    const p = face * 4;
    const [L, a, b] = labOf(out[p]!, out[p + 1]!, out[p + 2]!);
    for (const i of halo) out.copyWithin(i * 4, p, p + 3);
    for (const i of dot) out.set(rgbOf(L - SPECK_STEP, a, b), i * 4);
  }
  let dots = 0;
  for (const [i, beside] of dotted) {
    if (dots++ % band === 0) yield;
    // the leaf of middling lightness among its neighbours
    const q = beside.sort((a, b) => L0[a]! - L0[b]!)[beside.length >> 1]!;
    out.copyWithin(i * 4, q * 4, q * 4 + 3);
  }
  return { data: out, trunk: Int32Array.from(trunk) };
}

/** The ramp's own reach, in L* and in hue (the 2nd to 98th percentile of its steps): a trunk is never drawn outside it. */
export function rampBounds(ramp: Ramp): { L: [number, number]; hue: [number, number] } {
  const Ls = ramp.map((c) => labOf(c[0], c[1], c[2])[0]).sort((a, b) => a - b);
  const hs = ramp.map((c) => {
    const [, a, b] = labOf(c[0], c[1], c[2]);
    return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  }).sort((a, b) => a - b);
  const at = (xs: number[], q: number): number => xs[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;
  return { L: [Ls[0]!, Ls[Ls.length - 1]!], hue: [at(hs, 0.02), at(hs, 0.98)] };
}

/**
 * The nine shifts a tree's trunk takes inside its kind: [lightness in L*, hue in degrees]. The largest is 4 L* and 5 degrees; the spread over the nine is sd 2.6 L* and 3.3 degrees,
 * about half of the painting's own oaks' (sd 5.6 to 6.9 L*, 7 to 8 degrees, measured on 101 plate oaks). One of them is no shift at all. A kind takes a share of it (`Kind.spread`).
 */
export const VARIANTS: readonly (readonly [number, number])[] = [
  [0, 0],
  [3, -4],
  [-3, 4],
  [4, 2],
  [-4, -2],
  [2, 5],
  [-2, -5],
  [1, -2],
  [-1, 2],
];
/** a measure's lever: the table's size (1 is the table, 0 gives every tree of a kind the same trunk) */
export const SPREAD = 1;

/** Which of the nine a tree takes, from where it stands (world units): the same tree takes the same one on every run, a streamed load and a respawn alike. */
export function variantOf(x: number, y: number): number {
  const a = Math.round(x * 100) | 0;
  const b = Math.round(y * 100) | 0;
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) % VARIANTS.length;
}

/** A trunk's shift: lightness added (L*), hue turned (degrees), chroma multiplied. */
export interface Shift {
  dL: number;
  dHue: number;
  chroma: number;
}

/** The total shift of a tree of a kind: the kind's own offset plus its share of the variant's. */
export function trunkShift(kind: Kind, v: number, spread = SPREAD): Shift {
  const [dL, dH] = VARIANTS[v % VARIANTS.length]!;
  return { dL: kind.bark[0] + dL * kind.spread * spread, dHue: kind.bark[1] + dH * kind.spread * spread, chroma: kind.chroma };
}

/** each ramp's reach, read once: a ramp is thousands of steps and never changes */
const BOUNDS = new WeakMap<Ramp, ReturnType<typeof rampBounds>>();
/** The piece with its trunk shifted: lightness added, the colour's hue turned about the neutral axis, chroma multiplied (1 keeps it), then held inside the wood ramp's reach. Everything outside the trunk is as it was. */
export function shiftTrunk(base: Recoloured, shift: Shift, wood: Ramp): Uint8ClampedArray {
  return whole(shiftTrunkSteps(base, shift, wood));
}

export function* shiftTrunkSteps(base: Recoloured, shift: Shift, wood: Ramp): Generator<void, Uint8ClampedArray> {
  const out = base.data.slice();
  const { dL, dHue: dH, chroma: k } = shift;
  if (!dL && !dH && k === 1) return out;
  let bounds = BOUNDS.get(wood);
  if (!bounds) BOUNDS.set(wood, (bounds = rampBounds(wood)));
  const rad = (dH * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  let shifted = 0;
  for (const i of base.trunk) {
    if (shifted++ % 1024 === 0) yield;
    const p = i * 4;
    const [L, a, b] = labOf(out[p]!, out[p + 1]!, out[p + 2]!);
    let na = (a * c - b * s) * k;
    let nb = (a * s + b * c) * k;
    const chroma = Math.hypot(na, nb);
    if (chroma > 1) {
      const hue = ((Math.atan2(nb, na) * 180) / Math.PI + 360) % 360;
      const hh = Math.min(bounds.hue[1], Math.max(bounds.hue[0], hue));
      if (hh !== hue) {
        na = chroma * Math.cos((hh * Math.PI) / 180);
        nb = chroma * Math.sin((hh * Math.PI) / 180);
      }
    }
    const [r, g, bl] = rgbOf(Math.min(bounds.L[1], Math.max(bounds.L[0], L + dL)), na, nb);
    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = bl;
  }
  return out;
}

/** The mean trunk of a recoloured piece in CIELAB: lightness, hue and chroma of the mean a*, b* over its trunk pixels (the number a kind's gap is stated in). */
export function trunkMean(data: Uint8ClampedArray, trunk: Int32Array): { L: number; hue: number; C: number } | undefined {
  if (!trunk.length) return undefined;
  let L = 0;
  let a = 0;
  let b = 0;
  for (const i of trunk) {
    const c = labOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    L += c[0];
    a += c[1];
    b += c[2];
  }
  const n = trunk.length;
  return { L: L / n, hue: ((Math.atan2(b / n, a / n) * 180) / Math.PI + 360) % 360, C: Math.hypot(a / n, b / n) };
}

/** The distance between two kinds' trunks, CIE76 on (L*, a*, b*) of their means. */
export function kindGap(x: { L: number; hue: number; C: number }, y: { L: number; hue: number; C: number }): number {
  const ax = x.C * Math.cos((x.hue * Math.PI) / 180);
  const bx = x.C * Math.sin((x.hue * Math.PI) / 180);
  const ay = y.C * Math.cos((y.hue * Math.PI) / 180);
  const by = y.C * Math.sin((y.hue * Math.PI) / 180);
  return Math.hypot(x.L - y.L, ax - ay, bx - by);
}

/** The least gap between two kinds' mean trunks (CIE76): a kind's trunks span about 4.5 either side of its mean, so nine keeps one kind's range off the next's. */
export const KIND_GAP_MIN = 9;
