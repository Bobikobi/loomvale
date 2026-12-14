/**
 * The painted page's smooth air (track #1307), the pure half: a piece flies over one ground row, moves by fractions of a pixel, and each kind
 * keeps the classic door's rate and cap. Its colours are steps of the shared ramps.
 */
import { describe, expect, test } from 'vitest';

import { AirFlight, birth, DUST, FLY, MOTE, pieceAt, pieceColumn, shaftSpot } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { seeded } from '../src/flicker';
import { AIR_PREFIX } from '../src/idle-air';
import { RAMPS } from '../src/light';

const FULL = ambientOf({ motion: true, motionFull: true });

describe('the kinds', () => {
  test('wear the smooth air prefix and take their colours from the shared ramps', () => {
    const steps = new Set(RAMPS.flat());
    for (const spec of [MOTE, DUST, FLY]) {
      expect(spec.key.startsWith(AIR_PREFIX)).toBe(true);
      for (const ink of [...spec.glow.ink, ...(spec.glow.heart ? [spec.glow.heart.ink] : [])]) expect(steps.has(ink)).toBe(true);
    }
  });

  test('keep the dust apart from the firefly: a speck laid over, many, and only inside the shaft', () => {
    expect(DUST.glow.add).toBe(false);
    expect(DUST.glow.across).toBeLessThan(FLY.glow.across / 4);
    expect(DUST.crowd).toBeGreaterThan(1);
    const rng = seeded(4);
    for (let i = 0; i < 200; i++) {
      const [x, y] = shaftSpot(rng, [0, 0, 100, 100], 16);
      expect(Math.abs(x - y) / Math.SQRT2).toBeLessThanOrEqual(8);
    }
  });

  test('only the firefly gives light of its own', () => {
    expect([MOTE.lit, DUST.lit, FLY.lit]).toEqual([false, false, true]);
  });
});

describe('a piece', () => {
  test('keeps its ground row, under where it was born, for its whole life', () => {
    const rng = seeded(1);
    const p = birth(rng, MOTE, 100, 50, 0);
    expect(p.ground - p.y).toBeGreaterThanOrEqual(MOTE.lift[0]);
    expect(p.ground - p.y).toBeLessThanOrEqual(MOTE.lift[1]);
  });

  test('moves by fractions of a pixel and ends with its life', () => {
    const p = { born: 0, life: 4000, x: 10, y: 20, vx: 1, vy: -2, ground: 30 };
    expect(pieceAt(p, MOTE, 100)).toMatchObject({ x: 10.1, y: 19.8 });
    expect(pieceAt(p, MOTE, 2000)?.alpha).toBeCloseTo(0.9);
    expect(pieceAt(p, MOTE, 4000)).toBeUndefined();
  });
});

describe('a flight', () => {
  test('births one piece each period and never more than the cap', () => {
    const flight = new AirFlight(FLY, FULL.flies, seeded(2));
    const alive = (now: number) => flight.slots.filter((p) => p && now - p.born < p.life).length;
    flight.step(0, true, () => [0, 0]);
    flight.step(FULL.flies.every - 1, true, () => [0, 0]);
    expect(alive(FULL.flies.every - 1)).toBe(1);
    let most = 0;
    for (let now = 0; now < 60_000; now += 16) {
      flight.step(now, true, () => [0, 0]);
      most = Math.max(most, alive(now));
    }
    expect(most).toBeLessThanOrEqual(FULL.flies.cap);
    expect(most).toBeGreaterThan(1);
    expect(flight.slots.length).toBeLessThanOrEqual(FULL.flies.cap);
  });

  test('that stops emitting lets its pieces live out and births none', () => {
    const flight = new AirFlight(MOTE, FULL.motes, seeded(3));
    flight.step(0, true, () => [0, 0]);
    flight.step(1000, false, () => [0, 0]);
    expect(flight.slots.filter(Boolean)).toHaveLength(1);
    flight.step(MOTE.life[1] + 1, false, () => [0, 0]);
    expect(flight.slots.filter(Boolean)).toHaveLength(0);
  });
});

describe('a covering piece that sways', () => {
  test('is read through the padding of its wind frame, both ways round', () => {
    // a piece 10 wide leaning up to 3: its frame is 16, three columns of nothing on each side
    expect(pieceColumn(3, 16, 10, false)).toBe(0);
    expect(pieceColumn(12, 16, 10, false)).toBe(9);
    expect(pieceColumn(12, 16, 10, true)).toBe(0);
    for (const lx of [0, 2, 13, 15]) expect(pieceColumn(lx, 16, 10, false)).toBeUndefined();
    // a still piece's frame is its own width
    expect(pieceColumn(4, 10, 10, false)).toBe(4);
    expect(pieceColumn(4, 10, 10, true)).toBe(5);
  });
});
