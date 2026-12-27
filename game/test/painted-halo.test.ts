import { expect, test } from 'vitest';
import halo from '../src/painted-halo.json';

// A narrow oval (44 x 80) with a flat middle (62% of its radius) stood on dark ground as a pale box with straight sides.
test('the glow about the figure is round and falls off from near its middle', () => {
  const { w, h, core } = halo.shape;
  expect(h / w).toBeLessThanOrEqual(1.4);
  expect(core).toBeLessThanOrEqual(0.25);
});

// The owner, 24.12.2026: the elf's light lies on the ground and the skin itself shines (elf-light.ts); nothing glows outside the body.
test('the elf has no glow about the figure', () => {
  expect(halo.races['core/elf']).toBeNull();
});
