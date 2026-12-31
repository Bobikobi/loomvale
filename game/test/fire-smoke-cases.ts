import { newAir } from '../src/air';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { smokeShapes, smokeTexel, WISP_HEIGHT, WISP_WIDTH } from '../src/fire-smoke-atlas';
import { seeded } from '../src/flicker';
import { FlameLife } from '../src/flame-life';
import { CAMPFIRE_SPLIT } from '../src/effects';
import { FlameOutline, LIVE_FLAME } from '../src/flame-outline';
import { sheetWood } from './helpers/flame-sheet';
import { fireStrength } from '../src/fire-strength';
import { WindDrift, WindField, windSample, type WindWeather } from '../src/wind-field';

function airOf(sun: number, warm: number, strength: number, gustiness: number) {
  const air = newAir();
  Object.assign(air, { sun, warm, season: sun ? 2 : 0, dark: 1 - sun });
  Object.assign(air.wind, { strength, gustiness });
  return air;
}

export const smokeCases = [
  { label: 'Still cool night', air: airOf(0, -0.5, 0.05, 0.12), heat: 0.9 },
  { label: 'Warm noon, light wind', air: airOf(0.85, 0.65, 0.3, 0.35), heat: 0.9 },
  { label: 'Gusty wind 1.6', air: airOf(0.85, 0.65, 1.6, 0.85), heat: 0.9 },
  { label: 'After rain, wet and mist', air: Object.assign(airOf(0.36, 0.1, 0.3, 0.3), { mist: 0.8, wet: 0.92, cloud: 0.52 }), heat: 0.9 },
  { label: 'Storm 2.5 with rain', air: Object.assign(airOf(0.48, -0.03, 2.5, 0.95), { cloud: 1, rain: 0.95, wet: 0.85, charge: 0.9, gloom: 0.9, dark: 0.36 }), heat: 0.9 },
  { label: 'A log just fed at noon', air: airOf(0.85, 0.65, 0.3, 0.35), heat: 0.9, fed: true },
];

export const FIRE_X = 1536, FIRE_Y = 896;
export const FRAME = 1000 / 30;

export function flightSmoke(strength: number) {
  const smoke = newFireSmoke(seeded(19), true);
  smoke.air = airOf(0.6, 0.3, strength, 0.35);
  smoke.lean = strength;
  smoke.tipRise = 1;
  smoke.windAtHeight = () => strength;
  return smoke;
}

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;

export function flightProfile(strength: number) {
  const smoke = flightSmoke(strength);
  const rise: number[] = [], spread: number[] = [], width: number[] = [], lean: number[] = [];
  for (let frame = 0; frame <= 660; frame++) {
    const previous = smoke.wisps.map(p => ({ at: p.at, x: p.x }));
    stepFireSmoke(smoke, frame * 1000 / 60, SMOKE_FULL);
    if (frame < 360) continue;
    const visible = smoke.wisps.filter(p => p.alpha > 0.008);
    const top = Math.max(...visible.map(p => -p.y));
    const foot = visible.filter(p => -p.y > 1 && -p.y < 3);
    const upper = visible.filter(p => -p.y >= top * 2 / 3);
    if (foot.length === 0 || upper.length === 0) continue;
    rise.push(mean(upper.map(p => p.riseRate)) / mean(foot.map(p => p.riseRate)));
    const span = (p: typeof visible[number]) => 1 / Math.hypot(Math.cos(p.rotation) / p.width, Math.sin(p.rotation) / p.height);
    width.push(mean(upper.map(span)) / mean(foot.map(span)));
    const dx = mean(upper.map(p => p.x)) - mean(foot.map(p => p.x));
    const dy = mean(foot.map(p => p.y)) - mean(upper.map(p => p.y));
    lean.push(Math.atan2(dx, dy) * 180 / Math.PI);
    const speeds = upper.flatMap(p => {
      const before = previous[smoke.wisps.indexOf(p)]!;
      return before.at === p.at ? [(p.x - before.x) * 60] : [];
    });
    if (speeds.length > 1) spread.push((Math.max(...speeds) - Math.min(...speeds)) / Math.max(0.01, mean(speeds.map(Math.abs))));
  }
  return { rise: mean(rise), spread: mean(spread), width: mean(width), lean: mean(lean) };
}

export function flightStep() {
  const smoke = flightSmoke(0);
  for (let frame = 0; frame <= 360; frame++) stepFireSmoke(smoke, frame * 1000 / 60, SMOKE_FULL);
  const puff = smoke.wisps.filter(p => p.alpha > 0.015).reduce((high, p) => p.y < high.y ? p : high);
  const x = puff.x;
  const initial = puff.vx;
  smoke.windAtHeight = () => 1.45;
  stepFireSmoke(smoke, 6000, SMOKE_FULL);
  const instant = Math.abs(puff.x - x);
  stepFireSmoke(smoke, 6000 + 1000 / 60, SMOKE_FULL);
  const moved = Math.abs(puff.x - x);
  const speed = Math.max(Math.abs(initial), Math.abs(puff.vx));
  const beforeLongFrame = puff.x, beforeLongSpeed = puff.vx, born = puff.at, height = -puff.y;
  stepFireSmoke(smoke, 7000, SMOKE_FULL);
  return {
    instant, moved, speed, height, survived: puff.at === born,
    longMove: Math.abs(puff.x - beforeLongFrame), longSpeed: Math.max(Math.abs(beforeLongSpeed), Math.abs(puff.vx)),
  };
}

export function flightRateDifference() {
  const trace = (hz: number) => {
    const smoke = flightSmoke(1.45);
    const rows: { at: number; x: number; y: number }[][] = [];
    let time = 0;
    smoke.windAtHeight = (x, _y, height) => 1.45 + 0.27 * Math.sin(time / 650 - height / 42 + x / 20);
    for (let frame = 0; frame <= hz * 10; frame++) {
      time = frame * 1000 / hz;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      if (time < 5000 || frame % (hz / 10) !== 0) continue;
      rows.push(smoke.wisps.filter(p => p.at > -Infinity && !p.fragment).map(({ at, x, y }) => ({ at, x, y })));
    }
    return rows;
  };
  const fast = trace(120);
  const distances = trace(60).flatMap((row, i) => row.map(p => {
    const other = fast[i]!.reduce((best, q) => Math.abs(q.at - p.at) < Math.abs(best.at - p.at) ? q : best);
    return Math.hypot(p.x - other.x, p.y - other.y);
  }));
  return Math.sqrt(mean(distances.map(n => n * n)));
}

/** The sideways wind the hearth feels in the game, frame by frame. */
export function windAtHearth(): (seconds: number, wind: WindWeather, side?: number) => number {
  const field = new WindField(), travel = new WindDrift(), out = windSample();
  return (seconds, { strength, gustiness }, side = 1) => {
    const weather = { strength, gustiness, direction: side > 0 ? 0 : Math.PI };
    travel.at(seconds, weather);
    field.set(seconds, weather, travel.x, travel.y, undefined, 0, travel.breath);
    return field.at(FIRE_X, FIRE_Y, out).x;
  };
}

export function sampleSmoke(smoke: FireSmoke) {
  let height = 0, ink = 0, tone = 0, life = 0, lean = 0;
  for (const p of smoke.wisps) {
    const weight = p.alpha * p.width * p.height;
    if (weight === 0) continue;
    height = Math.max(height, -p.y + p.height / 2);
    life += weight * p.life / 1000;
    tone += weight * p.tone;
    lean += weight * Math.abs(p.x);
    ink += weight;
  }
  return { height, lean: lean / (ink || 1), life: life / (ink || 1), ink, tone: tone / (ink || 1) };
}

export function caseFrames(index: number, seed: number, visit: (smoke: FireSmoke, frame: number, gust: number) => void, frames = 360, side = 1, living = false) {
  const { air, heat, fed } = smokeCases[index]!;
  const smoke = newFireSmoke(seeded(seed));
  const wind = windAtHearth();
  const life = living ? new FlameLife(seed, CAMPFIRE_SPLIT.bands) : undefined;
  smoke.air = air;
  smoke.heat = heat;
  smoke.rain = air.rain;
  for (let frame = 0; frame < frames; frame++) {
    const time = frame * FRAME;
    smoke.sinceFeed = fed ? time : Infinity;
    smoke.lean = wind(time / 1000, air.wind, side);
    if (life) {
      life.step(time, smoke.lean, air.rain, fed ? Math.max(0, 1 - time / 4900) : 0);
      smoke.flame = life.heat;
      smoke.sink = life.sink;
    }
    stepFireSmoke(smoke, time, SMOKE_FULL);
    visit(smoke, frame, smoke.lean);
  }
}

export function flameBond() {
  const heat: number[] = [], born: number[] = [];
  const sinking: number[] = [], elsewhere: number[] = [];
  const previous: number[] = [];
  caseFrames(1, 19, (smoke) => {
    heat.push(smoke.flame);
    let ink = 0;
    for (const [i, p] of smoke.wisps.entries()) {
      const isNew = p.at !== previous[i];
      previous[i] = p.at;
      if (!isNew || p.at === -Infinity || p.at < 0 || p.fragment) continue;
      // Opacity times the nominal footprint at birth, before fading it in for drawing.
      const deposit = p.strength * p.size ** 2 * p.tall;
      ink += deposit;
      (smoke.sink > 0.4 ? sinking : elsewhere).push(deposit);
    }
    born.push(ink);
  }, 1800, 1, true);
  const windows = heat.slice(30, -30).map((level, i) => [level, born.slice(i + 31, i + 61).reduce((sum, n) => sum + n, 0)] as const);
  const avg = (i: 0 | 1) => windows.reduce((sum, row) => sum + row[i], 0) / windows.length;
  const mx = avg(0), my = avg(1);
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of windows) {
    xx += (x - mx) ** 2;
    yy += (y - my) ** 2;
    xy += (x - mx) * (y - my);
  }
  const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
  return { correlation: xy / Math.sqrt(xx * yy), sinkRatio: median(sinking) / median(elsewhere), puffs: sinking.length };
}

type Metrics = ReturnType<typeof sampleSmoke>;
export const keys = ['height', 'lean', 'life', 'ink', 'tone'] as const;

export function measureCases(seeds = 60) {
  return smokeCases.map((_, index) => {
    const samples: Metrics[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      caseFrames(index, seed, (s, f) => {
        if (f >= 30 && f <= (index === 5 ? 105 : 330) && f % 15 === 0) samples.push(sampleSmoke(s));
      });
    }
    return keys.map(key => {
      const values = samples.map(s => s[key]).sort((a, b) => a - b);
      return [0.1, 0.5, 0.9].map(q => values[Math.floor((values.length - 1) * q)]!) as [number, number, number];
    });
  });
}


export function airRelations([night, noon, gust, wet, storm, feed]: ReturnType<typeof measureCases>) {
  const median = (row: typeof noon, col: number) => row![col]![1];
  const width = (row: typeof noon, col: number) => row![col]![2] - row![col]![0];
  return [
    ...keys.map((key, i) => [`night ${key} range <= half gust`, width(night, i) <= width(gust, i) / 2] as const),
    ['night rises less', median(night, 0) < median(noon, 0)],
    ['gust leans farther', median(gust, 1) > median(noon, 1)],
    ['night lasts longer', median(night, 2) > median(noon, 2)],
    ['mist lasts longer', median(wet, 2) > median(noon, 2)],
    ['wet makes more ink', median(wet, 3) > median(noon, 3)],
    ['wet looks whiter', median(wet, 4) > median(noon, 4)],
    ['storm stays lower', median(storm, 0) < median(gust, 0)],
    ['storm fades sooner', median(storm, 2) < median(gust, 2)],
    ['new log makes more ink', median(feed, 3) > median(noon, 3)],
    ['new log looks darker', median(feed, 4) < median(noon, 4)],
  ] as const;
}

export function gustResponse(side: number) {
  const grass: number[] = [], foot: { frame: number; bend: number }[] = [];
  caseFrames(2, 19, (s, f, gust) => {
    grass[f] = gust;
    if (f < 30) return;
    const t = f * FRAME;
    const young = s.wisps.filter(p => p.alpha > 0 && t - p.at >= 120 && t - p.at <= 320);
    if (young.length > 0) foot.push({ frame: f, bend: mean(young.map(p => p.vx / p.speed)) });
  }, 360, side);
  const unit = mean(foot.map(({ frame }) => grass[frame]!)) / mean(foot.map(({ bend }) => bend));
  const errors = Array.from({ length: 16 }, (_, lag) =>
    foot.reduce((sum, { frame, bend }) => sum + (unit * bend - grass[frame - lag]!) ** 2, 0));
  const lag = errors.indexOf(Math.min(...errors));
  const followed = foot.filter(({ frame, bend }) => Math.sign(bend) === Math.sign(grass[frame - lag]!)).length;
  return {
    sameSide: foot.length >= 60 && followed >= 0.95 * foot.length,
    lagMs: lag * FRAME,
  };
}

export function weatherJump(seeds = 60) {
  let worst = { jump: 0, seed: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const smoke = newFireSmoke(seeded(seed));
    const wind = windAtHearth();
    let peak = 0, jump = 0, last = 0;
    for (let frame = 0; frame < 360; frame++) {
      const { air } = smokeCases[frame < 180 ? 1 : 4]!;
      const time = frame * FRAME;
      smoke.air = air;
      smoke.lean = wind(time / 1000, air.wind);
      smoke.rain = air.rain;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      const { ink } = sampleSmoke(smoke);
      peak = Math.max(peak, ink);
      if (frame > 0) jump = Math.max(jump, Math.abs(ink - last));
      last = ink;
    }
    if (jump / peak > worst.jump) worst = { jump: jump / peak, seed };
  }
  return worst;
}


/** The plume over a live flame of `fuel` logs, both in art px: medians over eight fires, the smoke where a stamp is at least 0.06 thick. */
export function plumeOver(fuel: number, { wind = 0.3, rain = 0 } = {}) {
  const rows: number[][] = [];
  for (let seed = 1; seed <= 8; seed++) {
    const strength = fireStrength(fuel);
    const life = new FlameLife(seed, CAMPFIRE_SPLIT.bands), flame = new FlameOutline(seed), smoke = newFireSmoke(seeded(seed));
    smoke.air = Object.assign(airOf(0.6, 0.3, wind, wind > 1 ? 0.8 : 0.35), { rain, wet: rain, cloud: rain });
    smoke.rain = rain;
    smoke.lean = wind;
    smoke.heat = 1;
    for (let frame = 0; frame < 360; frame++) {
      const time = 1000 + frame * FRAME;
      life.step(time, wind, rain, 0, strength);
      flame.step(time, { heat: life.heat, wind, rain, flare: 0, strength, wild: 1, burnt: 0 }, sheetWood, 0, () => {});
      [smoke.flame, smoke.sink, smoke.seenTall, smoke.seenWide] = [life.heat, life.sink, flame.seenTall / 4, flame.seenWide / 4];
      stepFireSmoke(smoke, time, SMOKE_FULL);
      if (frame < 120 || frame % 15) continue;
      let up = 0, left = Infinity, right = -Infinity, girth = 0, ink = 0, thickest = 0, near = 0, rise = 0;
      for (const p of smoke.wisps) {
        ink += p.alpha * p.width * p.height * 16;
        if (p.alpha < 0.06) continue;
        up = Math.max(up, 4 * (p.height / 2 - p.y));
        left = Math.min(left, 4 * (p.x - p.width / 2));
        right = Math.max(right, 4 * (p.x + p.width / 2));
        girth = Math.max(girth, 4 * p.width);
        thickest = Math.max(thickest, p.alpha);
        if (time - p.at < 700) {
          near += p.x;
          rise -= p.y;
        }
      }
      rows.push([flame.seenTall, flame.seenWide, up, Math.max(0, right - left), girth, ink, thickest, Math.atan2(near, rise) * 180 / Math.PI]);
    }
  }
  const [flameTall, flameWide, tall, wide, girth, ink, alpha, angle] = rows[0]!.map((_, i) => rows.map((row) => row[i]!).sort((a, b) => a - b)[rows.length >> 1]!) as [number, number, number, number, number, number, number, number];
  return { flameTall, flameWide, tall, wide, girth, ink, alpha, angle };
}

const stamps = smokeShapes(seeded(4199212839)).map((shape) => {
  const rgba = new Uint8ClampedArray(WISP_WIDTH * WISP_HEIGHT * 4);
  for (let y = 0; y < WISP_HEIGHT; y++) for (let x = 0; x < WISP_WIDTH; x++) {
    smokeTexel(shape, 2 * (x + 0.5) / WISP_WIDTH - 1, 2 * (y + 0.5) / WISP_HEIGHT - 1, rgba, (y * WISP_WIDTH + x) * 4);
  }
  return rgba;
});
/** art px a cell, and the picture's size in cells with the fire at its foot */
const CELL = 2, ACROSS = 200, DOWN = 120;

const cover = new Float32Array(ACROSS * DOWN);

/** How much every cell is hidden by the stamps laid over each other, with the plume's root at `x0`, `y0`, world px from the fire's foot. */
function layPlume(smoke: FireSmoke, x0: number, y0: number, target = cover, strongest?: Float32Array): Float32Array {
  const across = target.length / DOWN;
  target.fill(0);
  strongest?.fill(0);
  for (const p of smoke.wisps) {
    if (!(p.alpha > 0)) continue;
    const cx = across / 2 + (x0 + p.x) * 4 / CELL, cy = DOWN - 20 + (y0 + p.y) * 4 / CELL;
    const wide = p.width * 4 / CELL, tall = p.height * 4 / CELL, cos = Math.cos(p.rotation), sin = Math.sin(p.rotation);
    const reach = Math.hypot(wide, tall) / 2;
    for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(DOWN, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(across, cx + reach); x++) {
        const u = Math.floor((((x - cx) * cos + (y - cy) * sin) / wide * (p.mirror ? -1 : 1) + 0.5) * WISP_WIDTH);
        const v = Math.floor(((-(x - cx) * sin + (y - cy) * cos) / tall + 0.5) * WISP_HEIGHT);
        if (u < 0 || v < 0 || u >= WISP_WIDTH || v >= WISP_HEIGHT) continue;
        const at = y * across + x;
        const texel = (v * WISP_WIDTH + u) * 4 + 3;
        const first = p.alpha * (1 - p.blend) * stamps[p.shape]![texel]! / 255;
        const next = p.alpha * p.blend * stamps[p.shape + 1]![texel]! / 255;
        const alpha = 1 - (1 - first) * (1 - next);
        target[at] = 1 - (1 - target[at]!) * (1 - alpha);
        if (strongest) strongest[at] = Math.max(strongest[at]!, alpha);
      }
    }
  }
  return target;
}

/** The plume as it is seen, its stamps laid over each other: how much its densest 5 x 5 art px hide, and how thick the column is across its own length, art px. */
export function seenPlume(smoke: FireSmoke) {
  const cover = layPlume(smoke, 0, 0);
  let densest = 0, n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
  for (let y = 1; y < DOWN - 1; y++) for (let x = 1; x < ACROSS - 1; x++) {
    const at = y * ACROSS + x;
    if (cover[at]! < 0.12) continue;
    let near = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near += cover[at + j * ACROSS + i]! / 9;
    densest = Math.max(densest, near);
    n++;
    sx += x;
    sy += y;
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  if (n < 4) return { densest, thick: 0 };
  xx = xx / n - (sx / n) ** 2;
  yy = yy / n - (sy / n) ** 2;
  xy = xy / n - sx * sy / n / n;
  const least = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
  return { densest, thick: CELL * Math.sqrt(12 * Math.max(0, least)) };
}

/** A minute of a few fires, looked at four times a second: the middle and the worst moment. The flame is the one seen in the same second, so a tall flame that sinks is held against its own height. */
export function worstPlume(fuel: number, weather: { wind: number; gustiness: number; rain: number; storm: number }, seeds = 4, seconds = 60) {
  const densest: number[] = [], thick: number[] = [], beside: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const strength = fireStrength(fuel);
    const life = new FlameLife(seed, CAMPFIRE_SPLIT.bands), flame = new FlameOutline(seed), smoke = newFireSmoke(seeded(seed), true);
    const { wind, rain, storm } = weather;
    smoke.air = Object.assign(airOf(0.4, 0.3, wind, weather.gustiness), { rain, wet: rain, cloud: Math.max(rain, storm), charge: storm, gloom: storm });
    smoke.rain = rain;
    smoke.heat = 1;
    const blow = windAtHearth();
    let wide = 0;
    for (let frame = 0; frame < seconds * 30; frame++) {
      const time = 1000 + frame * FRAME;
      smoke.lean = blow(time / 1000, smoke.air.wind) * 0.57;
      life.step(time, smoke.lean, rain, 0, strength);
      flame.step(time, { heat: life.heat, wind: smoke.lean, rain, flare: 0, strength, wild: 1, burnt: 0 }, sheetWood, 0, () => {});
      [smoke.flame, smoke.sink, smoke.seenTall, smoke.seenWide] = [life.heat, life.sink, flame.seenTall / 4, flame.seenWide / 4];
      wide = wide ? wide + (flame.seenWide - wide) / 60 : flame.seenWide;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      if (frame < 60 || frame % 8) continue;
      const seen = seenPlume(smoke);
      densest.push(seen.densest);
      thick.push(seen.thick);
      beside.push(seen.thick / wide);
    }
  }
  const read = (list: number[]) => {
    list.sort((a, b) => a - b);
    return { middle: list[list.length >> 1]!, worst: list.at(-1)! };
  };
  return { densest: read(densest), thick: read(thick), beside: read(beside) };
}

/**
 * Where the smoke stands over the flame, art px, for a minute of a few fires. Of the smoke that shows (what the flame covers does not count):
 * `aside`, how far its middle in the first flame height over the tip lies from the tip, on the flame's width (a flame under 14 px, half a log in rain, counts as 14); `share`, how much of it all is in that height;
 * `join`, the worst gap from the tip to visible smoke; `gap`, the longest run of empty rows in the same window; `climb`, how much it climbs for one px it slides.
 */
export function overTheTip(fuel: number, weather: { wind: number; gustiness: number; rain: number; storm: number; direction: number }, seeds = 4, seconds = 60) {
  const lists = { aside: [] as number[], share: [] as number[], gap: [] as number[], climb: [] as number[] };
  let join = 0;
  const { wind, rain, storm, direction, gustiness } = weather;
  const { width, centre, split: { row: logs } } = LIVE_FLAME;
  for (let seed = 1; seed <= seeds; seed++) {
    const strength = fireStrength(fuel);
    const life = new FlameLife(seed, CAMPFIRE_SPLIT.bands), flame = new FlameOutline(seed), smoke = newFireSmoke(seeded(seed), true);
    smoke.air = Object.assign(airOf(0.4, 0.3, wind, gustiness), { rain, wet: rain, cloud: Math.max(rain, storm), charge: storm, gloom: storm });
    smoke.air.wind.direction = direction;
    smoke.rain = rain;
    smoke.heat = 1;
    const blow = windAtHearth();
    for (let frame = 0; frame < seconds * 30; frame++) {
      const time = 1000 + frame * FRAME;
      smoke.lean = blow(time / 1000, smoke.air.wind) * Math.cos(direction);
      life.step(time, smoke.lean, rain, 0, strength);
      flame.step(time, { heat: life.heat, wind: smoke.lean, rain, flare: 0, strength, wild: 1, burnt: 0 }, sheetWood, 0, () => {});
      [smoke.flame, smoke.sink, smoke.seenTall, smoke.seenWide] = [life.heat, life.sink, flame.seenTall / 4, flame.seenWide / 4];
      [smoke.x, smoke.y] = [flame.smokeX / 4, -flame.smokeUp / 4];
      smoke.tipRise = (flame.seenTall - flame.smokeUp) / 4;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      if (frame < 90) continue;
      const seen = layPlume(smoke, smoke.rootX, smoke.rootY);
      const tall = flame.seenTall;
      const first = DOWN - 21 - Math.floor(tall / CELL);
      let empty = Infinity;
      for (let y = first; y >= 0; y--) {
        const row = y * ACROSS;
        let x = 0;
        while (x < ACROSS && seen[row + x]! < 0.06) x++;
        if (x < ACROSS) {
          empty = (first - y) * CELL;
          break;
        }
      }
      join = Math.max(join, empty);
      if (frame % 8) continue;
      const lit = (x: number, up: number) => x >= 0 && x < width && up > 0 && up <= logs && flame.bytes[((logs - up) * width + x) * 4 + 3]! > 0;
      let tip = 0, n = 0;
      for (let up = tall; up > tall - 3; up--) for (let x = 0; x < width; x++) if (lit(x, up)) {
        tip += x - centre;
        n++;
      }
      tip /= n || 1;
      let all = 0, near = 0, side = 0, gap = 0, run = 0, stood = false, sx = 0, sy = 0;
      for (let y = DOWN - 1; y >= 0; y--) {
        const up = (DOWN - 20 - y) * CELL;
        let row = 0;
        for (let x = 0; x < ACROSS; x++) {
          const ink = seen[y * ACROSS + x]!, px = (x - ACROSS / 2) * CELL;
          if (ink < 0.06 || lit(px + centre, up)) continue;
          all += ink;
          sx += ink * (px - tip);
          sy += ink * (up - tall);
          if (up <= tall || up > tall * 2) continue;
          near += ink;
          side += ink * (px - tip);
          row = Math.max(row, ink);
        }
        if (up <= tall || up > tall * 2) continue;
        if (row > 0.1) {
          gap = Math.max(gap, run);
          run = 0;
          stood = true;
        } else run += CELL;
      }
      lists.aside.push(near ? Math.abs(side / near) / Math.max(14, flame.seenWide) : 9);
      lists.share.push(near / (all || 1));
      lists.gap.push(stood ? gap : tall);
      lists.climb.push(sy / Math.max(1, Math.abs(sx)));
    }
  }
  /** the middle moment, and the one that nine of ten are better than */
  const read = (list: number[], more: boolean) => {
    list.sort((a, b) => more ? b - a : a - b);
    return { middle: list[list.length >> 1]!, bad: list[Math.floor(list.length * 0.9)]! };
  };
  return { aside: read(lists.aside, false), share: read(lists.share, true), gap: read(lists.gap, false), climb: read(lists.climb, true), join };
}

/** Root opacity and its tail, measured on the layered stamps over a whole firing. */
export function smokeProfile(condition: 'fed' | 'dying' | 'steady' | 'wind' | 'storm' | 'rain' | 'mist', bandHeight = 8) {
  const smoke = newFireSmoke(seeded(5), true);
  const rain = condition === 'rain' ? 0.92 : 0;
  const wind = condition === 'storm' ? 2.5 : condition === 'wind' || rain ? 1.3 : 0;
  smoke.air = Object.assign(airOf(0.3, 0.1, wind, 0.35), {
    rain, wet: condition === 'mist' ? 0.8 : rain, mist: condition === 'mist' ? 0.8 : 0,
    charge: condition === 'storm' ? 0.9 : 0,
  });
  smoke.rain = rain;
  smoke.heat = condition === 'dying' ? 0.28 : 1;
  smoke.flame = condition === 'dying' ? 0.3 : 0.75;
  const rowsPerBand = bandHeight / CELL;
  const across = 3 * ACROSS; // include the far end of a plume laid over by a storm
  const profile = new Float32Array(across * DOWN);
  const strongest = new Float32Array(profile.length);
  const sums = new Float64Array(Math.ceil((DOWN - 19) / rowsPerBand));
  const single = new Float64Array(sums.length);
  let densest = 0, end = 0, frames = 0, root = 0, highest = 0;
  for (let frame = 0; frame < 360; frame++) {
    const time = frame * FRAME;
    smoke.sinceFeed = condition === 'fed' ? time % 5000 : Infinity;
    smoke.lean = wind;
    stepFireSmoke(smoke, time, SMOKE_FULL);
    for (const p of smoke.wisps) {
      if (p.life - (time - p.at) < 2 * FRAME) end = Math.max(end, p.alpha);
    }
    if (frame < 90 || frame % 3) continue;
    frames++;
    densest = Math.max(densest, seenPlume(smoke).densest);
    layPlume(smoke, 0, 0, profile, strongest);
    for (let i = 0; i <= DOWN - 20; i++) {
      const row = DOWN - 20 - i;
      const band = Math.floor(i / rowsPerBand);
      let peak = 0;
      for (let x = 0; x < across; x++) {
        const at = row * across + x;
        peak = Math.max(peak, profile[at]!);
        sums[band]! += profile[at]!;
        single[band]! += strongest[at]!;
      }
      if (i < 5) root += peak;
      if (peak > 0) highest = Math.max(highest, i);
    }
  }
  const bands = Array.from(sums.slice(0, Math.floor(highest / rowsPerBand) + 2), (sum, i) => ({
    opacity: sum / frames,
    single: single[i]! / frames,
    overlap: (sum - single[i]!) / frames,
  }));
  const peak = bands.reduce((best, band, i) => band.opacity > bands[best]!.opacity ? i : best, 0);
  return { root: root / (5 * frames), bands, peak, bandHeight: rowsPerBand * CELL, height: (highest + 1) * CELL, densest, end };
}
