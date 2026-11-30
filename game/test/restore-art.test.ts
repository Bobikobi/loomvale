/** T16 (public #1013): a restore's pixel tiles are drawn on the pixel ground and never over a painting, before or after the mend. */
import { describe, expect, test } from 'vitest';

import { restoreArtShown } from '../src/restore-art';

describe('a restore on the pixel ground', () => {
  test('draws its tiles (CI plays this ground): the before-tile, and the after-tile once mended', () => {
    expect(restoreArtShown(false)).toBe(true);
  });
});

describe('a restore on a painted page', () => {
  test('draws no pixel tile over the painting, before or after the mend', () => {
    expect(restoreArtShown(true)).toBe(false);
  });
});
