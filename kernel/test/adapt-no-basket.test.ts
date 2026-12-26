/** The basket left the game (kernel 0.67.0): a save that holds one, or one of the two reed ones, loses only those, is paid nothing, and plays on. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, adaptState, step, type Bundle, type State, type Tile } from '../src';
import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

/** A character played on the content before the change: the west bank's basket and axe taken up, herbs picked, a second basket bought. */
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/save-kernel-0.66.0-basket.json', import.meta.url), 'utf8')) as { state: string };
const GONE = ['core/basket', 'core/reed-basket', 'core/fine-basket'];

let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

const saved = (): State => JSON.parse(FIXTURE.state) as State;

/** The bag without what left, as it was. */
const rest = (bag: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(bag).filter(([id]) => !GONE.includes(id)));

/** A basket of every kind, everywhere a save can hold one. */
function everywhere(): State {
  const state = saved();
  const p = state.player;
  const [x, y] = p.at;
  Object.assign(p.bag, { 'core/basket': 2, 'core/reed-basket': 1, 'core/fine-basket': 1 });
  p.wear = { ...p.wear, 'core/basket': 12, 'core/reed-basket': 3, 'core/axe': 5 };
  p.worn.hand = 'core/reed-basket';
  p.recipes = [...p.recipes, 'core/reed-basket', 'core/fine-basket'].sort();
  p.made['core/reed-basket'] = 2;
  p.tries['core/fine-basket'] = 4;
  p.ground = { [`${x},${y}`]: { 'core/basket': 1, 'core/berry': 1 } };
  p.groundWear = { [`${x},${y}`]: { 'core/basket': 7 } };
  p.packs = [{ id: 1, at: [x, y], items: { 'core/fine-basket': 1, 'core/berry': 2 }, wear: { 'core/fine-basket': 1 }, until: state.tick + 900_000 }];
  state.searched = { ...state.searched };
  return state;
}

describe('a save from before the basket left', () => {
  test('the saved character holds one, has spent the west bank spot and has seen it', () => {
    const state = saved();
    expect(state.player.bag['core/basket']).toBeGreaterThanOrEqual(1);
    expect(state.nodes['core/bank-basket#0']).toBeDefined();
    expect(state.content).not.toBe(b.tag);
  });

  test('loses the baskets and nothing else from the bag, and is paid nothing', () => {
    const before = everywhere();
    const after = adaptState(b, before)!;
    expect(after.kernel).toBe(KERNEL_VERSION);
    expect(after.content).toBe(b.tag);
    expect(after.player.bag).toEqual(rest(before.player.bag));
    expect(after.player.gold).toBe(before.player.gold);
    expect(after.player.boundGold).toBe(before.player.boundGold);
    expect(after.player.xp).toEqual(before.player.xp);
    expect(after.player.quests).toEqual(before.player.quests);
  });

  test('drops them from the hand, the tool wear, the ground, a fallen pack, the recipes known and the spot that laid one', () => {
    const before = everywhere();
    const after = adaptState(b, before)!;
    const p = after.player;
    expect(p.worn.hand).toBeUndefined();
    expect(p.wear).toEqual({ 'core/axe': 5 });
    expect(Object.values(p.ground!)).toEqual([{ 'core/berry': 1 }]);
    expect(p.groundWear ?? {}).toEqual({});
    expect(p.packs![0]!.items).toEqual({ 'core/berry': 2 });
    expect(p.packs![0]!.wear).toEqual({});
    expect(p.recipes.filter((id) => GONE.includes(id))).toEqual([]);
    expect(p.made['core/reed-basket']).toBeUndefined();
    expect(p.tries['core/fine-basket']).toBeUndefined();
    expect(p.journal.filter((id) => GONE.includes(id))).toEqual([]);
    expect(after.nodes['core/bank-basket#0']).toBeUndefined();
    // the staff took that spot: whoever had it is offered no second pickup
    expect(after.nodes['core/bank-staff#0']).toEqual(before.nodes['core/bank-basket#0']);
    expect(p.visited).not.toContain('core/bank-basket');
    expect(p.seen ?? []).not.toContain('core/bank-basket');
  });

  test('picks the bank herbs by hand on the next step, and the rest of the bag keeps its cells', () => {
    const state = adaptState(b, saved())!;
    const [node, at] = Object.entries(b.instances)
      .filter(([, i]) => i.source === 'core/bank-herbs')
      .map(([id, i]) => [id, [i.x, i.y] as Tile] as const)
      .sort(([a], [c]) => a.localeCompare(c))[0]!;
    const beside = bfsNear(b, state.player, state.player.at, { x: at[0], y: at[1], w: 1, h: 1 })!.at(-1)!;
    const herbs = state.player.bag['core/herb'] ?? 0;
    const tick = Math.max(state.tick, state.player.busyUntil) + 3_600_000;
    const result = step(b, state, { t: 'gather', node, at: beside }, tick);
    expect(result.ok ? '' : result.error).toBe('');
    if (!result.ok) return;
    expect(result.state.player.bag['core/herb']).toBe(herbs + 1);
    const placed = (result.state.player.layout ?? []).map((e) => e.item);
    expect(placed.filter((id) => GONE.includes(id))).toEqual([]);
    for (const e of saved().player.layout ?? []) {
      if (!GONE.includes(e.item)) expect((result.state.player.layout ?? []).some((n) => n.item === e.item && n.at[0] === e.at[0] && n.at[1] === e.at[1]), e.item).toBe(true);
    }
  });
});
