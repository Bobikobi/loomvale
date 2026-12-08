import { expect, test } from 'vitest';
import halo from '../src/painted-halo.json';

// A narrow oval (44 x 80) with a flat middle (62% of its radius) stood on dark ground as a pale box with straight sides.
test('the glow about the figure is round and falls off from near its middle', () => {
  const { w, h, core } = halo.shape;
  expect(h / w).toBeLessThanOrEqual(1.4);
  expect(core).toBeLessThanOrEqual(0.25);
});
