import { expect, it } from 'vitest';
import { SMOKE_FULL, SMOKE_LITE } from '../src/fire-smoke';
import { FIRE_WIDTH, plumePicture } from './fire-smoke-picture';

const pictures = new Map<string, ReturnType<typeof plumePicture>>();
function picture(wind: number, hz: number, cap = SMOKE_FULL) {
  const key = [wind, hz, cap].join('/');
  const existing = pictures.get(key);
  if (existing) return existing;
  const result = plumePicture(wind, hz, cap);
  pictures.set(key, result);
  return result;
}

const rates = [60, 120];
const modes = [SMOKE_FULL, SMOKE_LITE];
const fixtures = modes.flatMap(cap => rates.map(hz => [cap, hz] as const));

it.each(fixtures)('opens to uneven folds in calm air with %i nodes at %i Hz', (cap, hz) => {
  const calm = picture(0, hz, cap);
  console.info({ cap, hz, calm });
  expect(calm.frames).toBeGreaterThanOrEqual(20);
  expect.soft(calm.topRoot).toBeGreaterThanOrEqual(1.75);
  expect.soft(calm.topRoot).toBeLessThanOrEqual(3);
  expect.soft(calm.folds).toBeGreaterThan(4);
  expect.soft(calm.gaps).toBeGreaterThanOrEqual(0.22);
  expect(calm.height).toBeGreaterThanOrEqual(cap === SMOKE_FULL ? 68 : 40);
});

it.each(fixtures)('keeps connected smoke visible two fire widths downwind with %i nodes at %i Hz', (cap, hz) => {
  const wind = picture(1.45, hz, cap);
  console.info({ cap, hz, wind });
  expect(wind.frames).toBeGreaterThanOrEqual(20);
  expect.soft(wind.gaps).toBeGreaterThanOrEqual(0.22);
  expect(wind.downwind).toBeGreaterThanOrEqual(2 * FIRE_WIDTH);
});

it.each(modes.flatMap(cap => [0, 1.45].map(wind => [cap, wind] as const)))('keeps picture changes small with %i nodes in wind %s', (cap, wind) => {
  const slow = picture(wind, 60, cap), fast = picture(wind, 120, cap);
  expect.soft(slow.jump).toBeLessThanOrEqual(cap === SMOKE_FULL ? 4 : 4.5);
  expect(fast.jump).toBeLessThanOrEqual(2.5);
});

it.each([[0, 22027, 11862], [1.45, 22668, 12965]])('submits one strip within the prior area in wind %s', (wind, full, lite) => {
  for (const hz of rates) {
    const large = picture(wind, hz), small = picture(wind, hz, SMOKE_LITE);
    expect.soft(large.count).toBe(1);
    expect.soft(small.count).toBe(1);
    expect.soft(large.vertices).toBe(34);
    expect.soft(small.vertices).toBe(18);
    expect.soft(large.area).toBeLessThanOrEqual(full);
    expect.soft(small.area).toBeLessThanOrEqual(lite);
  }
});

it('leaves the ground visible through the daylight foot and makes the folds readable', () => {
  for (const cap of modes) {
    const calm = picture(0, 60, cap);
    expect.soft(calm.peakAlpha).toBeLessThanOrEqual(0.30);
    expect.soft(calm.footPeak).toBeGreaterThan(10);
    expect(calm.folds).toBeGreaterThan(4);
  }
});
