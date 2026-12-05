/**
 * The valley's roe and hares in flight, on the shipped map: a stone cracks four tiles from an animal, from four sides at
 * three hours of the day, and the flight is measured as a player would see it. A roe that is fleeing is not standing
 * (it stood in 34 of 100 flight thinks, waiting in dead ends), and a hare startled at its form is seen running before it
 * goes to ground (74 of 76 were gone on the spot).
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, newState, step, walkableFor, wildNoise, wildStep, wildWorld } from '../src';
import { bfs, boxAround } from '../src/wild/paths';
import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
let s: State;
beforeAll(() => {
  b = loadBundle();
  const r = step(b, newState(b, 916), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r.ok) throw new Error(r.error);
  s = r.state;
});

const gap = (a: readonly number[], c: readonly number[]) => Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!);

interface Flight {
  /** think steps in FLEE, and those of them that entered no tile */
  thinks: number;
  still: number;
  /** tiles entered before it was hidden or the flight ended, and in the last think that entered any */
  tiles: number;
  last: number;
  /** how much farther from the noise it ended than it started */
  gain: number;
  under: boolean;
}

function flights(kind: string): Flight[] {
  const out: Flight[] = [];
  const walk = walkableFor(b);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < b.map.width && y < b.map.height && walk(x, y, s.player);
  for (const { spot } of wildWorld(b).animals.filter((x) => x.kind === kind)) {
    for (const hour of [8, 12, 18]) {
      for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]] as const) {
        const w = wildWorld(b);
        const a = w.animals.find((x) => x.spot === spot)!;
        const home = b.map.creatures!.spots[spot]!;
        // the player lies asleep nearby, so the animals round the spot are stepped and nothing but the stone startles them
        s.player.at = [home.x + 20, home.y];
        const sense = { face: [-1, 0] as [number, number], gait: 'still' as const, asleep: true };
        let ms = ((hour + 12) % 24) * 50_000;
        for (const end = ms + 3000; ms < end; ms += 100) wildStep(b, w, s, sense, ms);
        if (a.c.state === 'SLEEP' || a.c.under) continue;
        const from: [number, number] = [a.c.at[0], a.c.at[1]];
        const src: [number, number] = [from[0] + dx, from[1] + dy];
        // a stone lands where the animal's own ground reaches
        const box = boxAround(from, 14);
        const reach = bfs(open, [from], box, box.w * box.h);
        if (!open(src[0], src[1]) || reach[(src[1] - box.y0) * box.w + (src[0] - box.x0)]! < 0) continue;
        wildNoise(w, src, ms);
        const f: Flight = { thinks: 0, still: 0, tiles: 0, last: 0, gain: 0, under: false };
        let last = a.last;
        let fled = false;
        for (const end = ms + 12_000; ms < end; ms += 100) {
          if (wildStep(b, w, s, sense, ms).some((e) => e.e === 'flee' && e.id === a.c.id)) fled = true;
          if (a.last === last) continue;
          last = a.last;
          if (!fled) continue;
          // the think that hides it draws nothing, so its tiles are not seen
          if (a.c.under) {
            f.under = true;
            break;
          }
          f.tiles += a.path.length;
          if (a.path.length) f.last = a.path.length;
          if (a.c.state !== 'FLEE') break;
          f.thinks += 1;
          if (!a.path.length) f.still += 1;
        }
        if (!fled) continue;
        f.gain = gap(a.c.at, src) - gap(from, src);
        out.push(f);
      }
    }
  }
  return out;
}

const sum = (v: readonly number[]) => v.reduce((a, c) => a + c, 0);

describe('flight on the valley map', () => {
  test('a fleeing roe does not stand: at most 2 in 100 flight thinks enter no tile, and it still gets far', () => {
    const roe = flights('core/roe');
    expect(roe.length).toBeGreaterThanOrEqual(20);
    expect(sum(roe.map((f) => f.still)) / sum(roe.map((f) => f.thinks))).toBeLessThanOrEqual(0.02);
    // so the bar is not met by flights that merely stop sooner
    expect(sum(roe.map((f) => f.tiles)) / roe.length).toBeGreaterThanOrEqual(10);
    expect(sum(roe.map((f) => f.gain)) / roe.length).toBeGreaterThanOrEqual(6);
  });

  test('a startled hare is seen running at least 4 tiles before it goes to ground, 9 times in 10', () => {
    const hare = flights('core/hare');
    expect(hare.length).toBeGreaterThanOrEqual(30);
    const hidden = hare.filter((f) => f.under);
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.filter((f) => f.tiles >= 4).length / hidden.length).toBeGreaterThanOrEqual(0.9);
    expect(hare.filter((f) => f.tiles >= 4).length / hare.length).toBeGreaterThanOrEqual(0.9);
    // a think is 800 ms however many tiles it holds: a last one of a tile or two is drawn as a crawl before it vanishes.
    // 69 of 76 end on 4 tiles; the rest run into the end of their ground and drop there. Stopping mid-think gave 15.
    expect(hidden.filter((f) => f.last >= 3).length / hidden.length).toBeGreaterThanOrEqual(0.8);
  });
});
