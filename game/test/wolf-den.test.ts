/** The bank wolf's den: a solid mound beside its round, on a tile that was one of six covers; the crawl past it stays hidden all night. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, coverAt, type Hazard, hazardsOf, nightEnds, nightFalls, sees, type Tile } from '@game/kernel';
import { kitRest } from '../src/cast';
import { type RawBarkSet, readBarkSet, recolour } from '../src/painted-bark-core';
import { heapFeet, heapOpen } from '../src/painted-blades-core';
import { tuftSeeds } from '../src/painted-threads-core';
import { plantLook, tuftLook, TUFTS } from '../src/plantlook';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';

const DEN = 'core/base-kit:props/wolf_den';
const CRAWL: readonly Tile[] = [[9, 27], [10, 27], [11, 27]];

describe('the bank wolf\'s den', () => {
  let b: Bundle;
  let wolf: Hazard;
  beforeAll(() => {
    b = loadBundle();
    wolf = hazardsOf(b).find((h) => h.id === 'core/bank-wolf')!;
  });

  test('stands solid beside the round and on none of its tiles', () => {
    const [den, ...more] = b.map.props.filter((p) => p.sprite === DEN);
    expect(more).toEqual([]);
    expect(den!.solid).toBe(true);
    const gaps = wolf.round!.map(([x, y]) => Math.max(Math.abs(x - den!.x), Math.abs(y - den!.y)));
    expect(Math.min(...gaps)).toBe(1);
    expect(kitRest(DEN)).toBe('embedded');
  });

  test('leaves five covers, and the crawl past it is never seen in a whole night', () => {
    expect(b.map.props.filter((p) => p.cover === true)).toHaveLength(5);
    const dusk = nightFalls(b, 0);
    for (const at of CRAWL) {
      expect(coverAt(b, at), String(at)).toBe(true);
      for (let tick = dusk; tick < nightEnds(b, dusk); tick += 50) expect(sees(b, wolf, tick, at), `${at} at ${tick}`).toBe(false);
    }
  });

  test('is found by the grass in the kit\'s picture and in the recoloured copy the land draws', () => {
    expect(heapOpen(DEN)!.open).toEqual([13, 51]);
    expect(heapOpen(`bark0:${DEN}`)).toBe(heapOpen(DEN));
    expect(heapOpen('core/base-kit:props/log_mossy')).toBeUndefined();
  });

  test('has a foot for the grass on both sides, and none before its mouth and stones', () => {
    const png = readPng(new URL('../../content/kit/core/props/wolf_den.png', import.meta.url).pathname);
    const m = { w: png.width, h: png.height, d: Array.from({ length: png.width * png.height }, (_, q) => (png.data[q * 4 + 3]! > 16 ? 1 : 0)) };
    const feet = heapFeet(m, { x: 1000, y: 500, w: m.w, h: m.h }, heapOpen(DEN)!);
    expect(feet.filter(([, y]) => y === Infinity).map(([x]) => x - 1000)).toEqual(Array.from({ length: 39 }, (_, i) => 13 + i));
    const grown = feet.filter(([, y]) => y !== Infinity);
    const cols = grown.map(([x]) => x - 1000);
    expect(cols).toEqual([...Array.from({ length: 13 }, (_, i) => i), ...Array.from({ length: 28 }, (_, i) => 52 + i)]);
    // the straight line of earth, not the crumbs that spill lower before the mouth
    expect(new Set(grown.map(([, y]) => y))).toEqual(new Set([547]));
    // one short blade at each outer side of the stones and two between them, on the stones' own foot
    const tufts = tuftSeeds(feet);
    expect(tufts.map((t) => [t.x - 1000, t.y - 500, t.h])).toEqual([32, 38, 40, 49, 51].map((x) => [x, 47, 4]));
    expect(tufts.every((t) => t.shape !== undefined)).toBe(true);
    // mirrored, the open side goes over with the mouth
    expect(heapFeet(m, { x: 1000, y: 0, w: m.w, h: m.h }, heapOpen(DEN)!, true).filter(([, y]) => y !== Infinity).map(([x]) => x - 1000)).toEqual(cols.map((c) => 79 - c).reverse());
  });

  test('hides no cover: the tuft on the next tile is drawn on its far side', () => {
    const solid = (x: number, y: number): boolean => b.map.props.some((q) => q.solid && x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
    expect(plantLook(10, 26).dx).toBe(10);
    expect(tuftLook(10, 26, solid).dx).toBe(-10);
    const turned = b.map.props.filter((p) => !p.solid && TUFTS.includes(p.sprite.split('/').at(-1)!) && tuftLook(p.x, p.y, solid).dx !== plantLook(p.x, p.y).dx).map((p) => `${p.x},${p.y}`);
    expect(turned).toEqual(['10,26']);
  });

  test('wears the valley\'s stone colours on its two stones, and only there', () => {
    const png = readPng(new URL('../../content/kit/core/props/wolf_den.png', import.meta.url).pathname);
    const raw = JSON.parse(readFileSync(new URL('../src/painted-bark.json', import.meta.url), 'utf8')) as Record<string, RawBarkSet>;
    const was = new Uint8ClampedArray(png.data);
    const now = recolour(was, png.width, png.height, 'wolf_den', readBarkSet(raw['valley-v1']!)).data;
    let moved = 0;
    for (let q = 0; q < png.width * png.height; q++) {
      const [x, y] = [q % png.width, Math.floor(q / png.width)];
      if ([0, 1, 2].every((c) => was[q * 4 + c] === now[q * 4 + c])) continue;
      moved++;
      expect(x >= 33 && x <= 50 && y >= 36 && y <= 46, `${x},${y}`).toBe(true);
      // warm, as the painting's boulders are
      expect(now[q * 4]!).toBeGreaterThanOrEqual(now[q * 4 + 2]!);
    }
    expect(moved).toBeGreaterThan(90);
  });
});
