/**
 * The water tiles beside the bank that take her body in (bank.ts): the tile told to the kernel stays the bank's, the kernel takes every such report, and nothing new is crossed.
 */
import { type Bundle, isGap, makeWalkable, newState, step, walkDistance } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { bankOf } from '../src/bank';
import { planFlight } from '../src/flight';
import { type Open, boxFree } from '../src/walking';

const b: Bundle = loadBundle();
const walkable = makeWalkable(b, true);
const bank = bankOf(b, walkable);
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const state = started.state;
const whole = { ...state, player: { ...state.player, restored: ['core/old-bridge'] } };
const landOf = (view: typeof state): Open => (x, y) => walkable(x, y, view.player);
const tiles = Array.from({ length: b.map.width * b.map.height }, (_, i): [number, number] => [i % b.map.width, Math.floor(i / b.map.width)]);
const wade = tiles.filter(([x, y]) => bank.home(x, y));
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

describe('the water beside the bank', () => {
  test('is water by the map, and its home is open ground on its side', () => {
    expect(wade.length).toBeGreaterThan(30);
    for (const [x, y] of wade) {
      expect(isGap(b, x, y), `${x},${y}`).toBe(true);
      expect(walkable(x, y, whole.player), `${x},${y}`).toBe(false);
      const [hx, hy] = bank.home(x, y)!;
      expect(Math.abs(hx - x) + Math.abs(hy - y), `${x},${y}`).toBe(1);
      expect(walkable(hx, hy, state.player), `${x},${y}: the home is there with the bridge down`).toBe(true);
    }
  });

  test.each([['down', state], ['whole', whole]] as const)('with the bridge %s every step in, along and out of it is a report the kernel takes', (_, view) => {
    const land = landOf(view);
    let steps = 0;
    for (const at of wade) for (const [dx, dy] of AROUND) {
      const to: [number, number] = [at[0] + dx, at[1] + dy];
      const goes = bank.open(land, to[0], to[1], at);
      expect(bank.open(land, at[0], at[1], to) && (bank.home(...to) !== undefined || land(to[0], to[1], to)), `${at} and ${to}: the same both ways`).toBe(goes);
      if (!goes) continue;
      steps++;
      const [p, q] = [bank.home(...at)!, bank.home(...to) ?? to];
      expect(walkDistance(b, view, p, q, 2), `${at} to ${to}: told as ${p} to ${q}`).toBeDefined();
    }
    expect(steps).toBeGreaterThan(60);
  });

  test('is not entered from the bridge, and the middle of the river is as shut as it was', () => {
    const land = landOf(whole);
    for (const x of [7, 8, 9]) for (const y of [11, 12]) for (const [dx, dy] of AROUND) {
      if (walkable(x, y, state.player) || !bank.home(x + dx, y + dy)) continue;
      expect(bank.open(land, x + dx, y + dy, [x, y]), `${x},${y} to ${x + dx},${y + dy}`).toBe(false);
    }
    expect(bank.home(8, 10), 'the water under the bridge').toBeUndefined();
  });

  test('holds a standing body, and other ground is judged as before', () => {
    const land = landOf(state);
    const [x, y] = wade.find(([wx, wy]) => wx === 9 && wy === 9)!;
    expect(boxFree(x * 64 + 32, y * 64 + 32, (tx, ty, from) => bank.open(land, tx, ty, from), [])).toBe(true);
    for (const [tx, ty] of tiles) if (!bank.home(tx, ty)) expect(bank.open(land, tx, ty, [tx, ty])).toBe(land(tx, ty, [tx, ty]));
  });

  test('a jump from it is asked of the kernel from the tile she is told on', () => {
    const asked: string[] = [];
    planFlight({
      tile: [10, 9],
      rule: (from, to) => { asked.push(`${from}>${to}`); return { ok: false, why: '' }; },
      air: () => true, walk: () => true, land: () => true, shut: () => false, discs: [],
    }, [9 * 64 + 40, 9 * 64 + 32], [1, 0], 0.17, 400);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.startsWith('10,9>'))).toBe(true);
  });
});
