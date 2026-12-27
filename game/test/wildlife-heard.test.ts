/** Which of the drawn animals are heard (scenes/wildlife.ts `heardNear`): one that bolts is heard from where it is drawn, not from where its run will end. */
import { expect, test } from 'vitest';

import { THINK_MS } from '@game/kernel';

import { wildReach } from '../src/audio/wild-calls';
import { WildLife } from '../src/scenes/wildlife';

test('a hare that bolts from close by is heard though its run ends out of reach, and an animal without a sound never is', () => {
  const animal = (id: number, kind: string, from: [number, number], at: [number, number]) => ({
    spot: id, kind, stepped: true, from, path: [at], last: 0, c: { id, anchor: `${kind}@0,0`, at, face: [1, 0], state: 'FLEE', since: 0, count: 0, left: 4, credit: 0, grade: 1, draws: 0 },
  });
  const animals = [animal(1, 'core/hare', [4, 0], [8, 0]), animal(2, 'core/trout', [1, 0], [1, 0]), animal(3, 'core/hare', [12, 0], [13, 0])];
  const wild = { world: { pulse: 0, animals }, b: { params: { wild: { tick_ms: THINK_MS } } }, fled: new Set([1, 2]) };
  const heard = () => WildLife.prototype.heardNear.call(wild as never, 0.5, 0.5, wildReach);
  const { near, fled } = heard();
  expect(near).toEqual([{ kind: 'core/hare', at: [4.5, 0.5] }]);
  expect(fled).toEqual(near);
  // the next look has forgotten the flight
  expect(heard().fled).toEqual([]);
});
