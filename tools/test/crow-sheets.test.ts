import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load.js';

/**
 * The crow is drawn alone. Four of its side sheets had a flat patch of earth (#8b776c) painted under its feet, which showed as a grey strip on grass and on a roof (28.12). It stands on the row
 * its clip names, so it does not float where the patch was.
 */
const KIT = join(REPO_ROOT, 'content', 'kit', 'core');
const EARTH = [0x8b, 0x77, 0x6c] as const;
type Sprite = { file: string; w: number; frames: number; creature_clip?: { creature: string; verb: string; anchor: [number, number] } };
const { kit } = JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Sprite> } };
const crows = Object.entries(kit.sprites).filter(([, s]) => s.creature_clip?.creature === 'core/crow');

/** How many pixels of the earth a sheet has, and the lowest drawn row of each of its cells. */
function read({ data, width, height }: PNG, w: number): { earth: number; feet: number[] } {
  let earth = 0;
  const feet = Array.from({ length: width / w }, () => -1);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const k = (y * width + x) * 4;
    if (data[k + 3] === 0) continue;
    if (EARTH.every((v, c) => data[k + c] === v)) earth++;
    feet[Math.floor(x / w)] = y;
  }
  return { earth, feet };
}

describe('the crow', () => {
  test.each(crows)('%s has no ground painted under it, and stands on its row', (_name, s) => {
    const { earth, feet } = read(PNG.sync.read(readFileSync(join(KIT, s.file))), s.w);
    const { verb, anchor } = s.creature_clip!;
    expect(earth).toBe(0);
    if (verb === 'walk') expect(Math.max(...feet)).toBe(anchor[1]);
    else if (verb !== 'run') expect(new Set(feet)).toEqual(new Set([anchor[1]]));
  });

  test('has its sheets in the kit, and a patch of earth is found', () => {
    expect(crows.length).toBeGreaterThanOrEqual(13);
    const png = new PNG({ width: 4, height: 4 });
    png.data.set([...EARTH, 255], (3 * 4 + 1) * 4);
    expect(read(png, 4)).toEqual({ earth: 1, feet: [3] });
  });
});
