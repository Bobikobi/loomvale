import { expect, test } from 'vitest';
import { HeldLightWeather } from '../src/held-torch';
import { flameLevel, heldLight, lampOf, lightBoxKey, lightNow, PAINTED_LIGHTS, PAINTED_POOL, poolGain } from '../src/light';

type Kind = 'torch' | 'lantern';
const base = (kind: Kind, x = 16) => ({ ...heldLight(kind === 'torch', 'right', x, 16, 4), kind, weatherGain: 1, weatherReach: 0 });

function reading(light: ReturnType<typeof base>, ms: number) {
  const row = PAINTED_LIGHTS[light.kind];
  const now = lightNow(row, flameLevel(row, ms), 0, light.weatherReach);
  const gain = poolGain(PAINTED_POOL.nominalBase, now.strength * light.weatherGain, lampOf(light.kind, true));
  return { ...now, key: lightBoxKey(light.kind, now.radius, gain, light.x * 4, light.y * 4, true, '') };
}

test.each(['lantern', 'torch'] as const)('%s keeps its dry box in calm air, shelter and with motion off', (kind) => {
  const answer = new HeldLightWeather();
  for (const [wind, rain, sheltered, motion] of [[0, 0, false, true], [2.5, 1, true, true], [2.5, 1, false, false]] as const) {
    for (let ms = 0; ms < 3000; ms += 20) {
      const light = base(kind);
      answer.step(ms, light, wind, rain, false, false, true);
      const today = reading(light, ms);
      answer.step(ms, light, wind, rain, false, sheltered, motion);
      answer.apply(light, 4);
      expect(light).toEqual(base(kind));
      expect(reading(light, ms)).toEqual(today);
    }
  }
});

test.each(['lantern', 'torch'] as const)('%s stays within its caps over a stormy night', (kind) => {
  const answer = new HeldLightWeather();
  const replay = new HeldLightWeather();
  let minGain = 1, minReach = 1, minShift = 0, maxShift = 0, maxGainStep = 0, maxMoveStep = 0;
  let previousGain = 1, previousShift = 0;
  // Seven game hours, with rain and wind rising and waning on the same front.
  for (let ms = 0; ms < 350_000; ms += 20) {
    const front = Math.sin(Math.PI * ms / 350_000);
    const wind = (ms < 220_000 ? 1 : -1) * front * (2.25 + 0.25 * Math.sin(ms / 530));
    const rain = Math.min(1, front * 1.4);
    const light = base(kind), same = base(kind);
    const dryX = light.x;
    const today = reading(light, ms);
    answer.step(ms, light, wind, rain, false, false, true);
    replay.step(ms, same, wind, rain, false, false, true);
    answer.apply(light, 4);
    replay.apply(same, 4);
    const shift = (light.x - dryX) * 4;
    const reach = reading(light, ms).radius / today.radius;
    minGain = Math.min(minGain, light.weatherGain);
    minReach = Math.min(minReach, reach);
    minShift = Math.min(minShift, shift);
    maxShift = Math.max(maxShift, shift);
    maxGainStep = Math.max(maxGainStep, Math.abs(light.weatherGain - previousGain));
    maxMoveStep = Math.max(maxMoveStep, Math.abs(shift - previousShift));
    previousGain = light.weatherGain;
    previousShift = shift;
    if (reading(light, ms).key !== reading(same, ms).key || light.weatherGain > 1 || reach > 1 ||
      (kind === 'torch' && shift && Math.sign(shift) !== Math.sign(answer.lean ?? 0))) throw new Error(`held light at ${ms}`);
  }
  console.log(kind, { minGain, minReach, minShift, maxShift, maxGainStep, maxMoveStep });
  expect(minGain).toBeCloseTo(kind === 'torch' ? 0.82 : 0.96);
  expect(minReach).toBeGreaterThanOrEqual(kind === 'torch' ? 0.95 : 1);
  expect([minShift, maxShift]).toEqual(kind === 'torch' ? [-3, 3] : [-2, 2]);
  expect(maxGainStep).toBeLessThanOrEqual(0.020001);
  expect(maxMoveStep).toBeLessThanOrEqual(1);
});

test.each(['lantern', 'torch'] as const)('%s weather refill budget while standing and walking for 60 seconds', (kind) => {
  const measure = (wind: number, moving: boolean) => {
    const answer = new HeldLightWeather();
    const extra: number[] = [];
    let dryKey = '', wetKey = '', dryCount = 0, wetCount = 0, peak = 0;
    for (let ms = 0; ms < 60_000; ms += 1000 / 60) {
      const light = base(kind, 16 + (moving ? ms / 93 : 0));
      const today = reading(light, ms).key;
      const hard = wind >= 2;
      answer.step(ms, light, hard && Math.floor(ms / 1800) % 2 ? -wind : wind, hard ? 0.7 + 0.3 * Math.cos(ms / 900) : 0, moving, false, true);
      answer.apply(light, 4);
      const now = reading(light, ms).key;
      if (dryKey && today !== dryKey) dryCount++;
      if (wetKey && now !== wetKey) {
        wetCount++;
        if (today === dryKey) {
          extra.push(ms);
          peak = Math.max(peak, extra.filter((time) => ms - time < 999.999).length);
        }
      }
      dryKey = today;
      wetKey = now;
    }
    return { dryCount, wetCount, extra: extra.length, peak };
  };
  const hardest = measure(2.5, false), light = measure(0.7, false), small = measure(0.1, false), calm = measure(0, false), walking = measure(2.5, true);
  console.log(kind, { hardest, light, small, calm, walking });
  expect(hardest.peak).toBeLessThanOrEqual(4);
  expect(light.peak).toBeLessThanOrEqual(2);
  expect(small.extra + calm.extra).toBe(0);
  expect(walking.peak).toBeLessThanOrEqual(2);
});

test.each([[2.5, 0, 0.90], [0, 1, 0.88]] as const)('torch gain at wind %s and rain %s', (wind, rain, gain) => {
  const answer = new HeldLightWeather();
  const light = base('torch');
  for (let ms = 0; ms < 6000; ms += 20) answer.step(ms, light, wind, rain, false, false, true);
  answer.apply(light, 4);
  expect(light.weatherGain).toBeCloseTo(gain);
});
