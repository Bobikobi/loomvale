import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { SEEN_FINDS, crownOver, nodeCrownIssues, plateCrowns, setCrowns, standingNodes, type Crown } from '../src/node-crowns';

// tile 5,5: its middle column is scene x 288, its bottom edge scene y 320
const mushrooms = { id: 'm', x: 5, y: 5, art: 8 };
const oak = (foot: number, x = 240): Crown => ['oak #1', x, foot - 120, 100, 120, foot];

describe('a node behind a painted crown', () => {
  it('is named when the tree stands lower on the screen and its picture covers the middle of the drawing', () => {
    expect(crownOver(mushrooms, [oak(380)])?.[0]).toBe('oak #1');
  });
  it('is let be before the tree, beside it, or below its crown', () => {
    expect(crownOver(mushrooms, [oak(300)])).toBeUndefined();
    expect(crownOver(mushrooms, [oak(380, 300)])).toBeUndefined();
    expect(crownOver(mushrooms, [oak(440)])).toBeUndefined();
  });
  it('is let be when it is an oak itself: taller than a tile, it shows over what stands before it', () => {
    expect(crownOver({ ...mushrooms, art: 104 }, [oak(380)])).toBeUndefined();
  });
  it('is named under a tree that stands higher on the screen when it is a find: a find lies on the ground, under every tree', () => {
    expect(crownOver({ ...mushrooms, art: 64 }, [oak(300)])).toBeUndefined();
    expect(crownOver({ ...mushrooms, art: 64, lies: true }, [oak(300)])?.[0]).toBe('oak #1');
  });
  it('takes the trees and bushes of the plate and no rock', () => {
    const o = { i: 3, x0: 1, y0: 2, w: 3, h: 4, fy: 6 };
    expect(plateCrowns([{ ...o, kind: 'oak' }, { ...o, kind: 'rock' }])).toEqual([['oak #3', 1, 2, 3, 4, 6]]);
  });
  it('takes the woods and the kit trees set over the plate', () => {
    const crowns = setCrowns({ trees: [{ id: 'w', x: 100, y: 200, w: 40, h: 80 }] }, [{ sprite: 'core/base-kit:props/tree_oak', x: 5, y: 6 }], []);
    expect(crowns[0]).toEqual(['woods tree w', 80, 120, 40, 80, 200]);
    expect(crownOver({ ...mushrooms, art: 64 }, crowns.slice(1))?.[0]).toContain('tree_oak');
  });
});

describe('the valley', () => {
  const bundle = runCheck().assembled.bundle!;

  it('has no node behind a crown', () => {
    expect(nodeCrownIssues(bundle).map((i) => i.where)).toEqual([]);
  });
  it('gives every moved kind its whole number of nodes: a slot too small for its count would drop one in silence', () => {
    for (const id of ['berry-bushes', 'wild-herbs', 'forest-mushrooms', 'fallen-logs', 'river-stones'].map((x) => `core/${x}`)) {
      const r = bundle.resources[id]!;
      const stands = Object.values(bundle.instances).filter((n) => n.kind === 'resource' && n.source === id).length;
      expect([id, stands]).toEqual([id, r.count + (r.place.scatter?.length ?? 0)]);
    }
  });
  it('stands no node on a loose stone\'s spot, nor right of a large one, where the figure faces it to lift it', () => {
    const taken = new Set(standingNodes(bundle).filter((n) => !n.lies).map((n) => `${n.x},${n.y}`));
    const spots = bundle.map.stones?.spots ?? [];
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.filter((s) => taken.has(`${s.x},${s.y}`))).toEqual([]);
    expect(spots.filter((s) => s.kind === 'core/large-stone' && taken.has(`${s.x + 1},${s.y}`))).toEqual([]);
  });
  it('fails the check when one is put back where a crown hid it', () => {
    const at = bundle.instances['core/forest-mushrooms#6']!;
    const back = { ...bundle, instances: { ...bundle.instances, 'core/forest-mushrooms#6': { ...at, x: 14, y: 19 } } };
    const issues = nodeCrownIssues(back);
    expect(issues.map((i) => [i.level, i.where])).toEqual([['error', 'node.crown:core/forest-mushrooms#6']]);
  });
  it('fails the check when a find is put back where a crown hid it: the opening\'s trowel at 4,14 and the five spots of the hall', () => {
    const instances = { ...bundle.instances };
    for (const m of bundle.map.moved_nodes!) if (instances[m.id]?.kind === 'treasure') instances[m.id] = { ...instances[m.id]!, x: m.x, y: m.y };
    const issues = nodeCrownIssues({ ...bundle, instances });
    expect(issues.map((i) => i.where.slice('node.crown:'.length)).sort()).toEqual([
      'core/ruins-hall#0', 'core/ruins-hall#1', 'core/ruins-hall#3', 'core/ruins-hall#4', 'core/ruins-hall#5', 'core/slid-trowel#0',
    ]);
  });
  it('lets a find the eye sees be only on the tile it was looked at on, and only while the box still names it', () => {
    for (const [id, [x, y, hidden]] of Object.entries(SEEN_FINDS)) {
      const at = bundle.instances[id]!;
      expect([at.x, at.y], id).toEqual([x, y]);
      expect(hidden, id).toBeLessThan(33);
    }
    const hall = bundle.instances['core/ruins-hall#2']!;
    const moved = { ...bundle, instances: { ...bundle.instances, 'core/ruins-hall#2': { ...hall, x: 27, y: 16 } } };
    expect(nodeCrownIssues(moved).map((i) => i.where)).toEqual(['node.crown:core/ruins-hall#2']);
  });
  it('holds the nodes a reaction makes appear, but not one whose reaction can never hold there', () => {
    const ids = standingNodes(bundle).map((n) => n.id);
    expect(ids).toContain('core/mushrooms-after-rain@core/fallen-logs#0');
    // the log on the meadow: the rain's mushrooms ask for grove ground
    expect(ids).not.toContain('core/mushrooms-after-rain@core/fallen-logs#4');
  });
  it('reads the crowns of the scene the manifest names', () => {
    const read = (f: string) => JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', f), 'utf8'));
    const scene = read('valley-v1.json').files.find((f: { path: string }) => f.path === 'scene.json');
    expect(read('valley-v1.crowns.json').scene_sha256).toBe(scene.sha256);
  });
});
