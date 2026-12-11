/** The wolf's bite in time and space (bite-plan.ts): the crouch, the arc, the contact hold and the reach. */
import { describe, expect, test } from 'vitest';

import { BITE_FRAMES, CROUCH_MIN_MS, LEAP_PEAK_PX, SHADOW_AT_PEAK, biteLead, dueNow, feintAt, leapAt, leapLift, planFor, shadowAtLift, sinkMs, timingOf, BITE_EYE, trailShape, SNAP, SNAP_LEAD_MS, WARN_AHEAD_MS, snapAt, dropUnstarted, holdBite, type BiteClock, airborne } from '../src/bite-plan';

const T = { tell: [330, 400] as const, strike: 140, recover: 240 };

describe('the plan of a bite', () => {
  test('the tell is between the two lengths, and the crouch inside it is held at least 250 ms', () => {
    for (let n = 0; n < 40; n++) {
      const plan = planFor('core/bank-wolf', n, T);
      expect(plan.tell).toBeGreaterThanOrEqual(T.tell[0]);
      expect(plan.tell).toBeLessThanOrEqual(T.tell[1]);
      expect(plan.tell - sinkMs(T)).toBeGreaterThanOrEqual(CROUCH_MIN_MS);
    }
  });

  test('not a template: the waits differ from bite to bite, and a third of the bites are feints', () => {
    const plans = Array.from({ length: 9 }, (_, n) => planFor('core/bank-wolf', n, T));
    expect(new Set(plans.map((p) => p.tell)).size).toBeGreaterThan(4);
    expect(plans.filter((p) => p.variant === 'feint').length).toBe(3);
    expect(planFor('core/bank-wolf', 4, T)).toEqual(planFor('core/bank-wolf', 4, T));
    const feints = plans.filter((p) => p.variant === 'feint');
    expect(new Set(feints.map((p) => p.wait)).size).toBeGreaterThan(1);
  });

  test('the lead is what the player sees before the contact: the tell and the strike, and for a feint its crouch, wait and circle too', () => {
    const leap = { ...planFor('x', 0, T), variant: 'leap' as const, tell: 340 };
    expect(biteLead(leap, T)).toBe(340 + 140);
    const feint = { ...leap, variant: 'feint' as const, feintCrouch: 300, wait: 400, circle: 500 };
    expect(biteLead(feint, T)).toBe(300 + 400 + 500 + 340 + 140);
  });

  test('a feint starts when its lead is reached, a frame late included; one found far too late is a leap at the leap\'s own lead', () => {
    const feint = { ...planFor('x', 1, T), variant: 'feint' as const, tell: 340, feintCrouch: 300, wait: 400, circle: 500 };
    const lead = biteLead(feint, T);
    expect(dueNow(feint, lead + 1, T)).toBeUndefined();
    expect(dueNow(feint, lead - 20, T)?.variant).toBe('feint');
    expect(dueNow(feint, 900, T)).toBeUndefined();
    expect(dueNow(feint, 480, T)?.variant).toBe('leap');
  });

  test('a sheet with no phase times is timed by its frames, the crouch still held', () => {
    expect(timingOf({ frame_ms: 70, frames: 13 })).toEqual({ tell: [390, 390], strike: 245, recover: 455 });
    expect(timingOf({ frame_ms: 70, frames: 13, phase_ms: T })).toBe(T);
  });
});

describe('the clock of the leap', () => {
  const at = (ms: number, stop = 100) => leapAt(ms, 340, T, stop, 13);
  test('the two sinking frames, the held crouch, the strike from takeoff to contact, the hold, and the rest of the sheet', () => {
    expect(sinkMs(T)).toBe(80);
    expect(Math.floor(at(0))).toBe(0);
    expect(Math.floor(at(40))).toBe(1);
    expect(at(80)).toBe(BITE_FRAMES.low);
    expect(at(299)).toBe(BITE_FRAMES.low);
    expect(at(339)).toBe(BITE_FRAMES.crouch);
    expect(at(340)).toBe(BITE_FRAMES.up);
    expect(at(340 + 140)).toBe(BITE_FRAMES.contact);
    expect(at(340 + 140 + 99)).toBe(BITE_FRAMES.contact);
    expect(at(340 + 140 + 100 + 240)).toBeCloseTo(13, 9);
  });

  test('it never goes back', () => {
    let last = -1;
    for (let ms = 0; ms < 900; ms += 4) {
      expect(at(ms)).toBeGreaterThanOrEqual(last);
      last = at(ms);
    }
  });
});

describe('the arc and the shadow', () => {
  test('the body is on the ground before the paws leave and after they land, and rides to the peak between', () => {
    expect(leapLift(0)).toBe(0);
    expect(leapLift(BITE_FRAMES.up)).toBe(0);
    expect(leapLift(BITE_FRAMES.down)).toBe(0);
    expect(leapLift(13)).toBe(0);
    expect(leapLift((BITE_FRAMES.up + BITE_FRAMES.down) / 2)).toBeCloseTo(LEAP_PEAK_PX, 9);
    for (let f = 0; f < 13; f += 0.1) expect(leapLift(f)).toBeLessThanOrEqual(LEAP_PEAK_PX + 1e-9);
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
  const plan = { ...planFor('core/bank-wolf', 1, T), variant: 'feint' as const, feintCrouch: 300, wait: 400, circle: 500, side: 1 as const, circlePx: 6 };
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


describe('the eye trail runs back from the eye, it does not hang from it', () => {
  test('on the sheet\'s own path with the arc, every drawn piece runs more along than down', () => {
    // the eye in game px at each frame of the way in: the sheet's own, at its scale, lifted by the arc
    const path = [];
    for (let f = BITE_FRAMES.crouch; f <= Math.floor(BITE_FRAMES.contact); f++) path.push({ x: BITE_EYE[f]![0] * 0.1875, y: BITE_EYE[f]![1] * 0.1875 - leapLift(f) });
    const drawn = trailShape(path);
    expect(drawn.at(-1)).toEqual(path.at(-1));
    for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]!.y - drawn[i - 1]!.y)).toBeLessThanOrEqual(Math.abs(drawn[i]!.x - drawn[i - 1]!.x) + 1e-9);
    // and the whole of it drops less than half of what it runs
    expect(Math.abs(drawn[0]!.y - drawn.at(-1)!.y)).toBeLessThan(Math.abs(drawn[0]!.x - drawn.at(-1)!.x) / 2);
    expect(trailShape([])).toEqual([]);
  });
});

describe('the front snap, which has no sheet', () => {
  test('it is planned far enough ahead that its whole draw back plays even when the bite\'s clock is read late', () => {
    // a recording showed a snap noticed 110 ms late
    expect(WARN_AHEAD_MS - 110).toBeGreaterThanOrEqual(SNAP_LEAD_MS);
  });

  test('it draws back and holds at least 150 ms before it moves toward the figure', () => {
    for (let t = 1; t <= SNAP.windup; t++) expect(snapAt(t, 100)!, `${t} ms`).toBeLessThan(0);
    expect(SNAP.windup).toBeGreaterThanOrEqual(150);
    expect(snapAt(SNAP.draw, 100)).toBe(-SNAP.back);
  });

  test('its deepest point is the contact, held for the hit-stop, more than half the way across a tile gap; then it is back and over', () => {
    expect(snapAt(SNAP_LEAD_MS, 100)).toBe(SNAP.px);
    expect(snapAt(SNAP_LEAD_MS + 99, 100)).toBe(SNAP.px);
    expect(SNAP.px).toBeGreaterThanOrEqual((16 + SNAP.rest) / 2);
    expect(snapAt(SNAP_LEAD_MS + 100 + SNAP.recover - 1, 100)!).toBeLessThan(1);
    expect(snapAt(SNAP_LEAD_MS + 100 + SNAP.recover, 100)).toBeUndefined();
  });
});

describe('a bite under a menu or after the hunt', () => {
  const clock = (): BiteClock => ({ bite: { start: 1000, plan: { tell: 360 } }, lastLeap: 1000 });

  test('a held bite is as far along after the menu as before it', () => {
    const c: BiteClock = { bite: { start: 1000, plan: { tell: 360 } }, feint: { start: 900 }, snap: { start: 800 }, lastLeap: 1000, root: { freed: 700 } };
    holdBite(c, 5000);
    expect([c.bite?.start, c.feint?.start, c.snap?.start, c.lastLeap, c.root?.freed]).toEqual([6000, 5900, 5800, 6000, 5700]);
  });

  test('when the hunt ends, the crouch, the feint and the snap winding up are dropped, and the next bite is not taken as told', () => {
    for (const c of [clock(), { feint: { start: 0 }, lastLeap: 0 }, { snap: { start: 1200 - SNAP.windup + 1 }, lastLeap: 0 }] as BiteClock[]) {
      dropUnstarted(c, 1200);
      expect(c).toEqual({});
    }
  });

  test('a wolf already in the air or lunging finishes its move', () => {
    const leaping = clock();
    dropUnstarted(leaping, 1000 + 360);
    expect(leaping).toEqual(clock());
    const lunging: BiteClock = { snap: { start: 1000 }, lastLeap: 1000 };
    dropUnstarted(lunging, 1000 + SNAP.windup);
    expect(lunging).toEqual({ snap: { start: 1000 }, lastLeap: 1000 });
  });
});

test('the paws are off the ground from the takeoff frame until the landing frame, and never outside the leap', () => {
  expect([undefined, 0, 2, 3, 6, 7, 8, 12].map(airborne)).toEqual([false, false, false, true, true, true, false, false]);
});
