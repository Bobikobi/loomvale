import { expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, SMOKE_LITE, smokeTint, stepFireSmoke } from '../src/fire-smoke';
import { smokeAtlasBaker, WISP_COLUMNS, WISP_COUNT, WISP_HEIGHT, WISP_WIDTH, wispBounds } from '../src/fire-smoke-atlas';
import { seeded } from '../src/flicker';
import { FIRE_WIDTH, paintSmoke, plumePicture } from './fire-smoke-picture';

const stamps: Uint8ClampedArray[] = [];
const rgba = new Uint8ClampedArray(WISP_WIDTH * WISP_HEIGHT * 4);
const bake = smokeAtlasBaker(seeded(4199212839), rgba, frame => { stamps[frame] = rgba.slice(); });
while (!bake()) { /* finish the atlas without waiting for a browser frame */ }
const trims = stamps.map(wispBounds);

const pictures = new Map<string, ReturnType<typeof plumePicture>>();
function picture(wind: number, hz: number, cap = SMOKE_FULL) {
  const key = [wind, hz, cap].join('/');
  const existing = pictures.get(key);
  if (existing) return existing;
  const result = plumePicture(newFireSmoke, stepFireSmoke, (smoke, pixels) =>
    paintSmoke(pixels, stamps, WISP_WIDTH, WISP_HEIGHT, smoke.wisps,
      i => smokeTint(smoke.wisps[i]!, smoke.air.dark, smoke.glow), trims), wind, hz, cap);
  pictures.set(key, result);
  return result;
}

const rates = [60, 120];
const modes = [SMOKE_FULL, SMOKE_LITE];
const fixtures = modes.flatMap(cap => rates.map(hz => [cap, hz] as const));

it.each(fixtures)('opens into separated bands in calm air with %i puffs at %i Hz', (cap, hz) => {
  const calm = picture(0, hz, cap);
  console.info({ calm });
  expect(calm.frames).toBeGreaterThanOrEqual(20);
  expect.soft(calm.open / calm.foot).toBeGreaterThanOrEqual(2.5);
  expect.soft(calm.open / calm.foot).toBeLessThanOrEqual(3.5);
  expect.soft(calm.gaps).toBeGreaterThanOrEqual(0.22);
  expect(calm.height).toBeGreaterThanOrEqual(cap === SMOKE_FULL ? 80 : 40);
});

it.each(fixtures)('keeps torn smoke visible two fire widths downwind with %i puffs at %i Hz', (cap, hz) => {
  const wind = picture(1.45, hz, cap);
  console.info({ wind });
  expect(wind.frames).toBeGreaterThanOrEqual(20);
  expect.soft(wind.gaps).toBeGreaterThanOrEqual(0.22);
  expect(wind.downwind).toBeGreaterThanOrEqual(2 * FIRE_WIDTH);
});

it.each(modes.flatMap(cap => [0, 1.45].map(wind => [cap, wind] as const)))('keeps picture changes small with %i puffs in wind %s', (cap, wind) => {
  const slow = picture(wind, 60, cap), fast = picture(wind, 120, cap);
  console.info({ wind, jump60: slow.jump, jump120: fast.jump });
  expect.soft(slow.jump).toBeLessThanOrEqual(cap === SMOKE_FULL ? 4 : 4.5);
  expect(fast.jump).toBeLessThanOrEqual(2.5);
});

it.each([0, 1.45])('keeps within the full and lite quad counts in wind %s', wind => {
  expect(picture(wind, 60).count).toBeLessThanOrEqual(16);
  expect(picture(wind, 60, SMOKE_LITE).count).toBeLessThanOrEqual(8);
});

// Prior flight's peak submitted quad area, rounded up to whole art px², on the same fixtures.
it.each([[0, 22027, 11862], [1.45, 22668, 12965]])('keeps within the submitted area in wind %s', (wind, full, lite) => {
  for (const hz of rates) {
    expect.soft(picture(wind, hz).area).toBeLessThanOrEqual(full);
    expect.soft(picture(wind, hz, SMOKE_LITE).area).toBeLessThanOrEqual(lite);
  }
});

it('fits the age atlas in the original texture dimensions', () => {
  expect(stamps).toHaveLength(WISP_COUNT);
  expect(WISP_COLUMNS * WISP_WIDTH).toBeLessThanOrEqual(240);
  expect(Math.ceil(WISP_COUNT / WISP_COLUMNS) * WISP_HEIGHT).toBeLessThanOrEqual(280);
});
