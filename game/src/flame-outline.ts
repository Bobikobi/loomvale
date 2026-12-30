import { CAMPFIRE_SPLIT, EFFECTS } from './effects';
import { FLAME_LIFE_LOOK } from './flame-life';

/**
 * The flame of a fire in the open: one heat for every pixel from its foot to its tip, drawn anew on each step. The heat falls with the distance from a middle line that sways and leans, and a field of
 * noise that climbs eats it, more the higher and the farther out. Its tongues, its holes and the tips that come loose are only what the field gives, so their number is never set. The wood is the sheet's own.
 */

const [sheetWidth, sheetHeight] = EFFECTS.campfire.frame;
const [sheetCentre, sheetPivot] = EFFECTS.campfire.pivot;
/** Wide and tall enough for a full storm on three logs and a fed one: the sheet's frame stands in it at `LEFT`, `TOP`. */
const width = 112, height = 88;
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
const CLIMB = 15;
/** how much deeper than plain noise the gaps between the tongues are cut */
const CONTRAST = 1.15;
/** the longest level run of its edge, art px, plus one */
const LEVEL = 4;
/** a shoulder: this many columns side by side whose tops stand within `SHOULDER_STEP` of each other, over this height from the logs */
const SHOULDER = 8, SHOULDER_STEP = 2, SHOULDER_FROM = 5;
/** how far the wind lays it over in a storm, px aside for a px up; a light wind already takes a good part of it, as it does of the smoke */
const LEAN = 0.9, LEAN_POWER = 0.65;

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function fireNoise(seed: number, x: number, y = 0): number {
  let n = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function grain(seed: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  return mix(mix(fireNoise(seed, i, j), fireNoise(seed, i + 1, j), u),
    mix(fireNoise(seed, i, j + 1), fireNoise(seed, i + 1, j + 1), u), v);
}

/** The sheet's wood: its drawings, and the pixels between the logs where at least half of them burn over the wood. */
export interface FlameWood {
  drawings: Uint32Array[];
  over: Uint8Array;
}

/** Reads the wood off the sheet's drawings (one frame's RGBA each): the flame over it is left out down to `WOOD_ROW`. */
export function flameWood(frames: readonly Uint8ClampedArray[]): FlameWood {
  const flame = new Set<number>([RIM, RED, ORANGE, GOLD, PALE]);
  const over = new Uint8Array(sheetWidth * sheetHeight);
  const drawings = frames.map((data) => {
    const pixels = new Uint32Array(data.slice().buffer);
    for (let i = 0; i < sheetWidth * WOOD_ROW; i++) {
      if (!flame.has(pixels[i]!)) continue;
      over[i]!++;
      pixels[i] = 0;
    }
    return pixels;
  });
  for (let i = 0; i < over.length; i++) over[i] = Number(over[i]! * 2 >= frames.length);
  return { drawings, over };
}

export interface FlameAir {
  heat: number;
  /** px of wind at its place, signed: 2.5 is a storm */
  wind: number;
  rain: number;
  flare: number;
  strength: number;
  wild: number;
  /** 0 on its wood; over 0 it burns on the bare ash, redder */
  cold: number;
}

/** One picture per visible fire. Its clock is independent of the render frame rate. */
export class FlameOutline {
  readonly bytes = new Uint8ClampedArray(width * height * 4);
  private readonly pixels = new Uint32Array(this.bytes.buffer);
  /** by the height over the foot: the middle line, half the width, and how much the noise eats at the middle */
  private readonly middle = new Float32Array(height);
  private readonly half = new Float32Array(height);
  private readonly feet = new Int16Array(width);
  /** the row of every column's top, `height` where nothing is lit */
  private readonly tops = new Int16Array(width);
  private beat = -Infinity;
  private lastTime = -Infinity;
  /** the gust and the rain it burns in, eased, and how far the wind has carried its noise past still air's climb */
  private gust = 0;
  private wet = 0;
  private carried = 0;
  revision = 0;
  /** a tip that has come loose: the middle of its lowest row, 0 when none is */
  tearX = 0;
  tearY = 0;
  /** where the smoke leaves the flame, from the middle of the line the logs begin on */
  smokeX = 0;
  smokeUp = 0;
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
    const { seed, pixels, middle, half, feet } = this;
    const t = time / 1000;
    const gap = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    const ease = 1 - Math.exp(-gap / 260);
    this.gust = mix(this.gust, Math.max(-1, Math.min(1, air.wind / 2.5)) * air.wild, ease);
    this.wet = mix(this.wet, clamp(air.rain) * air.wild, ease);
    const { gust, wet } = this;
    const wind = Math.abs(gust);
    // a held page or a visit indoors is not a gust that blew all that time
    this.carried += CLIMB * 0.5 * wind * Math.min(gap, 250) / 1000;
    const climb = t * CLIMB + this.carried;

    const cold = air.cold > 0;
    const low = Math.max(air.cold, clamp((0.6 - air.strength) / 0.3));
    const beat = grain(seed + 9, t * 2, 0);
    const size = Math.max(0.12 * clamp(air.strength * 20), Math.pow(Math.max(0, air.strength), 0.9));
    const tall = Math.max(0.01, (29.5 + 6 * beat + 4 * air.heat) * size * (1 - 0.2 * wet) * (1 - 0.2 * wind) * (1 + 0.14 * air.flare * (1 - 0.5 * wind)) + 4 * low * clamp(air.strength * 20));
    const wide = (13.2 * Math.pow(Math.max(0.01, air.strength), 0.4) + 7 * low) * (1 - 0.12 * wet) * (1 + 0.12 * air.flare) * (1 + 0.2 * wind);
    const top = Math.min(foot, Math.ceil(tall * 1.5));
    const lean = Math.sign(gust) * LEAN * Math.pow(wind, LEAN_POWER);
    for (let up = 0; up <= top; up++) {
      const v = up / tall;
      const sway = (grain(seed + 4, up / 15 - t, 3) - 0.5) * 10 * Math.min(1, v) * (1 - 0.6 * low);
      middle[up] = centre + lean * up + sway;
      const shoulder = v < 0.12 ? 0.86 + 0.14 * Math.sin((v / 0.12) * Math.PI / 2) : 1;
      half[up] = wide * shoulder * Math.pow(clamp(1 - (Math.max(v, 0.12) - 0.12) / 1.05), 0.85) + 0.001;
    }
    for (let x = 0; x < width; x++) {
      const side = x + 0.5 - centre;
      // on the bare ash each little flame has its own foot among the burnt wood, higher to the sides as the ash's far rim is
      feet[x] = cold ? logRow - 1 - Math.floor(Math.abs(side) * 0.16 + 3 * grain(seed + 12, side / 7, 0)) : foot;
    }
    const smokeAt = Math.min(top, Math.round(0.42 * tall));
    this.smokeX = middle[smokeAt]! - centre;
    this.smokeUp = Math.max(1, smokeAt - (cold ? 0 : foot - logRow));

    pixels.fill(0);
    // a hot fire is paler, a cool one redder: by where the sheet's colours change, never by another colour
    const cool = 0.16 * (0.5 - air.heat) + 0.3 * low;
    // a tongue's thickness is read level, and a leaning one is thinner than it reads
    const thick = 2.9 * (1 + 0.45 * wind);
    const tongue = 3.7 * (1 + 0.45 * wind);
    const eaten = 1 + 0.3 * wind + 0.12 * wet;
    for (let x = 0; x < width; x++) {
      const base = feet[x]!;
      const gate = low > 0 ? low * 2.2 * smooth(clamp(2.4 * grain(seed + 7, (x - centre) / 2.7, t * 0.6) - 0.6)) : 0;
      for (let up = 0; up <= top; up++) {
        const off = x - middle[up]!;
        const r = Math.abs(off) / half[up]!;
        if (r > 2) continue;
        // each tongue has a reach of its own, and the air between two is a column that reaches less
        const reach = 0.62 + 0.42 * clamp(0.5 + 1.3 * (grain(seed + 2, off / tongue + 40, t * 0.55) - 0.5));
        const v = up / tall / reach;
        const d = 1 - r * Math.sqrt(r);
        const rough = Math.min(1.9, 0.2 + 1.55 * v + 0.6 * v * r) * eaten;
        const body = 0.98 * d + 0.55 * (1 - v) - 0.22 - 3.2 * Math.max(0, v - 1) - gate * (cold ? 1 : 0.35 + 0.65 * Math.min(1, v * 2));
        // where even the noise's least bite leaves nothing
        if (body + rough * 0.171 <= 0) continue;
        const warp = 0.5 * grain(seed + 6, up / 9 - t * 1.5, off / 6);
        const broad = grain(seed, off / thick + 11 + warp, (up - climb) / 15);
        const fine = grain(seed + 1, off / 1.9 + 3, (up - climb * 1.15) / 6.5);
        const heat = body - rough * (0.74 * clamp(0.5 + CONTRAST * (broad - 0.5)) + 0.26 * fine - 0.12) * 1.42;
        if (heat <= 0) continue;
        const high = up / 27;
        pixels[(base - up) * width + x] = heat > 0.97 + 0.45 * high + cool ? PALE : heat > 0.62 + 0.22 * high + cool ? GOLD : heat > 0.21 + 0.5 * cool ? ORANGE : heat > 0.06 ? RED : RIM;
      }
    }
    // each mends what the other left: they only ever take pixels away, and two rounds nearly always settle it
    for (let round = 0; round < 8; round++) {
      const trimmed = !cold && this.trim();
      const sloped = this.breakShoulders();
      if (!this.breakLevels() && !sloped && (round > 0 || !trimmed)) break;
    }
    this.readShape();
    if (cold) return;
    const drawn = wood.drawings[drawing % wood.drawings.length]!;
    for (let y = CAMPFIRE_SPLIT.row; y < sheetHeight; y++) for (let x = 0; x < sheetWidth; x++) {
      const from = y * sheetWidth + x;
      const at = (y + TOP) * width + x + LEFT;
      if (y >= WOOD_ROW) pixels[at] = drawn[from]!;
      else if (drawn[from] && !(wood.over[from] && pixels[at] && pixels[at] !== RIM && pixels[at] !== RED)) pixels[at] = drawn[from]!;
    }
  }

  /** A flame opens by a slope and never by a step: from the logs up, a row reaches at most a third (or 2 px) wider than the row under it, on the sides nearest that row's middle. */
  private trim(): boolean {
    const { pixels } = this;
    let cut = false;
    let left = 0, right = width - 1;
    for (let y = logRow; y >= 0; y--) {
      const row = y * width;
      let first = 0, last = width - 1;
      while (first < width && !pixels[row + first]) first++;
      // a loose tip opens from what stood under it
      if (first === width) continue;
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
  private breakLevels(): boolean {
    let cut = false;
    for (let y = 0; y < logRow; y++) cut = this.breakRow(y, -1) || cut;
    for (let y = logRow - 2; y >= 0; y--) cut = this.breakRow(y, 1) || cut;
    return cut;
  }

  private breakRow(y: number, side: -1 | 1): boolean {
    const { pixels } = this;
    const row = y * width, next = row + side * width;
    let run = 0, cut = false;
    for (let x = 0; x <= width; x++) {
      if (x < width && pixels[row + x] && (y + side < 0 || !pixels[next + x])) {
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
  private breakShoulders(): boolean {
    const { pixels, tops } = this;
    for (let x = 0; x < width; x++) {
      let y = 0;
      while (y < logRow && !pixels[y * width + x]) y++;
      tops[x] = y < logRow - SHOULDER_FROM ? y : height;
    }
    let cut = false;
    for (let from = 0; from + SHOULDER <= width; from++) {
      let high = height, low = 0, to = from;
      for (; to < width && tops[to]! < height; to++) {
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

  /** How big the flame stands, and its loose tip: the highest lit rows, with a dark row under them and flame again below it. */
  private readShape(): void {
    const { pixels } = this;
    this.tearX = this.tearY = this.seenTall = this.seenX = 0;
    let sum = 0, count = 0, left = width, right = -1;
    for (let y = 0; y < logRow; y++) {
      let across = 0, lit = 0;
      for (let x = 0; x < width; x++) if (pixels[y * width + x]) {
        across += x;
        lit++;
        if (x < left) left = x;
        if (x > right) right = x;
      }
      if (lit && !this.seenTall) {
        this.seenTall = logRow - y;
        this.seenX = across / lit + 0.5 - centre;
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
    this.seenWide = Math.max(0, right - left + 1);
  }
}
