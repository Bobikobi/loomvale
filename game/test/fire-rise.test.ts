import { describe, expect, it } from 'vitest';
import { FIRE_STAGE_LOOK, FIRE_STAGE_RISE_MS, flameGrown, loopGrown, newFireRise, setFireStage, stepFireRise } from '../src/fire-rise';
import type { FireStage } from '../src/fires';

const stages: FireStage[] = ['out', 'embers', 'low', 'steady', 'full'];
const frame = 1000 / 60;

// The fallback disc's alpha, the painted pool's share (proportional to glow), the flame's size, the loop's fit, its flame's height and the drawn flame's by night.
const lights = ['nightLight', 'glow', 'size', 'fit', 'loop', 'tall'] as const;

describe('the rise of a fire stage', () => {
  it('changes each light by at most a twelfth of the rise per frame at 60 Hz', () => {
    for (const [i, from] of stages.entries()) {
      for (const to of stages.slice(i + 1)) {
        const rise = newFireRise();
        setFireStage(rise, from, 0, true);
        setFireStage(rise, to, 0);

        for (const key of lights) {
          // a fire just lit takes its logs at their size (tested below)
          if (key === 'fit' && from === 'out') continue;
          // and its light and flame start at the embers' levels
          const start = FIRE_STAGE_LOOK[from === 'out' ? 'embers' : from][key];
          const end = FIRE_STAGE_LOOK[to][key];
          let previous = start;
          const check = () => {
            const current = rise.shown[key];
            expect(current - previous, `${from} to ${to}, ${key}`).toBeLessThanOrEqual((end - start) / 12);
            expect(current).toBeGreaterThanOrEqual(previous);
            previous = current;
          };
          check();
          for (let time = frame; time < FIRE_STAGE_RISE_MS; time += frame) {
            stepFireRise(rise, time);
            check();
          }
          stepFireRise(rise, FIRE_STAGE_RISE_MS);
          check();
          expect(previous).toBe(end);
          // Sample each channel on its own run.
          setFireStage(rise, from, FIRE_STAGE_RISE_MS, true);
          setFireStage(rise, to, 0);
        }
      }
    }
  });

  it('ends at the same levels as before at every stage', () => {
    // the values the scene set at once before the rise: the disc's alpha and the glow
    const before = { out: [0, 0, 0, 0.9], embers: [0.28, 0.12, 0.36, 0.9], low: [0.52, 0.22, 0.62, 0.9], steady: [0.75, 0.32, 0.88, 0.9], full: [0.9, 0.45, 1, 1] } as const;
    for (const stage of stages) {
      const rise = newFireRise();
      setFireStage(rise, stage, 0);
      stepFireRise(rise, FIRE_STAGE_RISE_MS);
      expect([rise.shown.nightLight, rise.shown.glow, rise.shown.size, rise.shown.fit], stage).toEqual(before[stage]);
      expect(flameGrown(rise), stage).toBe(1);
      // the loop shows from steady up
      if (stage === 'steady' || stage === 'full') expect([rise.shown.loop, loopGrown(rise)], stage).toEqual([before[stage][3] === 1 ? 1 : 0.9, 1]);
    }
  });

  it('shows a fire burning at load at its level, with no rise', () => {
    const rise = newFireRise();
    setFireStage(rise, 'steady', 100, true);
    expect(rise.shown).toEqual(FIRE_STAGE_LOOK.steady);
    expect(rise.rising).toBe(false);
  });

  it('writes nothing once settled, and takes a lower stage at once', () => {
    const rise = newFireRise();
    setFireStage(rise, 'full', 0);
    stepFireRise(rise, FIRE_STAGE_RISE_MS);
    Object.freeze(rise.shown);
    expect(stepFireRise(rise, FIRE_STAGE_RISE_MS + frame)).toBe(false);
    const lower = newFireRise();
    setFireStage(lower, 'full', 0, true);
    setFireStage(lower, 'low', 500);
    expect(lower.shown).toEqual(FIRE_STAGE_LOOK.low);
    expect(lower.rising).toBe(false);
  });

  // the lantern out with it: the light at its level at once; else the light rises from the embers' level
  it.each([true, false])('a fire lit from cold starts at the embers\' flame, never from nothing (the lantern goes out with it: %s)', (lanternOut) => {
    for (const stage of stages.slice(1)) {
      const rise = newFireRise();
      setFireStage(rise, stage, 0, false, lanternOut);
      const to = FIRE_STAGE_LOOK[stage];
      const { embers } = FIRE_STAGE_LOOK;
      expect(rise.shown, stage).toEqual({ ...embers, fit: to.fit, lit: 0, ...(lanternOut && { nightLight: to.nightLight, glow: to.glow }) });
      let last = { ...rise.shown };
      for (let time = 0; time <= FIRE_STAGE_RISE_MS + frame; time += frame) {
        stepFireRise(rise, time);
        for (const key of [...lights, 'lit'] as const) expect(rise.shown[key], `${stage} ${key} at ${time.toFixed(0)}`).toBeGreaterThanOrEqual(last[key]);
        for (const night of [false, true]) expect(flameGrown(rise, night)).toBeGreaterThanOrEqual(0.36);
        expect(loopGrown(rise)).toBeGreaterThanOrEqual(0.36);
        last = { ...rise.shown };
      }
      expect(rise.shown, stage).toEqual(to);
    }
  });

  it('a log on a burning fire raises its light from where it is, lantern or not', () => {
    const rise = newFireRise();
    setFireStage(rise, 'low', 0, true);
    setFireStage(rise, 'full', 0, false, true);
    expect(rise.shown).toEqual(FIRE_STAGE_LOOK.low);
  });

  it('goes on from what is shown when the stage changes in the middle of a rise, and the same stage does not restart it', () => {
    const rise = newFireRise();
    setFireStage(rise, 'low', 0);
    stepFireRise(rise, FIRE_STAGE_RISE_MS / 2);
    const half = { ...rise.shown };
    setFireStage(rise, 'low', FIRE_STAGE_RISE_MS / 2);
    expect(rise.since).toBe(0);
    setFireStage(rise, 'full', FIRE_STAGE_RISE_MS / 2);
    expect(rise.shown).toEqual(half);
    stepFireRise(rise, FIRE_STAGE_RISE_MS / 2 + frame);
    expect(rise.shown.glow).toBeGreaterThan(half.glow);
    expect(rise.shown.glow - half.glow).toBeLessThan(0.45 / 12);
  });

  it('starts a step up by night from the drawn flame\'s height on screen', () => {
    for (const [from, to] of [['low', 'steady'], ['low', 'full'], ['steady', 'full']] as const) {
      const rise = newFireRise();
      setFireStage(rise, from, 0, true);
      setFireStage(rise, to, 0);
      const target = FIRE_STAGE_LOOK[to].tall;
      expect(target * flameGrown(rise, true), `${from} to ${to}`).toBeCloseTo(FIRE_STAGE_LOOK[from].tall);
      stepFireRise(rise, FIRE_STAGE_RISE_MS);
      expect(flameGrown(rise, true)).toBe(1);
    }
    // the heights the scene drew by night before the rise
    expect(stages.map((s) => FIRE_STAGE_LOOK[s].tall)).toEqual([0, 0.36, 0.62, 0.72, 0.85]);
  });

  it('grows a flame from the embers\' at lighting, its logs at their size, and from the lower stage\'s size on a step up', () => {
    const rise = newFireRise();
    setFireStage(rise, 'out', 0, true);
    setFireStage(rise, 'full', 0);
    expect([rise.shown.fit, flameGrown(rise), loopGrown(rise)]).toEqual([1, 0.36, 0.36]);
    setFireStage(rise, 'low', 0, true);
    setFireStage(rise, 'steady', 0);
    expect(flameGrown(rise)).toBeCloseTo(0.62 / 0.88);
    stepFireRise(rise, FIRE_STAGE_RISE_MS);
    expect(flameGrown(rise)).toBe(1);
  });
});
