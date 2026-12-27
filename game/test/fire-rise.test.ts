import { describe, expect, it } from 'vitest';
import { FIRE_STAGE_LOOK, FIRE_STAGE_RISE_MS, newFireRise, setFireStage, stepFireRise } from '../src/fire-rise';
import type { FireStage } from '../src/fires';

const stages: FireStage[] = ['out', 'embers', 'low', 'steady', 'full'];
const frame = 1000 / 60;

// The fallback disc's alpha and the painted pool's share (proportional to glow).
const lights = ['nightLight', 'glow'] as const;

describe('the rise of a fire stage', () => {
  it('changes each light by at most a twelfth of the rise per frame at 60 Hz', () => {
    for (const [i, from] of stages.entries()) {
      for (const to of stages.slice(i + 1)) {
        const rise = newFireRise();
        setFireStage(rise, from, 0, true);
        setFireStage(rise, to, 0);

        for (const key of lights) {
          const start = FIRE_STAGE_LOOK[from][key];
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
    const before = { out: [0, 0], embers: [0.28, 0.12], low: [0.52, 0.22], steady: [0.75, 0.32], full: [0.9, 0.45] } as const;
    for (const stage of stages) {
      const rise = newFireRise();
      setFireStage(rise, stage, 0);
      stepFireRise(rise, FIRE_STAGE_RISE_MS);
      expect([rise.shown.nightLight, rise.shown.glow], stage).toEqual(before[stage]);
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
});
