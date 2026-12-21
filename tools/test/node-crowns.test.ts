import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { crownOver, nodeCrownIssues, plateCrowns, standingNodes, type Crown } from '../src/node-crowns';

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
  it('takes the trees and bushes of the plate and no rock', () => {
    const o = { i: 3, x0: 1, y0: 2, w: 3, h: 4, fy: 6 };
    expect(plateCrowns([{ ...o, kind: 'oak' }, { ...o, kind: 'rock' }])).toEqual([['oak #3', 1, 2, 3, 4, 6]]);
  });
});

describe('the valley', () => {
  const bundle = runCheck().assembled.bundle!;

  it('has no node behind a crown', () => {
    expect(nodeCrownIssues(bundle).map((i) => i.where)).toEqual([]);
  });
  it('fails the check when one is put back where a crown hid it', () => {
    const at = bundle.instances['core/forest-mushrooms#6']!;
    const back = { ...bundle, instances: { ...bundle.instances, 'core/forest-mushrooms#6': { ...at, x: 14, y: 19 } } };
    const issues = nodeCrownIssues(back);
    expect(issues.map((i) => [i.level, i.where])).toEqual([['error', 'node.crown:core/forest-mushrooms#6']]);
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
