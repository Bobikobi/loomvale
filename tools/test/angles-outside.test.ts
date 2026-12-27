import { describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { angleOutsideIssues, changedFlatRound, changedKitPictures, outsideIssues, sheetOfKey, type GitLines } from '../src/angles/outside';
import { buildAngles } from '../src/angles/valley-angles';

const KEYS = ['core/props/campfire_lit', 'core/props/campfire_unlit', 'core/props/hazard_pit'] as const;

describe('the angle ruler warning of pnpm check', () => {
  const r = runCheck();
  const x = buildAngles(r.assembled);
  const row = (key: string) => x.rows.find((p) => p.sprite === key)!;

  // no picture of the valley reads outside since the pit's redraw of 22.12: the warning is tested on its row as it read before, 67 degrees
  const before = { range: x.range, rows: x.rows.map((p) => (p.sprite === KEYS[2] ? { ...p, pitch: 67, verdict: 'outside' as const } : p)) };

  it("pins today's pictures: the redrawn pit reads inside the range, the burning fire ring (#1553) near its edge, and nothing outside", () => {
    expect(row(KEYS[2]).pitch).toBeCloseTo(30.9, 1);
    expect(row(KEYS[2]).verdict).toBe('inside');
    expect(x.rows.filter((p) => p.verdict === 'outside')).toEqual([]);
    expect(row(KEYS[0]).pitch).toBeCloseTo(23.4, 1);
    expect(row(KEYS[0]).verdict).toBe('near');
    // the ring with no flame stands nowhere on the valley, so the valley's table has no row for it
    expect(row(KEYS[1])).toBeUndefined();
  });

  it('names a changed flat round picture that reads outside, as a warning only', () => {
    const issues = outsideIssues(before, new Set([sheetOfKey(KEYS[2])]));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: 'content/kit/core/props/hazard_pit.png', level: 'warning', where: 'art.angle:core/props/hazard_pit' });
    expect(issues[0]!.message).toContain('67');
    expect(issues[0]!.message).toContain('docs/art/ANGLE_RULER.md');
  });

  it('is silent for a picture that did not change, however far outside it is', () => {
    expect(outsideIssues(before, new Set(['content/kit/core/props/stump.png']))).toEqual([]);
    expect(outsideIssues(before, new Set())).toEqual([]);
  });

  it('is silent for a changed picture that reads inside the range', () => {
    expect(outsideIssues(x, new Set([sheetOfKey(KEYS[2])]))).toEqual([]);
    expect(outsideIssues(x, new Set([sheetOfKey(KEYS[0]), sheetOfKey(KEYS[1])]))).toEqual([]);
  });

  it('reads the changed and the new pictures from git, and only flat round ones count', () => {
    const git: GitLines = (args) => (args[0] === 'diff'
      ? 'content/kit/core/props/campfire_lit.png\ncontent/kit/core/props/tree_oak.png\ncontent/kit/core/props/readme.md\n'
      : 'content/kit/core/props/hazard_pit.png\n');
    const changed = changedKitPictures('base', '.', git);
    expect([...changed].sort()).toEqual(['content/kit/core/props/campfire_lit.png', 'content/kit/core/props/hazard_pit.png', 'content/kit/core/props/tree_oak.png']);
    expect(changedFlatRound(changed)).toEqual(['core/props/campfire_lit', 'core/props/hazard_pit']);
  });

  it('runs the ruler only when a flat round picture changed, and says nothing without a base', () => {
    const none: GitLines = () => '';
    const treeOnly: GitLines = (args) => (args[0] === 'diff' ? 'content/kit/core/props/tree_oak.png\n' : '');
    const pit: GitLines = (args) => (args[0] === 'diff' ? 'content/kit/core/props/hazard_pit.png\n' : '');
    expect(angleOutsideIssues(r.assembled, null, '.', pit)).toEqual([]);
    expect(angleOutsideIssues(r.assembled, 'base', '.', none)).toEqual([]);
    expect(angleOutsideIssues(r.assembled, 'base', '.', treeOnly)).toEqual([]);
    const got = angleOutsideIssues(r.assembled, 'base', '.', pit, () => before);
    expect(got.map((i) => i.where)).toEqual(['art.angle:core/props/hazard_pit']);
    expect(got.every((i) => i.level === 'warning')).toBe(true);
  });
});
