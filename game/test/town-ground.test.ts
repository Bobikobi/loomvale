/**
 * The town is one piece of ground: a tile that only the town's own tiles lead to is town too. Otherwise a step onto a patch of
 * grass in the square leaves safe ground (G30), and at night the light comes on and the warning opens in the middle of the town (G31).
 */
import { type Bundle, type Tile, isTownTile, newState, stepRuleFor, walkableFor } from '@game/kernel';
import { beforeAll, expect, test } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { lanternNight } from '../src/text';

let b: Bundle;
beforeAll(async () => {
  b = await loadBundle();
});

/** The open tiles a walk from `from` reaches without a step on the town's ground. */
function outside(from: Tile): Set<string> {
  const open = walkableFor(b);
  const step = stepRuleFor(b);
  const { player } = newState(b, 1);
  const seen = new Set([from.join()]);
  const queue: Tile[] = [from];
  for (let at = queue.shift(); at; at = queue.shift()) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const to: Tile = [at[0] + dx, at[1] + dy];
      if (seen.has(to.join()) || !open(to[0], to[1], player) || !step(at[0], at[1], to[0], to[1]) || isTownTile(b, to)) continue;
      seen.add(to.join());
      queue.push(to);
    }
  }
  return seen;
}

/** The open tiles that are not town, are a step from it, and lead nowhere else, with the open tiles behind them. */
function closedIn(): Tile[] {
  const open = walkableFor(b);
  const step = stepRuleFor(b);
  const { player } = newState(b, 1);
  const wild = outside([b.map.spawn.x, b.map.spawn.y]);
  const found = new Set<string>();
  for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) {
    if (!isTownTile(b, [x, y]) || !open(x, y, player)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const to: Tile = [x + dx, y + dy];
      if (!open(to[0], to[1], player) || !step(x, y, to[0], to[1]) || isTownTile(b, to) || wild.has(to.join())) continue;
      for (const tile of outside(to)) found.add(tile);
    }
  }
  return [...found].map((tile) => tile.split(',').map(Number) as unknown as Tile);
}

test('the way from where the player wakes to the town is open, so the wild is told from the square', () => {
  const wild = outside([b.map.spawn.x, b.map.spawn.y]);
  for (const top of ['17,5', '23,5']) expect(wild).toContain(top);
});

test('no open tile that only the town leads to is left out of the town', () => {
  expect(closedIn().map((tile) => tile.join())).toEqual([]);
});

test('at night the square lights no hand and opens no warning', () => {
  const s = newState(b, 1);
  // the first evening, two game hours after dark (text.test.ts)
  const night = 500_000;
  expect(lanternNight(b, s, [17, 5], night)).toBeDefined();
  for (const at of [[14, 3], [15, 3], [16, 3], [15, 2], [12, 4], ...closedIn()] as const) expect(lanternNight(b, s, [at[0], at[1]], night), `${at.join()}`).toBeUndefined();
});
