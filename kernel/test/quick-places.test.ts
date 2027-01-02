/** The quick places: what fills them, what empties them, and the saves from before them. */
import { beforeAll, describe, expect, test } from 'vitest';

import { QUICK_PLACES, type Action, type Bundle, type State, adaptState, newState, replay, serialize, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
beforeAll(() => { b = loadBundle(); }, 60_000);

const act = (s: State, a: Action, replaying = false) => step(b, s, a, Math.max(s.tick, s.player.busyUntil), { replay: replaying });
const ok = (s: State, a: Action): State => {
  const r = act(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const begin = (places?: true): State => ok(newState(b, 7), { t: 'start', race: 'core/human', name: '', ...(places && { places }) });
/** The thing lies at her feet and she picks it up. */
const picks = (s: State, item: string): State => {
  const at = s.player.at;
  const lying = structuredClone(s);
  ((lying.player.ground ??= {})[`${at[0]},${at[1]}`] ??= {})[item] = 1;
  return ok(lying, { t: 'pickup', item, at });
};
const places = (s: State) => s.player.quick?.at;
const row = (...ids: (string | null)[]) => [...ids, ...Array.from({ length: QUICK_PLACES - ids.length }, () => null)];

describe('the quick places', () => {
  test('a new game begins with eight empty ones, and what she picks up takes the first free one, once', () => {
    let s = begin(true);
    expect(places(s)).toEqual(row());
    s = picks(picks(picks(s, 'core/axe'), 'core/berry'), 'core/berry');
    expect(places(s)).toEqual(row('core/axe', 'core/berry'));
  });

  test('a place she emptied is not filled again with the same thing, and the next new thing takes it', () => {
    let s = picks(picks(begin(true), 'core/axe'), 'core/berry');
    s = ok(s, { t: 'quick', place: 0, item: null });
    s = picks(ok(s, { t: 'drop', item: 'core/axe', qty: 1, at: s.player.at }), 'core/axe');
    expect(places(s)).toEqual(row(null, 'core/berry'));
    expect(places(picks(s, 'core/snare'))).toEqual(row('core/snare', 'core/berry'));
  });

  test('a thing stays in its place at zero', () => {
    let s = picks(begin(true), 'core/berry');
    s = ok(s, { t: 'drop', item: 'core/berry', qty: 1, at: s.player.at });
    expect(places(s)).toEqual(row('core/berry'));
    expect(places(ok(s, { t: 'quick', place: 4, item: 'core/berry' }))![4], 'and can be moved at zero').toBe('core/berry');
  });

  test('with all eight taken a new thing waits, and takes a place once one is free', () => {
    let s = begin(true);
    const full = Object.keys(b.items).filter((id) => id !== 'core/axe').slice(0, QUICK_PLACES);
    s.player.quick = { at: [...full], had: [...full] };
    s = picks(s, 'core/axe');
    expect(places(s)).toEqual(full);
    s = ok(s, { t: 'quick', place: 2, item: null });
    s = picks(ok(s, { t: 'drop', item: 'core/axe', qty: 1, at: s.player.at }), 'core/axe');
    expect(places(s)![2]).toBe('core/axe');
  });

  test('a thing stands in one place: put elsewhere it moves, and trades with what was there', () => {
    const s = picks(picks(begin(true), 'core/axe'), 'core/berry');
    expect(places(ok(s, { t: 'quick', place: 1, item: 'core/axe' }))).toEqual(row('core/berry', 'core/axe'));
    expect(places(ok(s, { t: 'quick', place: 5, item: 'core/axe' }))).toEqual([null, 'core/berry', null, null, null, 'core/axe', null, null]);
  });

  test('an unknown thing, one she does not have, a place that is none and an empty place emptied are refused', () => {
    const s = begin(true);
    for (const item of ['core/nothing', 'constructor', 'core/axe']) expect(act(s, { t: 'quick', place: 0, item }).ok, item).toBe(false);
    const has = picks(s, 'core/axe');
    for (const place of [-1, QUICK_PLACES, 0.5]) expect(act(has, { t: 'quick', place, item: 'core/axe' }).ok, String(place)).toBe(false);
    expect(act(s, { t: 'quick', place: 0, item: null })).toEqual({ ok: false, error: 'That place is empty.' });
  });
});

describe('a save from before them', () => {
  test('plays on with no places, and the first one filled by hand begins them', () => {
    const s = picks(begin(), 'core/axe');
    expect('quick' in s.player).toBe(false);
    expect('quick' in adaptState(b, { ...s, kernel: '0.78.0' })!.player).toBe(false);
    const filled = ok(s, { t: 'quick', place: 3, item: 'core/axe' });
    expect(places(filled)).toEqual([null, null, null, 'core/axe', null, null, null, null]);
    expect(places(picks(filled, 'core/berry'))![0]).toBe('core/berry');
  });

  test('an older log replays to the state it left, and a new one to the one it leaves', () => {
    for (const places of [undefined, true] as const) {
      const start = newState(b, 7);
      const a: Action = { t: 'start', race: 'core/human', name: '', ...(places && { places }) };
      const live = step(b, start, a, 0);
      const again = replay(b, start, [{ a, tick: 0 }]);
      expect(live.ok && serialize(live.state)).toBe(serialize(again.state));
      expect('quick' in again.state.player).toBe(places === true);
    }
  });

  test('an id that left the content leaves its place', () => {
    const s = picks(begin(true), 'core/axe');
    s.player.quick = { at: row('core/gone', 'core/axe'), had: ['core/gone', 'core/axe'] };
    expect(adaptState(b, s)!.player.quick).toEqual({ at: row(null, 'core/axe'), had: ['core/axe'] });
  });
});
