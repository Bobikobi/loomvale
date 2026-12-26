import { expect, test } from 'vitest';
import { gridOrigin } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { layoutInstances as base } from './helpers/world-base';
test('the shipped map is laid out byte for byte as before', () => {
  const b = loadBundle();
  expect(gridOrigin(b.map)).toEqual([0, 0]);
  expect(Object.keys(b.instances).length).toBeGreaterThan(20);
  expect(JSON.stringify(b.instances)).toBe(JSON.stringify(base(b.map, b.resources, b.treasures)));
});
