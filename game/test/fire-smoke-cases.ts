import { newAir } from '../src/air';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { FlameLife } from '../src/flame-life';
import { CAMPFIRE_SPLIT } from '../src/effects';
import { FlameOutline } from '../src/flame-outline';
import { sheetWood } from './helpers/flame-sheet';
import { fireStrength } from '../src/fire-strength';
import { WindDrift, WindField, windSample, type WindWeather } from '../src/wind-field';
import { median, paintSmoke, readPicture, smokePicture } from './fire-smoke-picture';

function airOf(sun: number, warm: number, strength: number, gustiness: number) {
  const air = newAir();
  Object.assign(air, { sun, warm, season: sun ? 2 : 0, dark: 1 - sun });
  Object.assign(air.wind, { strength, gustiness });
  return air;
}

export const smokeCases = [
  { air: airOf(0, -0.5, 0.05, 0.12) },
  { air: airOf(0.85, 0.65, 0.3, 0.35) },
  { air: airOf(0.85, 0.65, 1.6, 0.85) },
  { air: Object.assign(airOf(0.36, 0.1, 0.3, 0.3), { mist: 0.8, wet: 0.92, cloud: 0.52 }) },
  { air: Object.assign(airOf(0.48, -0.03, 2.5, 0.95), { cloud: 1, rain: 0.95, wet: 0.85, charge: 0.9, gloom: 0.9, dark: 0.36 }) },
  { air: airOf(0.85, 0.65, 0.3, 0.35), fed: true },
];

const FIRE_X = 1536, FIRE_Y = 896;
export const FRAME = 1000 / 30;

export function windAtHearth(): (seconds: number, wind: WindWeather, side?: number) => number {
  const field = new WindField(), travel = new WindDrift(), out = windSample();
  return (seconds, { strength, gustiness }, side = 1) => {
    const weather = { strength, gustiness, direction: side > 0 ? 0 : Math.PI };
    travel.at(seconds, weather);
    field.set(seconds, weather, travel.x, travel.y, undefined, 0, travel.breath);
    return field.at(FIRE_X, FIRE_Y, out).x;
  };
}

export function firePicture() {
  return smokePicture({ width: 168, height: 124, x: 64, y: 107 }, 2);
}

export function caseFrames(index: number, seed: number, visit: (smoke: FireSmoke, frame: number, gust: number) => void, frames = 360, side = 1, living = false) {
  const { air, fed } = smokeCases[index]!;
  const smoke = newFireSmoke(seeded(seed));
  const wind = windAtHearth();
  const life = living ? new FlameLife(seed, CAMPFIRE_SPLIT.bands) : undefined;
  smoke.air = air;
  smoke.rain = air.rain;
  for (let frame = 0; frame < frames; frame++) {
    const time = frame * FRAME;
    smoke.sinceFeed = fed ? time % 5000 : Infinity;
    smoke.lean = wind(time / 1000, air.wind, side);
    if (life) {
      life.step(time, smoke.lean, air.rain, 0);
      smoke.flame = life.heat;
      smoke.sink = life.sink;
    }
    stepFireSmoke(smoke, time, SMOKE_FULL);
    visit(smoke, frame, smoke.lean);
  }
}

export function sampleSmoke(smoke: FireSmoke, picture: ReturnType<typeof firePicture>, firstHeight?: number) {
  paintSmoke(picture, smoke);
  const tipX = smoke.x * 4, tipY = 4 * (-(smoke.y - (smoke.tipRise ?? 0)));
  return readPicture(picture, tipX, tipY, 8, firstHeight);
}

export function mean(values: number[]) {
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

export function percentile(values: number[], share: number) {
  return values.sort((a, b) => a - b)[Math.floor((values.length - 1) * share)]!;
}

export function weatherPictures() {
  const picture = firePicture();
  return smokeCases.map((_, index) => {
    const rows: ReturnType<typeof sampleSmoke>[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      caseFrames(index, seed, (smoke, frame) => {
        if (frame >= 60 && frame % 15 === 0) rows.push(sampleSmoke(smoke, picture));
      });
    }
    const by = (key: keyof Pick<typeof rows[number], 'reach' | 'side' | 'grey' | 'ink'>) => median(rows.map(r => r[key]));
    const sides = rows.map(r => r.side);
    return { reach: by('reach'), lean: by('side'), grey: by('grey'), ink: by('ink'),
      spread: percentile(sides, 0.9) - percentile(sides, 0.1) };
  });
}

type Weather = { wind: number; rain: number; gustiness?: number; storm?: number; direction?: number };

function burningFrames(fuel: number, { wind, rain, gustiness = 0.35, storm = 0, direction = 0 }: Weather,
  seeds: number, seconds: number, visit: (smoke: FireSmoke, outline: FlameOutline, frame: number) => void) {
  const strength = fireStrength(fuel);
  for (let seed = 1; seed <= seeds; seed++) {
    const life = new FlameLife(seed, CAMPFIRE_SPLIT.bands), outline = new FlameOutline(seed);
    const smoke = newFireSmoke(seeded(seed), true);
    smoke.air = Object.assign(airOf(0.6, 0.3, wind, gustiness), { rain, wet: rain, cloud: Math.max(rain, storm), charge: storm, gloom: storm });
    smoke.rain = rain;
    smoke.heat = 1;
    const blow = windAtHearth();
    for (let frame = 0; frame < seconds * 30; frame++) {
      const time = 1000 + frame * FRAME;
      smoke.lean = blow(time / 1000, smoke.air.wind) * Math.cos(direction);
      life.step(time, smoke.lean, rain, 0, strength);
      outline.step(time, { heat: life.heat, wind: smoke.lean, rain, flare: 0, strength, wild: 1, burnt: 0 }, sheetWood, 0, () => {});
      smoke.flame = life.heat;
      smoke.sink = life.sink;
      smoke.seenTall = outline.smokeTall / 4;
      smoke.seenWide = outline.seenWide / 4;
      smoke.x = outline.smokeX / 4;
      smoke.y = -outline.smokeUp / 4;
      smoke.tipRise = (outline.smokeTall - outline.smokeUp) / 4;
      stepFireSmoke(smoke, time, SMOKE_FULL);
      if (frame >= 90) visit(smoke, outline, frame);
    }
  }
}

export function plumeOver(fuel: number, { wind = 0.3, rain = 0 } = {}) {
  const picture = firePicture();
  const rows: ReturnType<typeof sampleSmoke>[] = [];
  burningFrames(fuel, { wind, rain }, 8, 12, (smoke, _flame, frame) => {
    if (frame % 15 === 0) rows.push(sampleSmoke(smoke, picture));
  });
  return { tall: median(rows.map(r => r.reach)), girth: median(rows.map(r => r.thick)),
    ink: median(rows.map(r => r.ink)), alpha: median(rows.map(r => r.densest)) };
}

export function worstPlume(fuel: number, weather: Weather) {
  const picture = firePicture();
  const rows: { densest: number; thick: number; beside: number }[] = [];
  burningFrames(fuel, weather, 4, 60, (smoke, flame, frame) => {
    if (frame % 8 !== 0) return;
    paintSmoke(picture, smoke);
    const { alpha, width, height, cell } = picture;
    let densest = 0, n = 0, xSum = 0, ySum = 0, x2 = 0, y2 = 0, xy = 0;
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      if (alpha[at]! < 0.12) continue;
      let near = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near += alpha[at + dy * width + dx]! / 9;
      densest = Math.max(densest, near);
      n++;
      xSum += x;
      ySum += y;
      x2 += x * x;
      y2 += y * y;
      xy += x * y;
    }
    const xx = x2 / n - (xSum / n) ** 2;
    const yy = y2 / n - (ySum / n) ** 2;
    const cross = xy / n - xSum * ySum / n ** 2;
    const least = (xx + yy) / 2 - Math.hypot((xx - yy) / 2, cross);
    const thick = n < 4 ? 0 : cell * Math.sqrt(12 * Math.max(0, least));
    rows.push({ densest, thick, beside: thick / Math.max(14, flame.seenWide) });
  });
  const worst = (key: keyof typeof rows[number]) => Math.max(...rows.map(r => r[key]));
  return { densest: worst('densest'), thick: worst('thick'), beside: worst('beside') };
}

export function overTheTip(fuel: number, weather: Weather) {
  const picture = firePicture();
  const rows: { aside: number; share: number; gap: number; climb: number }[] = [];
  burningFrames(fuel, weather, 4, 60, (smoke, flame, frame) => {
    if (frame % 8 !== 0) return;
    const seen = sampleSmoke(smoke, picture, flame.smokeTall);
    rows.push({ aside: Math.abs(seen.nearSide) / Math.max(14, flame.seenWide),
      share: seen.near / (seen.ink || 1), gap: seen.gap, climb: seen.climb });
  });
  const read = (key: keyof typeof rows[number], q: number) => percentile(rows.map(r => r[key]), q);
  return { aside: read('aside', 0.9), share: read('share', 0.5), gap: read('gap', 0.9), climb: read('climb', 0.5) };
}

export function smokeProfile(condition: 'fed' | 'dying' | 'steady' | 'wind' | 'storm' | 'rain' | 'mist', bandHeight = 8) {
  const smoke = newFireSmoke(seeded(5), true), picture = firePicture();
  const rain = condition === 'rain' ? 0.92 : 0;
  const wind = condition === 'storm' ? 2.5 : condition === 'wind' || rain ? 1.3 : 0;
  smoke.air = Object.assign(airOf(0.3, 0.1, wind, 0.35), {
    rain, wet: condition === 'mist' ? 0.8 : rain, mist: condition === 'mist' ? 0.8 : 0,
    charge: condition === 'storm' ? 0.9 : 0,
  });
  smoke.rain = rain;
  smoke.heat = condition === 'dying' ? 0.28 : 1;
  smoke.flame = condition === 'dying' ? 0.3 : 0.75;
  const sums = new Float64Array(Math.ceil(picture.y * picture.cell / bandHeight));
  let densest = 0, frames = 0, root = 0, highest = 0;
  for (let frame = 0; frame < 360; frame++) {
    const time = frame * FRAME;
    smoke.sinceFeed = condition === 'fed' ? time % 5000 : Infinity;
    smoke.lean = wind;
    stepFireSmoke(smoke, time, SMOKE_FULL);
    if (frame < 90 || frame % 3) continue;
    if (condition === 'fed' && (smoke.sinceFeed < 330 || smoke.sinceFeed > 1360)) continue;
    frames++;
    paintSmoke(picture, smoke);
    const { alpha, width, y, cell } = picture;
    for (let row = y - 1; row >= 0; row--) {
      const rise = (y - row - 0.5) * cell;
      let peak = 0;
      for (let x = 0; x < width; x++) {
        const a = alpha[row * width + x]!;
        sums[Math.floor(rise / bandHeight)]! += a * cell * cell;
        peak = Math.max(peak, a);
      }
      densest = Math.max(densest, peak);
      if (rise < 10) root += peak;
      if (peak > 0) highest = Math.max(highest, rise + cell / 2);
    }
  }
  const bands = Array.from(sums.slice(0, Math.ceil(highest / bandHeight) + 1), sum => sum / frames);
  const peak = bands.indexOf(Math.max(...bands));
  return { root: root / (5 * frames), bands, peak, bandHeight, height: highest, densest };
}
