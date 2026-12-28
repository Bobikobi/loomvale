/**
 * The low ledge between the platform and the paving of the south hall stops her where it is drawn (the line `hall-north-ledge`). The map's levels change at the tile's edge, 13 to 27 px south
 * of the drawing: from above she went over the ledge and stood on open paving, from below she stopped on bare slabs before it. The tiles the ledge runs through are `cut` in body-ground.json.
 */
import { type Tile, levelAt } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import named from '../src/body-ground.json';
import { bodyGroundOf } from '../src/body-ground';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { ART_PX, SOLE_DRAWN } from '../src/walking';
import { type Place, type Way, tileAt, valley, valleyBlocks, valleyLand, valleyWalkable } from './helpers/valley-jumps';

const land = valleyLand();
/** the hall as it was: no line, and the step of the map alone */
const was = valleyLand({ ...valleyBlocks, lines: valleyBlocks.lines.filter((l) => l.id !== 'hall-north-ledge') }, bodyGroundOf(valley, valleyWalkable, {
  ...named, tiles: [...named.tiles, [13, 29]], cut: named.cut.filter(([x, y]) => !(y === 28 && x! >= 13 && x! <= 18) && !(x === 13 && y === 29)),
}));
/** a sole on the painting, and the body's point over it */
const bodyAt = (x: number, sole: number): Place => [x + ART_PX, sole + ART_PX * (1 + PAINTED_TOP_ROWS) - SOLE_DRAWN];
const soleOf = ([x, y]: Place): Place => [x - ART_PX, y + SOLE_DRAWN - ART_PX * (1 + PAINTED_TOP_ROWS)];
/** the bar of seen-stops.test.ts */
const SEEN = 16;
/** five places along the ledge between the trunks behind it, scene x, with the drawn upper edge and foot there */
const PLACES = [[817, 1484, 1505], [910, 1484, 1505], [925, 1484, 1505], [1065, 1484, 1505], [1090, 1484, 1505]] as const;
/** the pier beside the stair, and the ledge's west end: past them she is on the stair or on the grass */
const [WEST, PIER] = [769, 1136];
const level = (t: Tile): number => Number(levelAt(valley.map, t[0], t[1]));

/** A key held for `frames`: where her sole ends, how near a drawn foot that is, and whether she was told on the height she stood on all the way along the ledge. */
function hold(on: ReturnType<typeof valleyLand>, from: Place, way: Way, frames = 200): { sole: Place; gap: number; told: string[]; at: Tile; left: boolean } {
  expect(on.free(...from), `${from} stands free`).toBe(true);
  const wrong: string[] = [];
  let at = on.toldAt(...from)[0]!;
  const side = level(at);
  let end: Place = from;
  let left = false;
  for (const p of on.held(...from, way, frames)) {
    end = p;
    for (const t of on.ground.told(p[0], p[1], at)) at = [t[0], t[1]];
    const [x] = soleOf(p);
    left ||= x <= WEST || x >= PIER;
    if (!left && level(at) !== side) wrong.push(`${soleOf(p).map(Math.round)} told ${at}`);
  }
  const gap = Math.min(...on.near(...end).map((d) => Math.hypot(d.x - end[0], d.y - end[1]) - d.r));
  return { sole: soleOf(end), gap, told: wrong, at, left };
}

describe.each(PLACES)('at %i along the ledge', (x, edge, foot) => {
  test('from above her soles stop at its upper edge, and on the two slants something drawn is what stops her', () => {
    const down = hold(land, bodyAt(x, 1466), [0, 1]);
    expect(Math.abs(down.sole[1] - edge), `the sole ends at ${down.sole}`).toBeLessThanOrEqual(SEEN / 2);
    for (const way of [[0, 1], [-1, 1], [1, 1]] as const) {
      const end = hold(land, bodyAt(x, 1466), way);
      expect(end.told).toEqual([]);
      if (!end.left) expect(end.gap, `held ${way} she ends at ${end.sole}`).toBeLessThanOrEqual(SEEN);
      if (!end.left) expect(level(end.at), `held ${way} she ends at ${end.sole}`).toBe(1);
    }
  });

  test('from below her soles come up to its foot, and a slant leads along it', () => {
    const up = hold(land, bodyAt(x, 1570), [0, -1]);
    expect(Math.abs(up.sole[1] - foot), `the sole ends at ${up.sole}`).toBeLessThanOrEqual(SEEN / 2);
    for (const way of [[0, -1], [-1, -1], [1, -1]] as const) {
      const end = hold(land, bodyAt(x, 1570), way);
      expect(end.told).toEqual([]);
      // past the pier the key takes her up the stair, and on from there
      if (!end.left) expect(end.gap, `held ${way} she ends at ${end.sole}`).toBeLessThanOrEqual(SEEN);
    }
  });
});

test('as it was, she stood past the ledge from above and short of it from below: the case can fail', () => {
  expect(hold(was, bodyAt(1065, 1466), [0, 1]).sole[1]).toBeGreaterThan(1484 + SEEN);
  expect(hold(was, bodyAt(1065, 1570), [0, -1]).sole[1]).toBeGreaterThan(1505 + SEEN);
});

test('to the right from the west end she goes on along the foot of the ledge', () => {
  const from = bodyAt(838, 1512);
  const end = hold(land, from, [1, 0]);
  expect(end.told).toEqual([]);
  expect(end.sole[0], `${end.sole}`).toBeGreaterThan(PIER);
});

test.each([19, 20])('the stair at %i is walked down and up by a held key', (tx) => {
  const x = (tx + 0.5) * ART_PX;
  const down = land.held(x, 27.3 * ART_PX, [0, 1], 240).at(-1)!;
  expect(down[1] / ART_PX).toBeGreaterThan(29.6);
  const up = land.held(x, 29.6 * ART_PX, [0, -1], 240).at(-1)!;
  expect(up[1] / ART_PX).toBeLessThan(27.4);
});

test('a jump from standing over the ledge, down or up, lands on the tile it did', () => {
  const moved: string[] = [];
  let same = 0;
  for (let x = 13 * ART_PX + 4; x < 21 * ART_PX; x += 8) for (let y = 27.5 * ART_PX; y < 30 * ART_PX; y += 6) {
    if (!land.free(x, y) || !was.free(x, y)) continue;
    for (const told of land.toldAt(x, y)) {
      if (!was.toldAt(x, y).some((t) => t.join() === told.join())) continue;
      const ends = (on: ReturnType<typeof valleyLand>): string[] => on.jumps(x, y, told).filter((j) => j.pace === 'stand' && j.way[1] !== 0).map((j) => `${j.way} to ${tileAt(...j.to)}`);
      const [now, before] = [ends(land), ends(was)];
      if (now.join() === before.join()) same += now.length;
      else moved.push(`${x},${y} told ${told}: ${before.join(' and ') || 'none'}, now ${now.join(' and ') || 'none'}`);
    }
  }
  expect(same).toBeGreaterThan(100);
  expect(moved).toEqual([]);
});
