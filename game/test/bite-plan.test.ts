/** The wolf's bite in time and space (bite-plan.ts): the crouch, the arc, the contact hold and the reach. */
import { describe, expect, test } from 'vitest';

import { BITE_FRAMES, CROUCH_MIN_MS, LEAP_PEAK_PX, SHADOW_AT_PEAK, biteLead, feintAt, leapClock, leapLift, planFor, shadowAtLift } from '../src/bite-plan';

const FM = 70;

describe('the plan of a bite', () => {
  test('the crouch is held at least 250 ms, whatever the bite', () => {
    for (let n = 0; n < 40; n++) expect(planFor('core/bank-wolf', n).hold).toBeGreaterThanOrEqual(CROUCH_MIN_MS);
  });

  test('not a template: the waits differ from bite to bite, and a third of the bites are feints', () => {
    const plans = Array.from({ length: 9 }, (_, n) => planFor('core/bank-wolf', n));
    expect(new Set(plans.map((p) => p.hold)).size).toBeGreaterThan(4);
    expect(plans.filter((p) => p.variant === 'feint').length).toBe(3);
    expect(planFor('core/bank-wolf', 4)).toEqual(planFor('core/bank-wolf', 4));
    const feints = plans.filter((p) => p.variant === 'feint');
    expect(new Set(feints.map((p) => p.wait)).size).toBeGreaterThan(1);
  });

  test('the lead is what the player sees before the contact: the hold and the frames to the jaws, and for a feint its crouch, wait and circle too', () => {
    const leap = { ...planFor('x', 0), variant: 'leap' as const, hold: 300 };
    expect(biteLead(leap, FM)).toBe(300 + BITE_FRAMES.contact * FM);
    const feint = { ...leap, variant: 'feint' as const, feintCrouch: 300, wait: 400, circle: 500 };
    expect(biteLead(feint, FM)).toBe(300 + 400 + 500 + 300 + BITE_FRAMES.contact * FM);
  });
});

describe('the clock of the leap', () => {
  const plan = { hold: 300 };
  test('the crouch holds for its time, then the sheet plays on, and the contact holds for the stop', () => {
    expect(leapClock(0, plan, 100, FM)).toBe(0);
    expect(leapClock(2 * FM, plan, 100, FM)).toBe(2 * FM);
    expect(leapClock(2 * FM + 299, plan, 100, FM)).toBe(2 * FM);
    expect(leapClock(2 * FM + 300 + 70, plan, 100, FM)).toBe(2 * FM + 70);
    const contactAt = 300 + BITE_FRAMES.contact * FM;
    expect(leapClock(contactAt, plan, 100, FM)).toBe(BITE_FRAMES.contact * FM);
    expect(leapClock(contactAt + 99, plan, 100, FM)).toBe(BITE_FRAMES.contact * FM);
    expect(leapClock(contactAt + 100 + 70, plan, 100, FM)).toBe(BITE_FRAMES.contact * FM + 70);
  });

  test('the clock never runs back', () => {
    let last = -1;
    for (let e = 0; e < 2500; e += 7) {
      const t = leapClock(e, plan, 100, FM);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });
});

describe('the arc and the shadow', () => {
  test('the body is on the ground before the paws leave and after they land, and rides to the peak between', () => {
    expect(leapLift(0, FM)).toBe(0);
    expect(leapLift(BITE_FRAMES.up * FM, FM)).toBe(0);
    expect(leapLift(BITE_FRAMES.down * FM, FM)).toBe(0);
    expect(leapLift(13 * FM, FM)).toBe(0);
    const mid = (BITE_FRAMES.up + BITE_FRAMES.down) / 2 * FM;
    expect(leapLift(mid, FM)).toBeCloseTo(LEAP_PEAK_PX, 9);
    for (let t = 0; t < 13 * FM; t += 5) expect(leapLift(t, FM)).toBeLessThanOrEqual(LEAP_PEAK_PX + 1e-9);
  });

  test('the shadow is whole on the ground, smaller and lighter at the top, and grows back', () => {
    expect(shadowAtLift(0)).toEqual({ size: 1, strength: 1 });
    expect(shadowAtLift(LEAP_PEAK_PX)).toEqual(SHADOW_AT_PEAK);
    expect(shadowAtLift(LEAP_PEAK_PX / 2).size).toBeLessThan(1);
    expect(shadowAtLift(LEAP_PEAK_PX / 2).size).toBeGreaterThan(SHADOW_AT_PEAK.size);
    expect(shadowAtLift(99)).toEqual(SHADOW_AT_PEAK);
  });
});

describe('the feint', () => {
  const plan = { ...planFor('core/bank-wolf', 1), variant: 'feint' as const, feintCrouch: 300, wait: 400, circle: 500, side: 1 as const, circlePx: 6 };
  test('crouch, wait, circle, done, with the circle out and back along one side', () => {
    expect(feintAt(0, plan).phase).toBe('crouch');
    expect(feintAt(299, plan).phase).toBe('crouch');
    expect(feintAt(300, plan).phase).toBe('wait');
    expect(feintAt(699, plan).phase).toBe('wait');
    expect(feintAt(700 + 250, plan).phase).toBe('circle');
    expect(feintAt(700 + 250, plan).offset).toBeCloseTo(6, 9);
    expect(feintAt(1200, plan)).toEqual({ phase: 'done', offset: 0 });
    for (let e = 700; e < 1200; e += 10) expect(Math.abs(feintAt(e, plan).offset)).toBeLessThanOrEqual(6 + 1e-9);
  });
});

