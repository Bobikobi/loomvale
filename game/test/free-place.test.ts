/**
 * Free motion (the owner, 15.12): her place is free at the screen's pixel, her drawing stays on the art grid; the held-stone follow is frame-rate free.
 * `deviceAt` is the world coordinate of a body coordinate (art px) rounded to a whole device pixel at the camera's zoom; `followLerp` is the camera's catch-up share for one frame.
 */
import { describe, expect, test } from 'vitest';

import { deviceAt, FOLLOW_PER_FRAME_60, followLerp, ownShadowAt } from '../src/free-place';

const UNIT = 16 / 64; // a world px is four art px: T / ART_PX
const ZOOM = 12; // 3 screen px per art px on the painted valley (contact.ts PAINTED_SCREEN_PX_PER_ART_PX)

describe('deviceAt', () => {
  test('body.x 10.33 art px draws at 31 screen px, not at the whole art px (30)', () => {
    expect(deviceAt(10.33, UNIT, ZOOM) * ZOOM).toBeCloseTo(31, 9);
    expect(deviceAt(10.33, UNIT, ZOOM) * ZOOM).not.toBeCloseTo(30, 3);
  });

  test('every result is a whole device pixel', () => {
    for (let x = 0; x < 20; x += 0.137) expect(Number.isInteger(Math.round(deviceAt(x, UNIT, ZOOM) * ZOOM * 1e6) / 1e6)).toBe(true);
  });

  test('a steady walk of 0.5 art px a frame moves her 1 or 2 screen px a frame, never in 3 px jumps', () => {
    const steps = new Set<number>();
    let last = deviceAt(0, UNIT, ZOOM) * ZOOM;
    for (let i = 1; i <= 200; i++) { const now = deviceAt(i * 0.5, UNIT, ZOOM) * ZOOM; steps.add(Math.round(now - last)); last = now; }
    expect([...steps].sort()).toEqual([1, 2]);
  });

  test('the phone zoom holds: at zoom 4 (1 screen px per art px) she stays on whole art px, at zoom 8 on half art px', () => {
    expect(deviceAt(10.33, UNIT, 4) * 4).toBeCloseTo(10, 9);
    expect(deviceAt(10.33, UNIT, 8) * 8).toBeCloseTo(21, 9);
  });
});

describe('followLerp', () => {
  test('the same feel at 60 fps: 0.12 a frame', () => {
    expect(followLerp(1000 / 60)).toBeCloseTo(0.12, 9);
    expect(FOLLOW_PER_FRAME_60).toBe(0.12);
  });

  test.each([30, 60, 144])('after one second the catch-up left is the same at %i fps', (fps) => {
    let left = 1;
    for (let i = 0; i < fps; i++) left *= 1 - followLerp(1000 / fps);
    expect(left).toBeCloseTo(Math.pow(1 - 0.12, 60), 9);
  });

  test('a zero or negative dt moves nothing, a long dt never overshoots', () => {
    expect(followLerp(0)).toBe(0);
    expect(followLerp(-5)).toBe(0);
    expect(followLerp(5000)).toBeLessThanOrEqual(1);
  });
});

describe('ownShadowAt', () => {
  const DENSITY = 4; // the cast layer's grid: one art px

  test('a moving caster shadow follows the body at the screen pixel: 31 screen px, not the 30 of the art px grid', () => {
    const left = (10.33 * UNIT);
    expect(ownShadowAt(left, 0, 0, DENSITY, ZOOM).x * ZOOM).toBeCloseTo(31, 9);
  });

  test('its shape stays on the art grid: the contact row sits `base` layer rows under the foot, whatever the place', () => {
    for (const feet of [5.03, 5.1, 5.37]) {
      const at = ownShadowAt(0, feet, 3, DENSITY, ZOOM);
      expect(at.y - Math.round(feet * ZOOM) / ZOOM).toBeCloseTo(3 / DENSITY, 9);
    }
  });

  test('the step between body and shadow stays constant on a steady walk (0.4 art px a frame)', () => {
    const gaps = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const body = deviceAt(i * 0.4, UNIT, ZOOM) * ZOOM;
      const shadow = ownShadowAt(i * 0.4 * UNIT, 0, 0, DENSITY, ZOOM).x * ZOOM;
      gaps.add(Math.round(shadow - body));
    }
    expect([...gaps]).toEqual([0]);
  });
});
