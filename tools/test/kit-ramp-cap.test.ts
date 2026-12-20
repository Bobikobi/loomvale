import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { validateFile } from '../../schema/src/validate.js';

const kitFile = fileURLToPath(new URL('../../content/kit/core/kit.json', import.meta.url));

/** the ramp problems the schema finds when one sprite of the core kit names `n` ramps */
function rampIssues(n: number): string[] {
  const kit = JSON.parse(readFileSync(kitFile, 'utf8')) as { kit: { sprites: Record<string, { ramps?: string[] }> } };
  kit.kit.sprites['chars/elder']!.ramps = Array.from({ length: n }, (_, i) => `own-part-${i}`);
  return validateFile(kit)
    .filter((i) => i.path.includes('chars~1elder/ramps'))
    .map((i) => i.message);
}

describe('how many ramps one sprite may name (a figure with its own ramp for each part)', () => {
  test('eight pass', () => {
    expect(rampIssues(8)).toEqual([]);
  });
  test('nine are refused', () => {
    expect(rampIssues(9)).toHaveLength(1);
  });
});
