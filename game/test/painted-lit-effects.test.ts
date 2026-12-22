/**
 * The hit spark, the critical burst, the landing dust and the light on a thing just made show on a painted land: kept from the cut of the 16 px air (`hideAir` passes over
 * `keptInPainted`). Dust takes the hour's light, so it does not glow white in the night; a spark and the light keep their own colours, so they are seen in it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cutFromPainted, glowsInPainted, keptInPainted, litInPainted } from '../src/idle-air';
import { LAY_PAINTED } from '../src/effects';
import { MADE_LIGHT, madeLightAt } from '../src/made-light';

vi.mock('phaser', () => ({ default: {} }));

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
  it('that is a light itself is kept and not dimmed by the hour', () => {
    const spr = { setLighting: vi.fn() };
    expect(glowsInPainted(spr)).toBe(spr);
    expect(keptInPainted.has(spr)).toBe(true);
    expect(spr.setLighting).not.toHaveBeenCalled();
  });
  it('is asked for by the hits, the landing, the wolf\'s landing and the light on a thing just made', () => {
    const world = readFileSync(join(__dirname, '..', 'src', 'scenes', 'world.ts'), 'utf8');
    const body = (from: string): string => world.slice(world.indexOf(from), world.indexOf('\n  }\n', world.indexOf(from)));
    expect(body('private fightEffects(')).toContain('if (app.painted) glowsInPainted(');
    expect(body('private dustAt(')).toContain('if (app.painted) litInPainted(');
    expect(body('private successLight(')).toContain('app.painted ? madeLight(this)');
    expect(world).toContain('if (app.painted) litInPainted(dust)');
  });
  it('lies on the body as the painted land draws it: dust at the soles, a blow between the soles and the top of the head', () => {
    // read in the running game (22.12): a body on tile row 3 has its soles at 67.3 world units and stands 9.4 tall
    const soles = 67.3 / 16 - 3;
    const top = soles - 9.4 / 16;
    expect(Math.abs(LAY_PAINTED['landing-dust'][1] - soles)).toBeLessThan(0.05);
    for (const id of ['hit-spark', 'crit-hit'] as const) {
      expect(LAY_PAINTED[id][1]).toBeGreaterThan(top + 0.2);
      expect(LAY_PAINTED[id][1]).toBeLessThan(soles - 0.2);
    }
    const world = readFileSync(join(__dirname, '..', 'src', 'scenes', 'world.ts'), 'utf8');
    expect(world.match(/app\.painted \? LAY_PAINTED : LAY\)/g)).toHaveLength(2);
  });
  it('the light on a thing just made is not cut, and falls smoothly to nothing: no step of the discs is left', () => {
    expect(cutFromPainted(MADE_LIGHT)).toBe(false);
    const at = Array.from({ length: 101 }, (_, i) => madeLightAt(i / 100));
    expect(at[100]).toBe(0);
    for (let i = 1; i < at.length; i++) {
      expect(at[i]!).toBeLessThanOrEqual(at[i - 1]!);
      expect(at[i - 1]! - at[i]!, `at ${i}%`).toBeLessThan(0.01);
    }
  });
});
