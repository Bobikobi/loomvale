/**
 * What a tool's grade adds to the work (docs/design/COLLECTING.md 3): two tables of the params, one for a tool the work
 * asks for and one for a pick or a hammer that only helps bare hands, inside the power cap (R9). The time a card shows
 * (`gatherMs`, `digMs`) is the time the kernel keeps the player busy.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, digMs, gatherMs, makeWalkable, newState, step, toolSpeedPermille } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;

/** The first tool of a kind in the content, at another grade: the axe, the pick and the rod have one grade today. */
function graded(kind: string, tier: number): string {
  const id = `test/${kind}-${tier}`;
  const like = Object.values(b.items).find((it) => it.tool?.kind === kind)!;
  b.items[id] = { ...like, id, tier, tool: { kind: like.tool!.kind, tier } };
  return id;
}

beforeAll(() => {
  b = structuredClone(loadBundle());
  b.params = { ...b.params, bag_grid: { columns: 20, rows: 10 } };
  for (const kind of ['axe', 'pick', 'hammer', 'rod', 'trowel']) for (const tier of [1, 2, 3]) graded(kind, tier);
});

/** A character of this level, raised by cooking, with no agility and nothing worn, so the time reads the tool alone; no tool in the bag but `tool`. */
function hands(level: number, tool?: string): State {
  const r = step(b, newState(b, 7), { t: 'start', race: 'core/elf', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  const s = r.state;
  s.player.worn = {};
  s.player.attrs.agility = 0;
  s.player.bag = tool ? { [tool]: 1 } : {};
  if (level > 1) s.player.xp['core/cooking'] = b.professions['core/cooking']!.xp_levels[level - 2]! * 1000;
  return s;
}

function placeOf(source: string): string {
  return Object.keys(b.instances).sort().find((id) => b.instances[id]!.source === source)!;
}

function beside(s: State, id: string): [number, number] {
  const inst = b.instances[id]!;
  const walkable = makeWalkable(b);
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    if (walkable(inst.x + dx, inst.y + dy, s.player)) return [inst.x + dx, inst.y + dy];
  }
  throw new Error(`No standing place next to ${id}.`);
}

/** The milliseconds of every unit, the place worked to its end. */
function worked(start: State, source: string): number[] {
  const id = placeOf(source);
  const out: number[] = [];
  let s = start;
  do {
    const at = beside(s, id);
    const action: Action = b.treasures[source] ? { t: 'dig', spot: id, at } : { t: 'gather', node: id, at };
    const r = step(b, s, action, Math.max(1000, s.player.busyUntil));
    if (!r.ok) throw new Error(r.error);
    const busy = r.events.find((e) => e.e === 'busy');
    if (busy?.e !== 'busy') throw new Error('no busy event');
    out.push(busy.ms);
    s = r.state;
  } while (s.nodes[id]?.taken !== undefined);
  return out;
}
const sum = (ms: number[]): number => ms.reduce((n, x) => n + x, 0);

describe('a tool the work asks for', () => {
  test('grade 1 adds nothing, grade 2 adds 300 permille and grade 3 adds 500', () => {
    const times = (kind: string, source: string) => [1, 2, 3].map((tier) => sum(worked(hands(6, `test/${kind}-${tier}`), source)));
    expect(times('axe', 'core/oak-trees')).toEqual([3000, 2308, 2000]);
    expect(times('axe', 'core/fallen-logs')).toEqual([2000, 1539, 1334]);
    expect(times('rod', 'core/river-fish')).toEqual([3000, 2308, 2000]);
    expect(times('trowel', 'core/ruins-gate')).toEqual([5000, 3847, 3334]);
  });

  test('an oak of three logs shares its time out among them', () => {
    expect(worked(hands(6, 'test/axe-2'), 'core/oak-trees')).toEqual([769, 769, 770]);
  });

  test('the power cap holds it: nothing at level 1, grade 2 whole from level 4 and grade 3 from level 6', () => {
    const at = (level: number, tier: number) => sum(worked(hands(level, `test/axe-${tier}`), 'core/oak-trees'));
    expect([1, 2, 3, 4].map((level) => at(level, 2))).toEqual([3000, 2728, 2500, 2308]);
    expect([4, 5, 6].map((level) => at(level, 3))).toEqual([2308, 2069, 2000]);
  });
});

describe('a pick or a hammer that only helps', () => {
  test('grade 1 already adds 150 permille over bare hands, grade 2 adds 300 and grade 3 adds 500', () => {
    expect(worked(hands(6), 'core/river-stones')).toEqual([2500]);
    for (const kind of ['pick', 'hammer']) {
      expect([1, 2, 3].flatMap((tier) => worked(hands(6, `test/${kind}-${tier}`), 'core/river-stones')), kind).toEqual([2174, 1924, 1667]);
    }
  });
});

describe('the two tables', () => {
  test('the last entry holds for the grades above it, and no tool adds nothing', () => {
    b.items['test/axe-9'] = { ...b.items['test/axe-3']!, id: 'test/axe-9', tool: { kind: 'axe', tier: 9 } };
    expect(toolSpeedPermille(b, 'test/axe-9', false)).toBe(b.params.tool_speed_permille.at(-1));
    expect(toolSpeedPermille(b, 'test/axe-9', true)).toBe(b.params.helper_speed_permille.at(-1));
    expect(toolSpeedPermille(b, undefined, false)).toBe(0);
    expect(toolSpeedPermille(b, undefined, true)).toBe(0);
  });
});

describe('the time a card shows', () => {
  test('is the time the work takes: the level, agility, the health and what is worn counted', () => {
    const player = (level: number, tool: string, agility: number, hurt: boolean): State => {
      const s = hands(level, tool);
      s.player.attrs.agility = agility;
      if (hurt) s.player.hp = 1;
      return s;
    };
    for (const [level, agility, hurt] of [[1, 3, false], [4, 0, false], [5, 2, false], [6, 3, true]] as const) {
      for (const tier of [1, 2, 3]) {
        const where = `level ${level}, agility ${agility}, hurt ${hurt}, grade ${tier}`;
        const axe = player(level, `test/axe-${tier}`, agility, hurt);
        expect(gatherMs(b, axe, b.resources['core/oak-trees']!, `test/axe-${tier}`), where).toBe(sum(worked(axe, 'core/oak-trees')));
        const pick = player(level, `test/pick-${tier}`, agility, hurt);
        expect(gatherMs(b, pick, b.resources['core/river-stones']!, `test/pick-${tier}`), where).toBe(sum(worked(pick, 'core/river-stones')));
        const trowel = player(level, `test/trowel-${tier}`, agility, hurt);
        expect(digMs(b, trowel, b.treasures['core/ruins-gate']!, `test/trowel-${tier}`), where).toBe(sum(worked(trowel, 'core/ruins-gate')));
      }
    }
  });
});
