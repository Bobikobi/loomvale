import { describe, expect, it } from 'vitest';
import { FIRE_CATCH_MS, FIRE_FULL, FIRE_OUT_MS, fireLevels, loopGrown, newFireRise, pieceShare, setFireWood, stepFireRise, stepPieces } from '../src/fire-rise';

const frame = 1000 / 60;
/** the wood in the middle of what was once a stage: embers, low, steady, full */
const woods = [0.125, 0.375, 0.625, 1];
const lights = ['nightLight', 'glow', 'size', 'fit', 'loop', 'tall'] as const;
const levels = (wood: number) => fireLevels(wood);

describe('a fire catches', () => {
  it('without a jump: each light moves by at most a hundredth of its way a frame, and never back', () => {
    for (const [i, from] of [0, ...woods].entries()) for (const to of woods.slice(i)) for (const key of lights) {
      // a fire just lit takes its logs at their size (tested below)
      if (key === 'fit' && from === 0) continue;
      const rise = newFireRise();
      setFireWood(rise, from, 0, true);
      setFireWood(rise, to, 0);
      const start = levels(from || woods[0]!)[key], end = levels(to)[key];
      expect(rise.shown[key], `${from} to ${to}, ${key}`).toBeCloseTo(start);
      let last = rise.shown[key];
      for (let time = frame; time < FIRE_CATCH_MS + frame; time += frame) {
        stepFireRise(rise, time);
        expect(rise.shown[key] - last).toBeLessThanOrEqual((end - start) / 100 + 1e-9);
        expect(rise.shown[key]).toBeGreaterThanOrEqual(last - 1e-9);
        last = rise.shown[key];
      }
      expect(last).toBeCloseTo(end);
      expect(rise.rising).toBe(false);
    }
  });

  // the lantern out with it: the light at its level at once; else the light rises from a low one
  it.each([true, false])('from cold it starts at a low flame on fresh logs, never from nothing (the lantern goes out with it: %s)', (lanternOut) => {
    const rise = newFireRise();
    setFireWood(rise, 1, 0, false, lanternOut);
    const first = levels(0.125);
    expect(rise.shown).toEqual({ ...first, fit: 1, burnt: 0, lit: 0, ...(lanternOut && { nightLight: FIRE_FULL.nightLight, glow: FIRE_FULL.glow }) });
    expect(loopGrown(rise)).toBe(0.36);
  });

  it('a log on a burning fire raises its light from where it is, lantern or not, and one more on the way goes on from what is shown', () => {
    const rise = newFireRise();
    setFireWood(rise, 0.375, 0, true);
    setFireWood(rise, 0.7, 0, false, true);
    expect(rise.shown.glow).toBeCloseTo(levels(0.375).glow);
    stepFireRise(rise, FIRE_CATCH_MS / 2);
    const half = { ...rise.shown };
    setFireWood(rise, 0.699, FIRE_CATCH_MS / 2);
    expect(rise.since, 'burning on is no new change').toBe(0);
    setFireWood(rise, 1.7, FIRE_CATCH_MS / 2);
    for (const key of lights) expect(rise.shown[key]).toBeCloseTo(half[key]);
  });
});

describe('a fire burns down', () => {
  it('along its wood, with no change of its own to follow', () => {
    const rise = newFireRise();
    setFireWood(rise, 1, 0, true);
    for (let wood = 0.999; wood > 0; wood -= 0.0025) {
      setFireWood(rise, wood, 0);
      expect(rise.rising).toBe(false);
      expect(rise.shown).toEqual(levels(wood));
    }
  });

  it('is shown at its level at load, and loses its last glow after its wood', () => {
    const rise = newFireRise();
    setFireWood(rise, 0.001, 100, true);
    expect(rise.shown).toEqual(levels(0.001));
    setFireWood(rise, 0, 200);
    expect(rise.shown.glow).toBeGreaterThan(0);
    stepFireRise(rise, 200 + FIRE_OUT_MS);
    expect(rise.shown).toEqual(levels(0));
    expect(rise.shown).toMatchObject({ glow: 0, loop: 0, burnt: 1 });
    Object.freeze(rise.shown);
    expect(stepFireRise(rise, 200 + FIRE_OUT_MS + frame)).toBe(false);
  });
});

describe('what is lit again for a fire', () => {
  it('steps in twentieths, about fifteen times over the last log', () => {
    const seen = new Set<number>();
    for (let wood = 1; wood > 0; wood -= 0.001) seen.add(pieceShare(levels(wood).glow));
    expect([...seen].every((v) => Math.abs(v * 20 - Math.round(v * 20)) < 1e-9)).toBe(true);
    expect(seen.size).toBeGreaterThan(12);
    expect(seen.size).toBeLessThanOrEqual(20);
    expect([pieceShare(0), pieceShare(FIRE_FULL.glow), pieceShare(0.001)]).toEqual([0, 1, 0.05]);
  });

  it('waits for its turn to step, but lights up and goes dark at once', () => {
    const rise = newFireRise();
    setFireWood(rise, 1, 0, true);
    expect(stepPieces(rise, false)).toBe(true);
    setFireWood(rise, 0.5, 0, true);
    expect(stepPieces(rise, false)).toBe(false);
    expect(rise.pieces).toBe(1);
    expect(stepPieces(rise, true)).toBe(true);
    setFireWood(rise, 0, 0, true);
    expect(stepPieces(rise, false)).toBe(true);
    expect(rise.pieces).toBe(0);
  });
});
