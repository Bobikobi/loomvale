import { expect, test } from 'vitest';
import halo from '../src/painted-halo.json';

// A narrow oval (44 x 80) with a flat middle (62% of its radius) stood on dark ground as a pale box with straight sides.
test('the glow about the figure is round and falls off from near its middle', () => {
  const { w, h, core } = halo.shape;
  expect(h / w).toBeLessThanOrEqual(1.4);
  expect(core).toBeLessThanOrEqual(0.25);
});

// The owner (12.11): where the thing behind a tall cover is bright, the window leaves a narrow bright halo round the body that is a little too strong. The elf's light adds `window`
// on top of its own strength as far as the window is open; at 0.09 it measured 13.6 levels within 10 px of the body at the meadow crown at dusk against 3.5 at 24 to 34 px (2026-12-12).
test('the light the elf adds as the see-through window opens stays soft', () => {
  const elf = halo.races['core/elf'];
  expect(elf!.window).toBeLessThanOrEqual(0.05);
  expect(elf!.window).toBeGreaterThan(0);
});
