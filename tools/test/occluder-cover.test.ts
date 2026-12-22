/**
 * The strips that draw a painted land's walls over what stands behind them (`<scene>.occluders.json`), held against the walls picture itself: every wall pixel lies in a strip or in the
 * standing list, and no strip stands further south than the lowest wall pixel of a column it covers. A land cut anew without its strips made again leaves wall under none: a figure behind
 * that wall is then drawn over it. The walls' alpha is the fixture `pnpm painted:walls` writes; wall-rects.test.ts holds the fixture to the pictures' sha256.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../src/load';
import { type Rect, readLand, wallCover } from '../src/occluder-gate';

const walls = JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { width: number; height: number; runs: [number, number, number][] };
const land = readLand('valley-v1');

/** The strips as they were before the land was cut whole, where the ruin's wall gained its stones (x 1613 to 1688, y 193 to 240). */
const BEFORE: Rect[] = [
  [1666, 176, 11, 18, 212], [1677, 185, 5, 9, 213], [1682, 185, 5, 9, 211], [1664, 194, 5, 4, 220], [1669, 194, 8, 9, 220], [1677, 194, 9, 6, 212],
  [1662, 198, 7, 5, 221], [1656, 200, 6, 3, 225], [1654, 203, 2, 2, 233], [1656, 203, 2, 2, 233], [1658, 203, 2, 2, 233], [1660, 203, 4, 9, 233],
  [1664, 203, 5, 9, 227], [1669, 203, 7, 9, 221], [1652, 204, 2, 3, 237], [1645, 205, 7, 6, 241], [1654, 205, 2, 2, 241], [1656, 205, 2, 2, 241],
  [1658, 205, 2, 2, 241], [1652, 207, 8, 5, 243], [1643, 211, 9, 6, 247], [1635, 212, 8, 5, 250], [1652, 212, 6, 9, 245], [1658, 212, 3, 4, 241],
  [1661, 212, 3, 4, 235], [1664, 212, 6, 11, 226], [1670, 212, 6, 6, 221], [1658, 216, 3, 5, 241], [1661, 216, 3, 5, 235], [1630, 217, 4, 3, 256],
  [1634, 217, 4, 3, 256], [1638, 217, 5, 6, 256], [1643, 217, 9, 13, 249], [1626, 220, 4, 3, 262], [1630, 220, 4, 3, 262], [1634, 220, 4, 3, 262],
  [1652, 221, 6, 9, 245], [1658, 221, 3, 3, 241], [1661, 221, 3, 3, 235], [1625, 223, 9, 7, 266], [1634, 223, 4, 7, 264], [1638, 223, 5, 7, 257],
  [1616, 224, 9, 6, 269], [1658, 224, 5, 4, 237], [1614, 230, 7, 4, 275], [1621, 230, 8, 4, 273], [1629, 230, 9, 9, 264], [1638, 230, 4, 9, 259],
  [1642, 230, 5, 9, 253], [1647, 230, 9, 16, 247], [1608, 231, 6, 8, 279], [1614, 234, 7, 5, 282], [1621, 234, 4, 5, 277], [1625, 234, 4, 5, 273],
  [1608, 239, 13, 9, 283], [1621, 239, 4, 4, 277], [1625, 239, 4, 4, 273], [1629, 239, 9, 9, 264], [1638, 239, 4, 9, 259], [1642, 239, 5, 9, 253],
];
const touches = ([x, y, w, h]: Rect): boolean => x < 1689 && x + w > 1613 && y < 241 && y + h > 193;

describe('the strips cover the walls picture', () => {
  it('leaves no wall pixel under no strip, and stands none of them south of the wall it draws', () => {
    expect(wallCover(walls, land.strips, land.standing)).toEqual({ bare: 0, south: 0 });
  });
  it('counts the wall that the strips of the land before left bare', () => {
    const old = wallCover(walls, [...land.strips.filter((r) => !touches(r)), ...BEFORE], land.standing);
    expect(old.bare).toBeGreaterThan(400);
    expect(old.south).toBeGreaterThan(400);
  });
});
