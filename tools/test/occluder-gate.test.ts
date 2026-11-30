import { describe, expect, test } from 'vitest';
import { PNG } from 'pngjs';
import { checkProp, checkProps, readLand, type Prop, type Rect } from '../src/occluder-gate.js';

/**
 * The gate for walls that cover what stands behind them (public #1047). The numbers are the valley's own: the committed occluders and the standing list, the map's solid props.
 * `KNOWN` is the baseline of pixels a solid prop shows over a plate pixel in front of its foot that no strip covers (the cliffs and tall masses the plate keeps standing: "not yet",
 * DECISIONS 2026-11-30, retry when tall things get their see-through). A prop may not grow its number, and a prop not listed has none.
 */
const KNOWN: Record<string, number> = {
  'dead_tree@27,2': 13,   // 11 at the figure's factor; #1050 cuts it to 95 (CAST_OBJECT_ART_H)
  'rubble@19,12': 544,   // 468 at the figure's factor (40 px high); #1050 draws it at 54 (CAST_OBJECT_ART_H), and the same plate masses under the larger sprite are 544
};

function sprite(w: number, h: number): PNG {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) png.data.set([90, 60, 30, 255], i * 4);
  return png;
}

describe('a solid prop is drawn under the wall in front of it, or the gate says so', () => {
  // a 20 x 20 prop standing at tile (3, 3): its middle is art x 160, its bottom row 191 (the foot), its top 172
  const prop: Prop = { sprite: 'core/base-kit:props/x', x: 3, y: 3, w: 1, h: 1, solid: true };
  const wallFront: Rect = [140, 150, 60, 60, 220];   // a wall whose ground is row 220: in front of the prop's foot
  const wallBehind: Rect = [140, 150, 60, 60, 160];  // a wall whose ground is row 160: behind it

  test('old tile: with no strips the wall in front is drawn under the prop and the gate counts it', () => {
    const old = checkProp(prop, sprite(20, 20), [], [wallFront], 1);
    expect(old.uncovered).toBe(400);
    expect(old.covered).toBe(0);
  });
  test('with the strip the same pixels are covered, none uncovered', () => {
    const now = checkProp(prop, sprite(20, 20), [wallFront], [wallFront], 1);
    expect(now.covered).toBe(400);
    expect(now.uncovered).toBe(0);
  });
  test('a wall behind the prop is not a count either way', () => {
    expect(checkProp(prop, sprite(20, 20), [], [wallBehind], 1)).toMatchObject({ covered: 0, uncovered: 0 });
  });
});

describe('the valley\'s solid props', () => {
  const land = readLand('valley-blk2x3');
  const rows = checkProps(land.props, land.strips, land.standing);

  test('the props the baseline names are read, not skipped', () => {
    for (const name of Object.keys(KNOWN)) expect(rows.map((r) => r.name), name).toContain(name);
  });
  test('the dead tree at the town gate (27, 2) has plate pixels in front of it and the strips cover them', () => {
    const tree = rows.find((r) => r.name === 'dead_tree@27,2')!;
    expect(tree.covered).toBeGreaterThan(100);
    // and with the strips gone (what the page drew before), every one of them would be drawn over by the tree
    const old = checkProps(land.props, [], [...land.standing, ...land.strips]).find((r) => r.name === 'dead_tree@27,2')!;
    expect(old.uncovered).toBe(tree.covered + tree.uncovered);
  });
  test('no prop shows more over a plate pixel in front of its foot than its baseline', () => {
    for (const r of rows) expect(r.uncovered, r.name).toBeLessThanOrEqual(KNOWN[r.name] ?? 0);
  });
});

describe('the valley\'s two town-wall gates are open (tiles 27,1 and 27,3, cut by code, DECISIONS 2026-11-30)', () => {
  // the passage's rows above the post and beside the cut ends, in art px, across the wall's columns: a wall brought back by a re-export of the land has strips there
  const land = readLand('valley-blk2x3');
  for (const [name, y0, y1] of [['gate (27, 1)', 0, 61], ['gate (27, 3)', 128, 172]] as const) {
    test(`no strip starts inside the passage of ${name}`, () => {
      // a strip that reaches into the passage counts, not only one that starts in it; the wall's own end above gate (27, 3) (rows 124-130, the cap) stays
      const inside = land.strips.filter((r) => r[0] < 1792 && r[0] + r[2] > 1600 && r[1] <= y1 && r[1] + r[3] > y0 && !(r[1] === 124 && r[0] === 1678));
      expect(inside, 'the land was exported again with its wall: cut the gates again after the export (DECISIONS 2026-11-30, the town-wall gates), then prune the occluders').toEqual([]);
    });
  }
});

describe('the camp oak\'s lawn is not in the walls plate (scene px 661..769 x 611..742, DECISIONS 2026-11-30, the camp oak)', () => {
  // the model's walls pass drew a rock wall over the camp oak's lawn, the layers stage kept it (0.56 of it in the wall class against a bar of .55) and the plate held 8,710 px of lawn and oak;
  // drawn above the actors it cut the oak's crown. A strip there means the plate holds those pixels again: a re-export of the land brings them back, `plateclean.py` takes them out
  const land = readLand('valley-blk2x3');
  test('no strip and no standing rectangle lies in the lawn slab of the camp oak', () => {
    const inBox = (r: Rect): boolean => r[0] < 769 && r[0] + r[2] > 661 && r[1] < 742 && r[1] + r[3] > 611;
    expect([...land.strips.filter(inBox), ...land.standing.filter(inBox)], 'the walls plate holds the camp oak\'s lawn again: clean it again after the export (DECISIONS 2026-11-30, the camp oak), then prune the occluders').toEqual([]);
  });
});
