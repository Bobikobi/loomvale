/**
 * No walk throws her (helpers/throw-walks.ts): at the bridge, by the rule now and by the one before its mend; and someone really put elsewhere is still set down there.
 */
import { expect, test } from 'vitest';

import { ART_PX, Walker } from '../src/walking';
import { type Tile, b, ground, land, read, thrown } from './helpers/throw-walks';

const deck: Tile[] = Array.from({ length: 46 }, (_, i) => 456 + 4 * i).flatMap((x): Tile[] => [[x, 712], [x, 720]]);
test.each<[string, Tile]>([['up', [0, -1]], ['up and right', [1, -1]], ['up and left', [-1, -1]]])('held %s from the bridge she leans over its north parapet and stays there', (way, dir) => {
  const { walks, now, old } = thrown(deck, [dir], 90);
  console.log(`BRIDGE ${way}: ${walks} walks; before the mend ${old.length}: ${old.join(' | ')}; now ${now.length}: ${now.join(' | ')}`);
  expect(walks).toBeGreaterThan(20);
  expect(now).toEqual([]);
  // as it was on 27.12: told on the deck over the parapet's water, she was set down 70 px away on 7,11
  expect(old).toContain('8,10 told 8,11');
}, 60_000);

test('someone the session really puts elsewhere is set down there at once, wherever her body stood on that ground', () => {
  const named = read<{ lean: [number, number, number, number][] }>('src', 'body-ground.json');
  const leant = [...new Set(named.lean.flatMap(([x, y, tx, ty]) => [`${x},${y}`, `${tx},${ty}`]))].map((id) => id.split(',').map(Number) as [number, number]);
  const opens: Tile[] = Array.from({ length: b.map.width * b.map.height }, (_, i): Tile => [i % b.map.width, Math.floor(i / b.map.width)]).filter(([x, y]) => land(x, y, [x, y]));
  let moves = 0;
  const kept = new Map<string, string[]>();
  for (const [x, y] of leant) for (const to of opens) {
    const w = new Walker();
    [w.x, w.y] = [(x + 0.5) * ART_PX, (y + 0.5) * ART_PX];
    // the scene's own rule (world.ts walk and besideTold)
    const moved = !ground.holds(x, y, to) && w.follow(to);
    if (moved) {
      moves++;
      expect(w.tile()).toEqual([...to]);
    } else if (x !== to[0] || y !== to[1]) kept.set(`${x},${y}`, [...(kept.get(`${x},${y}`) ?? []), `${to}`]);
  }
  // she is kept where she is only for the tiles she is told on from there, next door or one further; a waking place is never one
  console.log(`KEPT ${[...kept].map(([at, to]) => `${at}: ${to.join(' ')}`).join(' | ')}`);
  for (const [at, tos] of kept) for (const to of tos) {
    const [[x, y], [tx, ty]] = [at, to].map((id) => id.split(',').map(Number)) as [[number, number], [number, number]];
    expect(Math.max(Math.abs(x - tx), Math.abs(y - ty)), `${at} kept for ${to}`).toBeLessThanOrEqual(2);
  }
  const wakes = [b.map.spawn, ...Object.values(b.pockets).map((p) => p.wake)].map(({ x, y }) => `${x},${y}`);
  expect(wakes.filter((at) => [...kept.values()].flat().includes(at)), 'she wakes there, whatever ground she fell on').toEqual([]);
  expect([...kept.keys()].filter((at) => !ground.beside(...(at.split(',').map(Number) as [number, number]))), 'on open ground, the deck too, she always goes where she is put').toEqual([]);
  expect(moves).toBeGreaterThan(5000);
});
