import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, makeWalkable, newState, npcTile, replay, serialize, step } from '@game/kernel';
import { MAX_VISIBLE_STEPS, activeQuests, questSteps, visibleSteps } from '../src/text';
import { loadBundle } from '../../tools/test/helpers/world';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

const OPENING = ['core/first-fire', 'core/into-town', 'core/three-fruits', 'core/a-coin-for-maru', 'core/herbs-for-pell', 'core/a-whole-one', 'core/something-warm'];
const ARCH = 'core/the-night-arch';
const LONG_NIGHT = 'core/the-long-night';

describe('the tracked task', () => {
  test('the first fire says where it is built: another ring of stones lies in sight by the bridge, and nothing can be built there', () => {
    const line = questSteps(bundle, newState(bundle, 1), 'core/first-fire')[0]!.text;
    expect(line).toBe('Log 0/2 - then build a Campfire in the clearing south of the bridge road, by the two carved posts');
  });

  test('reads the same after a save and in a replay: it follows a rule, not the order the tasks were taken in', () => {
    const log: { a: Action; tick: number }[] = [];
    let s = newState(bundle, 1);
    const act = (a: Action, tick: number): void => {
      const r = step(bundle, s, a, tick);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      log.push({ a, tick });
    };
    act({ t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    // the opening as played
    for (const id of Object.keys(s.player.quests)) if (s.player.quests[id] === 'active') s.player.quests[id] = 'done';
    for (const id of OPENING) s.player.quests[id] = 'done';
    const seeded = structuredClone(s);
    // the next step opens the arch at night by itself; then the long night is taken from Maru
    act({ t: 'move', at: s.player.at }, 1000);
    expect(s.player.quests[ARCH]).toBe('active');
    const maru = npcTile(bundle, 'core/elder')!;
    const walk = makeWalkable(bundle);
    const at = ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const)
      .map(([dx, dy]): [number, number] => [maru[0] + dx, maru[1] + dy])
      .find(([x, y]) => walk(x, y, s.player))!;
    act({ t: 'move', at }, 900_000);
    act({ t: 'accept', quest: LONG_NIGHT, at }, 901_000);

    const saved = JSON.parse(serialize(s)) as State;
    const replayed = replay(bundle, seeded, log.slice(1));
    expect(replayed.error).toBeUndefined();
    // the keys keep the order the tasks opened in only until a save: the saved form sorts them (R3),
    // so "the newest task" cannot be read from them
    const order = (st: State) => Object.keys(st.player.quests).filter((id) => id === ARCH || id === LONG_NIGHT);
    expect(order(s)).toEqual([ARCH, LONG_NIGHT]);
    expect(order(saved)).toEqual([LONG_NIGHT, ARCH]);
    // the tracker goes by its rule (the tasks that need nobody first), the same live, saved and replayed
    expect(activeQuests(bundle, s)).toEqual([ARCH, LONG_NIGHT]);
    expect(activeQuests(bundle, saved)).toEqual([ARCH, LONG_NIGHT]);
    expect(activeQuests(bundle, replayed.state)).toEqual([ARCH, LONG_NIGHT]);
  });
});

describe('G3: at most three steps visible at once', () => {
  const five = (b: Bundle): { b: Bundle; s: State; id: string } => {
    const fixture = structuredClone(b);
    const id = 'core/five-open-steps';
    const base = Object.values(fixture.quests)[0]!;
    fixture.quests[id] = {
      ...structuredClone(base), id, giver: undefined,
      steps: Array.from({ length: 5 }, (_, i) => ({ kind: 'bring' as const, item: 'core/herb', qty: i + 1 })),
    } as never;
    const s = newState(fixture, 3);
    s.player.quests[id] = 'active';
    return { b: fixture, s, id };
  };

  test('a chain with five open steps shows three, and the next one appears when the first closes', () => {
    const { b, s, id } = five(bundle);
    expect(questSteps(b, s, id)).toHaveLength(5);
    expect(questSteps(b, s, id).every((st) => !st.done)).toBe(true);
    const shown = visibleSteps(b, s, id);
    expect(MAX_VISIBLE_STEPS).toBe(3);
    expect(shown).toHaveLength(3);
    expect(shown.map((st) => st.text)).toEqual(questSteps(b, s, id).slice(0, 3).map((st) => st.text));
    s.player.bag['core/herb'] = 1;
    const next = visibleSteps(b, s, id);
    expect(next).toHaveLength(3);
    expect(next.map((st) => st.text)).toEqual(questSteps(b, s, id).slice(1, 4).map((st) => st.text));
    s.player.bag['core/herb'] = 2;
    expect(visibleSteps(b, s, id).map((st) => st.text)).toEqual(questSteps(b, s, id).slice(2, 5).map((st) => st.text));
  });

  test('is red for a view that lists every step (fixture)', () => {
    const { b, s, id } = five(bundle);
    const everything = questSteps(b, s, id);
    expect(everything.length).toBeGreaterThan(MAX_VISIBLE_STEPS);
  });

  test('no real quest shows more than three steps', () => {
    for (const id of Object.keys(bundle.quests)) {
      expect(visibleSteps(bundle, newState(bundle, 1), id).length, id).toBeLessThanOrEqual(MAX_VISIBLE_STEPS);
    }
  });
});
