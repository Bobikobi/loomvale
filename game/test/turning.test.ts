/** The drawn facing's paced turn and the stop's contact pose (track #1309). */
import type { Gait } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { sound } from '../src/audio';
import { contactCells, feetDown, soleRows, stopCorrection, stopRemaining } from '../src/foot-track';
import { turnSetting } from '../src/hold-levers';
import { WorldScene } from '../src/scenes/world';
import type { GameSession } from '../src/session-surface';
import { ART_PX, BODY_BOX, EIGHT, FOOT_RADIUS, type Facing8, type TurnSetting, TURN_STEP_MS, TURN_STEP_REST_MS, SECTOR_LEAD_DEG, TurnPace, Walker, driveFor, facing8For, facingFor, lookGap, lookVector, turnSpeedShare, turnToward, turningFacing, turningTo, walkMs } from '../src/walking';
import { SpeedRamp, type Ask } from '../src/walkfeel';

// Exercise WorldScene.walk and bind without Phaser or generated art, as in painted-rest.test.ts.
vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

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
    pace.step('down', 'left', 40, true);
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

describe('the body walks the stick at any angle once the facing has arrived', () => {
  const deg = (v: readonly [number, number]): number => (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  const off = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

  /** One held stick from rest, frame by frame, as the scene's walk runs it: the drawn facing, the way walked, and whether the turn was under way. */
  function hold(angle: number, ms: number, frame: number, from: Facing8): { looks: Facing8[]; drives: (readonly [number, number])[]; turning: boolean[] } {
    const pace = new TurnPace();
    const ramp = new SpeedRamp();
    const stick: [number, number] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    let look = from;
    const looks: Facing8[] = [];
    const drives: (readonly [number, number])[] = [];
    const turning: boolean[] = [];
    for (let t = 0; t < ms; t += frame) {
      const want = facing8For(stick, look);
      look = pace.step(look, want, frame, ramp.speed === 0);
      if (ramp.speed === 0) expect(pace.groundShare).toBe(1);
      const ready = ramp.speed > 0 || look === want;
      const speed = ramp.step(stick, ready ? 175.8 : 0, frame, 175.8);
      looks.push(look);
      turning.push(pace.pending !== undefined || look !== want);
      drives.push(speed > 0 ? driveFor(look, want, pace.pending, ramp.dir) : [0, 0]);
    }
    return { looks, drives, turning };
  }

  test('a thumb at 30 degrees from rest walks at 30 degrees after the turn ends, and the facing never jumps over 45 in a frame', () => {
    for (const frame of [8, 16.7, 33.3]) {
      // down (90 degrees on screen) to a stick at 30 degrees below the right: two steps round to down_right (45), the nearest of the eight
      const { looks, drives, turning } = hold(30, 1000, frame, 'down');
      let before: Facing8 = 'down';
      for (const l of looks) {
        expect(lookGap(before, l)).toBeLessThanOrEqual(45);
        before = l;
      }
      expect(looks.at(-1)).toBe('down_right');
      const done = turning.lastIndexOf(true) + 1;
      expect(done).toBeLessThan(looks.length - 5);
      for (const d of drives.slice(done).filter((v) => v[0] !== 0 || v[1] !== 0)) expect(off(deg(d), 30)).toBeLessThan(1);
      // while it turned she walked the drawn facing, one of the eight
      for (let i = 0; i < done; i++) {
        const d = drives[i];
        if (d && (d[0] !== 0 || d[1] !== 0)) expect(off(deg(d), deg(lookVector(looks[i] as Facing8)))).toBeLessThan(1e-6);
      }
    }
  });

  test('in steady walking the way walked is within half a facing step and the pick\'s lead of the drawn facing', () => {
    const lead = 22.5 + SECTOR_LEAD_DEG;
    for (let angle = 0; angle < 360; angle += 7) {
      const { looks, drives, turning } = hold(angle, 1200, 16.7, 'down');
      for (let i = 0; i < looks.length; i++) {
        const d = drives[i];
        if (!d || turning[i] || (d[0] === 0 && d[1] === 0)) continue;
        expect(off(deg(d), deg(lookVector(looks[i] as Facing8)))).toBeLessThanOrEqual(lead + 1e-9);
      }
    }
  });

  test('a stop keeps the last direction it walked', () => {
    expect(driveFor('down_right', undefined, undefined, [0.866, 0.5])).toEqual([0.866, 0.5]);
  });

  test('from rest she sets off only once the facing has arrived, so no moving frame is drawn in the wrong view', () => {
    for (const [from, stick] of [['down', 180], ['down', 90 + 90], ['up', 0], ['right', 90], ['down', 225], ['up', 180], ['right', 180]] as const) {
      const { looks, drives, turning } = hold(stick, 600, 16.7, from);
      const first = drives.findIndex((v) => v[0] !== 0 || v[1] !== 0);
      expect(first).toBeGreaterThan(0);
      expect(turning[first]).toBe(false);
      // the way it is drawn is the way pressed (nearest of the eight) from its first moving frame
      expect(looks[first]).toBe(facing8For([Math.cos((stick * Math.PI) / 180), Math.sin((stick * Math.PI) / 180)], from));
    }
  });
});

describe('a slow frame does not stretch the arc of a turn', () => {
  test('while the facing turns, a frame walks one turn step at most', () => {
    expect(walkMs(250, true)).toBe(TURN_STEP_MS);
    expect(walkMs(16.7, true)).toBe(16.7);
    expect(walkMs(250, false)).toBe(250);
  });

  test('turningTo: a committed target, or a facing short of the way pressed', () => {
    expect(turningTo('left', 'right', undefined)).toBe(true);
    expect(turningTo('right', 'right', undefined)).toBe(false);
    expect(turningTo('right', undefined, 'down')).toBe(true);
    expect(turningTo('right', undefined, undefined)).toBe(false);
  });

  const frames = [16, 33, 60, 250];
  const stepMs = 364; // the light walk's tile time
  const fullSpeed = (ART_PX * 1000) / stepMs;

  /** Measure the maximum distance from the line through the press in the new direction, on open ground. */
  function arc(from: Facing8, to: Facing8, frame: number, setting?: TurnSetting) {
    const pace = new TurnPace(setting);
    const body = new Walker();
    const [x0, y0] = [body.x, body.y];
    const input = lookVector(to);
    let look = from;
    let drift = 0;
    let lastSpeed = fullSpeed;
    let maxSpeedChange = 0;
    const path: { look: Facing8; x: number; y: number; walked: number }[] = [];
    for (let t = frame; t <= 1200; t += frame) {
      const want = facing8For(input, look);
      const previous = look;
      look = pace.step(look, want, frame);
      expect(lookGap(previous, look)).toBeLessThanOrEqual(45);
      const share = pace.groundShare;
      const frameShare = pace.frameShare;
      const drive = driveFor(look, want, pace.pending, input);
      const ms = walkMs(frame, turningTo(look, want, pace.pending));
      const walked = body.walked;
      body.frame(drive, ms, stepMs / frameShare, () => true);
      // The frame adds actual ground distance to the leg clip's phase.
      const distance = body.walked - walked;
      expect(distance).toBeCloseTo((fullSpeed * frameShare * ms) / 1000, 7);
      const speed = (distance * 1000) / ms;
      maxSpeedChange = Math.max(maxSpeedChange, Math.abs(speed - lastSpeed));
      lastSpeed = speed;
      drift = Math.max(drift, Math.abs((body.x - x0) * input[1] - (body.y - y0) * input[0]));
      path.push({ look, x: body.x, y: body.y, walked: body.walked });
      if (look === to && share === 1) return { drift, time: t, path, maxSpeedChange };
    }
    throw new Error(`the turn from ${from} to ${to} never reached full speed`);
  }

  test.each([3, 4])('a %i-step turn stays near the row at every frame time and from every facing', (steps) => {
    for (const [i, from] of EIGHT.entries()) {
      for (const direction of [-1, 1]) {
        const to = EIGHT[(i + direction * steps + EIGHT.length) % EIGHT.length]!;
        const drifts: number[] = [];
        for (const frame of frames) {
          const before = arc(from, to, frame, 'today');
          const after = arc(from, to, frame, 'sharp');
          expect(after.drift).toBeLessThanOrEqual(8);
          expect(after.drift).toBeLessThan(before.drift);
          expect(after.time).toBe(before.time);
          expect(after.time).toBe(Math.ceil((steps * TURN_STEP_MS) / Math.min(frame, TURN_STEP_MS)) * frame);
          drifts.push(after.drift);
        }
        expect(drifts.map(Math.round)).toEqual([3, 3, 3, 3]);
      }
    }
  });

  test.each([3, 4])('an eased %i-step turn meets the drift and recovery limits from every facing', (steps) => {
    for (const [i, from] of EIGHT.entries()) {
      for (const direction of [-1, 1]) {
        const to = EIGHT[(i + direction * steps + EIGHT.length) % EIGHT.length]!;
        for (const frame of frames) {
          const today = arc(from, to, frame, 'today');
          const sharp = arc(from, to, frame, 'sharp');
          const eased = arc(from, to, frame);
          expect(eased.path.slice(0, today.path.length).map(({ look }) => look)).toEqual(today.path.map(({ look }) => look));
          expect(eased.drift).toBeLessThanOrEqual(8);
          expect(eased.time - today.time).toBeGreaterThanOrEqual(0);
          expect(eased.time - today.time).toBeLessThanOrEqual(60);
          if (frame === 16) expect(eased.maxSpeedChange).toBeLessThan(sharp.maxSpeedChange / 3);
        }
      }
    }
  });

  test('eased ground speed uses the same curve at equal elapsed times across frame sequences', () => {
    const sample = (steps: readonly number[]) => {
      const pace = new TurnPace();
      let look: Facing8 = 'right';
      for (const dt of steps) look = pace.step(look, 'left', dt);
      return pace.groundShare;
    };
    const schedules = [
      [[16, 16, 16], [33, 15]],
      [[16, 16, 16, 16, 16], [60, 20]],
      [[60, 60, 60, 60], [33, 33, 33, 33, 33, 33, 33, 9]],
      [[60, 60, 60, 60, 24], [33, 33, 33, 33, 33, 33, 33, 33]],
    ] as const;
    for (const [a, b] of schedules) expect(sample(a)).toBeCloseTo(sample(b), 12);
    expect(sample([60, 20])).toBe(0.05);
    expect(sample([60, 60, 60, 60])).toBeGreaterThan(0.05);
    expect(sample([60, 60, 60, 60, 24])).toBeLessThan(1);
    expect(sample([60, 60, 60, 60, 48])).toBe(1);
  });

  test('the clip lever selects the three walks and the player setting is always eased', () => {
    for (const setting of ['today', 'sharp', 'eased'] as const) {
      const search = `?hold=noground,turn-${setting}`;
      expect(turnSetting(search, true)).toBe(setting);
      expect(turnSetting(search, false)).toBe('eased');
    }
    expect(turnSetting('?hold=noground', true)).toBe('eased');
  });

  // Maximum offset sampled on the original turn clock, in the order of `frames` above.
  test.each([
    { steps: 1, originalDrifts: [5.968, 4.103, 0, 0] },
    { steps: 2, originalDrifts: [16.396, 14.008, 7.460, 7.460] },
  ])('a $steps-step turn matches the old walk pixel for pixel', ({ steps, originalDrifts }) => {
    for (const [n, frame] of frames.entries()) {
      for (const [i, from] of EIGHT.entries()) {
        for (const direction of [-1, 1]) {
          const to = EIGHT[(i + direction * steps + EIGHT.length) % EIGHT.length]!;
          const before = arc(from, to, frame, 'today');
          const after = arc(from, to, frame);
          expect(after).toEqual(before);
          expect(arc(from, to, frame, 'sharp')).toEqual(before);
          expect(after.drift).toBeCloseTo(originalDrifts[n]!, 3);
          expect(after.time).toBe(Math.ceil((steps * TURN_STEP_MS) / Math.min(frame, TURN_STEP_MS)) * frame);
        }
      }
    }
  });

  test('release keeps the brake while the body slows, and a new press picks its own turn', () => {
    const pace = new TurnPace('sharp');
    const ramp = new SpeedRamp();
    ramp.step(lookVector('right'), fullSpeed, 100, fullSpeed);
    let look: Facing8 = 'right';
    const frame = (want: Facing8 | undefined, ms: number): number => {
      look = pace.step(look, want, ms, ramp.speed === 0);
      const dir = want === undefined ? [0, 0] as const : lookVector(want);
      return ramp.step(dir, want === undefined ? 0 : fullSpeed, ms, fullSpeed) * pace.groundShare;
    };

    const pressed = frame('left', 60);
    expect(look).toBe('down_right');
    expect(pressed).toBeCloseTo(fullSpeed / 15);
    const released = frame(undefined, 60);
    expect(look).toBe('down');
    expect(pace.pending).toBe('left');
    expect(released).toBeCloseTo(pressed / 2);

    const t = 60 / 88;
    expect(frame('down_right', 60)).toBeCloseTo(pressed + (fullSpeed - pressed) * t * t * (3 - 2 * t));
    expect(look).toBe('down_right');
    expect(pace.pending).toBeUndefined();
    expect(frame('down_right', 28)).toBe(fullSpeed);
    expect(frame('up_left', 16)).toBeCloseTo(fullSpeed / 20); // a new reversal brakes again
    expect(pace.pending).toBe('up_left');
    const stopping = frame(undefined, 16);
    expect(frame(undefined, 104)).toBeLessThan(stopping);
    expect(frame(undefined, 30)).toBe(0);
    expect(pace.groundShare).toBe(1);
  });

  test('eased release holds the brake and a new wide press eases from the current share', () => {
    const pace = new TurnPace();
    let look = pace.step('right', 'left', 60);
    look = pace.step(look, 'left', 20);
    expect(look).toBe('down_right');
    expect(pace.groundShare).toBe(0.05);
    look = pace.step(look, undefined, 16);
    expect(pace.pending).toBe('left');
    expect(pace.groundShare).toBe(0.05);
    look = pace.step(look, 'up_left', 16);
    expect(pace.pending).toBe('up_left');
    expect(pace.groundShare).toBe(0.05);
    expect(pace.step(look, undefined, 60, true)).toBe('down');
    expect(pace.groundShare).toBe(1);
  });

  test('a lone round foot still gives a way around at the low point of the brake', () => {
    const body = new Walker();
    const foot = { x: body.x + 9 + FOOT_RADIUS, y: body.y, r: 9 };
    const floor = turnSpeedShare('eased', 90, 100, -140);
    for (let i = 0; i < 5; i++) {
      body.frame([1, 0], 16, stepMs / floor, () => true, [foot]);
      expect(body.moving).toBe(true);
    }
    for (let i = 0; i < 20; i++) body.frame([1, 0], 16, stepMs, () => true, [foot]);
    expect(body.x).toBeGreaterThan(foot.x + foot.r);
  });

  test('the tremble guard leaves a way through a trunk and wall during a brief crawl', () => {
    const body = new Walker();
    [body.x, body.y] = [817, 870];
    const angle = (260 * Math.PI) / 180;
    const drive = [Math.cos(angle), Math.sin(angle)] as const;
    const discs = [{ x: 793, y: 803, r: 9 }];
    const floor = turnSpeedShare('eased', 90, 100, -140);
    const freeCrawl = (fullSpeed * floor * 16) / 1000;
    let metTrunk = false;
    for (let i = 0; i < 60; i++) {
      const crawling = i >= 24 && i < 32;
      const walked = body.walked;
      body.frame(drive, 16, crawling ? stepMs / floor : stepMs, (tx) => tx < 13, discs);
      if (crawling) {
        expect(body.moving).toBe(true);
        metTrunk ||= body.walked - walked < freeCrawl - 0.001;
      }
    }
    expect(metTrunk).toBe(true);
    expect(body.y).toBeLessThan(750);
  });

  test('the held-reversal guard releases on unimpeded motion even at a twentieth of pace', () => {
    const body = new Walker();
    // Start at the left edge of a closed tile, with the round-contact guard already latched.
    body.x = ART_PX - BODY_BOX.w / 2;
    const start = body.x;
    const drive = [1, 0] as const;
    const discs = [{ x: -ART_PX, y: body.y, r: 9 }];
    Object.assign(body, { held: { steer: drive, move: [1, 0], turns: [], spots: [[body.x, body.y]], stalled: true } });
    const floor = turnSpeedShare('eased', 90, 100, -140);
    body.frame(drive, 16, stepMs / floor, (tx) => tx === 0, discs);
    expect(body.x).toBe(start);
    for (let i = 0; i < 5; i++) body.frame(drive, 16, stepMs / floor, () => true, discs);
    expect(body.x - start).toBeCloseTo((5 * fullSpeed * floor * 16) / 1000, 8);
  });
});

describe('the standard valley walk', () => {
  const tileMs = 364;
  const noop = () => {};
  const session = (pos: [number, number] = [0, 0], facing: GameSession['facing'] = 'right') => ({
    started: true, pos, facing, on: () => noop, report: vi.fn(),
    // a landing asks the kernel whether the tile is a flame (G32): a world with no fire answers no
    bundle: { params: { fire: {} }, map: { props: [] } }, tick: 0,
    state: { tick: 0, player: { race: 'core/human', worn: {}, bag: {}, attrs: {}, restored: [] } },
  });

  afterEach(() => {
    delete (app as Partial<typeof app>).controls;
    delete (app as Partial<typeof app>).ui;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function valley(gait: Gait = 'walk') {
    vi.stubGlobal('window', { location: { search: '' } });
    let ask: Ask;
    app.controls = { mode: 'standard', ask: () => ask } as typeof app.controls;
    app.ui = { blocking: false } as typeof app.ui;
    const world = Object.assign(new WorldScene() as unknown as Pick<WorldScene, 'bind' | 'body'> & {
      walk(s: GameSession, ms: number): void;
      turnPace: TurnPace;
      ramp: SpeedRamp;
      look: Facing8;
    }, {
      b: { races: {}, params: {
        liftables: {}, gait: { run_div: 2, sneak_mul: 2 }, combat: { enabled: 0 },
        load: { base: 100, light_permille: 500, light_step_ms: tileMs, slow_walk_step_ms: 500 }, per_point: { might: 0 },
      } },
      player: { setVisible: noop }, cameras: { main: { startFollow: noop, fadeIn: noop } }, time: { now: 0 },
      effects: { clear: noop }, fightWords: { clear: noop }, gains: { clear: noop }, foeBars: { clear: noop },
      peek: { active: false, end: noop },
      loadClips: noop, refresh: noop, drawBody: noop, walkFrame: noop, faceFrame: noop,
      puffAt: noop, arrive: noop, canWalk: () => true,
    });
    let s = session();
    const bind = (next: typeof s) => { world.bind(next as unknown as GameSession); s = next; };
    const frame = (want: Facing8 | undefined, ms: number) => {
      ask = { dir: want ? lookVector(want) : [0, 0], share: want ? 1 : 0, gait };
      const walked = world.body.walked;
      world.walk(s as unknown as GameSession, ms);
      return world.body.walked - walked;
    };
    bind(s);
    frame('right', gait === 'run' ? 200 : 100);
    return { world, bind, frame, report: s.report };
  }

  test.each(['down', 'down_right', 'down_left'] as const)('a press toward %s from the crawl rises over 88 ms', (want) => {
    const { frame, world } = valley();
    const full = frame('right', 16);
    frame('left', 60);
    expect(frame('left', 20) / 20).toBeCloseTo((full / 16) * 0.05);
    expect(world.look).toBe('down_right');

    const t = 16 / 88;
    expect(frame(want, 16) / full).toBeCloseTo(0.05 + 0.95 * t * t * (3 - 2 * t));
    for (let i = 0; i < 4; i++) expect(frame(want, 16)).toBeLessThan(full);
    expect(frame(want, 8) * 2).toBeCloseTo(full);
  });

  test.each([96, 120])('a %i ms last turn frame only recovers after the final step', (ms) => {
    const { frame, world } = valley();
    const fullPerMs = frame('right', 16) / 16;
    for (let i = 0; i < 3; i++) frame('left', 60);
    expect(world.turnPace.groundShare).toBe(0.05);

    const x = world.body.x;
    const distance = frame('left', ms);
    expect(world.look).toBe('left');
    expect(world.turnPace.groundShare).toBeCloseTo(turnSpeedShare('eased', 0, 180 + ms, ms - 60));
    expect(distance).toBeGreaterThan(ms * fullPerMs * 0.05);
    expect(distance).toBeLessThanOrEqual((ms - 60) * fullPerMs);
    expect(world.body.x).toBeCloseTo(x - distance);
  });

  test('binding at the same facing drops a pending turn, brake and ramp', () => {
    const { bind, frame, world } = valley();
    frame('left', 60);
    frame('left', 60);
    expect(world.look).toBe('down');
    expect(world.turnPace.pending).toBe('left');
    expect(world.turnPace.groundShare).toBe(0.05);
    bind(session([3, 3], 'down'));
    expect(frame(undefined, 16)).toBe(0);
    expect(world.turnPace.pending).toBeUndefined();
    expect(world.turnPace.groundShare).toBe(1);
    expect(world.ramp.speed).toBe(0);
  });

  test('a running crawl uses the softer contact, with the same reported gait', () => {
    const footsteps = vi.spyOn(sound, 'footsteps');
    const { frame, report, world } = valley('run');
    expect(footsteps.mock.lastCall?.[5]).toBe(true);
    frame('left', 60);
    world.body.x = (world.body.tile()[0] + 1) * ART_PX - 0.1;
    world.body.walked = ART_PX * 2 - 0.1;
    report.mockClear();
    frame('left', 20);
    expect(report).toHaveBeenCalledWith(world.body.tile(), false, 'run');
    expect(footsteps.mock.lastCall?.[5]).toBe(false);
  });

  test('a sneaking step is almost silent, and a walking one whole, whatever is carried', () => {
    const footsteps = vi.spyOn(sound, 'footsteps');
    valley('sneak');
    expect(footsteps.mock.lastCall?.[6].level).toBe(0.2);
    valley('walk');
    expect(footsteps.mock.lastCall?.[6].level).toBe(1);
  });
});

describe('turning mid-walk is drawn in the view of the way she turns to', () => {
  test('on a diagonal, the axis the target shares: never the old side view while she steps the new way', () => {
    expect(turningFacing('down_left', 'down', 'left')).toBe('down');
    expect(turningFacing('down_left', 'down_right', 'left')).toBe('down');
    expect(turningFacing('up_left', 'left', 'up')).toBe('left');
    expect(turningFacing('down_right', 'right', 'down')).toBe('right');
  });

  test('an axis is its own view, and a diagonal that shares nothing with the target keeps its hysteresis', () => {
    expect(turningFacing('down', 'right', 'left')).toBe('down');
    expect(turningFacing('down_left', 'up_right', 'left')).toBe('left');
    expect(turningFacing('down_left', undefined, 'down')).toBe('down');
  });

  test('up to down from rest, 30 ms a step: the view changes with the diagonal after the side', () => {
    const pace = new TurnPace();
    let look: Facing8 = 'up';
    let facing: 'up' | 'down' | 'left' | 'right' = 'up';
    const views: string[] = [];
    for (let i = 0; i < 8; i++) {
      look = pace.step(look, 'down', 30, true);
      const turning = turningTo(look, 'down', pace.pending);
      facing = turning ? turningFacing(look, pace.pending ?? 'down', facing) : facing8Axis(look, facing);
      views.push(`${look}:${facing}`);
    }
    // a half turn goes the right way round: up_right (keeps up), right, down_right (down: the target's view), down (arrived)
    expect(views.slice(0, 4)).toEqual(['up_right:up', 'right:right', 'down_right:down', 'down:down']);
  });
});

function facing8Axis(look: Facing8, current: 'up' | 'down' | 'left' | 'right'): 'up' | 'down' | 'left' | 'right' {
  const v = lookVector(look);
  return facingFor(v, current);
}
