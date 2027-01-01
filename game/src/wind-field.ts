/** Wind on the valley's ground. Public coordinates are art pixels, with screen Y down. */
export interface WindWeather {
  strength: number;
  /** Ground radians, towards rather than from. */
  direction: number;
  gustiness: number;
}

export interface WindSample {
  x: number;
  y: number;
  strength: number;
}

export const windSample = (): WindSample => ({ x: 0, y: 0, strength: 0 });
export type WindWeatherAt = (seconds: number, out: WindWeather) => void;
export type WindAt = (x: number, y: number, out: WindSample) => WindSample;
export interface WindReader {
  readonly active: boolean;
  at(x: number, y: number, out: WindSample): WindSample;
}

export const FIGURE_ART = 64 * 0.594;
export const WIND_DEPTH = 0.5;

/** A higher layer reads farther along the same travelling ground gust. Coordinates and height are art px. */
export function windAtHeight(field: WindReader, x: number, y: number, height: number, direction: number, out: WindSample): number {
  const reach = 2.4 * height;
  const sample = field.at(x + reach * Math.cos(direction), y + reach * WIND_DEPTH * Math.sin(direction), out);
  return sample.x * (1 + 0.32 * height / (height + 30));
}

const UP = 0.87;
const TAU = 2 * Math.PI;
const CELL = 4;
const SLOT = 1.5;
const PAST = 8;
const PAD = 10;
/** one list asks for PAST + 3 slots in a row; the ring holds them all at once */
const SLOTS_KEPT = 16;

interface WindTuning {
  speed: number; often: number; width: number; travel: number; rise: number; fall: number; settle: number;
  lean: number; spread: number; wander: number; press: number; shake: number; breath: number; uneven: number;
}

const light: WindTuning = { speed: 1.15, often: 11, width: 4.4, travel: 7, rise: .95, fall: 2.4, settle: 4.2, lean: .84, spread: 36, wander: 38, press: 0, shake: 0, breath: .6, uneven: .25 };
const medium: WindTuning = { speed: 2.5, often: 34, width: 3.3, travel: 8, rise: .42, fall: 1.10, settle: 1.95, lean: 1, spread: 9, wander: 10, press: 0, shake: 0, breath: 1, uneven: .25 };
const gale: WindTuning = { speed: 5, often: 40, width: 4.2, travel: 14, rise: .22, fall: .70, settle: 1.15, lean: 2.35, spread: 5, wander: 7, press: .62, shake: .17, breath: 1.8, uneven: .35 };
const tuningKeys = Object.keys(light) as (keyof WindTuning)[];

export function windTuning(strength: number, out: WindTuning): WindTuning {
  const first = strength <= 1 ? light : medium;
  const last = strength <= 1 ? medium : gale;
  const t = strength <= 1 ? Math.max(0, (strength - .35) / .65) : Math.min(1, (strength - 1) / 1.5);
  for (const key of tuningKeys) out[key] = first[key] + (last[key] - first[key]) * t;
  const calm = Math.max(0, Math.min(1, strength / .35));
  out.often *= calm;
  out.lean *= calm;
  return out;
}

function hash(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function ease(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

/**
 * The everyday wind: broad soft fronts pass over the land, each long across the wind, and between them all but nothing stirs. Lengths are figure heights: `apart` from one front to the next along
 * the wind, `bow` how far a front's line bends over `span` of its length. `fall` and `rise` are the shares of `apart` a usual front's trailing and leading edge take, `long` its whole length; what
 * is left of `apart` rests. No two fronts are as long (`lengths`, times the usual) nor stand as far apart (`gaps`), so nothing swings to a beat, but every `few` of them take the same ground.
 * `rest` and `full` are the bend between fronts and at the height of one. The fronts lie across one of `sides` fixed bearings, the first at `slant`: a line that turned with the wind would sweep
 * over far ground at every degree. Where the weather blows between two of them, in the middle `turn` of the way, one set fades into the other. From an everyday wind's lean to a storm's (`gale`)
 * they give way to the gusts below.
 */
export const WIND_FRONTS = { apart: 7.5, bow: 0.6, span: 5, slant: 0.24, sides: 8, turn: 0.24, rise: 0.24, fall: 0.46, long: 0.74, few: 4, lengths: [0.65, 1.35], gaps: [0.15, 2.15], rest: 0.04, full: 0.72, gale: [1.1, 1.7] } as const;

/** The gusts' share of a wind that leans things this far: 0 while fronts alone pass, 1 in a gale. */
export function galeShare(lean: number): number {
  const [from, to] = WIND_FRONTS.gale;
  return ease((lean - from) / (to - from));
}

/** The fronts of one stretch of ground, `few` of them: where each begins and how long it is, shares of `apart`. */
class Stretch {
  private n = NaN;
  private side = NaN;
  private readonly from = new Float64Array(WIND_FRONTS.few);
  private readonly long = new Float64Array(WIND_FRONTS.few);

  /** How far a front of this bearing is over a place `at` along it: 0 between two, 1 at the height of one. */
  over(at: number, side: number): number {
    const f = WIND_FRONTS, n = Math.floor(at / f.few);
    if (n !== this.n || side !== this.side) this.lay(n, side);
    const q = at - n * f.few;
    let i = f.few - 1;
    while (i > 0 && q < this.from[i]!) i--;
    const p = (q - this.from[i]!) / this.long[i]! * f.long;
    return p <= 0 || p >= f.long ? 0 : ease(p / f.fall) * (1 - ease((p - f.long + f.rise) / f.rise));
  }

  private lay(n: number, side: number): void {
    const { few, long, lengths, gaps } = WIND_FRONTS;
    this.n = n;
    this.side = side;
    const seed = Math.imul(n, 73856093) ^ Math.imul(side + 1, 19349663);
    let longs = 0, rests = 0;
    for (let i = 0; i < few; i++) {
      longs += this.long[i] = lengths[0] + (lengths[1] - lengths[0]) * hash(seed + i);
      rests += this.from[i] = gaps[0] + (gaps[1] - gaps[0]) * hash(seed + few + i) ** 2;
    }
    let at = 0;
    for (let i = 0; i < few; i++) {
      at += this.from[i]! * few * (1 - long) / rests;
      this.from[i] = at;
      at += this.long[i] = this.long[i]! * few * long / longs;
    }
  }
}

/** How far a place lies along a bearing's fronts, in `apart`s, the bow of their line in it. */
function frontWay(x: number, y: number, c: number, s: number): number {
  const f = WIND_FRONTS;
  return (x * c + y * s + f.bow * Math.sin((y * c - x * s) / f.span)) / f.apart;
}

function heading(time: number, direction: number, wander: number): number {
  return direction + (Math.PI / 180) * wander * (.65 * Math.sin(TAU * time / 19 + 3) + .35 * Math.sin(TAU * time / 7.7 + 6.3));
}

interface Gust {
  x: number; y: number; time: number; c: number; s: number; speed: number; width: number; travel: number;
  rise: number; fall: number; settle: number; power: number; bow: number;
}

class Gusts {
  readonly items: Gust[];

  constructor(cellsAcross: number) {
    this.items = Array.from({ length: cellsAcross ** 2 * (PAST + 2) }, () => ({
      x: 0, y: 0, time: 0, c: 0, s: 0, width: 0, speed: 0, travel: 0, rise: 0, fall: 0, settle: 0, power: 0, bow: 0,
    }));
  }

  count = 0;
  x0 = Infinity;
  y0 = Infinity;
  x1 = -Infinity;
  y1 = -Infinity;
  slot = -Infinity;
}

/** Reusable scratch. Candidate patches are a cache of the same hash query used for any point. */
export class WindField implements WindReader {
  private weather: WindWeather = { strength: 0, direction: 0, gustiness: 0 };
  /** the weather at each slot's first moment, kept while the slot is asked for: a list built again (a new slot, a walk) asks the sky for the new slot only */
  private readonly slots = Array.from({ length: SLOTS_KEPT }, () => ({ slot: NaN, weather: { strength: 0, direction: 0, gustiness: 0 } }));
  private readonly birthTuning = { ...light };
  private source?: WindWeatherAt;
  private readonly view = new Gusts(Math.ceil((WIND_TEXTURE_SIDE * WIND_STEP_X / FIGURE_ART + 2 * PAD) / CELL) + 4);
  private readonly point = new Gusts(Math.ceil(2 * PAD / CELL) + 4);
  private readonly tuning = { ...light };
  private time = 0;
  private breath = 0;
  private dx = 0;
  private dy = 0;
  private c = 1;
  private s = 0;
  private revision = -1;
  /** the gusts' share of the wind now, and the two bearings the fronts stand across, with the second's share */
  private gale = 0;
  private side = 0;
  private c0 = 1;
  private s0 = 0;
  private c1 = 1;
  private s1 = 0;
  private turned = 0;
  /** one for each of the two bearings a wind stands between, which are neighbours: by the bearing's odd or even number */
  private readonly stretches = [new Stretch(), new Stretch()] as const;
  /** the fronts' bend at the grid's points */
  private readonly bends = new Float32Array(WIND_TEXTURE_SIDE ** 2);

  get active(): boolean { return this.weather.strength > 0; }

  /** Blade-local sway uniforms, kept on the same clock and drift as the field. */
  bladeUniforms(way: Float32Array, pose: Float32Array): void {
    way[0] = this.c;
    way[1] = this.s;
    way[2] = this.breath % TAU;
    way[3] = this.tuning.lean;
    pose[0] = this.dx;
    pose[1] = this.dy;
    pose[2] = this.tuning.shake;
    pose[3] = 0;
  }

  /** Drift is accumulated ground travel in figure heights. The optional weather query is evaluated at birth, in world seconds. */
  set(time: number, weather: WindWeather, driftX: number, driftY: number, source?: WindWeatherAt, revision = 0, breathTime?: number): void {
    if (source !== this.source || revision !== this.revision || (!source &&
      (weather.strength !== this.weather.strength || weather.direction !== this.weather.direction || weather.gustiness !== this.weather.gustiness))) {
      this.view.slot = this.point.slot = -Infinity;
      for (const kept of this.slots) kept.slot = NaN;
    }
    this.source = source;
    this.revision = revision;
    this.weather.strength = weather.strength;
    this.weather.direction = weather.direction;
    this.weather.gustiness = weather.gustiness;
    this.time = time;
    this.dx = driftX;
    this.dy = driftY;
    windTuning(weather.strength, this.tuning);
    this.breath = breathTime ?? time * this.tuning.breath;
    const way = heading(time, weather.direction, this.tuning.wander);
    this.c = Math.cos(way);
    this.s = Math.sin(way);
    this.gale = galeShare(this.tuning.lean);
    const f = WIND_FRONTS, step = TAU / f.sides;
    const at = (weather.direction - f.slant) / step, low = Math.floor(at);
    this.side = ((low % f.sides) + f.sides) % f.sides;
    this.turned = ease((at - low - .5) / f.turn + .5);
    const a = f.slant + this.side * step;
    this.c0 = Math.cos(a);
    this.s0 = Math.sin(a);
    this.c1 = Math.cos(a + step);
    this.s1 = Math.sin(a + step);
  }

  private over(at: number, side: number): number {
    return this.stretches[side & 1]!.over(at, side);
  }

  /** The bend the everyday wind's fronts ask for at a place, figure heights on the ground. */
  private front(x: number, y: number): number {
    const f = WIND_FRONTS, t = this.turned;
    const ax = x - this.dx, ay = y - this.dy;
    const over = (t < 1 ? (1 - t) * this.over(frontWay(ax, ay, this.c0, this.s0), this.side) : 0)
      + (t > 0 ? t * this.over(frontWay(ax, ay, this.c1, this.s1), (this.side + 1) % f.sides) : 0);
    return Math.min(1, this.tuning.lean) * (f.rest + (f.full - f.rest) * over);
  }

  private slotWeather(i: number, source: WindWeatherAt): WindWeather {
    const kept = this.slots[((i % SLOTS_KEPT) + SLOTS_KEPT) % SLOTS_KEPT]!;
    if (kept.slot !== i) {
      kept.slot = i;
      source(i * SLOT, kept.weather);
    }
    return kept.weather;
  }

  private prepare(list: Gusts, x0: number, y0: number, x1: number, y1: number): Gusts {
    const slot = Math.floor(this.time / SLOT);
    if (list.slot === slot && x0 >= list.x0 && y0 >= list.y0 && x1 <= list.x1 && y1 <= list.y1) return list;
    list.slot = slot;
    list.count = 0;
    list.x0 = Math.floor(x0 / CELL) * CELL;
    list.y0 = Math.floor(y0 / CELL) * CELL;
    list.x1 = Math.ceil(x1 / CELL) * CELL + CELL;
    list.y1 = Math.ceil(y1 / CELL) * CELL + CELL;
    const left = Math.floor((list.x0 - PAD) / CELL);
    const right = Math.floor((list.x1 + PAD) / CELL);
    const top = Math.floor((list.y0 - PAD) / CELL);
    const bottom = Math.floor((list.y1 + PAD) / CELL);
    for (let i = slot - PAST; i <= slot + 1; i++) {
      const weather = this.source ? this.slotWeather(i, this.source) : this.weather;
      const w = windTuning(weather.strength, this.birthTuning);
      const turn = this.source ? this.slotWeather(i + 1, this.source).direction - weather.direction : 0;
      const turnArc = Math.atan2(Math.sin(turn), Math.cos(turn));
      const chance = w.often * CELL * CELL * SLOT / (60 * w.width * .62 * w.travel);
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const seed = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(i, 83492791);
          if (hash(seed) >= chance) continue;
          const bornInSlot = hash(seed + 1);
          const t = (i + bornInSlot) * SLOT;
          const speed = w.speed * (.84 + .32 * hash(seed + 2));
          if (t + w.travel / speed + w.settle <= slot * SLOT) continue;
          const g = list.items[list.count]!;
          g.speed = speed;
          const spread = Math.max(-1.8, Math.min(1.8, (hash(seed + 3) + hash(seed + 4) + hash(seed + 5) - 1.5) * 2));
          const way = heading(t, weather.direction + bornInSlot * turnArc, w.wander) + spread * w.spread * (Math.PI / 180);
          g.x = (x + hash(seed + 6)) * CELL;
          g.y = (y + hash(seed + 7)) * CELL;
          g.time = t;
          g.c = Math.cos(way);
          g.s = Math.sin(way);
          g.width = w.width * (.75 + .5 * hash(seed + 8));
          g.power = 1 - w.uneven * Math.max(0, Math.min(2, .5 + weather.gustiness)) * hash(seed + 9);
          g.bow = .05 + .09 * hash(seed + 10);
          g.travel = w.travel;
          g.rise = w.rise;
          g.fall = w.fall;
          g.settle = w.settle;
          list.count++;
        }
      }
    }
    return list;
  }

  /** `front` over the whole lattice, into `bends`: the line's bow carried along each row. */
  private layFronts(width: number, height: number, x0: number, y0: number, dx: number, dy: number): void {
    const f = WIND_FRONTS, bends = this.bends;
    bends.fill(0, 0, width * height);
    for (let k = 0; k < 2; k++) {
      const share = k ? this.turned : 1 - this.turned;
      if (!share) continue;
      const side = (this.side + k) % f.sides, c = k ? this.c1 : this.c0, s = k ? this.s1 : this.s0;
      const step = c * dx, turn = -s * dx / f.span, ds = Math.sin(turn), dc = Math.cos(turn);
      for (let row = 0, j = 0; row < height; row++) {
        const ax = x0 - this.dx, ay = y0 + row * dy - this.dy;
        const angle = (ay * c - ax * s) / f.span;
        let along = ax * c + ay * s, sn = Math.sin(angle), cs = Math.cos(angle);
        for (let col = 0; col < width; col++, j++, along += step) {
          bends[j] = bends[j]! + share * this.over((along + f.bow * sn) / f.apart, side);
          const next = sn * dc + cs * ds;
          cs = cs * dc - sn * ds;
          sn = next;
        }
      }
    }
    const most = Math.min(1, this.tuning.lean), low = most * f.rest, more = most * (f.full - f.rest);
    for (let j = 0; j < width * height; j++) bends[j] = low + more * bends[j]!;
  }

  /** Finishes the patch average with three swells advected over fixed ground coordinates, and lays the everyday wind's fronts (`front`, their bend here) under it by the gusts' share. */
  private finish(front: number, sx: number, sy: number, total: number, out: WindSample, s1: number, s2: number, s3: number): WindSample {
    const w = this.tuning;
    const div = Math.max(1, total);
    let vx = sx / div, vy = sy / div;
    if (w.press > 0) {
      const hold = w.press * (1 + .24 * s1 + .15 * s2 + .20 * s3) * (1 - Math.min(1, Math.sqrt(vx * vx + vy * vy)));
      const turn = .122 * (s1 - s3) * .5;
      vx += hold * (this.c - this.s * turn);
      vy += hold * (this.s + this.c * turn);
    }
    const gusts = w.lean * this.gale, fronts = front * (1 - this.gale);
    out.x = vx * gusts + this.c * fronts;
    out.y = vy * gusts + this.s * fronts;
    out.strength = Math.sqrt(out.x * out.x + out.y * out.y);
    return out;
  }

  at(artX: number, artY: number, out: WindSample): WindSample {
    if (!this.active) {
      out.x = out.y = out.strength = 0;
      return out;
    }
    const x = artX / FIGURE_ART, y = artY / (FIGURE_ART * WIND_DEPTH);
    const front = this.gale < 1 ? this.front(x, y) : 0;
    if (!this.gale) return this.finish(front, 0, 0, 0, out, 0, 0, 0);
    const list = this.view.slot === Math.floor(this.time / SLOT) && x >= this.view.x0 && y >= this.view.y0 && x <= this.view.x1 && y <= this.view.y1
      ? this.view : this.prepare(this.point, x, y, x, y);
    let sx = 0, sy = 0, total = 0;
    for (let i = 0; i < list.count; i++) {
      const g = list.items[i]!;
      const since = this.time - g.time;
      if (since <= 0 || since >= g.travel / g.speed + g.settle) continue;
      const dx = x - g.x, dy = y - g.y;
      const v = -g.s * dx + g.c * dy;
      if (Math.abs(v) >= g.width * .5) continue;
      const u = g.c * dx + g.s * dy + g.bow * v * v;
      const weight = patchWeight(g, u, v);
      if (!weight) continue;
      const age = since - (u + g.travel * .5) / g.speed;
      const pulse = pulseOf(g, age);
      const push = weight * g.power * (pulse - rebound(g, age));
      sx += push * g.c;
      sy += push * g.s;
      total += weight * pulse;
    }
    const ax = x - this.dx, ay = y - this.dy;
    return this.finish(front, sx, sy, total, out,
      this.tuning.press ? Math.sin(TAU * (ax + .22 * ay) / 6.1 + 1.3 * Math.sin(ay / 1.7)) : 0,
      this.tuning.press ? Math.sin(TAU * (ax - .35 * ay) / 3.7 + 1.1 * Math.sin(ay / 2.6)) : 0,
      this.tuning.press ? Math.sin(TAU * (ax + .7 * ay) / 10.7 + .8 * Math.sin(ay / 3.9)) : 0);
  }

  /** Rasterise each live patch only over the part of the lattice its pulse can reach. */
  fill(grid: WindGrid): void {
    const { width, height, xs, ys, weights, left, top } = grid;
    const n = width * height;
    const out = grid.scratch;
    const x0 = left / FIGURE_ART, y0 = top / (FIGURE_ART * WIND_DEPTH);
    const dx = WIND_STEP_X / FIGURE_ART, dy = WIND_STEP_Y / (FIGURE_ART * WIND_DEPTH);
    if (this.active && !this.gale) {
      this.layFronts(width, height, x0, y0, dx, dy);
      for (let j = 0; j < n; j++) {
        this.finish(this.bends[j]!, 0, 0, 0, out, 0, 0, 0);
        grid.pack(j, out.x, out.y, out.strength);
      }
      return;
    }
    xs.fill(0, 0, n);
    ys.fill(0, 0, n);
    weights.fill(0, 0, n);
    if (!this.active) {
      grid.packCalm(n);
      return;
    }
    const list = this.prepare(this.view, x0, y0, x0 + (width - 1) * dx, y0 + (height - 1) * dy);
    for (let i = 0; i < list.count; i++) {
      const g = list.items[i]!;
      const since = this.time - g.time;
      if (since <= 0 || since >= g.travel / g.speed + g.settle) continue;
      const vMax = g.width * .5;
      const u0 = Math.max(-g.travel * .5, (since - g.settle) * g.speed - g.travel * .5) - g.bow * vMax * vMax;
      const u1 = Math.min(g.travel * .5, (since + g.rise) * g.speed - g.travel * .5);
      const lowX = g.x + Math.min(g.c * u0, g.c * u1) - Math.abs(g.s) * vMax;
      const highX = g.x + Math.max(g.c * u0, g.c * u1) + Math.abs(g.s) * vMax;
      const lowY = g.y + Math.min(g.s * u0, g.s * u1) - Math.abs(g.c) * vMax;
      const highY = g.y + Math.max(g.s * u0, g.s * u1) + Math.abs(g.c) * vMax;
      const a = Math.max(0, Math.ceil((lowX - x0) / dx));
      const b = Math.min(width - 1, Math.floor((highX - x0) / dx));
      const c = Math.max(0, Math.ceil((lowY - y0) / dy));
      const d = Math.min(height - 1, Math.floor((highY - y0) / dy));
      for (let row = c; row <= d; row++) {
        const py = y0 + dy * row - g.y;
        for (let col = a; col <= b; col++) {
          const px = x0 + dx * col - g.x;
          const v = -g.s * px + g.c * py;
          if (Math.abs(v) >= vMax) continue;
          const u = g.c * px + g.s * py + g.bow * v * v;
          const weight = patchWeight(g, u, v);
          if (!weight) continue;
          const age = since - (u + g.travel * .5) / g.speed;
          const pulse = pulseOf(g, age);
          const push = weight * g.power * (pulse - rebound(g, age));
          const j = row * width + col;
          xs[j] = xs[j]! + push * g.c;
          ys[j] = ys[j]! + push * g.s;
          weights[j] = weights[j]! + weight * pulse;
        }
      }
    }
    const fronts = this.gale < 1;
    if (fronts) this.layFronts(width, height, x0, y0, dx, dy);
    const k1 = TAU / 6.1, k2 = TAU / 3.7, k3 = TAU / 10.7;
    const dc1 = Math.cos(k1 * dx), dc2 = Math.cos(k2 * dx), dc3 = Math.cos(k3 * dx);
    const ds1 = Math.sin(k1 * dx), ds2 = Math.sin(k2 * dx), ds3 = Math.sin(k3 * dx);
    const x = x0 - this.dx;
    for (let row = 0, j = 0; row < height; row++) {
      const y = y0 + row * dy - this.dy;
      const r1 = (x + y * .22) * k1 + 1.3 * Math.sin(y / 1.7);
      const r2 = (x - y * .35) * k2 + 1.1 * Math.sin(y / 2.6);
      const r3 = (x + y * .7) * k3 + .8 * Math.sin(y / 3.9);
      let s1 = Math.sin(r1), s2 = Math.sin(r2), s3 = Math.sin(r3);
      let c1 = Math.cos(r1), c2 = Math.cos(r2), c3 = Math.cos(r3);
      for (let col = 0; col < width; col++, j++) {
        this.finish(fronts ? this.bends[j]! : 0, xs[j]!, ys[j]!, weights[j]!, out, s1, s2, s3);
        grid.pack(j, out.x, out.y, out.strength);
        const next1 = s1 * dc1 + c1 * ds1, next2 = s2 * dc2 + c2 * ds2, next3 = s3 * dc3 + c3 * ds3;
        c1 = c1 * dc1 - s1 * ds1;
        c2 = c2 * dc2 - s2 * ds2;
        c3 = c3 * dc3 - s3 * ds3;
        s1 = next1;
        s2 = next2;
        s3 = next3;
      }
    }
  }

  /** Ground lean and projected rise for the existing blade height and reach. */
  pose(artX: number, artY: number, height: number, reach: number, phase: number, out: WindSample): WindSample {
    return this.poseSample(artX, artY, height, reach, phase, this.at(artX, artY, out));
  }

  poseSample(artX: number, artY: number, height: number, reach: number, phase: number, out: WindSample): WindSample {
    const w = this.tuning;
    const strength = out.strength / Math.max(.001, w.lean);
    const idle = w.lean > 0
      ? Math.min(.85, reach * .07) * Math.sin(phase + this.breath)
        + reach * w.shake * (.35 + .65 * strength) * Math.sin(TAU * ((artX / FIGURE_ART - this.dx) + .43 * (artY / (FIGURE_ART * WIND_DEPTH) - this.dy)) / .7 + .9 * phase)
      : 0;
    const x = out.x * reach + idle * this.c;
    const y = out.y * reach + idle * this.s;
    const length = height / UP;
    const radius = Math.sqrt(x * x + y * y);
    const f = Math.min(1, reach / Math.max(.001, radius), .9 * length / Math.max(.001, radius));
    out.x = x * f;
    out.y = y * f * WIND_DEPTH;
    out.strength = Math.max(.1 * height, UP * Math.sqrt(length * length - (radius * f) ** 2) - out.y);
    return out;
  }
}

function patchWeight(g: Gust, u: number, v: number): number {
  const travel = g.travel * .5 - Math.abs(u);
  return travel <= 0 ? 0 : ease((g.width * .5 - Math.abs(v)) / (.36 * g.width)) * ease(travel / (.24 * g.travel));
}

function pulseOf(g: Gust, age: number): number {
  return ease(Math.min((age + g.rise) / g.rise, (g.fall - age) / g.fall));
}

function rebound(g: Gust, age: number): number {
  if (age <= g.fall || age >= g.settle) return 0;
  const t = (age - g.fall) / (g.settle - g.fall);
  const swell = 4 * t * (1 - t);
  return .11 * swell * swell;
}

export const WIND_STEP_X = 32;
export const WIND_STEP_Y = 16;
export const WIND_TEXTURE_SIDE = 128;
const PACK_SCALE = 8192;
const PACK_ZERO = 32768;
const SIZE = WIND_TEXTURE_SIDE ** 2;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Same lattice on both sides of the upload. The caller owns the sampling scratch. */
export class WindGrid implements WindReader {
  readonly xs = new Float32Array(SIZE);
  readonly ys = new Float32Array(SIZE);
  readonly weights = new Float32Array(SIZE);
  readonly rgba = new Uint8Array(SIZE * 4);
  readonly scratch = windSample();
  /** Texture origin (art px) and populated dimensions (texels). */
  readonly box = new Float32Array(4);
  left = 0;
  top = 0;
  width = 0;
  height = 0;
  mean = 0;
  span = 0;
  peak = 0;
  total = 0;

  constructor(readonly field: WindField) {}

  get active(): boolean { return this.field.active; }

  build(left: number, top: number, right: number, bottom: number): void {
    this.left = (Math.floor(left / WIND_STEP_X) - 2) * WIND_STEP_X;
    this.top = (Math.floor(top / WIND_STEP_Y) - 2) * WIND_STEP_Y;
    this.width = Math.min(WIND_TEXTURE_SIDE, Math.ceil((right - this.left) / WIND_STEP_X) + 3);
    this.height = Math.min(WIND_TEXTURE_SIDE, Math.ceil((bottom - this.top) / WIND_STEP_Y) + 3);
    this.box[0] = this.left;
    this.box[1] = this.top;
    this.box[2] = this.width;
    this.box[3] = this.height;
    this.peak = this.total = 0;
    this.field.fill(this);
    this.mean = this.total / (this.width * this.height);
    this.span = Math.max(this.mean, this.peak - this.mean);
  }

  pack(j: number, x: number, y: number, strength: number): void {
    this.xs[j] = x;
    this.ys[j] = y;
    this.weights[j] = strength;
    this.total += strength;
    if (strength > this.peak) this.peak = strength;
    const px = Math.round(x * PACK_SCALE) + PACK_ZERO, py = Math.round(y * PACK_SCALE) + PACK_ZERO;
    const i = 4 * j;
    this.rgba[i] = px >> 8;
    this.rgba[i + 1] = px;
    this.rgba[i + 2] = py >> 8;
    this.rgba[i + 3] = py;
  }

  packCalm(n: number): void {
    for (let j = 0; j < 4 * n; j += 4) {
      this.rgba[j] = this.rgba[j + 2] = 128;
      this.rgba[j + 1] = this.rgba[j + 3] = 0;
    }
  }

  at(x: number, y: number, out: WindSample): WindSample {
    if (this.width < 2 || this.height < 2) return this.field.at(x, y, out);
    // past the view a reader feels the wind at the view's rim, as the shader does (WIND_GLSL): nobody sees it, and a point of its own would search the gusts again
    const gx = Math.max(0, Math.min(this.width - 1.001, (x - this.left) / WIND_STEP_X)), gy = Math.max(0, Math.min(this.height - 1.001, (y - this.top) / WIND_STEP_Y));
    const i = Math.floor(gx), j = Math.floor(gy);
    const tx = gx - i, ty = gy - j;
    const a = j * this.width + i, b = a + this.width;
    out.x = this.read(this.xs, a, b, tx, ty);
    out.y = this.read(this.ys, a, b, tx, ty);
    out.strength = this.read(this.weights, a, b, tx, ty);
    return out;
  }

  private read(data: Float32Array, a: number, b: number, x: number, y: number): number {
    return mix(mix(data[a]!, data[a + 1]!, x), mix(data[b]!, data[b + 1]!, x), y);
  }
}

/** Upload to an RGBA8 texture with NEAREST and set uWindBox to the grid's box. */
export const WIND_GLSL = `
uniform highp sampler2D uWindField;
uniform highp vec4 uWindBox;
vec2 windTexel(vec2 cell) {
  vec4 p = texture2D(uWindField, (cell + 0.5) / ${WIND_TEXTURE_SIDE}.0) * 255.0;
  return (vec2(dot(p.rg, vec2(256.0, 1.0)), dot(p.ba, vec2(256.0, 1.0))) - ${PACK_ZERO}.0) / ${PACK_SCALE}.0;
}
vec2 windAt(vec2 artPx) {
  vec2 g = clamp((artPx - uWindBox.xy) / vec2(${WIND_STEP_X}.0, ${WIND_STEP_Y}.0), vec2(0.0), max(vec2(0.0), uWindBox.zw - 1.001));
  vec2 i = floor(g), f = fract(g);
  return mix(mix(windTexel(i), windTexel(i + vec2(1, 0)), f.x),
             mix(windTexel(i + vec2(0, 1)), windTexel(i + vec2(1)), f.x), f.y);
}`;

/** Seconds of past weather a drift counts at most when it begins: a game day. An old save opens as fast as a new one. */
const CATCH_UP = 1200;

/** The past is counted a minute at a time, so a load or a jump of the clock, long or short, asks the sky for 80 moments at most in its one frame. */
const COARSE = 60;

/** Integral of the regional weather on the world clock, in ground figure heights. It begins at the last whole `CATCH_UP`; a game that goes on keeps its own count past the next one.
 * Whole seconds are cached. The fractional part uses the same segment whichever frame asks.
 */
export class WindDrift {
  x = 0;
  y = 0;
  breath = 0;
  private tick = 0;
  private baseX = 0;
  private baseY = 0;
  private baseBreath = 0;
  private vx = 0;
  private vy = 0;
  private readonly weather: WindWeather = { strength: 0, direction: 0, gustiness: 0 };
  private readonly tuning = { ...light };
  private source?: WindWeatherAt;
  private revision = -1;

  private velocity(t: number, current: WindWeather, source?: WindWeatherAt, span = 1): void {
    const w = source ? this.weather : current;
    source?.(t + span / 2, w);
    windTuning(w.strength, this.tuning);
    const v = this.tuning.speed * Math.min(1, w.strength / .35);
    this.vx = v * Math.cos(w.direction);
    this.vy = v * Math.sin(w.direction);
  }

  at(time: number, current: WindWeather, source?: WindWeatherAt, revision = 0): void {
    const end = Math.max(0, Math.floor(time));
    if (!source) {
      this.velocity(time, current);
      this.x = this.vx * time;
      this.y = this.vy * time;
      this.breath = this.tuning.breath * time;
      return;
    }
    const anew = this.source !== source || this.revision !== revision || end < this.tick || end - this.tick > CATCH_UP;
    if (anew) {
      this.source = source;
      this.revision = revision;
      this.tick = Math.floor(end / CATCH_UP) * CATCH_UP;
      this.baseX = this.baseY = this.baseBreath = 0;
    }
    if (anew || end - this.tick >= COARSE) {
      for (; this.tick + COARSE <= end; this.tick += COARSE) {
        this.velocity(this.tick, current, source, COARSE);
        this.baseX += this.vx * COARSE;
        this.baseY += this.vy * COARSE;
        this.baseBreath += this.tuning.breath * COARSE;
      }
      this.velocity(this.tick, current, source);
    }
    while (this.tick < end) {
      this.baseX += this.vx;
      this.baseY += this.vy;
      this.baseBreath += this.tuning.breath;
      this.velocity(++this.tick, current, source);
    }
    const phase = time - end;
    this.x = this.baseX + this.vx * phase;
    this.y = this.baseY + this.vy * phase;
    this.breath = this.baseBreath + this.tuning.breath * phase;
  }
}
