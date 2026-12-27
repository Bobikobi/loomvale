/** One free dish from a character, once for each player (`npc.treat`): eaten beside them, never in the bag, never for gold. */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, adaptState, hpCap, newState, npcTile, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const COOK = 'core/trader';
const OTHER = 'core/elder';
const DISH = 'core/berry-mash';

let b: Bundle;
let beside: Tile;

beforeAll(() => {
  b = structuredClone(loadBundle());
  b.npcs[COOK]!.treat = { item: DISH, offer: 'The first is free.', given: 'Eat.', full: 'Come back hungry.' };
  delete b.npcs[OTHER]!.treat;
  const [x, y] = npcTile(b, COOK)!;
  beside = [x, y + 1];
});

/** A character beside the cook with this much health missing, in milli-points. */
function hungry(missing: number): State {
  const r = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.at = [...beside];
  r.state.player.hp = hpCap(b, r.state) - missing;
  return r.state;
}
const ask = (s: State, npc = COOK, at: Tile = beside) => step(b, s, { t: 'treat', npc, at }, s.tick + 1000);

describe('a free dish', () => {
  test('heals as the same dish from the bag does, and touches neither the bag nor the gold', () => {
    const s = hungry(30_000);
    const r = ask(s);
    if (!r.ok) throw new Error(r.error);
    const bought = structuredClone(s);
    bought.player.bag[DISH] = 1;
    const ate = step(b, bought, { t: 'eat', item: DISH }, s.tick + 1000);
    if (!ate.ok) throw new Error(ate.error);
    expect(r.state.player.hp).toBeGreaterThan(s.player.hp);
    expect(r.state.player.hp).toBe(ate.state.player.hp);
    expect(r.state.player.bag).toEqual(s.player.bag);
    expect([r.state.player.gold, r.state.player.boundGold, r.state.ledger]).toEqual([s.player.gold, s.player.boundGold, s.ledger]);
    expect(r.events).toContainEqual({ e: 'eat', item: DISH, hp: r.state.player.hp });
    expect(r.state.player.treated).toEqual([COOK]);
  });

  test('is given once', () => {
    const r = ask(hungry(60_000));
    if (!r.ok) throw new Error(r.error);
    expect(ask(r.state)).toEqual({ ok: false, error: 'You already had that.' });
  });

  test('is kept for a player whose health is full', () => {
    const s = hungry(0);
    expect(ask(s)).toEqual({ ok: false, error: 'You are full.' });
    s.player.hp -= 1000;
    expect(ask(s).ok).toBe(true);
  });

  test('comes only from a character who gives one, and only beside them', () => {
    const s = hungry(30_000);
    expect(ask(s, OTHER)).toEqual({ ok: false, error: 'Nobody offers that.' });
    expect(ask(s, 'core/nobody')).toEqual({ ok: false, error: 'Nobody offers that.' });
    const far: Tile = [beside[0], beside[1] + 2];
    expect(ask({ ...s, player: { ...s.player, at: far } }, COOK, far).ok).toBe(false);
  });

  test('waits for a player whose save is from v0.1.22', () => {
    const file = JSON.parse(readFileSync(new URL('./fixtures/fallen-pack-kernel-0.53.0.json', import.meta.url), 'utf8')) as { state: string };
    const state = JSON.parse(file.state) as State;
    expect('treated' in state.player).toBe(false);
    const s = adaptState(b, state)!;
    expect(s).toBeDefined();
    expect(s.player.treated).toBeUndefined();
    s.player.at = [...beside];
    s.player.busyUntil = s.tick;
    s.player.hp = hpCap(b, s) - 30_000;
    const r = ask(s);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.treated).toEqual([COOK]);
    // and the memory of it stays through a later release
    expect(adaptState({ ...b, tag: 'a-later-world' }, r.state)!.player.treated).toEqual([COOK]);
  });
});
