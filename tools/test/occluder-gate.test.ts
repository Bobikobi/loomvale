import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { PNG } from 'pngjs';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift.js';
import { checkOccluders, checkProp, checkProps, readLand, spritePath, type Prop, type Rect } from '../src/occluder-gate.js';

/**
 * The gate for walls that cover what stands behind them (public #1047). The numbers are the valley's own: the committed occluders and the standing list, the map's solid props.
 * `KNOWN` is the baseline of pixels a solid prop shows over a plate pixel in front of its foot that no strip covers. On V1 (the valley's own painting) it is empty: every solid prop is covered whole, so a prop may not
 * show any, and a prop not listed has none.
 */
const KNOWN: Record<string, number> = {};

function sprite(w: number, h: number): PNG {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) png.data.set([90, 60, 30, 255], i * 4);
  return png;
}

describe('a solid prop is drawn under the wall in front of it, or the gate says so', () => {
  // a 20 x 20 prop standing at tile (3, 3) under the shut rows: its middle is art x 160, its bottom row 191 (the foot), its top 172
  const prop: Prop = { sprite: 'core/base-kit:props/x', x: 3, y: 3 + PAINTED_TOP_ROWS, w: 1, h: 1, solid: true };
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

  test('the repository check warns for an uncovered wall on a painted land', () => {
    const repo = mkdtempSync(join(tmpdir(), 'occluder-gate-'));
    try {
      const content = join(repo, 'content');
      const png = spritePath(prop.sprite, content);
      const dir = join(repo, 'game', 'painted');
      mkdirSync(dirname(png), { recursive: true });
      mkdirSync(join(content, 'core'), { recursive: true });
      mkdirSync(dir, { recursive: true });
      writeFileSync(png, PNG.sync.write(sprite(20, 20)));
      writeFileSync(join(content, 'core', 'map.json'), JSON.stringify({ map: { props: [prop] } }));
      writeFileSync(join(dir, 'fixture.standing.json'), JSON.stringify({ rects: [wallFront] }));
      const strips = join(dir, 'fixture.occluders.json');
      writeFileSync(strips, JSON.stringify({ rects: [] }));
      expect(checkOccluders(repo)).toEqual([{
        file: 'game/painted/fixture.standing.json',
        where: `x@3,${3 + PAINTED_TOP_ROWS}`,
        message: '400 prop pixels cover a wall in front of the prop\'s foot',
        level: 'warning',
      }]);
      writeFileSync(strips, JSON.stringify({ rects: [wallFront] }));
      expect(checkOccluders(repo)).toEqual([]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe('the valley\'s solid props', () => {
  const land = readLand('valley-v1');
  const rows = checkProps(land.props, land.strips, land.standing);

  test('the props the baseline names are read, not skipped', () => {
    for (const name of ['dead_tree@25,11', 'dead_tree@18,13', 'rubble@19,17']) expect(rows.map((r) => r.name), name).toContain(name);
  });
  test('a dead tree set beside the town wall (27, 8) has plate pixels in front of it and the strips cover them', () => {
    // the valley's own tree stood here until 22.12, when it moved to mark the opened stair (now at 25, 11); the wall and its strips are the valley's still
    const moved = land.props.find((p) => p.sprite.endsWith('props/dead_tree') && p.x === 25 && p.y === 11)!;
    const there = [{ ...moved, x: 27, y: 8 }];
    const tree = checkProps(there, land.strips, land.standing)[0]!;
    expect(tree.name).toBe('dead_tree@27,8');
    expect(tree.covered).toBeGreaterThan(100);
    // and with the strips gone (what the page drew before), every one of them would be drawn over by the tree
    const old = checkProps(there, [], [...land.standing, ...land.strips])[0]!;
    expect(old.uncovered).toBe(tree.covered + tree.uncovered);
  });
  test('no prop shows more over a plate pixel in front of its foot than its baseline', () => {
    for (const r of rows) expect(r.uncovered, r.name).toBeLessThanOrEqual(KNOWN[r.name] ?? 0);
  });
});
