/**
 * A searchable on a character's home (a desk in Maru's room, DECISIONS 2026-12-21): searched from the step of the home's door only, and only while
 * the home's `when` holds (the key a quest gave). The bundle gets a test desk; no content file holds one yet.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type Rect, type State, type StepResult, near, newState, step } from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

const KEY = 'core/maru-house-key';
const DESK = 'test/maru-desk';
let b: Bundle;
let started: State;
let door: readonly [number, number];
let stepTile: [number, number];

beforeAll(() => {
  const core = loadBundle();
  const log = core.searchables['core/hollow-log']!;
  // one row that always lands, so a search always holds something to take
  const desk = { ...log, id: DESK, title: 'A desk', rows: [{ item: 'core/berry', chance_pct: 100 }], place: { home: 'core/elder' } };
  b = { ...core, searchables: { ...core.searchables, [DESK]: desk } };
  const r = step(b, newState(b, 11), { t: 'start', race: 'core/human', name: 'Seeker' }, 0);
  if (!r.ok) throw new Error(r.error);
  started = r.state;
  door = b.npcs['core/elder']!.home!.door;
  stepTile = [door[0], door[1] + 1];
});

const withKey = (s: State): State => ({ ...s, player: { ...s.player, bag: { ...s.player.bag, [KEY]: 1 } } });
const at = (s: State, tile: [number, number]): State => ({ ...s, player: { ...s.player, at: tile } });
const ok = (r: StepResult): Extract<StepResult, { ok: true }> => {
  if (!r.ok) throw new Error(r.error);
  return r;
};
const error = (r: StepResult): string => {
  if (r.ok) throw new Error('expected a refusal');
  return r.error;
};

describe('a desk in a home', () => {
  test('the premise: the step under the door is a tile she can reach, and her start is far from it', () => {
    expect(near(started.player.at, { x: door[0], y: door[1], w: 1, h: 1 })).toBe(false);
  });

  test('with the key, from the step of the door: the search shows its rows and a take moves them into the bag', () => {
    const s = withKey(at(started, stepTile));
    const found = ok(step(b, s, { t: 'search', spot: DESK, at: stepTile }, 0));
    const ev = found.events.find((e) => e.e === 'search');
    expect(ev).toMatchObject({ spot: DESK, rows: ['core/berry'] });
    const took = ok(step(b, found.state, { t: 'take', spot: DESK, at: stepTile }, 0));
    expect(took.state.player.bag['core/berry']).toBe(1);
  });

  test('from outside, key in the bag: too far away, for the search and for the take', () => {
    const s = withKey(started);
    expect(error(step(b, s, { t: 'search', spot: DESK, at: started.player.at }, 0))).toBe('That is too far away.');
    expect(error(step(b, s, { t: 'take', spot: DESK, at: started.player.at }, 0))).toBe('That is too far away.');
  });

  test('without the key, at the step: the door\'s own locked line, for the search and for the take', () => {
    const locked = b.npcs['core/elder']!.home!.locked ?? 'It is locked.';
    const s = at(started, stepTile);
    expect(error(step(b, s, { t: 'search', spot: DESK, at: stepTile }, 0))).toBe(locked);
    expect(error(step(b, s, { t: 'take', spot: DESK, at: stepTile }, 0))).toBe(locked);
  });

  test('rows found while the key was held cannot be taken once it is gone', () => {
    const s = withKey(at(started, stepTile));
    const found = ok(step(b, s, { t: 'search', spot: DESK, at: stepTile }, 0)).state;
    const bag = { ...found.player.bag };
    delete bag[KEY];
    const lost = { ...found, player: { ...found.player, bag } };
    expect(error(step(b, lost, { t: 'take', spot: DESK, at: stepTile }, 0))).toBe(b.npcs['core/elder']!.home!.locked ?? 'It is locked.');
  });

  test('two pieces of one home are searched each on its own, both from the step and both behind the key', () => {
    const BASKET = 'test/wood-basket';
    const two = { ...b, searchables: { ...b.searchables, [BASKET]: { ...b.searchables[DESK]!, id: BASKET, rows: [{ item: 'core/branch', chance_pct: 100 }], place: { home: 'core/elder', piece: 'wood_basket' } } } };
    const s = withKey(at(started, stepTile));
    const desk = ok(step(two, s, { t: 'search', spot: DESK, at: stepTile }, 0)).state;
    const both = ok(step(two, desk, { t: 'search', spot: BASKET, at: stepTile }, 0)).state;
    expect(both.searched[DESK]!.rows).toEqual(['core/berry']);
    expect(both.searched[BASKET]!.rows).toEqual(['core/branch']);
    expect(error(step(two, at(started, stepTile), { t: 'search', spot: BASKET, at: stepTile }, 0))).toBe(b.npcs['core/elder']!.home!.locked ?? 'It is locked.');
  });

  test('a searchable on a character with no home, or one that is not there, is nothing to search', () => {
    const s = withKey(at(started, stepTile));
    const stray = (home: string) => ({ ...b, searchables: { ...b.searchables, [DESK]: { ...b.searchables[DESK]!, place: { home } } } });
    expect(error(step(stray('core/trader'), s, { t: 'search', spot: DESK, at: stepTile }, 0))).toBe('There is nothing to search here.');
    expect(error(step(stray('core/nobody'), s, { t: 'search', spot: DESK, at: stepTile }, 0))).toBe('There is nothing to search here.');
  });

  test('a prop\'s searchable is unchanged: the hollow log is searched beside the log, key or not, and not from afar', () => {
    const log = b.searchables['core/hollow-log']!;
    const prop = b.map.props.find((p) => p.id === log.place.prop)! as Rect;
    const open = Object.values(b.restores).filter((x) => x.passable).map((x) => x.id);
    const beside = bfsNear(b, { restored: open, camp: [] }, started.player.at, prop)!.at(-1)! as [number, number];
    for (const s of [at(started, beside), withKey(at(started, beside))]) {
      expect(ok(step(b, s, { t: 'search', spot: 'core/hollow-log', at: beside }, 0)).events.some((e) => e.e === 'search')).toBe(true);
    }
    expect(error(step(b, started, { t: 'search', spot: 'core/hollow-log', at: started.player.at }, 0))).toBe('That is too far away.');
  });
});
