import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { GRAIN, hiddenNodes, hiddenShare, nodeCrownIssues, pieceCover, shapeOf, standingNodes, standingPieces, type Cover, type Standing } from '../src/node-crowns';

// a thing 16 px wide and 8 high on tile 5,5: its foot is scene y 320
const full = () => true;
const mushrooms: Standing = { id: 'm', tile: [5, 5], foot: 320, x: 280, y: 312, w: 16, h: 8, opaque: full };
const wall = (foot: number, x = 240, w = 100): Cover => ({ who: 'ruin #1', foot, x, y: foot - 120, w, h: 120, opaque: full });

describe('how much of a node something stands before', () => {
  it('is all of it when the piece stands lower on the screen and covers it, and names the piece', () => {
    expect(hiddenShare(mushrooms, [wall(380)])).toEqual({ pct: 100, by: 'ruin #1' });
  });
  it('is none before the piece, beside it, or below its picture', () => {
    expect(hiddenShare(mushrooms, [wall(300)])).toEqual({ pct: 0 });
    expect(hiddenShare(mushrooms, [wall(380, 300)])).toEqual({ pct: 0 });
    expect(hiddenShare(mushrooms, [wall(440)])).toEqual({ pct: 0 });
  });
  it('counts the pixels, and a pixel under two pieces once', () => {
    expect(hiddenShare(mushrooms, [wall(380, 284), wall(400, 288)]).pct).toBe(75);
  });
  it('sees through the clear pixels of a piece', () => {
    expect(hiddenShare(mushrooms, [{ ...wall(380), opaque: (x) => x < 44 }]).pct).toBe(25);
  });
  it('is read on the lowest tile of a thing taller than one', () => {
    const oak: Standing = { ...mushrooms, y: 192, h: 128 };
    // a wall over the upper tile only, and one over half of the lower tile
    expect(hiddenShare(oak, [{ ...wall(380), y: 150, h: 106 }]).pct).toBe(0);
    expect(hiddenShare(oak, [{ ...wall(380), y: 288, h: 90 }]).pct).toBe(50);
  });
  it('counts a piece that stands higher on the screen when it is a find: a find lies on the ground, under everything', () => {
    const behind = { ...wall(316), h: 124 };
    expect(hiddenShare(mushrooms, [behind]).pct).toBe(0);
    expect(hiddenShare({ ...mushrooms, lies: true }, [behind]).pct).toBe(100);
  });
  it('leaves a node out of its own way', () => {
    expect(hiddenShare(mushrooms, [{ ...wall(380), id: 'm' }]).pct).toBe(0);
  });
});

describe('a piece of the plate as it is kept', () => {
  it('has the shape it was read from, cell by cell, in a width that is no whole number of cells', () => {
    const opaque = (x: number, y: number) => x >= 8 && y < 4;
    const kept = pieceCover(['rock #1', 10, 20, 18, 9, 29, shapeOf(18, 9, opaque)]);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 18; x++) expect(kept.opaque(x, y), `${x},${y}`).toBe(opaque(x, y));
    expect(18 % GRAIN).not.toBe(0);
  });
});

describe('the valley', () => {
  const bundle = runCheck().assembled.bundle!;
  const { pieces } = JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', 'valley-v1.crowns.json'), 'utf8'));
  const standing = standingPieces(pieces);
  const share = Object.fromEntries(hiddenNodes(bundle, standing).map((n) => [n.id, n]));
  /** the world with these put on other tiles */
  const moved = (to: Record<string, [number, number]>) => {
    const instances = { ...bundle.instances };
    for (const [id, [x, y]] of Object.entries(to)) instances[id] = { ...instances[id]!, x, y };
    return { ...bundle, instances };
  };

  it('has no hidden node', () => {
    expect(nodeCrownIssues(bundle).map((i) => i.where)).toEqual([]);
  });
  it('fails on a node whose picture it cannot read, and does not pass it by', () => {
    const r = bundle.resources['core/forest-mushrooms']!;
    const blind = { ...bundle, resources: { ...bundle.resources, [r.id]: { ...r, sprite: 'core/base-kit:props/no_such' } } };
    expect(nodeCrownIssues(blind)[0]).toMatchObject({ level: 'error', message: expect.stringContaining('core/forest-mushrooms#0 (core/base-kit:props/no_such) has no picture') });
  });
  it('fails on a prop whose picture it cannot read: what stands behind it would pass unseen', () => {
    const props = bundle.map.props.map((p) => (p.id === 'core/hill-lantern' ? { ...p, sprite: 'core/base-kit:props/no_such' } : p));
    expect(nodeCrownIssues({ ...bundle, map: { ...bundle.map, props } })[0]).toMatchObject({ level: 'error', message: expect.stringMatching(/^prop core\/hill-lantern .*no_such\) has no picture/) });
  });
  it('shows the whole of the mushrooms beside the stone heap and of the mound outside the ruin\'s east wall', () => {
    expect(share['core/forest-mushrooms#1']).toMatchObject({ tile: [19, 32], pct: 0 });
    expect(share['core/ruins-deep#1']).toMatchObject({ tile: [29, 14], pct: 0 });
  });
  it('fails the check when they are put back: the heap hides the mushrooms, the ruin\'s wall most of the mound', () => {
    const issues = nodeCrownIssues(moved({ 'core/forest-mushrooms#1': [18, 31], 'core/ruins-deep#1': [27, 18] }));
    expect(issues.map((i) => [i.level, i.where])).toEqual([['error', 'node.crown:core/forest-mushrooms#1'], ['error', 'node.crown:core/ruins-deep#1']]);
    expect(issues[0]!.message).toMatch(/100% hidden.*behind rock #/);
    expect(issues[1]!.message).toMatch(/behind ruin #/);
  });
  it('fails on a prop of the map too: the lantern post of the hill, on a mound right behind it', () => {
    expect(nodeCrownIssues(moved({ 'core/lantern-foot#0': [29, 18] }))[0]?.message).toMatch(/core\/lantern-foot#0 .*behind prop core\/hill-lantern/);
  });
  it('shows the extra oak on open ground east of the painted oak that hid most of it', () => {
    const id = 'core/oak-trees#13';
    expect(share[id]!.tile).toEqual([24, 29]);
    expect(share[id]!.pct).toBeLessThan(1);
    // in the new oak's drawing it is under the line there (46% hidden, 61% in the old one's), and still behind the same tree
    const before = hiddenNodes(moved({ [id]: [15, 28] }), standing).find((n) => n.id === id)!;
    expect(before.by).toBe('oak #559');
    expect(before.pct).toBeGreaterThan(40);
  });
  it('gives every moved kind its whole number of nodes: a slot too small for its count would drop one in silence', () => {
    for (const id of ['berry-bushes', 'wild-herbs', 'forest-mushrooms', 'fallen-logs', 'river-stones'].map((x) => `core/${x}`)) {
      const r = bundle.resources[id]!;
      const stands = Object.values(bundle.instances).filter((n) => n.kind === 'resource' && n.source === id).length;
      expect([id, stands]).toEqual([id, r.count + (r.place.scatter?.length ?? 0)]);
    }
  });
  it('stands no node on a loose stone\'s spot, nor right of a large one, where the figure faces it to lift it', () => {
    const taken = new Set(standingNodes(bundle).filter((n) => !n.lies).map((n) => n.tile.join()));
    const spots = bundle.map.stones?.spots ?? [];
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.filter((s) => taken.has(`${s.x},${s.y}`))).toEqual([]);
    expect(spots.filter((s) => s.kind === 'core/large-stone' && taken.has(`${s.x + 1},${s.y}`))).toEqual([]);
  });
  it('fails the check when one is put back where a crown hid it', () => {
    expect(nodeCrownIssues(moved({ 'core/forest-mushrooms#6': [14, 24] })).map((i) => i.where)).toEqual(['node.crown:core/forest-mushrooms#6']);
  });
  it('fails the check when a find is put back where a crown hid it: the opening\'s trowel at 4,19, and five of the hall\'s six', () => {
    // the crowns over the coin at 29,20 and the hall's second went with the old wood (2027-01-02): nothing stands over either place now
    const back = bundle.map.moved_nodes!.filter((m) => /slid-trowel|ruins-hall|lantern-foot/.test(m.id)).map((m): [string, [number, number]] => [m.id, [m.x, m.y]]);
    expect(nodeCrownIssues(moved(Object.fromEntries(back))).map((i) => i.where.slice('node.crown:'.length)).sort()).toEqual([
      'core/ruins-hall#0', 'core/ruins-hall#2', 'core/ruins-hall#3', 'core/ruins-hall#4', 'core/ruins-hall#5', 'core/slid-trowel#0',
    ]);
  });
  it('holds the nodes a reaction makes appear, but not one whose reaction can never hold there', () => {
    const ids = standingNodes(bundle).map((n) => n.id);
    expect(ids).toContain('core/mushrooms-after-rain@core/fallen-logs#0');
    // the log on the meadow: the rain's mushrooms ask for grove ground
    expect(ids).not.toContain('core/mushrooms-after-rain@core/fallen-logs#4');
  });
  it('reads the shapes of the plate the manifest names', () => {
    const read = (f: string) => JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', f), 'utf8'));
    const files = Object.fromEntries(read('valley-v1.json').files.map((f: { path: string; sha256: string }) => [f.path, f.sha256]));
    const { from } = read('valley-v1.crowns.json');
    expect(Object.keys(from)).toHaveLength(6);
    for (const [path, sha] of Object.entries(from)) expect(files[path], path).toBe(sha);
  });
});
