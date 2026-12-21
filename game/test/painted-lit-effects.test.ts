/**
 * The hit spark, the critical burst, the landing dust and the light on a thing just made show on a painted land: kept from the cut of the 16 px air
 * (`hideAir` passes over `keptInPainted`) and lit by the hour, so none glows white in the night.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { keptInPainted, litInPainted } from '../src/idle-air';

describe('an effect a painted land shows', () => {
  it('is kept from the cut and takes the hour\'s light', () => {
    const spr = { setLighting: vi.fn() };
    expect(litInPainted(spr)).toBe(spr);
    expect(keptInPainted.has(spr)).toBe(true);
    expect(spr.setLighting).toHaveBeenCalledWith(true);
  });
  it('is nothing when its sheet did not load', () => {
    expect(litInPainted(undefined)).toBeUndefined();
  });
  it('is asked for by the hits, the landing, the wolf\'s landing and the light on a thing just made', () => {
    const world = readFileSync(join(__dirname, '..', 'src', 'scenes', 'world.ts'), 'utf8');
    for (const from of ['private fightEffects(', 'private dustAt(', 'private successLight(']) {
      const at = world.indexOf(from);
      expect(world.slice(at, world.indexOf('\n  }\n', at)), from).toContain('if (app.painted) litInPainted(');
    }
    expect(world).toContain('if (app.painted) litInPainted(dust)');
  });
});
