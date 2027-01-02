import { CAMPFIRE_SPLIT, charCampfireLogs, EFFECTS } from './effects';
import { flameTall, flameWide } from './fire-strength';
import { FLAME_LIFE_LOOK } from './flame-life';

/**
 * The flame of a fire in the open: one heat for every pixel from its foot to its tip, drawn anew on each step. The heat falls with the distance from a middle line that sways and leans, and a field of
 * noise that climbs eats it, more the higher and the farther out. Its tongues, its holes and the tips that come loose are only what the field gives, so their number is never set. The wood is the sheet's own.
 */

const [sheetWidth, sheetHeight] = EFFECTS.campfire.frame;
const [sheetCentre, sheetPivot] = EFFECTS.campfire.pivot;
/** Wide and tall enough for a full storm on three logs and a fed one: the sheet's frame stands in it at `LEFT`, `TOP`. */
const width = 112, height = 100;
const centre = width / 2;
const LEFT = centre - sheetCentre;
const TOP = height - sheetHeight;
/** the row the flame starts from behind the wood, and the first row that is the sheet's own whole */
const WOOD_ROW = 45;
const foot = TOP + WOOD_ROW;
const logRow = TOP + CAMPFIRE_SPLIT.row;

/** The live picture's size, its middle, and where it is cut into flame and logs (flame-over.ts): one level piece each, for the field carries the bend itself. */
export const LIVE_FLAME = {
  width, height, centre,
  left: LEFT, top: TOP, woodRow: foot,
  split: { row: logRow, seam: CAMPFIRE_SPLIT.seam, bands: 1, foot: TOP + sheetPivot },
} as const;

/** the sheet's five flame colours, cool to hot */
export const FLAME_COLOURS = [0x5e1a3a, 0xc0322c, 0xf27424, 0xffc63d, 0xfff2c0] as const;
const abgr = (c: number): number => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0;
const [RIM, RED, ORANGE, GOLD, PALE] = FLAME_COLOURS.map(abgr) as [number, number, number, number, number];

/** art px a second the noise climbs in still air */
export const FLAME_CLIMB = 15;
/** how much deeper than plain noise the gaps between the tongues are cut */
export const FLAME_CONTRAST = 1.15;
/** the longest level run of its edge, art px, plus one */
const LEVEL = 4;
/** a shoulder: this many columns side by side whose tops stand within `SHOULDER_STEP` of each other, over this height from the logs */
const SHOULDER = 8, SHOULDER_STEP = 2, SHOULDER_FROM = 5;
/** how far the wind lays it over in a storm, px aside for a px up; a light wind already takes a good part of it, as it does of the smoke */
const LEAN = 0.9, LEAN_POWER = 1.12;
/** its foot on the wood, px: how far over a log a tongue may first show, and how far down a log's face one may lick */
const RISE = 4, LICK = 4;
/** how far under the field's own foot the flame reaches down to the wood: past it lies a log's far end on the ground, and nothing burns there */
export const FLAME_WOOD_REACH = 4;
const REACH = FLAME_WOOD_REACH;
const burns = (line: number) => line - WOOD_ROW <= REACH;

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function fireNoise(seed: number, x: number, y = 0): number {
  let n = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** The card keeps the field's noise in a table this many lattice steps high, so the coordinate that time moves comes round after as many. */
export const FLAME_NOISE_SIDE = 128;
const around = (u: number): number => u - FLAME_NOISE_SIDE * Math.floor(u / FLAME_NOISE_SIDE);

/** `grain` with `y` the coordinate that time moves: it comes round, and the seam is as smooth as any other step. */
function rollingGrain(seed: number, x: number, y: number): number {
  const i = Math.floor(x), v0 = around(y), j = Math.floor(v0), k = (j + 1) % FLAME_NOISE_SIDE;
  const u = smooth(x - i), v = smooth(v0 - j);
  return mix(mix(fireNoise(seed, i, j), fireNoise(seed, i + 1, j), u),
    mix(fireNoise(seed, i, k), fireNoise(seed, i + 1, k), u), v);
}

function grain(seed: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  return mix(mix(fireNoise(seed, i, j), fireNoise(seed, i + 1, j), u),
    mix(fireNoise(seed, i, j + 1), fireNoise(seed, i + 1, j + 1), u), v);
}

/** The wood of a drawing of burning logs, and what its flame needs to know of it. Read off the drawing, so any pile of logs has its own. */
export interface FlameWood {
  /** the wood alone */
  drawings: Uint32Array[];
  /** the pixels where at least half of the drawings burn */
  over: Uint8Array;
  /** for every column the row of its highest wood, the frame's height where it has none: the line the flame stands on */
  crest: Int16Array;
  /** the gaps under that line: 2 where the drawings burn, 1 where the ground shows close under a log, with wood to both sides */
  gaps: Uint8Array;
  /** the first and the last column whose wood lies near enough under the field's foot to burn; the whole frame where a drawing has no wood, so its flame still burns on the field's own foot */
  from: number;
  to: number;
  /** the same wood when it is burnt out, as the logs lie on after the fire */
  burnt: Uint32Array;
  /** for every pixel when it chars, 0 first to 1 last: from under the flame outward along the logs, in ragged patches */
  chars: Float32Array;
}

/** Reads the wood off the drawings (one frame's RGBA each). A pixel is wood where at least half of them are, so a spark drawn before a log is no hole in it. */
export function flameWood(frames: readonly Uint8ClampedArray[]): FlameWood {
  const flame = new Set<number>([RIM, RED, ORANGE, GOLD, PALE]);
  const over = new Uint8Array(sheetWidth * sheetHeight), solid = new Uint8Array(over.length), gaps = new Uint8Array(over.length);
  const drawings = frames.map((data) => {
    const pixels = new Uint32Array(data.slice().buffer);
    for (let i = 0; i < pixels.length; i++) {
      if (!pixels[i]) continue;
      if (!flame.has(pixels[i]!)) solid[i]!++;
      else {
        over[i]!++;
        pixels[i] = 0;
      }
    }
    return pixels;
  });
  const most = (seen: Uint8Array) => seen.forEach((n, i) => (seen[i] = Number(n * 2 >= frames.length)));
  most(over);
  most(solid);
  const crest = new Int16Array(sheetWidth).fill(sheetHeight);
  for (let x = 0; x < sheetWidth; x++) for (let y = 0; y < sheetHeight; y++) if (solid[y * sheetWidth + x]) {
    crest[x] = y;
    break;
  }
  for (let y = 0; y < sheetHeight; y++) {
    const row = solid.subarray(y * sheetWidth, (y + 1) * sheetWidth);
    const first = row.indexOf(1), last = row.lastIndexOf(1);
    for (let x = 0; x < sheetWidth; x++) {
      if (y <= crest[x]! || row[x]) continue;
      if (over[y * sheetWidth + x]) gaps[y * sheetWidth + x] = 2;
      else if (x > first && x < last && (solid[(y - 1) * sheetWidth + x] || solid[(y - 2) * sheetWidth + x])) gaps[y * sheetWidth + x] = 1;
    }
  }
  const cold = frames[0]!.slice();
  charCampfireLogs(cold);
  const chars = new Float32Array(over.length);
  for (let y = 0; y < sheetHeight; y++) for (let x = 0; x < sheetWidth; x++) {
    chars[y * sheetWidth + x] = clamp(0.75 * Math.abs(x + 0.5 - sheetCentre) / sheetCentre + 0.55 * (grain(77, x / 3.2, y / 2.6) - 0.35));
  }
  const burning = Array.from(crest.keys()).filter((x) => burns(crest[x]!));
  return { drawings, over, crest, gaps, from: burning[0] ?? 0, to: burning.at(-1) ?? sheetWidth - 1, burnt: new Uint32Array(cold.buffer), chars };
}

export interface FlameAir {
  heat: number;
  /** px of wind at its place, signed: 2.5 is a storm */
  wind: number;
  tipWind?: number;
  rain: number;
  flare: number;
  strength: number;
  wild: number;
  /** how much of its wood is charred, 0 fresh to 1 the burnt logs it leaves: its last flames stand apart, and redder */
  burnt: number;
}

/** The held field before the small picture's shaping passes. */
export interface FlameFieldStep {
  readonly middle: Float32Array;
  readonly half: Float32Array;
  time: number;
  t: number;
  climb: number;
  tall: number;
  top: number;
  low: number;
  cool: number;
  wind: number;
  eaten: number;
  windblown: boolean;
  coreTaper: number;
}

/** One picture per visible fire. Its clock is independent of the render frame rate. */
export class FlameOutline {
  readonly bytes = new Uint8ClampedArray(width * height * 4);
  private readonly pixels = new Uint32Array(this.bytes.buffer);
  /** by the height over the foot: the middle line, half the width, and how much the noise eats at the middle */
  private readonly middle = new Float32Array(height);
  private readonly half = new Float32Array(height);
  readonly field: FlameFieldStep = {
    middle: this.middle, half: this.half, time: 0, t: 0, climb: 0, tall: 1, top: -1,
    low: 0, cool: 0, wind: 0, eaten: 1, windblown: false, coreTaper: 2,
  };
  private readonly bend = new Float32Array(height);
  /** the row of every column's top, `height` where nothing is lit */
  private readonly tops = new Int16Array(width);
  private beat = -Infinity;
  private lastTime = -Infinity;
  /** the gust and the rain it burns in, eased, and how far the wind has carried its noise past still air's climb */
  private gust = 0;
  private tipGust = 0;
  private wet = 0;
  private carried = 0;
  revision = 0;
  /** a tip that has come loose: the middle of its lowest row, 0 when none is */
  tearX = 0;
  tearY = 0;
  /** where the smoke leaves the flame, from the middle of the line the logs begin on */
  smokeX = 0;
  smokeUp = 0;
  smokeTall = 0;
  /** how high over the logs and how wide the picture's flame stands, art px: what the smoke's own size is read from */
  seenTall = 0;
  seenWide = 0;
  /** the middle of its highest row, from the picture's middle: where the tip is */
  seenX = 0;

  constructor(private readonly seed: number) {}

  step(time: number, air: FlameAir, wood: FlameWood, drawing: number, upload: (bytes: Uint8ClampedArray) => void): boolean {
    // A seeded phase within each hold gives successive holds in the approved range.
    const [short, long] = FLAME_LIFE_LOOK.hold;
    const span = (short + long) / 2;
    const slot = Math.floor(time / span);
    const beat = time - slot * span < (long - short) * fireNoise(this.seed, slot) ? slot - 1 : slot;
    if (beat === this.beat || air.wild <= 0) return false;
    this.beat = beat;
    this.draw(beat * span + (long - short) * fireNoise(this.seed, beat), air, wood, drawing);
    this.revision++;
    upload(this.bytes);
    return true;
  }

  draw(time: number, air: FlameAir, wood: FlameWood, drawing: number): void {
    const { seed, pixels, middle, half, bend } = this;
    const t = (time / 1000) * FLAME_LIFE_LOOK.pace;
    const gap = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    const ease = 1 - Math.exp(-gap / 260);
    this.gust = mix(this.gust, Math.max(-1, Math.min(1, air.wind / 2.5)) * air.wild, ease);
    this.tipGust = air.tipWind === undefined ? this.gust : mix(this.tipGust, Math.max(-1, Math.min(1, air.tipWind / 2.5)) * air.wild, ease);
    this.wet = mix(this.wet, clamp(air.rain) * air.wild, ease);
    const { gust, wet } = this;
    const wind = Math.abs(gust);
    // a held page or a visit indoors is not a gust that blew all that time
    this.carried += FLAME_CLIMB * 0.5 * wind * FLAME_LIFE_LOOK.pace * Math.min(gap, 250) / 1000;
    const climb = t * FLAME_CLIMB + this.carried;

    const low = Math.max(clamp((air.burnt - 0.08) / 0.6), clamp((0.6 - air.strength) / 0.3));
    const beat = grain(seed + 9, t * 2, 0);
    // the last of it draws in from its edges as it sinks
    const alive = clamp(air.strength * 20);
    const size = Math.max(0.12 * alive, flameTall(air.strength));
    const reach = 29.5 + 6 * beat + 4 * air.heat + 0.3 * clamp((air.strength - 1.28) / 0.17);
    const tall = Math.max(0.01, reach * size * (1 - 0.2 * wet) * (1 - 0.2 * wind) * (1 + 0.14 * air.flare * (1 - 0.5 * wind)) + 4 * low * alive);
    const wide = (13.2 * flameWide(air.strength) + 7 * low) * alive * (1 - 0.12 * wet) * (1 + 0.12 * air.flare) * (1 + 0.2 * wind);
    const top = alive > 0 ? Math.min(foot, Math.ceil(tall * 1.5)) : -1;
    const lean = Math.sign(this.tipGust) * LEAN * Math.pow(Math.abs(this.tipGust), LEAN_POWER);
    const windblown = Math.max(wind, Math.abs(this.tipGust)) >= 0.18;
    // The bend follows the standing flame, without sliding sideways as individual tongues stretch.
    const rest = 34 * size * (1 - 0.2 * wet) * (1 - 0.2 * wind) + 4 * low * alive;
    const hinge = (foot - logRow) * 0.76 + 0.24 * rest;
    const bendRate = 1 / Math.max(1, 0.46 * rest);
    const bendStart = hinge * (1 - 0.28 * smooth(clamp((wind - 0.55) / 0.45)));
    const coreTaper = 2 - 0.8 * wind;
    for (let up = 0; up <= top; up++) {
      const v = up / tall;
      const give = smooth(clamp((up - hinge) * bendRate));
      const sway = (grain(seed + 4, up / 15 - t, 3) - 0.5) * 10 * Math.min(1, v) * (1 - 0.6 * low);
      // A storm starts bending lower, so the tongue can reach its lean with a shallow row-to-row slope.
      const shift = lean * Math.min(up, 1.42 * Math.max(0, up - bendStart));
      // Keep small gust reversals within the same fraction of a column.
      const margin = Math.min(0.35, Math.abs(shift));
      bend[up] = Math.max(shift - margin, Math.min(shift + margin, bend[up]!));
      middle[up] = centre + bend[up]! + sway * give * (1 - 0.95 * wind);
      const shoulder = v < 0.12 ? 0.86 + 0.14 * Math.sin((v / 0.12) * Math.PI / 2) : 1;
      // This relief rides the same rising field that cuts the tongues.
      const step = (grain(seed + 17, (up - climb) / 5, 0) - 0.5) * 2.0 * give;
      half[up] = Math.max(0.001, wide * shoulder * Math.pow(clamp(1 - (Math.max(v, 0.12) - 0.12) / 1.05), 0.85) + 0.001 + step);
    }
    pixels.fill(0);
    // a hot fire is paler, a cool one redder: by where the sheet's colours change, never by another colour
    const cool = 0.16 * (0.5 - air.heat) + 0.3 * low;
    // a tongue's thickness is read level, and a leaning one is thinner than it reads
    const thick = 2.9 * (1 + 0.45 * wind);
    const tongue = 3.7 * (1 + 0.45 * wind);
    const eaten = 1 + 0.3 * wind + 0.12 * wet;
    const field = this.field;
    field.time = time;
    field.t = t;
    field.climb = climb;
    field.tall = tall;
    field.top = top;
    field.low = low;
    field.cool = cool;
    field.wind = wind;
    field.eaten = eaten;
    field.windblown = windblown;
    field.coreTaper = coreTaper;
    let first = width, last = -1;
    for (let x = 0; x < width; x++) {
      const gate = low > 0 ? low * 2.2 * smooth(clamp(2.4 * rollingGrain(seed + 7, (x - centre) / 2.7, t * 0.6) - 0.6)) : 0;
      // past the ends of the wood it hangs in the air: its underside slopes up from there
      const aside = Math.max(0, LEFT + wood.from - x, x - LEFT - wood.to);
      let lit = false;
      for (let up = Math.ceil(aside * 1.7); up <= top; up++) {
        const off = x - middle[up]!;
        const r = Math.abs(off) / half[up]!;
        if (r > 2) continue;
        // each tongue has a reach of its own, and the air between two is a column that reaches less
        const reach = 0.62 + 0.42 * clamp(0.5 + 1.3 * (rollingGrain(seed + 2, off / tongue + 40, t * 0.55) - 0.5));
        const v = up / tall / reach;
        const d = 1 - r * Math.sqrt(r);
        const rough = Math.min(1.9, 0.2 + 1.55 * v + 0.6 * v * r) * eaten;
        const body = 0.98 * d + 0.55 * (1 - v) - 0.22 - 3.2 * Math.max(0, v - 1) - gate * (0.35 + 0.65 * Math.min(1, v * 2));
        // The core spans successive centres where the wind shifts the tongue sideways.
        let core = 0;
        if (windblown) {
          const below = middle[Math.max(0, up - 1)]!;
          const mid = middle[up]!;
          const edge = Math.max(0, x - Math.max(mid, below), Math.min(mid, below) - x);
          core = 0.66 - coreTaper * edge / half[up]! - 2.4 * Math.max(0, up / tall - 0.73);
        }
        // where even the noise's least bite leaves nothing
        if (body + rough * 0.171 <= 0 && core <= 0) continue;
        const warp = 0.5 * rollingGrain(seed + 6, off / 6, up / 9 - t * 1.5);
        const broad = rollingGrain(seed, off / thick + 11 + warp, (up - climb) / 15);
        const fine = rollingGrain(seed + 1, off / 1.9 + 3, (up - climb) / 6.5);
        const heat = Math.max(core, body - rough * (0.82 * clamp(0.5 + FLAME_CONTRAST * (broad - 0.5)) + 0.18 * fine - 0.12) * 1.42);
        if (heat <= 0) continue;
        lit = true;
        const high = up / 27;
        const edge = windblown ? RED : RIM;
        pixels[(foot - up) * width + x] = heat > 0.97 + 0.45 * high + cool ? PALE : heat > 0.62 + 0.22 * high + cool ? GOLD : heat > 0.21 + 0.5 * cool ? ORANGE : heat > 0.06 ? RED : edge;
      }
      if (lit) {
        first = Math.min(first, x);
        last = x;
      }
    }
    // The shaping passes only remove pixels, so they share the bounds of the original field.
    const upper = foot - top;
    // each mends what the other left: they only ever take pixels away, and two rounds nearly always settle it
    let round = 0;
    for (; round < 8; round++) {
      const joined = windblown && this.keepJoined(upper, first, last);
      const trimmed = this.trim(upper, first, last);
      const sloped = this.breakShoulders(upper, first, last);
      const retryTrim = trimmed && (windblown || round === 0);
      if (!this.breakLevels(upper, first, last) && !sloped && !joined && !retryTrim) break;
    }
    if (windblown && round === 8) this.keepJoined(upper, first, last);
    this.readShape(upper, first, last);
    this.layWood(wood, wood.drawings[drawing % wood.drawings.length]!, t, air.strength, low, air.burnt);
  }

  /**
   * The wood, and the flame's foot on it: over every column the flame goes down to the wood that is drawn there, dimmer at its root, and its tongues first show at heights of their own, some over the log and
   * some down its face. The gaps between the logs glow, and the wood chars from under the flame outward, with a glowing edge while it burns.
   */
  private layWood({ over, crest, gaps, burnt, chars }: FlameWood, drawn: Uint32Array, t: number, strength: number, low: number, charred: number): void {
    const { pixels, seed } = this;
    const hot = clamp(strength);
    // the coals go on a little after the last flame, and dim to nothing
    const spent = clamp((charred - 0.9) / 0.1);
    for (let x = 0; x < sheetWidth; x++) {
      const line = crest[x]!;
      if (line === sheetHeight) continue;
      const at = (y: number) => (y + TOP) * width + x + LEFT;
      // the flame that stands over this column: the first of the field's pixels above the wood or the field's own foot
      const above = burns(line) ? pixels[at(Math.min(line, WOOD_ROW) - 1)]! : 0;
      for (let y = CAMPFIRE_SPLIT.row; y < sheetHeight; y++) {
        const from = y * sheetWidth + x;
        if (y >= line) {
          const since = charred - chars[from]!;
          const coal = since > 0 || spent === 1;
          let texel = coal ? burnt[from]! : drawn[from]!;
          // where the wood fell in, the flame behind it shows
          if (coal && y < WOOD_ROW && above && texel >>> 24 < 255) texel = above;
          // coals in the burnt wood, breathing slowly, most of them where it burnt longest
          else if (coal && texel >>> 24 === 255) {
            const ember = grain(seed + 16, x / 2.6, y / 1.7 + t * 0.22) - 0.5 - 0.3 * chars[from]! - 0.4 * spent;
            if (ember > 0) texel = ember > 0.18 ? ORANGE : ember > 0.05 ? RED : RIM;
          }
          if (gaps[from]) {
            const glow = grain(seed + 14, x / 2.4, y / 1.8 + t * 1.3) + 0.35 * (hot - 1) - (gaps[from] === 1 ? 0.42 : 0) - 0.7 * spent;
            texel = glow > 0.72 ? GOLD : glow > 0.4 ? ORANGE : glow > 0.2 ? RED : glow > 0.1 ? RIM : coal ? texel : 0;
          } else if (coal && since < 0.035 && spent === 0 && drawn[from]) texel = RED;
          pixels[at(y)] = texel;
        } else if (y >= WOOD_ROW) pixels[at(y)] = above;

      }
      if (!above) {
        // no flame here: the wood's own edge is still alight where the drawings burn, unless it fell in
        const edge = line * sheetWidth + x;
        if (!(charred > chars[edge]! && burnt[edge]! >>> 24 < 255) && burns(line) && over[(line - 1) * sheetWidth + x] && line > CAMPFIRE_SPLIT.row && spent <= grain(seed + 15, x / 2.4, 0) * 0.9) pixels[at(line - 1)] = grain(seed + 14, x / 2.4, t) < 0.35 + 0.4 * hot ? RED : RIM;
        continue;
      }
      const root = (grain(seed + 13, x / 2.3, t * 0.8) - 0.5) * 2.6 * (1 - 0.5 * low);
      if (root > 0) {
        const up = Math.round(Math.min(1, root) * RISE);
        for (let k = 1; k <= up; k++) {
          const p = at(line - k);
          const was = pixels[p]!;
          if (was) pixels[p] = k === 1 ? RED : k < up || was === RED || was === RIM ? (was === RIM ? RIM : ORANGE) : was === PALE ? GOLD : was;
        }
      } else {
        const down = Math.round(Math.min(1, -root) * LICK * hot);
        for (let k = 0; k < down; k++) {
          const from = (line + k) * sheetWidth + x;
          if (!drawn[from] || gaps[from]) break;
          pixels[at(line + k)] = k === down - 1 ? RED : above === PALE && k < down - 2 ? GOLD : ORANGE;
        }
      }
    }
    // what fell in lies over the crest and beside the logs too
    if (charred > 0) for (let y = CAMPFIRE_SPLIT.row; y < sheetHeight; y++) for (let x = 0; x < sheetWidth; x++) {
      const from = y * sheetWidth + x, to = (y + TOP) * width + x + LEFT;
      if (y < crest[x]! && !pixels[to] && charred > chars[from]!) pixels[to] = burnt[from]!;
    }
  }

  /** A flame opens by a slope and never by a step: from the logs up, a row reaches at most a third (or 2 px) wider than the row under it, on the sides nearest that row's middle. */
  private trim(upper: number, start: number, end: number): boolean {
    const { pixels } = this;
    let cut = false;
    let left = 0, right = width - 1;
    for (let y = logRow; y >= upper; y--) {
      const row = y * width;
      let first = start, last = end;
      while (first <= end && !pixels[row + first]) first++;
      // a loose tip opens from what stood under it
      if (first > end) continue;
      while (!pixels[row + last]) last--;
      const under = right - left + 1;
      const most = under + Math.max(2, Math.floor(under * 0.34));
      while (last - first + 1 > most) {
        cut = true;
        if (left - first >= last - right) {
          pixels[row + first] = 0;
          while (!pixels[row + first]) first++;
        } else {
          pixels[row + last] = 0;
          while (!pixels[row + last]) last--;
        }
      }
      left = first;
      right = last;
    }
    return cut;
  }

  /** No level edge: a run of `LEVEL` pixels or more at one height gives up its end away from the middle line, so that edge falls away by steps. Tops from the top down, undersides from the foot up. */
  private breakLevels(upper: number, start: number, end: number): boolean {
    let cut = false;
    for (let y = upper; y < logRow; y++) cut = this.breakRow(y, -1, start, end) || cut;
    for (let y = logRow - 2; y >= upper; y--) cut = this.breakRow(y, 1, start, end) || cut;
    return cut;
  }

  private breakRow(y: number, side: -1 | 1, start: number, end: number): boolean {
    const { pixels } = this;
    const row = y * width, next = row + side * width;
    let run = 0, cut = false;
    for (let x = start; x <= end + 1; x++) {
      if (x <= end && pixels[row + x] && (y + side < 0 || !pixels[next + x])) {
        run++;
        continue;
      }
      if (run >= LEVEL) {
        cut = true;
        const from = x - run;
        const keep = 2 + Math.floor(fireNoise(this.seed + 11, from, y) * 2);
        if (from + run / 2 < this.middle[Math.max(0, foot - y)]!) pixels.fill(0, row + from, row + x - keep);
        else pixels.fill(0, row + from + keep, row + x);
      }
      run = 0;
    }
    return cut;
  }

  /** No square shoulder: tops that stand nearly level over `SHOULDER` columns fall away to both sides of their middle, as a tongue of its own does. */
  private breakShoulders(upper: number, start: number, end: number): boolean {
    const { pixels, tops } = this;
    for (let x = start; x <= end; x++) {
      let y = upper;
      while (y < logRow && !pixels[y * width + x]) y++;
      tops[x] = y < logRow - SHOULDER_FROM ? y : height;
    }
    let cut = false;
    for (let from = start; from + SHOULDER - 1 <= end; from++) {
      let high = height, low = 0, to = from;
      for (; to <= end && tops[to]! < height; to++) {
        const next = Math.min(high, tops[to]!), under = Math.max(low, tops[to]!);
        if (under - next > SHOULDER_STEP) break;
        high = next;
        low = under;
      }
      if (to - from < SHOULDER) continue;
      cut = true;
      const peak = (from + to - 1) / 2;
      for (let x = from; x < to; x++) {
        const down = Math.min(logRow, high + Math.round(Math.abs(x - peak) * 0.8));
        for (let y = tops[x]!; y < down; y++) pixels[y * width + x] = 0;
      }
      from = to - 1;
    }
    return cut;
  }

  /** A windblown tongue may slant by a pixel between rows, but must follow the flame back to the logs. */
  private keepJoined(upper: number, start: number, end: number): boolean {
    const { pixels } = this;
    let cut = false;
    for (let y = logRow - 2; y >= upper; y--) {
      const row = y * width, below = row + width;
      let x = start;
      while (x <= end) {
        while (x <= end && !pixels[row + x]) x++;
        const first = x;
        let joined = false;
        while (x <= end && pixels[row + x]) {
          joined ||= (x > start && !!pixels[below + x - 1]) || !!pixels[below + x] ||
            (x < end && !!pixels[below + x + 1]);
          x++;
        }
        if (!joined && x > first) {
          pixels.fill(0, row + first, row + x);
          cut = true;
        }
      }
    }
    return cut;
  }

  /** How big the flame stands, and its loose tip: the highest lit rows, with a dark row under them and flame again below it. */
  private readShape(upper: number, start: number, end: number): void {
    const { pixels } = this;
    this.tearX = this.tearY = this.seenTall = this.seenX = 0;
    this.smokeX = this.smokeUp = this.smokeTall = 0;
    let bodyTop = logRow, bodyMiddle = centre, lastLit = -2;
    let sum = 0, count = 0, left = width, right = -1;
    for (let y = upper; y < logRow; y++) {
      let across = 0, lit = 0;
      for (let x = start; x <= end; x++) if (pixels[y * width + x]) {
        across += x;
        lit++;
        if (x < left) left = x;
        if (x > right) right = x;
      }
      if (lit && !this.seenTall) {
        this.seenTall = logRow - y;
        this.seenX = across / lit + 0.5 - centre;
      }
      if (lit) {
        if (y > lastLit + 1) {
          bodyTop = y;
          bodyMiddle = across / lit;
        }
        lastLit = y;
      }
      if (this.tearY) continue;
      if (lit) {
        sum = across;
        count = lit;
      } else if (count) {
        this.tearX = sum / count;
        this.tearY = y - 1;
      }
    }
    // The last lit run is the body above the logs. A detached tongue
    // contributes to the visible height and tear, but cannot move this tip.
    if (lastLit >= 0) {
      this.smokeTall = logRow - bodyTop;
      const row = bodyTop + Math.min(lastLit - bodyTop, Math.floor(this.smokeTall * 0.24));
      let root = -width;
      for (let x = start; x <= end; x++) {
        if (pixels[row * width + x] && Math.abs(x - bodyMiddle) < Math.abs(root - bodyMiddle)) root = x;
      }
      this.smokeX = root + 0.5 - centre;
      this.smokeUp = logRow - row;
    }
    this.seenWide = Math.max(0, right - left + 1);
  }
}
