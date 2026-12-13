/** The drawn facing's paced turn and the stop's contact pose (track #1309): pure rules, no page. */
import { describe, expect, test } from 'vitest';

import { contactCells, feetDown, soleRows, stopCorrection, stopRemaining } from '../src/foot-track';
import { EIGHT, type Facing8, TURN_STEP_MS, TURN_STEP_REST_MS, TurnPace, lookGap, lookVector, turnToward } from '../src/walking';

/** Runs a held direction for `ms` at `frame` ms a frame, returning the facing after every frame. */
function run(from: Facing8, target: Facing8, ms: number, frame: number): Facing8[] {
  const pace = new TurnPace();
  let look = from;
  const out: Facing8[] = [];
  for (let t = 0; t < ms; t += frame) {
    look = pace.step(look, target, frame);
    out.push(look);
  }
  return out;
}

describe('the drawn facing turns a step at a time', () => {
  test('the step is inside the brief\'s 50-70 ms', () => {
    expect(TURN_STEP_MS).toBeGreaterThanOrEqual(50);
    expect(TURN_STEP_MS).toBeLessThanOrEqual(70);
  });

  test('a step is 45 degrees the short way, a half turn goes clockwise', () => {
    expect(turnToward('right', 'down')).toBe('down_right');
    expect(turnToward('right', 'up')).toBe('up_right');
    expect(turnToward('right', 'left')).toBe('down_right');
    expect(turnToward('left', 'right')).toBe('up_left');
    expect(turnToward('down', 'down')).toBe('down');
  });

  test.each([16, 33, 100, 400])('never more than 45 degrees between frames, at %i ms a frame', (frame) => {
    for (const from of EIGHT) {
      for (const to of EIGHT) {
        let prev = from;
        for (const look of run(from, to, 2000, frame)) {
          expect(lookGap(prev, look)).toBeLessThanOrEqual(45);
          prev = look;
        }
        expect(prev).toBe(to);
      }
    }
  });

  test('a full reversal takes at least 200 ms and ends turned', () => {
    for (const frame of [8, 16, 33]) {
      const frames = run('right', 'left', 1000, frame);
      const done = (frames.findIndex((l) => l === 'left') + 1) * frame;
      expect(done).toBeGreaterThanOrEqual(200);
      expect(done).toBeLessThanOrEqual(4 * TURN_STEP_MS + frame);
    }
  });

  test('a facing that is already right waits for nothing, and a released stick does not bank a step', () => {
    const pace = new TurnPace();
    expect(pace.step('down', 'down', 500)).toBe('down');
    pace.step('down', 'left', 40);
    pace.step('down', 'down', 40);
    expect(pace.step('down', 'left', 30)).toBe('down');
  });

  test('the body walks the drawn facing: a unit vector, a diagonal no faster', () => {
    expect(lookVector('right')).toEqual([1, 0]);
    expect(lookVector('down')).toEqual([0, 1]);
    for (const look of EIGHT) expect(Math.hypot(...lookVector(look))).toBeCloseTo(1, 9);
    const [x, y] = lookVector('up_left');
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
  });
});

describe('a press commits the turn, and from rest it runs twice as fast', () => {
  test('from rest a step is 30 ms, so a half turn is 120 ms', () => {
    expect(TURN_STEP_REST_MS * 2).toBe(TURN_STEP_MS);
    const pace = new TurnPace();
    let look: Facing8 = 'right';
    let t = 0;
    while (look !== 'left' && t < 1000) {
      look = pace.step(look, 'left', 10, true);
      t += 10;
    }
    expect(t).toBe(4 * TURN_STEP_REST_MS);
  });

  test('a tap is never lost: the turn is finished after the hands let go, and she stays turned', () => {
    for (const frame of [8, 16, 33]) {
      const pace = new TurnPace();
      let look: Facing8 = 'down';
      look = pace.step(look, 'left', frame, true); // one frame of press
      let after = 0;
      while (look !== 'left' && after < 2000) {
        look = pace.step(look, undefined, frame, true);
        after += frame;
      }
      expect(look).toBe('left');
      expect(pace.pending).toBeUndefined();
      expect(pace.step(look, undefined, 500, true)).toBe('left');
    }
  });

  test('a facing set from outside drops the pending turn', () => {
    const pace = new TurnPace();
    let look: Facing8 = 'down';
    look = pace.step(look, 'left', 40, true);
    expect(pace.pending).toBe('left');
    expect(pace.step('up', undefined, 500, true)).toBe('up');
    expect(pace.pending).toBeUndefined();
  });

  test('a new press replaces the old one', () => {
    const pace = new TurnPace();
    let look: Facing8 = 'down';
    look = pace.step(look, 'left', 30, true);
    expect(look).toBe('down_left');
    look = pace.step(look, 'right', 30, true);
    expect(look).toBe('down');
  });
});

describe('a stop ends on a contact pose', () => {
  // a sheet of 4 cells 8 px wide: the sole row of each half per cell
  const sheet = [
    { left: 7, right: 5 },
    { left: 7, right: 7 },
    { left: 5, right: 7 },
    { left: 6, right: 6 },
  ];
  const opaque = (cell: number, x: number, y: number) => y <= (x < 4 ? sheet[cell]!.left : sheet[cell]!.right);

  test('the sole rows are read from the pixels, a foot down is within a pixel of its lowest row', () => {
    expect(soleRows(opaque, 4, 8, 8)).toEqual(sheet);
    expect(feetDown(sheet)).toEqual(['L', 'both', 'R', 'both']);
  });

  test('the contact cells are those with both feet down, or the nearest to it when none is', () => {
    expect(contactCells(sheet)).toEqual([1, 3]);
    expect(contactCells([{ left: 7, right: 3 }, { left: 3, right: 7 }, { left: 5, right: 5 }])).toEqual([2]);
  });

  test('the correction lands the end of the stop in the middle of a contact cell', () => {
    const cellPx = 8;
    for (let walked = 0; walked < 64; walked += 1.3) {
      for (const dist of [8, 10.5, 21]) {
        const corr = stopCorrection([1, 3], 4, cellPx, walked, dist);
        expect(corr).toBeGreaterThanOrEqual(0);
        const end = (walked + dist + corr) / cellPx;
        expect([1, 3]).toContain(Math.floor(end) % 4);
      }
    }
    // already in a contact cell: no correction
    expect(stopCorrection([1, 3], 4, 8, 8, 1)).toBe(0);
    expect(stopCorrection([], 4, 8, 0, 5)).toBe(0);
  });

  test('the distance a stop has left is the sum of the frames still to come', () => {
    // 175.8 px/s falling over 120 ms at 33.3 ms a frame: 127.0, 78.1, 29.3 px/s are walked after the first step, as the recorded stop did (3.58 px)
    expect(stopRemaining(175.8, 175.8 - (175.8 / 120) * 33.333, 120, 33.333)).toBeCloseTo(3.58, 1);
    // at a fine step it approaches the triangle
    expect(stopRemaining(175.8, 175.8, 120, 0.1)).toBeCloseTo(10.548, 1);
    expect(stopRemaining(175.8, 0, 120, 33)).toBe(0);
    expect(stopRemaining(0, 5, 120, 33)).toBe(0);
  });
});
