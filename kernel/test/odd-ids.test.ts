/** An id that is a word every JavaScript object answers to is no id of the content: the step refuses it and never throws. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, type Tile, newState, npcTile, serialize, step } from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

let bundle: Bundle;
let state: State;
let stall: Tile;

beforeAll(() => {
  bundle = loadBundle();
  const r = step(bundle, newState(bundle, 3), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  state = r.state;
  const [x, y] = npcTile(bundle, 'core/trader')!;
  stall = bfsNear(bundle, state.player, state.player.at, { x, y, w: 1, h: 1 })!.at(-1)!;
});

describe.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('the id "%s"', (id) => {
  test('is refused by every action that names one, and changes nothing', () => {
    const at = state.player.at;
    const asks: Action[] = [
      { t: 'gather', node: id, at },
      { t: 'dig', spot: id, at },
      { t: 'search', spot: id, at },
      { t: 'take', spot: id, at },
      { t: 'craft', recipe: id, at },
      { t: 'eat', item: id },
      { t: 'feed', fire: id, item: id, at },
      { t: 'buy', npc: 'core/trader', item: id, qty: 1, at: stall },
      { t: 'sell', npc: 'core/trader', item: id, qty: 1, at: stall },
      { t: 'sell', npc: id, item: id, qty: 1, at },
      { t: 'restore', restore: id, at },
      { t: 'build', camp: id, at },
      { t: 'accept', quest: id, at },
      { t: 'turnin', quest: id, at },
      { t: 'visit', slot: id, at },
      { t: 'learn', item: id },
      { t: 'wear', item: id },
      { t: 'drop', item: id, qty: 1, at },
      { t: 'pickup', item: id, at },
      { t: 'lift', kind: id, at },
      { t: 'push', kind: id, at, target: [at[0] + 1, at[1]] },
      { t: 'throw', kind: id, at, aim: [at[0] + 2, at[1]] },
      { t: 'board', passage: id, at },
      { t: 'learn_node', node: id, at },
      { t: 'learn_node', node: `${id}/x`, at },
      { t: 'equip', node: `${id}/x`, slot: 0, at },
    ];
    const before = serialize(state);
    for (const ask of asks) {
      const r = step(bundle, state, ask, 600_000);
      expect(r.ok, JSON.stringify(ask)).toBe(false);
    }
    expect(serialize(state)).toBe(before);
  });

  test('is no race, and is a name like any other', () => {
    expect(step(bundle, newState(bundle, 3), { t: 'start', race: id, name: '' }, 0).ok).toBe(false);
    if (id === '__proto__' || id === 'constructor') expect(step(bundle, state, { t: 'carve', name: id }, 0).ok).toBe(true);
  });
});
