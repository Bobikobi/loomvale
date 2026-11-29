/**
 * How the skill tree screen looks (public #920): each race opens its own scene, a node is lit, open or dim by what the kernel says the
 * player has learned, a school's arc is its built nodes over the design's size counted from its file, and the closed combat spokes
 * stand in the gaps between the wings. The picture's own work (canvas, motion) is judged on the stills and the recordings.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { isSafe, makeWalkable, newState, nodeKey, step, type Bundle, type State } from '@game/kernel';

import { REPO_ROOT } from '../../tools/src/load';
import { loadBundle, seedFor } from '../../tools/test/helpers/world';
import { layoutTree, wingAngles } from '../src/treelayout';
import { COMBAT_SPOKES, SCHOOL_NODES } from '../src/treeplanned';
import { RACE_SCENES, TREE_SCENES_ID, lookOf, nodeState, sceneFor, schoolArc, spokeAngles } from '../src/treelook';
import { candleLight, coverCrop, onPath } from '../src/ui/tree-scene';

const b: Bundle = loadBundle();
const races = Object.keys(b.races).sort();

function started(race: string): State {
  const r = step(b, newState(b, seedFor(b, 'core/north-meadow')), { t: 'start', race, name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** A tile where learning is allowed. */
function safeTile(s: State): [number, number] {
  const walk = makeWalkable(b);
  for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) if (walk(x, y, s.player) && isSafe(b, s, [x, y])) return [x, y];
  throw new Error('no safe tile');
}

describe('the scene behind the tree', () => {
  test('each race opens its own: the human the weaver\'s hall (B), the elf the valley at dusk (A), the skeleton the world of the dead (D)', () => {
    expect(sceneFor('core/human')).toBe('B');
    expect(sceneFor('core/elf')).toBe('A');
    expect(sceneFor('core/skeleton')).toBe('D');
  });

  test('every race of the core has a scene, no two share one, and the spare C is not wired', () => {
    for (const race of races) expect(sceneFor(race), race).toBeDefined();
    const keys = Object.values(RACE_SCENES);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain('C');
    expect(sceneFor('someone/else')).toBeUndefined();
  });

  test('the picture store names a plate for each of those scenes and carries no other', () => {
    const m = JSON.parse(readFileSync(`${REPO_ROOT}/game/painted/${TREE_SCENES_ID}.json`, 'utf8')) as { scene: string; files: { path: string }[] };
    expect(m.scene).toBe(TREE_SCENES_ID);
    const paths = m.files.map((f) => f.path);
    for (const key of Object.values(RACE_SCENES)) expect(paths, key).toContain(`${key}/plate.png`);
    expect(paths.filter((p) => p.endsWith('plate.png')).sort()).toEqual(Object.values(RACE_SCENES).map((k) => `${k}/plate.png`).sort());
    expect(paths).toContain('scene.json');
  });
});

describe('lit, open and dim follow what the kernel says is learned', () => {
  test('a node learned in the kernel lights, the one it opens becomes open, the rest stay dim', () => {
    const s = started('core/human');
    s.player.xp['core/digging'] = b.professions['core/digging']!.xp_levels[2]! * 1000;
    const at = safeTile(s);
    s.player.at = [...at];
    const tree = layoutTree(b, 'core/human');
    const first = nodeKey('core/digging-school', 'steady');
    const look = (st: State, key: string) => {
      const p = tree.byKey.get(key)!;
      return lookOf(nodeState(p.key, p.needs, new Set(st.player.nodes ?? [])));
    };
    const child = tree.nodes.find((p) => p.school === 'core/digging-school' && p.needs.includes(first))!;
    const far = tree.nodes.find((p) => p.school === 'core/cooking-school' && p.needs.length > 0)!;
    expect(look(s, first)).toBe('open');
    expect(look(s, child.key)).toBe('dim');
    const r = step(b, s, { t: 'learn_node', node: first, at }, s.tick + 1);
    if (!r.ok) throw new Error(r.error);
    expect(look(r.state, first)).toBe('lit');
    expect(look(r.state, child.key)).toBe('open');
    expect(look(r.state, far.key)).toBe('dim');
  });

  test('the look of each state', () => {
    expect([lookOf('learned'), lookOf('open'), lookOf('locked')]).toEqual(['lit', 'open', 'dim']);
  });
});

describe('the arc of a school', () => {
  test('is its built nodes over the design size, counted from its own file, for every school', () => {
    expect(SCHOOL_NODES).toBe(32);
    for (const sc of Object.values(b.schools)) {
      const arc = schoolArc(b, sc.id, new Set());
      expect(arc.built, sc.id).toBe(sc.nodes.length);
      expect(arc.planned).toBe(SCHOOL_NODES);
      expect(arc.share).toBeCloseTo(sc.nodes.length / SCHOOL_NODES, 10);
      expect(arc.share).toBeGreaterThan(0);
      expect(arc.share).toBeLessThan(1);
      expect(arc.learned).toBe(0);
    }
  });

  test('counts what the player has learned apart from what is built', () => {
    const sc = b.schools['core/foraging-school']!;
    const learned = new Set([nodeKey(sc.id, sc.nodes[0]!.id), nodeKey(sc.id, sc.nodes[1]!.id)]);
    const arc = schoolArc(b, sc.id, learned);
    expect(arc.learned).toBe(2);
    expect(arc.built).toBe(sc.nodes.length);
  });

  test('a school that is not in the content has no arc', () => {
    expect(schoolArc(b, 'core/nowhere', new Set())).toMatchObject({ built: 0, share: 0, learned: 0 });
  });
});

describe('the closed combat spokes', () => {
  test('are three, Strike, Aim and Guard, and stand in the gaps between the wings, a third of the gaps apart', () => {
    expect(COMBAT_SPOKES.map((s) => s.name)).toEqual(['Strike', 'Aim', 'Guard']);
    const angles = [...wingAngles(Object.values(b.schools)).values()];
    const spokes = spokeAngles(angles);
    expect(spokes).toHaveLength(3);
    for (const sp of spokes) for (const w of angles) expect(Math.abs(((sp - w + 540) % 360) - 180), `${sp} against a wing at ${w}`).toBeGreaterThan(10);
    expect(new Set(spokes.map((a) => Math.round(a))).size).toBe(3);
  });

  test('with fewer wings than spokes they stand evenly round', () => {
    const spokes = spokeAngles([0]);
    expect(spokes.map((a) => Math.round(a))).toEqual([90, 210, 330]);
  });
});

describe('the scene\'s own arithmetic', () => {
  test('a plate covers the view and is centred a little above the middle', () => {
    const c = coverCrop(844, 390, 1672, 941);
    expect(c.scale).toBeCloseTo(Math.max(844 / 1672, 390 / 941), 10);
    expect(1672 * c.scale).toBeGreaterThanOrEqual(844 - 1e-9);
    expect(941 * c.scale).toBeGreaterThanOrEqual(390 - 1e-9);
    const wide = coverCrop(1920, 1080, 1672, 941);
    expect(wide.x).toBeLessThanOrEqual(0);
    expect(wide.y).toBeLessThanOrEqual(0);
  });

  test('a point on a path is the fraction of its length along', () => {
    const path: [number, number][] = [[0, 0], [10, 0], [10, 10]];
    expect(onPath(path, 0)).toEqual([0, 0]);
    expect(onPath(path, 0.5)).toEqual([10, 0]);
    expect(onPath(path, 1)).toEqual([10, 10]);
    expect(onPath(path, 0.75)).toEqual([10, 5]);
  });

  test('a candle is never still and never out', () => {
    const values = Array.from({ length: 600 }, (_, i) => candleLight(i / 30, 1.618));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0.2);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.3);
  });
});
