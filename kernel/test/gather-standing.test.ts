/**
 * A place she may stand is a place she may act from (fix desk, 18.12; DECISIONS 2026-12-18). A position report is
 * judged by the kit-feet rule (kernel 0.46.0, #1013): the tiles of a fixed prop are open at that resolution. The
 * painted walker stops on such a tile to face the tree beside it (the first oak at [19,18] is felled from [19,17],
 * inside the rubble `core/knight`), and the press must not then be refused for standing where the report said she may.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, makeWalkable, newState, step, walkableFor } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
let s0: State;

const TICK = 20000;

beforeAll(() => {
  b = loadBundle();
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  s0 = r.state;
});

describe('standing to act', () => {
  test('the first oak is felled from the rubble tile the walker stops on', () => {
    const oak = b.instances['core/oak-trees#0']!;
    expect([oak.x, oak.y]).toEqual([19, 18]);
    // the premise: the whole-tile rule shuts [19,17], the kit-feet rule opens it
    expect(makeWalkable(b)(19, 17, s0.player)).toBe(false);
    expect(walkableFor(b, true)(19, 17, s0.player)).toBe(true);
    const moved = step(b, s0, { t: 'move', at: [19, 17] }, TICK);
    if (!moved.ok) throw new Error(moved.error);
    const r = step(b, moved.state, { t: 'gather', node: 'core/oak-trees#0', at: [19, 17] }, TICK);
    if (!r.ok) throw new Error(r.error);
    expect(r.events.some((e) => e.e === 'busy')).toBe(true);
  });

  test('every tile a report accepts beside a resource is a tile its gather is not refused for standing on', () => {
    const feet = walkableFor(b, true);
    let tried = 0;
    for (const [id, inst] of Object.entries(b.instances)) {
      if (inst.kind !== 'resource') continue;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const at: [number, number] = [inst.x + dx, inst.y + dy];
        if (!feet(at[0], at[1], s0.player)) continue;
        const r = step(b, { ...s0, player: { ...s0.player, at, movedAt: TICK } }, { t: 'gather', node: id, at }, TICK);
        tried++;
        if (!r.ok) expect(r.error, `${id} from ${at}`).not.toBe('You cannot stand there.');
      }
    }
    expect(tried).toBeGreaterThan(50);
  });

  test('a tile the report refuses is still refused to act from', () => {
    const water = (() => {
      for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) if (!walkableFor(b, true)(x, y, s0.player)) return [x, y] as [number, number];
      throw new Error('no shut tile');
    })();
    const r = step(b, s0, { t: 'gather', node: 'core/oak-trees#0', at: water }, TICK);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('You cannot stand there.');
  });
});
