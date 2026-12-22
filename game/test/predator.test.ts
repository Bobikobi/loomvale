/** The walking wolf's sprite: never more than a tile from the kernel's tile, and no slide toward its den before dawn. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type Hazard, hazardsOf, nightEnds, nightFalls, predatorAt, windowOpen } from '@game/kernel';
import { denFacing, denMarks, predatorSpriteAt, TRACK, trackOf, wolfDrawnAt } from '../src/predator';
import { loadBundle } from '../../tools/test/helpers/world';

const STEP = 5;

function gap(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
}

describe('predatorSpriteAt', () => {
  let b: Bundle;
  let wolf: Hazard;
  beforeAll(() => {
    b = loadBundle();
    const found = hazardsOf(b).find((h) => h.id === 'core/bank-wolf');
    if (!found?.round) throw new Error('core/bank-wolf with a round is missing from the map');
    wolf = found;
  });

  // the shipped pace, and one that does not divide the night, so the last pace is cut short by dawn
  for (const pace of [undefined, 700]) {
    describe(pace === undefined ? 'at the shipped pace' : `at pace ${pace}`, () => {
      const rule = (): Hazard => (pace === undefined ? wolf : { ...wolf, pace });

      test('stays within one tile of the kernel tile all night and glides without jumps', () => {
        const r = rule();
        const dusk = nightFalls(b, 0);
        const dawn = nightEnds(b, dusk);
        let prev: [number, number] | undefined;
        for (let t = dusk - 2000; t <= dawn + 2000; t += STEP) {
          const at = predatorSpriteAt(b, r, t);
          expect(gap(at, predatorAt(b, r, t))).toBeLessThanOrEqual(1);
          if (prev && windowOpen(b, r, t) && windowOpen(b, r, t - STEP)) expect(gap(at, prev)).toBeLessThanOrEqual(0.5);
          prev = at;
        }
      });

      test('holds on its tile through the last pace before dawn, then sleeps on the den', () => {
        const r = rule();
        const dusk = nightFalls(b, 0);
        const dawn = nightEnds(b, dusk);
        // the last step the kernel takes before dawn; a night need not hold a whole number of paces
        const last = dusk + Math.floor((dawn - 1 - dusk) / r.pace) * r.pace;
        for (let t = last; t < dawn; t += STEP) {
          expect(predatorSpriteAt(b, r, t)).toEqual(predatorAt(b, r, t));
        }
        expect(predatorSpriteAt(b, r, dawn)).toEqual(r.round![0]);
      });
    });
  }

  test('reaches each kernel tile on the tick that tile begins', () => {
    const dusk = nightFalls(b, 0);
    for (let k = 0; k < 2 * wolf.round!.length; k++) {
      const t = dusk + k * wolf.pace;
      expect(predatorSpriteAt(b, wolf, t)).toEqual(predatorAt(b, wolf, t));
    }
  });
});

describe('the wolf by day', () => {
  const b = loadBundle();
  const rules = hazardsOf(b).filter((h) => h.kind === 'predator');

  test('every wolf is away by day and out at night, and a hunt or a run home keeps one drawn', () => {
    expect(rules.map((r) => r.id).sort()).toEqual(['core/bank-wolf', 'core/camp-wolf', 'core/ruins-wolf']);
    const noon = 0;
    const night = nightFalls(b, 0) + 1000;
    for (const r of rules) {
      expect(wolfDrawnAt(windowOpen(b, r, noon), false, false)).toBe(false);
      expect(wolfDrawnAt(windowOpen(b, r, night), false, false)).toBe(true);
      expect(wolfDrawnAt(false, true, false)).toBe(true);
      expect(wolfDrawnAt(false, false, true)).toBe(true);
    }
  });

  test('at dusk it first stands on its den tile, which is where the kernel kept it by day', () => {
    for (const r of rules) {
      const dusk = nightFalls(b, 0);
      expect(predatorAt(b, r, dusk - 1)).toEqual(denMarks(r).den);
      expect(predatorAt(b, r, dusk)).toEqual(denMarks(r).den);
    }
  });

  test('the den is the first tile of the round, and the tracks lie along the rest of it', () => {
    const wolf = rules.find((r) => r.id === 'core/bank-wolf')!;
    const { den, paws } = denMarks(wolf);
    expect(den).toEqual(wolf.round![0]);
    expect(paws.length).toBeGreaterThan(0);
    for (const p of paws) expect(wolf.round!.some((t) => t[0] === p.at[0] && t[1] === p.at[1])).toBe(true);
    expect(denMarks(rules.find((r) => !r.round)!).paws).toEqual([]);
  });

  test('a painted land\'s track runs the whole round, an even stride with the feet in turn, each print on the round\'s own tiles', () => {
    const wolf = rules.find((r) => r.id === 'core/bank-wolf')!;
    const track = trackOf(wolf);
    expect(track).toHaveLength(wolf.round!.length * TRACK.perTile);
    // the last step of the round comes back over the den's tile, so a print's tile is always one of the round's
    for (const p of track) expect(wolf.round!.some((t) => t[0] === Math.floor(p.x) && t[1] === Math.floor(p.y)), `${p.x},${p.y}`).toBe(true);
    // along a straight stretch the prints fall to the two sides of the line in turn
    const [a, b2] = [track[0]!, track[1]!];
    expect(a.heading).toEqual(b2.heading);
    expect([a.side, b2.side]).toEqual([1, -1]);
    expect(Math.abs(a.y - b2.y)).toBeCloseTo(2 * TRACK.aside);
    expect(b2.x - a.x).toBeCloseTo(1 / TRACK.perTile);
    expect(trackOf(rules.find((r) => !r.round)!)).toEqual([]);
    // the picture world.ts lays there is in the shipped kit, and carries no normal map: with one, the night's pool would light each turned print as a standing body
    const print = loadBundle().sprites['core/base-kit:props/paw_print'];
    expect(print).toBeDefined();
    expect(print!.normal).toBeUndefined();
  });

  test('a den with no facing starts left, and one with a facing starts as written', () => {
    expect(denFacing({})).toBe('left');
    for (const dir of ['left', 'right', 'up', 'down'] as const) expect(denFacing({ facing: dir })).toBe(dir);
    // on the map: the camp wolf looks east, clear of the oak's trunk beside it, and the ruins wolf as its still was drawn
    const den = (id: string) => denFacing(b.map.props.find((p) => p.id === id)!.hazard!);
    expect(den('core/camp-wolf')).toBe('right');
    expect(den('core/ruins-wolf')).toBe('left');
  });
});
