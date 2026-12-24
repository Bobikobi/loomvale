/**
 * The e2e's walk rounds a foot that stands in its straight way before it pushes (`footAhead`, game/e2e/walk.ts). The feet below are the trees of tiles 20,18 and 20,19 on the painted valley of
 * 24.12, read by the game's own `kitFeetOf`: the opening's walker held "down" from the left edge of 20,18 for its whole ten seconds, in the notch between the trunks.
 */
import { describe, expect, it } from 'vitest';
import { footAhead } from '../e2e/walk';
import { type Disc, Walker, boxRoute } from '../src/walking';

const FEET = [1289, 1153] as const;
const TILE = [20, 19] as const;
const TREES: Disc[] = [
  { x: 1276, y: 1162, r: 9 }, { x: 1294, y: 1184, r: 8 }, { x: 1302, y: 1184, r: 8 }, { x: 1244, y: 1173, r: 8 }, { x: 1250.5, y: 1173, r: 8 }, { x: 1257, y: 1173, r: 8 },
];
const open = () => true;

/** Two seconds of one held direction, 60 frames a second. */
function hold(from: readonly [number, number], way: readonly [number, number]): [number, number] {
  const body = new Walker();
  [body.x, body.y] = from;
  for (let i = 0; i < 120 && body.tile()[1] < TILE[1]; i++) body.frame(way, 1000 / 60, 364, open, TREES);
  return body.tile();
}

describe('a foot in the straight way to the next tile', () => {
  it('is seen from where the walk starts, where the held way never arrives and a route round it does', () => {
    expect(hold(FEET, [0, 1])).toEqual([20, 18]);
    expect(footAhead(FEET, TILE, TREES)).toBe(true);
    expect(boxRoute([...FEET], { tile: [...TILE] }, open, TREES, 4)).toBeDefined();
  });

  it('is none where the lane is open, behind her, or with no feet at all', () => {
    expect(hold([1330, 1153], [0, 1])).toEqual([20, 19]);
    expect(footAhead([1330, 1153], TILE, TREES)).toBe(false);
    expect(footAhead([1294, 1201], [20, 20], TREES)).toBe(false);
    expect(footAhead(FEET, TILE, [])).toBe(false);
  });
});
