import { describe, expect, it } from 'vitest';
import { footOf, overlapIssues, valleyOverlapIssues, type MapProp, type SceneData, type WoodsData } from '../src/valley-overlap';
import { REPO_ROOT } from '../src/load';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';

const cells = (rows: number, cols: number): string[] => Array.from({ length: rows }, () => '.'.repeat(cols));
const scene = (objects: SceneData['objects'] = [], c = cells(30, 40)): SceneData => ({ cells: c, objects });
const woods = (trees: WoodsData['trees'] = []): WoodsData => ({ trees });
const dead = (x: number, y: number, id?: string): MapProp => ({ id, sprite: 'core/base-kit:props/dead_tree', x, y });
const oakSlot = (n: number, x: number, y: number) => ({ id: `core/lone-oak-${n}`, x, y, w: 1, h: 1 });

describe('valley overlap check', () => {
  it('puts a thing one ring tile inside the scene, its foot on the tile bottom', () => {
    expect(footOf(18, 8 + PAINTED_TOP_ROWS)).toEqual([1120, 512]);
    expect(footOf(34, 2 + PAINTED_TOP_ROWS, 2, 1)).toEqual([2176, 128]);
  });
  it('names the dead tree one tile under an oak slot (the valley below the town wall), as a warning', () => {
    const r = overlapIssues(scene(), woods(), [dead(18, 8)], [oakSlot(8, 18, 7)]);
    expect(r).toHaveLength(1);
    expect(r[0]!.level).toBe('warning');
    expect(r[0]!.file).toBe('content/core/map.json');
    expect(r[0]!.where).toContain('lone-oak-8');
  });
  it('lets two dead trees stand together by design (a fifth of the picture shared)', () => {
    expect(overlapIssues(scene(), woods(), [dead(13, 6), dead(12, 5)])).toEqual([]);
  });
  it('names a dead tree drawn over a baked plate oak, and over a woods tree', () => {
    const oak = { i: 45, kind: 'oak', x0: 2080, y0: 15, w: 104, h: 120 };
    expect(overlapIssues(scene([oak]), woods(), [dead(34, 2 + PAINTED_TOP_ROWS)])).toHaveLength(1);
    expect(overlapIssues(scene(), woods([{ id: 'w1', x: 1120, y: 512, w: 40, h: 50, fx: 20 }]), [dead(18, 8 + PAINTED_TOP_ROWS)])).toHaveLength(1);
  });
  it('lets an oak slot stand among baked forest trees', () => {
    const pine = { i: 7, kind: 'pine', x0: 1056, y0: 320, w: 128, h: 128 };
    expect(overlapIssues(scene([pine]), woods(), [], [oakSlot(8, 18, 7)])).toEqual([]);
  });
  it('never compares two baked plate trees with each other', () => {
    const a = { i: 1, kind: 'oak', x0: 100, y0: 100, w: 100, h: 100 };
    expect(overlapIssues(scene([a, { ...a, i: 2 }]), woods(), [])).toEqual([]);
  });
  it('is silent for trees that stand apart', () => {
    expect(overlapIssues(scene(), woods(), [dead(10, 10)], [oakSlot(1, 18, 7)])).toEqual([]);
  });
  it('names a prop that stands on a water cell', () => {
    const wet = cells(30, 40).map((r, y) => (y === 7 ? r.slice(0, 17) + '~' + r.slice(18) : r));
    const r = overlapIssues(scene([], wet), woods(), [{ sprite: 'core/base-kit:props/lantern_post', x: 18, y: 8 + PAINTED_TOP_ROWS }]);
    expect(r.map((i) => i.where)).toEqual([`valley.overlap:lantern_post 18,${8 + PAINTED_TOP_ROWS}|water`]);
  });
  it('says nothing when the scene is not on this machine, and runs on the repo', () => {
    expect(valleyOverlapIssues('/nonexistent-root')).toEqual([]);
    expect(Array.isArray(valleyOverlapIssues(REPO_ROOT))).toBe(true);
  });
});
