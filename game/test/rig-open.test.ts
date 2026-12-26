import { readFileSync } from 'node:fs';
import { layoutInstances } from '@game/kernel';
import { test } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import before from './rig-map-before.json';
test('nodes before and after', () => {
  const b = loadBundle();
  const A = layoutInstances({ ...b.map, ground: before.ground, slots: before.slots } as never, b.resources, b.treasures);
  const B = layoutInstances(b.map, b.resources, b.treasures);
  console.log('RIG nodes', Object.keys(A).length, Object.keys(B).length);
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (JSON.stringify(A[k]) !== JSON.stringify(B[k])) console.log('RIG moved', k, JSON.stringify(A[k]), JSON.stringify(B[k]));
  void readFileSync;
});
