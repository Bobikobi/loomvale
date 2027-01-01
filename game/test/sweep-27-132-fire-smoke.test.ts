import { expect, it } from 'vitest';
import { newFireSmoke, SMOKE_DRY_MS, SMOKE_FULL, SMOKE_RAIN_MS, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { inkOf, puffPicture } from './fire-smoke-picture';

const CLOCK = 20_000;
const puffs = (s: FireSmoke) => s.puffs.slice(0, s.puffCount);
const ink = (s: FireSmoke) => inkOf(puffPicture(puffs(s)));

it('seats the first 0.15 s in the live moving flame and primes a burning save at once', () => {
  const smoke = newFireSmoke(seeded(5));
  smoke.lean = 1.65;
  smoke.tipRise = 2;
  stepFireSmoke(smoke, CLOCK, SMOKE_FULL);
  expect(smoke.puffCount).toBeGreaterThan(15);
  let seen = 0;
  for (let i = 1; i <= 30; i++) {
    smoke.x = Math.sin(i) * 2;
    smoke.y = Math.sin(i) * 1.4;
    stepFireSmoke(smoke, CLOCK + i * 1000 / 60, SMOKE_FULL);
    for (const p of puffs(smoke).filter(p => p.age <= 0.15)) {
      seen++;
      expect(Math.abs(p.x - smoke.x)).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(smoke.y - smoke.tipRise);
      expect(p.warmth).toBeGreaterThan(0.75);
    }
  }
  expect(seen).toBeGreaterThan(20);
});

it.each([19, 3, 7])('keeps older smoke on its course while a sustained gust turns low smoke (seed %i)', seed => {
  const turning = newFireSmoke(seeded(seed)), steady = newFireSmoke(seeded(seed));
  turning.lean = steady.lean = 1.65;
  for (let i = 0; i <= 42; i++) {
    if (i === 1) turning.lean = -1.65;
    for (const s of [turning, steady]) stepFireSmoke(s, CLOCK + i * 1000 / 60, SMOKE_FULL);
  }
  const initial = new Map(puffs(steady).map(p => [p.id, p]));
  const both = puffs(turning).filter(p => initial.has(p.id));
  const low = both.filter(p => p.age > 0.35 && p.age < 0.65);
  const high = both.filter(p => p.age > 1.2);
  expect(low.some(p => p.x < -1 && initial.get(p.id)!.x > 1)).toBe(true);
  expect(high.length).toBeGreaterThan(0);
  expect(high.every(p => p.x > 7)).toBe(true);
});

it('fits the fire through fed wood, dying embers, rain and storm', () => {
  const dry = newFireSmoke(seeded(5));
  const fed = Object.assign(newFireSmoke(seeded(5)), { sinceFeed: 350, seenTall: 10, seenWide: 9 });
  const small = Object.assign(newFireSmoke(seeded(5)), { heat: 0.15, seenTall: 2, seenWide: 3, sink: 0.6 });
  const storm = Object.assign(newFireSmoke(seeded(5)), { rain: 0.95, lean: 1.65, heat: 0.45, seenTall: 5 });
  for (const smoke of [dry, fed, small, storm]) stepFireSmoke(smoke, CLOCK, SMOKE_FULL);
  const reach = (smoke: FireSmoke) => Math.max(...puffs(smoke).map(p => smoke.rootY - p.y));
  expect(reach(fed)).toBeGreaterThan(reach(dry));
  expect(ink(fed)).toBeGreaterThan(ink(dry));
  expect(reach(small)).toBeLessThan(0.65 * reach(dry));
  expect(reach(storm)).toBeLessThan(0.45 * reach(dry));
  expect(ink(storm)).toBeLessThan(ink(dry));
  expect(puffs(storm).every(p => p.wet > 0.9)).toBe(true);
});

it.each([[0, SMOKE_DRY_MS], [1, SMOKE_RAIN_MS]])('lets the old births finish when the fire goes out in rain %i', (rain, deadline) => {
  const smoke = Object.assign(newFireSmoke(seeded(12)), { rain });
  stepFireSmoke(smoke, CLOCK, SMOKE_FULL);
  const ids = new Set(puffs(smoke).map(p => p.id));
  smoke.heat = 0;
  for (let elapsed = 16; elapsed <= deadline + 3200; elapsed += 16) {
    smoke.coolAge = elapsed * SMOKE_DRY_MS / deadline;
    stepFireSmoke(smoke, CLOCK + elapsed, SMOKE_FULL);
    if (elapsed === 16) expect(puffs(smoke).filter(p => ids.has(p.id)).length).toBeGreaterThan(ids.size * 0.8);
  }
  expect(smoke.puffCount).toBe(0);
  const cold = Object.assign(newFireSmoke(seeded(12)), { coolAge: SMOKE_DRY_MS });
  stepFireSmoke(cold, CLOCK, SMOKE_FULL);
  expect(cold.puffCount).toBe(0);
});

it('keeps separate clocks and air histories for several fires', () => {
  const a = newFireSmoke(seeded(1)), b = newFireSmoke(seeded(2));
  b.x = 48;
  b.lean = 1.65;
  stepFireSmoke(a, CLOCK, SMOKE_FULL);
  stepFireSmoke(b, CLOCK, SMOKE_FULL);
  const unchanged = puffs(a).map(p => ({ ...p }));
  stepFireSmoke(b, CLOCK + 100, SMOKE_FULL);
  expect(puffs(a)).toEqual(unchanged);
  expect(puffs(b).some(p => p.x > 80)).toBe(true);
});

import { TUNE as sweepTune } from '../src/fire-smoke';
Object.assign(sweepTune, { least: 0.27, far: 1.32 });
