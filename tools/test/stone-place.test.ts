import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Bundle } from '@game/kernel';
import { largeStoneProblems } from '../src/stone-place';

/** rows of ground, '#' solid; `levels` digits; crossings and the stone by tile */
function map(rows: string[], stone: [number, number], crossings: [number, number][] = []): Bundle {
  return {
    map: {
      width: rows[0]!.length,
      height: rows.length,
      ground: rows,
      legend: { '.': { sprite: 'x', solid: false }, '#': { sprite: 'x', solid: true } },
      props: crossings.map(([x, y]) => ({ x, y, w: 1, h: 1, solid: false, crossing: true, sprite: 'x' })),
      stones: { spots: [{ x: stone[0], y: stone[1], kind: 'core/large-stone' }] },
    },
  } as unknown as Bundle;
}
const open = ['.......', '.......', '.......', '.......', '.......'];

describe('a large stone on a stair or in a narrow way', () => {
  test('open ground is fine', () => expect(largeStoneProblems(map(open, [3, 2]))).toEqual([]));
  test('beside a stair step, as on 23,22', () => expect(largeStoneProblems(map(open, [3, 2], [[2, 2]]))[0]?.message).toContain('on a stair'));
  test('in a way two tiles wide', () => expect(largeStoneProblems(map(['#######', '.......', '.......', '#######'], [3, 1]))[0]?.message).toContain('passage'));
  test('at the mouth of a narrow way, still walled on both sides', () => expect(largeStoneProblems(map(['######.....', '...........', '...........', '######.....'], [5, 1]))[0]?.message).toContain('passage'));
  test('a gap between two lone things is no way', () => expect(largeStoneProblems(map(['.......', '.......', '.#...#.', '.......', '.......'], [3, 2]))).toEqual([]));
});

describe('the valley', () => {
  const read = () => ({ map: JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8')).map }) as Bundle;
  const stairs = (b: Bundle) => largeStoneProblems(b).filter((p) => p.message.includes('on a stair')).map((p) => p.where);

  test('no large stone lies on a stair or in a narrow way', () => expect(largeStoneProblems(read())).toEqual([]));
  test('the check catches the stone back on 23,22', () => {
    const b = read();
    b.map.stones!.spots[17]!.x = 23;
    expect(stairs(b)).toEqual(['map.stones.spots.17']);
  });
  test('the check catches the stone back on the narrow bank, 7,33', () => {
    const b = read();
    Object.assign(b.map.stones!.spots[13]!, { x: 7, y: 33 });
    expect(largeStoneProblems(b).map((p) => p.where)).toEqual(['map.stones.spots.13']);
  });
});
