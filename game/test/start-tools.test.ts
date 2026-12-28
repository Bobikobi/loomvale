/**
 * The tools a start lays on the ground (content/core/pockets, `ground`) can be found: from the wake each one has a star or is in the bag, and the
 * tracker counts it while it lies there, and the button at it says its name.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, newState, step } from '@game/kernel';
import { toolsLying } from '../src/mist';
import { lyingToolLines } from '../src/ui/ui';
import { loadBundle, seedFor } from '../../tools/test/helpers/world';

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

function started(pocket: string): State {
  const r = step(b, newState(b, seedFor(b, pocket)), { t: 'start', race: 'core/human', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The state once a spot was drawn from, as after a pick-up. */
const picked = (s: State, spot: string): State => ({ ...s, nodes: { ...s.nodes, [spot]: { ...s.nodes[spot], readyAt: 0, draws: 1 } as State['nodes'][string] } });

describe('the start\'s own tools', () => {
  test('from the wake, every tool of every start has a star or is in the bag', () => {
    expect(Object.keys(b.pockets).length).toBeGreaterThanOrEqual(3);
    for (const [pocket, def] of Object.entries(b.pockets)) {
      const s = started(pocket);
      const starred = toolsLying(b, s).map((t) => t.item);
      expect(def.ground!.length, pocket).toBeGreaterThan(0);
      for (const { item } of def.ground!) expect(starred.includes(item) || (s.player.bag[item] ?? 0) > 0, `${pocket}: ${item}`).toBe(true);
    }
  });

  test('a tool picked up loses its star and its count in the tracker, the others keep theirs', () => {
    let s = started('core/west-bank');
    expect(lyingToolLines(b, s)).toEqual(['Walking staff 0/1', 'Axe 0/1']);
    s = picked(s, toolsLying(b, s)[0]!.id);
    expect(toolsLying(b, s).map((t) => t.item)).toEqual(['core/axe']);
    expect(lyingToolLines(b, s)).toEqual(['Axe 0/1']);
    s = picked(s, toolsLying(b, s)[0]!.id);
    expect(toolsLying(b, s)).toEqual([]);
    expect(lyingToolLines(b, s)).toEqual([]);
  });

  test('the other two starts count their own tool', () => {
    expect(lyingToolLines(b, started('core/north-meadow'))).toEqual(['Walking staff 0/1']);
    expect(lyingToolLines(b, started('core/slid-bank'))).toEqual(['Trowel 0/1']);
  });

  test('the scene draws the stars whatever the hour and the senses', () => {
    const world = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
    // right after the mist in the frame's step, under no condition
    expect(world).toMatch(/const clears = this\.drawMist\(s, real\);\s*this\.placeToolStars\(s, time\);/);
  });
});
