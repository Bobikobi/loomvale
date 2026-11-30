import { describe, expect, test } from 'vitest';
import { THINK_MS, type Creature } from '@game/kernel';
import { wildDrawnAt, wildIdleTime, wildPose } from '../src/wild-view';

type Sample = Parameters<typeof wildDrawnAt>[0];
function animal({ c, ...over }: Partial<Omit<Sample, 'c'>> & { c?: Partial<Creature> } = {}): Sample & { kind: string } {
  return {
    from: [5, 5], path: [], last: 1000, kind: 'core/roe', ...over,
    c: { id: 16, anchor: 'core/roe@5,5', at: [5, 5], face: [0, 1], state: 'IDLE', since: 1000, count: 0, left: 4, credit: 0, grade: 1, draws: 0, ...c },
  };
}

describe('the drawn place of a stepped animal', () => {
  test('stands on its tile facing its way when it did not move', () => {
    expect(wildDrawnAt(animal({}), 1400)).toEqual({ at: [5, 5], heading: [0, 1], tiles: 0 });
  });

  test('walks the tiles it entered, in order, over one think step, and never off them', () => {
    // an L round a corner: east two, then north one; a straight line from 5,5 to 7,4 would cut the corner
    const a = animal({ path: [[6, 5], [7, 5], [7, 4]], c: { at: [7, 4], face: [0, -1] } });
    expect(wildDrawnAt(a, 1000).at).toEqual([5, 5]);
    const third = wildDrawnAt(a, 1000 + THINK_MS / 3);
    expect(third.at[0]).toBeCloseTo(6);
    expect(third.at[1]).toBeCloseTo(5);
    expect(wildDrawnAt(a, 1000 + (THINK_MS * 5) / 6)).toMatchObject({ heading: [0, -1] });
    expect(wildDrawnAt(a, 1000 + (THINK_MS * 5) / 6).at[0]).toBeCloseTo(7);
    expect(wildDrawnAt(a, 1000 + THINK_MS * 2)).toEqual({ at: [7, 4], heading: [0, -1], tiles: 3 });
    for (let ms = 1000; ms <= 1000 + THINK_MS; ms += 20) {
      const { at } = wildDrawnAt(a, ms);
      // on a segment: one coordinate is whole
      expect(Math.abs(at[0] - Math.round(at[0])) < 1e-9 || Math.abs(at[1] - Math.round(at[1])) < 1e-9).toBe(true);
    }
  });

  test('two roe have different idle phases and rates on the same loop', () => {
    const a = animal();
    const b = animal({ c: { id: 17 } });
    expect(a.kind).toBe(b.kind);
    const loop = 1_000;
    const time = (sample: Sample, ms: number) => wildIdleTime(sample.c.id, ms, loop);
    expect(time(a, 0)).not.toBe(time(b, 0));
    const advanced = (sample: Sample) => (time(sample, 100) - time(sample, 0) + loop) % loop;
    expect(advanced(a)).not.toBeCloseTo(advanced(b));
    expect(time(a, 100)).toBe(time(animal(), 100));
  });

  test('an idle turn holds and shuffles the sprite within its tile without changing the animal', () => {
    const a = animal();
    const before = structuredClone(a);
    Object.freeze(a.c.at);
    Object.freeze(a.c.face);
    Object.freeze(a.c);
    const at = (tick: number) => wildPose(a, wildDrawnAt(a, tick), tick);
    const poses = Array.from({ length: 300 }, (_, i) => at(1_000 + 10 * i));
    const turn = poses.findIndex((p) => p.heading[0] !== 0);
    const shuffle = poses.findIndex((p) => p.pose === 'walk');
    expect(turn).toBeGreaterThan(0);
    expect(shuffle).toBeGreaterThan(turn);
    const drawn = poses[shuffle]!;
    expect(drawn.at).not.toEqual([5, 5]);
    expect(drawn.at.map(Math.round)).toEqual([5, 5]);
    expect(poses.at(-1)?.at).toEqual([5, 5]);
    expect(wildDrawnAt(a, 1_000 + 10 * shuffle).at).toEqual([5, 5]);
    expect(a).toEqual(before);
  });

  test('ALERT holds the kernel facing and the drinking pose waits for the walk to finish', () => {
    const alert = animal({ c: { state: 'ALERT', face: [-1, 0], src: [4, 5] } });
    expect(wildPose(alert, wildDrawnAt(alert, 3_000), 3_000)).toMatchObject({ at: [5, 5], heading: [-1, 0], pose: 'alert' });
    const drink = animal({ path: [[6, 5]], c: { state: 'DRINK', at: [6, 5], face: [0, -1], drink: { path: [], water: [6, 4] } } });
    const arrival = drink.last + THINK_MS;
    expect(wildPose(drink, wildDrawnAt(drink, arrival - 1), arrival - 1).pose).toBe('walk');
    expect(wildPose(drink, wildDrawnAt(drink, arrival), arrival)).toMatchObject({ at: [6, 5], heading: [0, -1], pose: 'lowered' });
    const graze = animal({ c: { state: 'GRAZE', up: 2 } });
    expect(wildPose(graze, wildDrawnAt(graze, arrival), arrival).pose).toBe('idle');
  });
});
