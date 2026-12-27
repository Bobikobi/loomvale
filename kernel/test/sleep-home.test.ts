/**
 * A night in a character's bed (`home.bed`, the cellar Maru gives, DECISIONS 2026-12-21; G16, G32): lying down is the `sleep` action, taken from the step of
 * the home's door while the key is held, from 19:00 to dawn. The night is the sleeper's own: the step touches their health, their busy time and their hunt
 * clock, and nothing shared, so a second player in the valley loses no time when the first one sleeps. The bundle gets a test bed too (Maru's own house holds one since PR 3b).
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { BED_FROM_HOUR, type Bundle, type State, type StepResult, hourOf, hpCap, newState, sleepUntil, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const KEY = 'core/maru-house-key';
const ELDER = 'core/elder';
let b: Bundle;
let started: State;
let stepTile: [number, number];
let hour: number;

/** The tick of an hour of the first day after the noon start, or of the next morning for hours before noon. */
const at = (h: number): number => (h >= 12 ? h - 12 : h + 12) * hour;

beforeAll(() => {
  const core = loadBundle();
  const elder = core.npcs[ELDER]!;
  b = { ...core, npcs: { ...core.npcs, [ELDER]: { ...elder, home: { ...elder.home!, bed: true } } } };
  hour = b.params.day_length_ms / 24;
  const r = step(b, newState(b, 11), { t: 'start', race: 'core/human', name: 'Sleeper' }, 0);
  if (!r.ok) throw new Error(r.error);
  started = r.state;
  const door = b.npcs[ELDER]!.home!.door;
  stepTile = [door[0], door[1] + 1];
});

const ready = (s: State = started, key = true): State => ({ ...s, player: { ...s.player, at: stepTile, bag: key ? { ...s.player.bag, [KEY]: 1 } : s.player.bag } });
const lie = (s: State, tick: number, place = ELDER, tile: [number, number] = stepTile): StepResult => step(b, s, { t: 'sleep', place, at: tile }, tick);
const ok = (r: StepResult): Extract<StepResult, { ok: true }> => {
  if (!r.ok) throw new Error(r.error);
  return r;
};
const error = (r: StepResult): string => {
  if (r.ok) throw new Error('expected a refusal');
  return r.error;
};

describe('the hours of a bed', () => {
  test('by day there is none; from 19:00 there is, to the next 05:00', () => {
    expect(BED_FROM_HOUR).toBe(19);
    expect(sleepUntil(b, at(18))).toBeUndefined();
    expect(sleepUntil(b, at(19) - 1)).toBeUndefined();
    expect(sleepUntil(b, at(19))).toBe(at(5));
    expect(sleepUntil(b, at(23))).toBe(at(5));
    expect(sleepUntil(b, at(4))).toBe(at(5));
    expect(hourOf(b, at(5))).toBe(5);
  });
});

describe('lying down in a home bed', () => {
  test('at night, with the key, from the step: health full, busy to dawn, one event', () => {
    const hurt = ready();
    hurt.player.hp = 1;
    const r = ok(lie(hurt, at(21)));
    expect(r.state.player.hp).toBe(hpCap(b, r.state));
    expect(r.state.player.busyUntil).toBe(at(5));
    expect(r.events).toEqual([{ e: 'sleep', place: ELDER, until: at(5) }]);
  });

  test('by day it is refused and changes nothing', () => {
    const s = ready();
    const input = JSON.stringify(s);
    expect(error(lie(s, at(14)))).toBe('The bed is for the night. Come back at dusk.');
    expect(JSON.stringify(s)).toBe(input);
  });

  test('without the key the door says why, as at the door', () => {
    expect(error(lie(ready(started, false), at(21)))).toBe(b.npcs[ELDER]!.home!.locked ?? 'It is locked.');
  });

  test('a house with no bed, and a place that is none, give none', () => {
    const real = loadBundle();
    const elder = real.npcs[ELDER]!;
    const { bed: _bed, ...home } = elder.home!;
    const core = { ...real, npcs: { ...real.npcs, [ELDER]: { ...elder, home } } };
    const s = ready();
    expect(error(step(core, s, { t: 'sleep', place: ELDER, at: stepTile }, at(21)))).toBe('There is no bed here.');
    expect(error(lie(s, at(21), 'core/trader'))).toBe('There is no bed here.');
    expect(error(lie(s, at(21), 'core/no-such-place'))).toBe('There is no bed here.');
  });

  test('only from the step of the door', () => {
    const far: [number, number] = [stepTile[0] + 9, stepTile[1] + 9];
    expect(error(lie(ready(), at(21), ELDER, far))).toMatch(/too far|cannot stand/);
  });

  test('asleep, the player is busy until dawn and may act at it', () => {
    const slept = ok(lie(ready(), at(21))).state;
    expect(error(step(b, slept, { t: 'sort' }, at(23)))).toBe('You are asleep.');
    ok(step(b, slept, { t: 'sort' }, at(5)));
  });

  test('asleep, not even a position report goes through, and nothing that clears the busy time lets a second night begin', () => {
    const slept = ok(lie(ready(), at(21))).state;
    const next: [number, number] = [stepTile[0] + 1, stepTile[1]];
    expect(error(step(b, slept, { t: 'move', at: next }, at(22)))).toBe('You are asleep.');
    // the busy time cleared by anything else (a fall does it): the sleeper is still asleep, and a second night is refused
    const cleared = { ...slept, player: { ...slept.player, busyUntil: 0 } };
    expect(error(lie(cleared, at(22)))).toBe('You are asleep.');
    // at dawn the sleeper may lie down again only when it is night again
    expect(error(lie(cleared, at(5)))).toBe('The bed is for the night. Come back at dusk.');
  });

  test('a night begun late is short: at 02:00 the bed lasts to 05:00', () => {
    const r = ok(lie(ready(), at(2)));
    expect(r.state.player.busyUntil).toBe(at(5));
  });
});

describe('the night belongs to the sleeper alone', () => {
  test('the hunt clock pauses by the night, so a catch or a snare does not spoil asleep (G28)', () => {
    const before = ready();
    before.player.huntPausedMs = 1_000;
    const r = ok(lie(before, at(21)));
    expect(r.state.player.huntPausedMs).toBe(1_000 + (at(5) - at(21)));
  });

  test('a second player is untouched: the step reads and writes the sleeper\'s own state only', () => {
    const first = ready();
    const second = ready();
    const frozen = JSON.stringify(second);
    const world = JSON.stringify([started, b.npcs[ELDER]]);
    const input = JSON.stringify(first);
    ok(lie(first, at(21)));
    // the sleeper's input state, the shared start both were made from and the bundle are all as they were: the step wrote a copy of the sleeper's own state and nothing else
    expect(JSON.stringify(first)).toBe(input);
    expect(JSON.stringify([started, b.npcs[ELDER]])).toBe(world);
    expect(JSON.stringify(second)).toBe(frozen);
    // the second, stepping at the same world tick, sees the same clock as before: nothing a sleeper does moves it
    const other = ok(step(b, second, { t: 'sort' }, at(21)));
    expect(other.state.tick).toBe(at(21));
    expect(other.state.player.busyUntil).toBe(second.player.busyUntil);
  });
});
