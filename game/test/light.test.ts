import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import {
  BODY_NIGHT, bodyMean, bodyNightLift, CASTER_LIGHT, twinLift, DUSK, HEAD_GLOW, headGlowEnd, headGlowPct, HOLE, LIGHT_POOL, NIGHT, POOL_DITHER, POOL_RADIUS, POOL_STEPS, READ, bankAt, bodyLight, bodyStep, cloudAt, cutAt, cutKeep, dappleAt, duskAt, frameAlpha, frameAt, hourAt,
  lampPoolWeight, litSide, lumaOf, nightAt, poolAt, poolColour, poolDisc, poolStep, poolSun, readableAlpha, shadeAt, sunDustAt, tableOf, washAt, warmth, wearsBodyLight,
  PAINTED_LIGHT_KINDS,
  PAINTED_POOL,
  WATER_LAMP,
  waterGain,
  NIGHT_LAYERS,
  paintedFogDepth,
  paintedPoolTexel,
  poolGroundDistance,
  poolGroundLevel,
  PAINTED_LIGHTS,
  FLAME_LEVELS,
  flameLevel,
  lightNow,
  lampOf,
  poolGain,
  lightDepth,
  noonBound,
  poolRadiusArt,
  poolTexelValue,
  heldPoolAt,
} from '../src/light.js';
import { FIGURE_ART_H, lstar, standSole } from '../src/contact.js';
import { groundLightOf, waterLook, type GroundLight } from '../src/look.js';
import { newSteadyAir, steadyAir, steadyCard } from '../src/air';
import { isOvercast } from '../src/painted-sun';
import { SQUASH } from '../src/ring.js';
import lightTables from '../src/painted-light.json';
import params from '../../content/core/params.json';

/**
 * ART_SYSTEM section 2: one module holds the light, and its numbers are today's numbers. Every
 * value world.ts drew by hand on 20.10 is pinned here, so moving the light out of the scene could
 * not have changed what a player sees.
 */
describe('the hour', () => {
  test('night falls from 21:00 to 04:00 and fades over two hours on each side', () => {
    expect(nightAt(12 * 60)).toBe(0);
    expect(nightAt(19 * 60)).toBe(0);
    expect(nightAt(20 * 60)).toBeCloseTo(0.5, 5);
    expect(nightAt(21 * 60)).toBe(1);
    expect(nightAt(2 * 60)).toBe(1);
    expect(nightAt(4 * 60)).toBe(1);
    expect(nightAt(5 * 60)).toBeCloseTo(0.5, 5);
    expect(nightAt(6 * 60)).toBe(0);
  });

  test('the hour of a minute is the hour a clock shows', () => {
    expect(hourAt(0)).toBe(0);
    expect(hourAt(19 * 60 + 59)).toBe(19);
    expect(hourAt(23 * 60 + 30)).toBe(23);
  });

  test('the dusk peaks at 20:00 and again at 05:30, and nowhere at noon', () => {
    expect(duskAt(20 * 60)).toBeCloseTo(DUSK.peak, 5);
    expect(duskAt(5 * 60 + 30)).toBeCloseTo(DUSK.peak, 5);
    expect(duskAt(12 * 60)).toBe(0);
  });
});

describe('what the shade and the dapple are worth', () => {
  test('the shade is half the night and the dapple is its opposite', () => {
    expect(shadeAt(0)).toBe(0);
    expect(shadeAt(1)).toBe(0.5);
    expect(dappleAt(0)).toBe(0.08);
    expect(dappleAt(1)).toBe(0);
  });

  test('the frame tightens at night, and tighter still with the light layer on', () => {
    expect(frameAt(0, true)).toEqual({ strength: 0.3, radius: 0.8 });
    expect(frameAt(1, true)).toEqual({ strength: 0.3 + 0.45, radius: 0.8 - 0.15 });
    expect(frameAt(1, false)).toEqual({ strength: 0.3 + 0.3, radius: 0.8 - 0.15 });
  });

  test('warmth is flat within half an hour of its centre and gone past the shoulder', () => {
    expect(warmth(20, 20)).toBe(1);
    expect(warmth(20.5, 20)).toBe(1);
    expect(warmth(22, 20)).toBe(0);
  });
});

describe('the lantern pool', () => {
  test('the hole is the pool plus its edge, both sides', () => {
    expect(HOLE).toBe(2 * (LIGHT_POOL.r + LIGHT_POOL.edge + 1));
  });

  test('the pool keeps the numbers it was decided with', () => {
    expect(LIGHT_POOL).toEqual({ r: 34, edge: 2, dark: 0.7, tint: 0xf0dcc0 });
    expect(NIGHT).toEqual({ from: 21, to: 4, fade: 2 });
  });
});

describe('the hour table from params', () => {
  // today's curve, keyed: gold at 40% across the half hour either side of 20:00 and of 05:30
  const KEYS = [
    { at: '04:15', tint: '#eda83a', pct: 0 },
    { at: '05:00', tint: '#eda83a', pct: 40 },
    { at: '06:00', tint: '#eda83a', pct: 40 },
    { at: '06:45', tint: '#eda83a', pct: 0 },
    { at: '18:45', tint: '#eda83a', pct: 0 },
    { at: '19:30', tint: '#eda83a', pct: 40 },
    { at: '20:30', tint: '#eda83a', pct: 40 },
    { at: '21:15', tint: '#eda83a', pct: 0 },
  ];
  const table = tableOf(KEYS);

  test('the keys sort by the clock, whatever order the file lists them in', () => {
    expect(table.map((k) => k.at)).toEqual([255, 300, 360, 405, 1125, 1170, 1230, 1275]);
  });

  test('the table reproduces the two peaks the valley shows today', () => {
    expect(washAt(table, 20 * 60)).toEqual({ tint: 0xeda83a, alpha: 0.4 });
    expect(washAt(table, 5 * 60 + 30)).toEqual({ tint: 0xeda83a, alpha: 0.4 });
    expect(washAt(table, 12 * 60)).toEqual({ tint: 0xeda83a, alpha: 0 });
    expect(washAt(table, 16 * 60 + 30)).toEqual({ tint: 0xeda83a, alpha: 0 });
  });

  test('the shoulders ramp evenly and reach nothing at the edges', () => {
    expect(washAt(table, 6 * 60 + 45).alpha).toBe(0);
    expect(washAt(table, 18 * 60 + 45).alpha).toBe(0);
    expect(washAt(table, 21 * 60 + 15).alpha).toBe(0);
    expect(washAt(table, 19 * 60).alpha).toBe(0.13);
    expect(washAt(table, 20 * 60 + 45).alpha).toBe(0.27);
  });

  test('outside the keys the day is plain', () => {
    expect(washAt(table, 2 * 60).alpha).toBe(0);
    expect(washAt(table, 23 * 60).alpha).toBe(0);
    expect(washAt(table, 12 * 60).alpha).toBe(0);
  });

  test('a key that crosses midnight is read across it, not cut at the clock', () => {
    // the decided night key as it will read: strong at 22:00, nothing at 05:00
    const night = tableOf([
      { at: '05:00', tint: '#000000', pct: 0 },
      { at: '22:00', tint: '#ffffff', pct: 60 },
    ]);
    expect(washAt(night, 22 * 60).alpha).toBeCloseTo(0.6, 5);
    expect(washAt(night, 5 * 60).alpha).toBeCloseTo(0, 5);
    // the stretch is 22:00 to 05:00, seven hours: 01:00 is three of them in, so three sevenths are gone
    expect(washAt(night, 60).alpha).toBeCloseTo(0.34, 2);
    expect(washAt(night, 23 * 60 + 59).alpha).toBeCloseTo(0.43, 2);
    expect(washAt(night, 2 * 60).alpha).toBeCloseTo(0.26, 2);
    // and no minute steps the wash by more than a rounding of a percent
    for (let m = 0; m < 1440; m += 1) {
      // whole percents, so a minute is at most a percent: no step in the circle is bigger than that
      expect(Math.abs(washAt(night, (m + 1) % 1440).alpha - washAt(night, m).alpha)).toBeLessThanOrEqual(0.0101);
    }
  });
});

describe('the wash steps its colour', () => {
  const t = tableOf([
    { at: '16:30', tint: '#eda83a', pct: 12 },
    { at: '17:30', tint: '#eda83a', pct: 28 },
    { at: '19:00', tint: '#e2533f', pct: 40 },
  ]);

  test('on a key the key colour, past it the next key colour, never a mix of the two', () => {
    expect(washAt(t, 19 * 60)).toEqual({ tint: 0xe2533f, alpha: 0.4 });
    expect(washAt(t, 17 * 60 + 30).tint).toBe(0xeda83a);
    expect(washAt(t, 18 * 60).tint).toBe(0xe2533f);
    expect(washAt(t, 18 * 60 + 15).alpha).toBe(0.34);
  });
});

describe('the lighting ladder (LIGHTING.md, C)', () => {
  test('the pool keeps the four steps and the dither it was picked with', () => {
    expect(POOL_STEPS.map((s) => [s.edge, s.tint, s.pct])).toEqual([[0.25, 0xf8de62, 24], [0.5, 0xeda83a, 18], [0.75, 0xeda83a, 12], [1, 0xb8661f, 8]]);
    expect(POOL_DITHER).toBe(0.03);
    expect(POOL_RADIUS).toEqual({ lamp: [1.5, 1.5], fire: [2, 2], window: [1, 0.5] });
    // a window's pool lies on the ground at the game's slant, the one every ellipse on the ground keeps
    expect(POOL_RADIUS.window[1] / POOL_RADIUS.window[0]).toBe(SQUASH);
    expect(HEAD_GLOW.steps).toEqual([{ r: 6, pct: 10 }, { r: 9, pct: 8 }, { r: 12, pct: 12 }]);
  });

  test('lamps and windows paint from 17:00 at half, full by 19:00, none by day; a fire from 16:30', () => {
    expect(poolAt(12 * 60, 'lamp')).toBe(0);
    expect(poolAt(16 * 60 + 59, 'lamp')).toBe(0);
    expect(poolAt(17 * 60, 'lamp')).toBe(0.5);
    expect(poolAt(17 * 60 + 30, 'lamp')).toBe(0.625);
    expect(poolAt(19 * 60, 'window')).toBe(1);
    expect(poolAt(2 * 60, 'lamp')).toBe(1);
    expect(poolAt(6 * 60, 'lamp')).toBe(0.75);
    expect(poolAt(7 * 60, 'lamp')).toBe(0);
    expect(poolAt(16 * 60 + 29, 'fire')).toBe(0);
    expect(poolAt(16 * 60 + 30, 'fire')).toBe(0.5);
    expect(poolAt(18 * 60 + 30, 'fire')).toBe(1);
  });

  test('a step is whole pixels, checkered only within the dither of its edge', () => {
    expect(poolStep(0, false)).toBe(0);
    expect(poolStep(0.24, false)).toBe(0);
    expect(poolStep(0.24, true)).toBe(1);
    expect(poolStep(0.6, true)).toBe(2);
    expect(poolStep(1.02, false)).toBe(3);
    expect(poolStep(1.04, false)).toBe(-1);
    const d = poolDisc(4, 4, 3);
    expect([d.w, d.h]).toEqual([9, 9]);
    expect(d.mask[4 * 9 + 4]).toBe(1);
    expect(d.mask[0]).toBe(0);
  });

  test('a step stores its colour times its strength times the gate', () => {
    expect(poolColour(POOL_STEPS[0]!, 1)).toBe((Math.round(0xf8 * 0.24) << 16) | (Math.round(0xde * 0.24) << 8) | Math.round(0x62 * 0.24));
    expect(poolColour(POOL_STEPS[0]!, 0)).toBe(0);
  });

  test('a light cuts the shade clean inside half its radius and to half in the ring (STYLE 5)', () => {
    expect(cutAt(0.2, false)).toBe(0);
    expect(cutAt(0.8, false)).toBe(0.5);
    expect(cutAt(1.2, false)).toBe(1);
    expect(cutKeep(0, 0.5)).toBe(0.5);
    expect(cutKeep(0.5, 1)).toBe(0.5);
  });

  test('the readable shade keeps the meadow green at the floor under the night ink', () => {
    const ground = lumaOf(READ.ground);
    const ink = lumaOf(0x172a52);
    const a = readableAlpha(READ.floor / 100, ground, ink);
    expect(ground * (1 - a + a * ink)).toBeCloseTo(READ.floor / 100, 6);
    expect(a).toBeLessThan(0.92);
    expect(readableAlpha(0.6, 0.5, 0.1)).toBe(0);
  });

  test('cloud shade is gone by 20:00, and a fog bank cannot stack past its cap at night', () => {
    expect(cloudAt(nightAt(12 * 60))).toBe(1);
    expect(cloudAt(nightAt(19 * 60 + 30))).toBe(0.5);
    expect(cloudAt(nightAt(20 * 60))).toBe(0);
    expect(bankAt(1, 1, 1, 0.4)).toBe(0.4);
    expect(bankAt(0.3, 1, 0, 0.4)).toBeCloseTo(0.3, 6);
    expect(bankAt(1, 1, 0, 0.4)).toBe(0.95);
  });

  test('body light: the lit side a step up its ramp, the far side a step down, ink stays ink, none at noon', () => {
    expect(litSide(0.5)).toBe('left');
    expect(litSide(-0.5)).toBe('right');
    expect(litSide(0.05)).toBeUndefined();
    expect(bodyStep(0x4c9a3f, 1)).toBe(0x84c450);
    expect(bodyStep(0x4c9a3f, -1)).toBe(0x2e6b3b);
    expect(bodyStep(0x1b1a2e, 1)).toBe(0x1b1a2e);
    // a row of ten solid pixels, lit from the left: four lighter, four darker, the middle untouched
    const src = new Uint8ClampedArray(10 * 4);
    for (let x = 0; x < 10; x++) src.set([0x4c, 0x9a, 0x3f, 255], 4 * x);
    const out = new Uint8ClampedArray(10 * 4);
    bodyLight(src, 10, 1, 'left', out);
    expect([...out.slice(0, 4)]).toEqual([0x84, 0xc4, 0x50, 255]);
    expect([...out.slice(16, 20)]).toEqual([0, 0, 0, 0]);
    expect([...out.slice(36, 40)]).toEqual([0x2e, 0x6b, 0x3b, 255]);
  });

  test('body light: the figure and the people wear it in the pixel world, nobody on a painted land', () => {
    expect(wearsBodyLight(true, false)).toBe(true);
    expect(wearsBodyLight(true, true)).toBe(false);
    expect(wearsBodyLight(false, false)).toBe(false);
  });

  test('body light: the scene asks this rule for everyone it registers, the figure and the people', () => {
    const src = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
    const from = src.indexOf('private buildCasters(): void {');
    const calls = src.slice(from, src.indexOf('\n  }\n', from)).split('\n').filter((line) => line.includes('this.cast.add('));
    // the kit's things, one of them lying on the ground (no person), and the figure
    expect(calls).toHaveLength(3);
    for (const call of calls) expect(call).toMatch(/wearsBodyLight\(.+, !!app\.painted\)/);
  });

  test('by night a body in a pool casts away from the light; outside it nothing casts', () => {
    const s = poolSun(0, -10, 24, 0.3, 1)!;
    expect(s.sy).toBeLessThan(0);
    expect(s.sx).toBe(0);
    expect(s.alpha).toBe(0.3);
    expect(poolSun(0, 30, 24, 0.3, 1)).toBeUndefined();
    expect(poolSun(0, 5, 24, 0.3, 0)).toBeUndefined();
  });
});

describe('the standing lamp pool', () => {
  const table = tableOf(params.params.light.keys);
  const artPerTile = 64;
  const radius = POOL_RADIUS.lamp[0] * artPerTile;

  test.each([17 * 60, 17 * 60 + 30, 19 * 60, 21 * 60])('radial jumps stay below 3 L* at minute %i', (minute) => {
    const wash = washAt(table, minute);
    const gate = Math.round(50 * poolAt(minute, 'lamp')) / 50;
    const rgb = (packed: number) => [16, 8, 0].map((shift) => (packed >> shift) & 255);
    const shade = rgb(wash.tint).map((ink) => Math.round(255 * (1 - wash.alpha) + ink * wash.alpha));
    const warm = POOL_STEPS.map((step) => rgb(poolColour(step, gate)));

    // Composite the two RGBA8 layers on an opaque swatch, including the mask and framebuffer rounding.
    for (const surface of [READ.ground, 0xffffff]) {
      const ground = rgb(surface);
      const colour = (cut: number, add: readonly number[], weight: number) => ground.map((channel, c) => {
        const keep = 1 - Math.round(255 * cut) / 255 * gate;
        const factor = (Math.round(shade[c]! * keep) + 255 - Math.round(255 * keep)) / 255;
        const shaded = Math.round(channel * factor);
        return Math.min(255, shaded + Math.round(add[c]! * weight));
      }) as [number, number, number];
      const unlit = colour(0, [0, 0, 0], 0);
      let before = 0;
      let after = 0;
      for (let ray = 0; ray < 32; ray++) {
        const angle = ray * Math.PI / 16;
        let prevOld = lstar(...colour(1, warm[0]!, 1));
        let prevNew = prevOld;
        for (let r = 0; r <= radius + 4; r++) {
          const x = Math.round(r * Math.cos(angle));
          const y = Math.round(r * Math.sin(angle));
          const d = Math.hypot(x, y) / radius;
          const odd = (x + y) % 2 !== 0;
          const step = Math.abs(x) > radius || Math.abs(y) > radius ? -1 : poolStep(d, odd);
          const old = lstar(...(step < 0 ? unlit : colour(1 - cutAt(d, odd), warm[step]!, 1)));
          const weight = Math.round(255 * lampPoolWeight(d)) / 255;
          const next = colour(weight, warm[0]!, weight);
          const value = lstar(...next);
          before = Math.max(before, Math.abs(old - prevOld));
          after = Math.max(after, Math.abs(value - prevNew));
          prevOld = old;
          prevNew = value;
          if (r === 0) expect(next).toEqual(colour(1, warm[0]!, 1));
          if (d >= 1) expect(next).toEqual(unlit);
        }
      }
      expect(after).toBeLessThanOrEqual(3);
      expect(after).toBeLessThan(before);
    }
    expect(radius / artPerTile).toBe(1.5);
    expect(lampPoolWeight(1)).toBe(0);
  });
});

describe('the sun dust', () => {
  test('in the late afternoon of a cloudy day, and never with the sun down or the sky clear', () => {
    expect(sunDustAt(17 * 60, true, true, false)).toBe(true);
    expect(sunDustAt(15 * 60 + 31, true, true, false)).toBe(true);
    expect(sunDustAt(15 * 60 + 30, true, true, false)).toBe(false);
    expect(sunDustAt(12 * 60, true, true, false)).toBe(false);
    expect(sunDustAt(17 * 60, false, true, false)).toBe(false);
    expect(sunDustAt(17 * 60, true, false, false)).toBe(false);
  });

  const behind = (sky: 'clear' | 'rain' | 'fog') => isOvercast(steadyAir(sky, 0, steadyCard(undefined), newSteadyAir()).light);
  test('never in rain or fog, though their skies are full of cloud', () => {
    for (const sky of ['rain', 'fog'] as const) expect(sunDustAt(17 * 60, true, true, behind(sky)), sky).toBe(false);
    expect(sunDustAt(17 * 60, true, true, behind('clear'))).toBe(true);
  });
});

describe('frameAlpha: the frame is an edge by day and whole by night', () => {
  const day = frameAt(0, true);
  test('by day the grass 25% and 40% of the way out is untouched, and the ink shows only in the outer part', () => {
    expect(frameAlpha(0.125, day, 0)).toBe(0);
    expect(frameAlpha(0.2, day, 0)).toBe(0);
    expect(frameAlpha(0.3, day, 0)).toBe(0);
    expect(frameAlpha(0.5, day, 0)).toBeGreaterThan(0.4);
  });
  test('by night it is the vignette curve as it was', () => {
    const night = frameAt(1, true);
    for (const d of [0.1, 0.25, 0.4, 0.55]) {
      expect(frameAlpha(d, night, 1)).toBeCloseTo(Math.max(0, Math.sin((d / night.radius) * 3.14 * night.strength)), 10);
    }
  });
  test('it never rises toward the middle', () => {
    let last = 0;
    for (let d = 0; d <= 0.7; d += 0.01) {
      const a = frameAlpha(d, day, 0);
      expect(a).toBeGreaterThanOrEqual(last - 1e-9);
      last = a;
    }
  });
});

describe('the lantern on a painted land: light, not paint', () => {
  const R = poolRadiusArt();
  const c = R + 1;
  test('the full radius is 125 art px of the world, whatever the figure (P6, restated 07.12) and the figure stands whole in the core', () => {
    expect(R).toBe(125);
    // her feet are 40 art px under the lamp (world.ts holds it 10 world px up), her head the rest of her height above: the core's solid part holds both
    const core = PAINTED_POOL.edges[0]! * R;
    expect(core).toBeGreaterThan(40);
    expect(core).toBeGreaterThan(FIGURE_ART_H - 40);
  });
  test('the light falls smoothly: full to the core\'s edge, through each later ring\'s level at its middle, to nothing inside the full radius (night-pool-smooth)', () => {
    const { edges, levels } = PAINTED_POOL;
    expect(levels[0]).toBe(1);
    expect(poolGroundLevel(0, R)).toBe(1);
    expect(poolGroundLevel(edges[0]! * R, R)).toBe(1);
    for (let i = 2; i < edges.length; i++) expect(poolGroundLevel(((edges[i - 1]! + edges[i]!) / 2) * R, R)).toBeCloseTo(levels[i]!, 9);
    expect(poolGroundLevel(R, R)).toBe(0);
    // never rises outward
    let last = 1;
    for (let d = 0; d <= R; d += 0.25) {
      const f = poolGroundLevel(d, R);
      expect(f).toBeLessThanOrEqual(last + 1e-12);
      last = f;
    }
  });
  test('the whole light is the steps\' within 0.5%, and the steepest fall is at most 0.97% of the core\'s light a screen pixel across (the manager\'s bar 1, ruling a)', () => {
    const { edges, levels } = PAINTED_POOL;
    // the light the fourteen steps held, ring by ring, against the curve's, both over the ground's area
    let steps = 0;
    let prev = 0;
    for (let i = 0; i < edges.length; i++) {
      steps += levels[i]! * ((edges[i]! * R) ** 2 - prev ** 2) / 2;
      prev = edges[i]! * R;
    }
    let smooth = 0;
    const dd = 0.01;
    for (let d = dd / 2; d < R; d += dd) smooth += poolGroundLevel(d, R) * d * dd;
    expect(Math.abs(smooth / steps - 1)).toBeLessThan(0.005);
    let steep = 0;
    for (let d = 0; d < R; d += 0.05) steep = Math.max(steep, (poolGroundLevel(d, R) - poolGroundLevel(d + 0.05, R)) / 0.05);
    // a screen pixel is a third of an art pixel (contact.ts PAINTED_SCREEN_PX_PER_ART_PX)
    expect(steep / 3).toBeLessThanOrEqual(0.0097);
  });
  test('no ring and no dither: along any ray the texture falls without a step, and every texel at one ground distance holds one level', () => {
    const byD = new Map<number, number>();
    for (let y = 0; y < 2 * c; y++) {
      for (let x = 0; x < 2 * c; x++) {
        const f = paintedPoolTexel(x, y, c);
        const d = poolGroundDistance(x, y, c);
        expect(Math.abs(d - Math.hypot(x + 0.5 - c, (y + 0.5 - c) / SQUASH))).toBeLessThan(1e-9);
        if (d > R) expect(f).toBe(0);
        expect(f).toBeCloseTo(poolGroundLevel(d, R), 12);
        const k = Math.round(d * 1000);
        if (byD.has(k)) expect(f).toBeCloseTo(byD.get(k)!, 9);
        else byD.set(k, f);
      }
    }
    // along the row through the centre, two neighbours never differ by more than the curve's own slope allows (3 screen px to the art px)
    for (let x = 0; x < 2 * c - 1; x++) expect(Math.abs(paintedPoolTexel(x, c, c) - paintedPoolTexel(x + 1, c, c))).toBeLessThanOrEqual(0.0097 * 3 * 1.2);
  });
  test('the pattern is the texture\'s own and round: the same texel gives the same value, the core holds the full light', () => {
    expect(paintedPoolTexel(20, 30, c)).toBe(paintedPoolTexel(20, 30, c));
    expect(paintedPoolTexel(c, c, c)).toBe(1);
    expect(paintedPoolTexel(0, 0, c)).toBe(0);
  });
  test('the gain per channel takes the flat ground from its light to its light plus the lamp, warm and never above one pass', () => {
    const night = [0.172, 0.195, 0.396];
    const g = poolGain(night, 1);
    for (let k = 0; k < 3; k++) {
      expect(g[k]).toBeGreaterThan(0);
      expect(g[k]).toBeLessThanOrEqual(1);
      const stack = (1 + g[k]!) ** PAINTED_POOL.passes;
      expect(stack).toBeCloseTo((night[k]! + PAINTED_POOL.lamp[k]!) / night[k]!, 6);
    }
    // the lit ground reads warm: red over blue of the light is at least 1.25 of noon's (about 1)
    const lit = night.map((b, k) => b + PAINTED_POOL.lamp[k]!);
    expect(lit[0]! / lit[2]!).toBeGreaterThanOrEqual(1.25);
    // no night, no light; a bright hour leaves a small gain
    expect(poolGain(night, 0)).toEqual([0, 0, 0]);
    expect(poolGain([1, 1, 1], 1)[0]).toBeLessThan(g[0]!);
  });
  test('a lamp, a window and a fire lay their pools by their own hours; the lights she holds by the night (the owner\'s evening pair, 20.12)', () => {
    // 18:37: the lamp's gate is past half, the night not down yet: the lamp's pool is drawn at its share, her lantern's not at all
    const m = 18 * 60 + 37;
    expect(nightAt(m)).toBe(0);
    for (const kind of ['lamp', 'window', 'fire'] as const) expect(lightDepth({ kind, share: poolAt(m, 'lamp') }, nightAt(m))).toBe(poolAt(m, 'lamp'));
    expect(poolAt(m, 'lamp')).toBeGreaterThan(0.5);
    expect(lightDepth({ kind: 'lantern', held: true }, nightAt(m))).toBe(0);
    expect(lightDepth({ kind: 'torch', held: true }, 0.4)).toBe(0.4);
    // a light that carries no hours of its own (no share: a painted torch, a dev light) follows the night, so none shows by day
    expect(lightDepth({ kind: 'torch' }, 0.4)).toBe(0.4);
    expect(lightDepth({ kind: 'lamp' }, 0)).toBe(0);
    expect(lightDepth({ kind: 'fire', share: 0.5 }, 0)).toBe(0.5);
    expect(lightDepth({ kind: 'lantern', held: true, share: 0.5 }, 0.5)).toBe(0.25);
    // by day the gates are shut: a lamp's share is none from 07:00 to 17:00, a fire's from 07:30 to 16:30
    expect(poolAt(12 * 60, 'lamp')).toBe(0);
    expect(poolAt(12 * 60, 'fire')).toBe(0);
  });
  test('no pool lights the ground past its noon brightness: a lamp in a bright evening adds only what is left under noon', () => {
    const noon = [0.907, 0.877, 0.838];
    const night = [0.172, 0.195, 0.396];
    // at night the core stays under noon on its own: the bound changes nothing
    expect(poolGain(night, 0.9, PAINTED_LIGHTS.lamp.lamp, noon)).toEqual(poolGain(night, 0.9, PAINTED_LIGHTS.lamp.lamp));
    // an evening's flat ground at 0.6: unbound the core would pass noon on red; bound it reaches noon and no further, on every channel
    const eve = [0.6, 0.58, 0.55];
    const free = poolGain(eve, 0.75, PAINTED_LIGHTS.lamp.lamp);
    const kept = poolGain(eve, 0.75, PAINTED_LIGHTS.lamp.lamp, noon);
    expect(eve[0]! * (1 + free[0]!) ** PAINTED_POOL.passes).toBeGreaterThan(noon[0]!);
    for (let c = 0; c < 3; c++) {
      expect(eve[c]! * (1 + kept[c]!) ** PAINTED_POOL.passes).toBeLessThanOrEqual(noon[c]! + 1e-9);
      expect(kept[c]).toBeGreaterThan(0);
    }
    // a ground already at noon takes no light, and none is ever taken away
    expect(poolGain(noon, 1, PAINTED_LIGHTS.lamp.lamp, noon)).toEqual([0, 0, 0]);
    expect(poolGain([1, 1, 1], 1, PAINTED_LIGHTS.lamp.lamp, noon)).toEqual([0, 0, 0]);
    // the bound is the street lights' (a lamp, a window): a fire's and a torch's night stays as it shipped
    expect(['lamp', 'window'].every((k) => noonBound(k as 'lamp'))).toBe(true);
    expect(['fire', 'torch', 'lantern'].some((k) => noonBound(k as 'lamp'))).toBe(false);
  });
  test('at 20:00 a street lamp lays its whole pool and its core stays under the ground\'s noon light on every channel (#1609, the stills of 21.12)', () => {
    // the town's flat ground at 20:00 is already the night's (the evening's grade, not the ground, is still on), the lamp's gate is full from 19:00
    const noon = [0.9043, 0.8754, 0.838];
    const dusk = [0.17315, 0.19546, 0.39625];
    expect(poolAt(20 * 60, 'lamp')).toBe(1);
    expect(lightDepth({ kind: 'lamp', share: poolAt(20 * 60, 'lamp') }, 0.5)).toBe(1);
    const g = poolGain(dusk, PAINTED_LIGHTS.lamp.strength, PAINTED_LIGHTS.lamp.lamp, noon);
    for (let c = 0; c < 3; c++) expect(dusk[c]! * (1 + g[c]!) ** PAINTED_POOL.passes).toBeLessThanOrEqual(noon[c]! + 1e-9);
    // red is the channel nearest the bound: 0.97 of noon on the stills
    expect((dusk[0]! * (1 + g[0]!) ** PAINTED_POOL.passes) / noon[0]!).toBeGreaterThan(0.95);
  });
  test('the texture value of a step keeps its share of the core\'s lift on the green channel at night', () => {
    expect(poolTexelValue(1)).toBeCloseTo(1, 6);
    expect(poolTexelValue(0)).toBe(0);
    const g = poolGain(PAINTED_POOL.nominalBase, 1)[1];
    for (const f of PAINTED_POOL.levels) {
      const F = (1 + g) ** PAINTED_POOL.passes;
      const lift = (1 + g * poolTexelValue(f)) ** PAINTED_POOL.passes - 1;
      expect(lift / (F - 1)).toBeCloseTo(f, 6);
    }
  });
  test('it is drawn on the art pixel: at least 4 texels to the world pixel', () => {
    expect(PAINTED_POOL.grain).toBeGreaterThanOrEqual(4);
  });
});

describe('the water follows the world table through the ground light (13.11 round 3, order 2)', () => {
  const rows = (lightTables.worlds as unknown as Record<string, { rows: Array<GroundLight & { minute: number }> }>)['river']!.rows;
  const at = (m: number): GroundLight => rows.find((r) => r.minute === m)!;
  test('at 13:00 the factor is 1: the water keeps its old look', () => {
    const noon = at(780);
    const w = waterLook(noon, noon);
    for (let c = 0; c < 3; c++) {
      expect(w.tint[c]).toBeCloseTo(0.5 + 0.5 * (noon.amb[c]! + noon.sun[c]! * noon.elev), 9);
      expect(w.refl[c]).toBeCloseTo(noon.amb[c]! + noon.sun[c]! * noon.elev * 0.8, 9);
    }
  });
  test('at every hour the water tint over its noon look is the flat ground light over its noon light, per channel', () => {
    const noon = at(780);
    const w0 = waterLook(noon, noon);
    for (const m of [0, 390, 450, 1050, 1170, 1230]) {
      const w = waterLook(at(m), noon);
      const f = groundLightOf(at(m)).flat;
      const g = groundLightOf(noon).flat;
      for (let c = 0; c < 3; c++) expect(w.tint[c]! / w0.tint[c]!).toBeCloseTo(f[c]! / g[c]!, 9);
    }
  });
  test('the night water is dark and bluer than red (the ground beside it is)', () => {
    const n = waterLook(at(0), at(780)).tint;
    expect(n[2]!).toBeGreaterThan(n[0]!);
    expect(n[0]!).toBeLessThan(0.25);
  });
});

describe('the table of light kinds (order 3, F1 and F3)', () => {
  test('the torch is a row of the one table, redder than the lantern, and the lantern is the pool\'s own colour', () => {
    expect(PAINTED_LIGHTS.lantern.lamp).toEqual(PAINTED_POOL.lamp);
    const rb = (k: 'lantern' | 'torch' | 'lamp') => PAINTED_LIGHTS[k].lamp[0] / PAINTED_LIGHTS[k].lamp[2];
    expect(rb('torch')).toBeGreaterThan(rb('lantern'));
    // the ground's red over blue under the torch against the lantern's, at the night's flat ground light: at least 1.10 (F1)
    const base = PAINTED_POOL.nominalBase;
    const rob = (k: 'lantern' | 'torch') => {
      const g = poolGain(base, PAINTED_LIGHTS[k].strength, PAINTED_LIGHTS[k].lamp);
      return (base[0]! * (1 + g[0]) ** PAINTED_POOL.passes) / (base[2]! * (1 + g[2]) ** PAINTED_POOL.passes);
    };
    expect(rob('torch') / rob('lantern')).toBeGreaterThanOrEqual(1.1);
  });

  test('the torch she holds is redder than the painted torch row, and the painted row keeps the colour it shipped', () => {
    // a painted torch emitter (the row, and the light layer's torch) is as it was before the held torch: blue 0.1 (the owner decides whether it takes 0.04 too)
    expect(PAINTED_LIGHTS.torch.lamp).toEqual([0.95, 0.46, 0.1]);
    expect(lampOf('torch', false)).toBe(PAINTED_LIGHTS.torch.lamp);
    expect(lampOf('torch')).toBe(PAINTED_LIGHTS.torch.lamp);
    // only a held torch takes the redder colour; a held lantern and every other light keep their rows
    expect(lampOf('torch', true)).toEqual([0.95, 0.46, 0.04]);
    expect(lampOf('lantern', true)).toBe(PAINTED_LIGHTS.lantern.lamp);
    for (const k of ['lamp', 'fire', 'window'] as const) expect(lampOf(k, true)).toBe(PAINTED_LIGHTS[k].lamp);
    // the held torch's ground reads at least 1.5 times redder than the lantern's (F1 of the held torch)
    const base = PAINTED_POOL.nominalBase;
    const rob = (lamp: readonly number[], strength: number) => {
      const g = poolGain(base, strength, lamp);
      return (base[0]! * (1 + g[0]) ** PAINTED_POOL.passes) / (base[2]! * (1 + g[2]) ** PAINTED_POOL.passes);
    };
    expect(rob(lampOf('torch', true), PAINTED_LIGHTS.torch.strength) / rob(PAINTED_LIGHTS.lantern.lamp, PAINTED_LIGHTS.lantern.strength)).toBeGreaterThanOrEqual(1.1);
  });

  test('a fire lights warmer than the lantern and at least as strong as a torch, and needs no bigger box than the table had (#1204)', () => {
    const base = PAINTED_POOL.nominalBase;
    const rob = (k: 'lantern' | 'fire') => {
      const g = poolGain(base, PAINTED_LIGHTS[k].strength, PAINTED_LIGHTS[k].lamp);
      return (base[0]! * (1 + g[0]) ** PAINTED_POOL.passes) / (base[2]! * (1 + g[2]) ** PAINTED_POOL.passes);
    };
    expect(rob('fire') / rob('lantern')).toBeGreaterThanOrEqual(1.1);
    expect(PAINTED_LIGHTS.fire.strength).toBeGreaterThanOrEqual(PAINTED_LIGHTS.torch.strength);
    // the pool's boxes are as big as the biggest reach of the table: a fire must not grow every light's box (and its fill)
    const reach = (r: { reach: number; flicker: { radius: number } }) => r.reach * (1 + r.flicker.radius);
    expect(reach(PAINTED_LIGHTS.fire)).toBeLessThanOrEqual(reach(PAINTED_LIGHTS.torch));
  });

  test('switching the kind sends the table\'s numbers to the light (F3)', () => {
    for (const k of ['lantern', 'torch', 'lamp', 'fire'] as const) {
      const row = PAINTED_LIGHTS[k];
      const now = lightNow(row, 0);
      expect(now.radius).toBe(Math.round(poolRadiusArt() * row.reach));
      expect(now.strength).toBeCloseTo(row.strength, 9);
      expect(poolGain(PAINTED_POOL.nominalBase, now.strength, row.lamp)).toEqual(poolGain(PAINTED_POOL.nominalBase, row.strength, row.lamp));
    }
  });

  test('a steady kind never flickers; a flame is deterministic from the clock and stays within its levels', () => {
    for (let ms = 0; ms < 5000; ms += 37) expect(flameLevel(PAINTED_LIGHTS.lantern, ms)).toBe(0);
    const seen = new Set<number>();
    for (let ms = 0; ms < 20000; ms += 40) {
      const a = flameLevel(PAINTED_LIGHTS.torch, ms, 3);
      expect(flameLevel(PAINTED_LIGHTS.torch, ms, 3)).toBe(a);
      expect(Math.abs(a)).toBeLessThanOrEqual(FLAME_LEVELS);
      seen.add(a);
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
    // another light's flame is not in step with this one
    let same = 0;
    for (let ms = 0; ms < 20000; ms += 40) if (flameLevel(PAINTED_LIGHTS.torch, ms, 3) === flameLevel(PAINTED_LIGHTS.torch, ms, 4)) same++;
    expect(same).toBeLessThan(500 * 0.7);
  });

  test('the flame moves radius and strength together, and the core never moves more than 15% in a step (F2)', () => {
    const row = PAINTED_LIGHTS.torch;
    const lo = lightNow(row, -FLAME_LEVELS);
    const hi = lightNow(row, FLAME_LEVELS);
    expect(hi.radius).toBeGreaterThan(lo.radius);
    expect(hi.strength).toBeGreaterThan(lo.strength);
    let worst = 0;
    let prev = lightNow(row, flameLevel(row, 0, 1)).strength;
    for (let ms = row.flicker.every; ms < 60000; ms += row.flicker.every) {
      const s = lightNow(row, flameLevel(row, ms, 1)).strength;
      worst = Math.max(worst, Math.abs(s - prev) / prev);
      prev = s;
    }
    expect(worst).toBeLessThanOrEqual(0.15);
  });

  test('the flame moves on most steps and by no more than two levels at a time', () => {
    const row = PAINTED_LIGHTS.torch;
    let moved = 0;
    let worst = 0;
    const n = 600;
    for (let k = 1; k <= n; k++) {
      const d = Math.abs(flameLevel(row, k * row.flicker.every, 2) - flameLevel(row, (k - 1) * row.flicker.every, 2));
      worst = Math.max(worst, d);
      if (d > 0) moved++;
    }
    expect(worst).toBeLessThanOrEqual(2);
    expect(moved / n).toBeGreaterThan(0.5);
  });

  test('a painted lamp head\'s glow is one smooth curve: the centre the steps show, no brighter ring, the same light (night-pool-smooth)', () => {
    const s = HEAD_GLOW.steps;
    // the steps are drawn over each other: each inner disc replaces the outer ones, so a point shows the innermost step that reaches it
    const shown = (d: number) => s.find((q) => d <= q.r)?.pct ?? 0;
    expect(headGlowPct(0)).toBe(shown(0));
    expect(headGlowPct(s[0]!.r)).toBe(shown(0));
    for (let d = 0; d < 20; d += 0.05) expect(headGlowPct(d)).toBeLessThanOrEqual(headGlowPct(0));
    let last = Infinity;
    for (let d = 0; d < 20; d += 0.1) {
      const v = headGlowPct(d);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
    expect(headGlowPct(headGlowEnd())).toBe(0);
    // the light over the disc is the steps' within 0.5%
    let a = 0;
    let b = 0;
    for (let r = 0.005; r < 20; r += 0.01) {
      a += headGlowPct(r) * r;
      b += shown(r) * r;
    }
    expect(Math.abs(a / b - 1)).toBeLessThan(0.005);
  });
  test('the texel and the curve agree, outside is 0, the core holds the full light', () => {
    const R = poolRadiusArt();
    const c = R + 2;
    expect(paintedPoolTexel(c, c, c)).toBe(PAINTED_POOL.levels[0]);
    expect(paintedPoolTexel(0, 0, c)).toBe(0);
    // a smaller radius is a smaller pool: nothing lit past it
    for (let x = 0; x < 2 * c; x++) if (Math.hypot(x + 0.5 - c, 0.5) > R * 0.9 + 1) expect(paintedPoolTexel(x, c, c, Math.round(R * 0.9))).toBe(0);
  });
});

/** The wash as it was read before the ring of keys was walked without a copy: the reference the walk must equal at every minute. */
function washRing(table: readonly { at: number; tint: number; pct: number }[], minute: number): { tint: number; alpha: number } {
  const first = table[0]!;
  if (table.length === 1) return { tint: first.tint, alpha: first.pct / 100 };
  const last = table[table.length - 1]!;
  const ring = [...table, { ...first, at: first.at + 1440 }];
  const m = minute < first.at ? minute + 1440 : minute;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    if (m < a.at || m > b.at) continue;
    const span = b.at - a.at;
    const t = span === 0 ? 0 : (m - a.at) / span;
    return { tint: m === a.at ? a.tint : b.tint, alpha: Math.round(a.pct + (b.pct - a.pct) * t) / 100 };
  }
  return { tint: last.tint, alpha: last.pct / 100 };
}

describe('the wash walks the ring of keys without a copy', () => {
  const tables = [
    [{ at: 300, tint: 0x112233, pct: 40 }, { at: 420, tint: 0x445566, pct: 0 }, { at: 1080, tint: 0xeda83a, pct: 0 }, { at: 1200, tint: 0x112233, pct: 40 }],
    [{ at: 0, tint: 0x112233, pct: 10 }, { at: 720, tint: 0x445566, pct: 0 }, { at: 1439, tint: 0xeda83a, pct: 30 }],
    [{ at: 1000, tint: 0x112233, pct: 10 }, { at: 1000, tint: 0x445566, pct: 50 }, { at: 1300, tint: 0xeda83a, pct: 30 }],
    [{ at: 600, tint: 0x112233, pct: 25 }],
  ];
  test.each(tables.map((t, i) => [i, t] as const))('table %i: every minute and some between, the same as the copy', (_i, table) => {
    for (let m = -30; m < 1500; m += 0.5) expect(washAt(table, m)).toEqual(washRing(table, m));
  });
});

describe('the night fog lies over the light pool, never under its lift (#1204, 4b: the glow left of the camp fire)', () => {
  test('the painted fog stands over the pool, and over every piece on the land', () => {
    expect(NIGHT_LAYERS.fog).toBeGreaterThan(NIGHT_LAYERS.pool);
    expect(paintedFogDepth()).toBeGreaterThan(NIGHT_LAYERS.pool);
  });

  test("a wolf's red eye stands over the mist, for every wolf: the one hint of a body the mist hides", () => {
    expect(NIGHT_LAYERS.eye).toBeGreaterThan(paintedFogDepth());
    const src = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
    // made for any predator with its drawn sheets, not only for one that walks a round, and placed for both kinds by one function
    expect(src).toMatch(/const gaze = rule && creature \? [^\n]*setDepth\(NIGHT_LAYERS\.eye\)/);
    expect(src.match(/this\.placeGaze\(h, found, /g)?.length).toBe(2);
  });

  test("the same eye never shows through what stands before the wolf, and asking so starts no read of a picture", () => {
    const src = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
    expect(src).toMatch(/\.setVisible\(!this\.gazeCovered\(h, x, y\)\)/);
    expect(src).toMatch(/painted\.standsOver\(x, y, depth, true\)/);
    const painted = readFileSync(join(__dirname, '../src/painted.ts'), 'utf8');
    // each place that would read a picture gives its answer first when only what is known may be used
    const asks = painted.slice(painted.indexOf('  standsOver(x: number'), painted.indexOf('  private stepWind('));
    expect(asks).toMatch(/if \(known && !alphaKnown\(source\)\) return false;\n\s+const sheet = sheetAlpha\(source\)/);
    expect(asks).toMatch(/if \(!got && known\) return false;\n\s+if \(!got\) this\.airFrames\.set/);
    expect(asks).toMatch(/if \(!got && known\) return 255;\n\s+if \(!got\) blocks\.set/);
  });

  test('every painted fog quad takes that depth: none is set back under the pool by a number of its own', () => {
    const src = readFileSync(join(__dirname, '../src/painted.ts'), 'utf8');
    // the land's fog and the lit fog's quads (fogLitQuad, each map unit's too)
    expect(src.match(/setDepth\(paintedFogDepth\(\)\)/g)?.length).toBe(2);
    expect(src).not.toMatch(/setDepth\(f?y \+ \d+\)/);
  });
});

describe('the lit pool shows no dot grid (track #1204, the manager\'s measure)', () => {
  // the light of a flat ground at the step's level: the night's base plus the lamp's share, averaged over the channels
  const lightOf = (f: number) => PAINTED_POOL.nominalBase.reduce((s, b, i) => s + b + PAINTED_POOL.lamp[i]! * f, 0) / 3;

  test('no texel stands alone among its neighbours: the curve has no checker and no seam (night-pool-smooth; develop had 0.27 with dither, then under 0.125)', () => {
    const R = poolRadiusArt();
    const size = 2 * Math.ceil(R) + 4;
    const c = size / 2;
    let alone = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        if (poolGroundDistance(x, y, c) > R) continue;
        const v = paintedPoolTexel(x, y, c, R);
        const n = [paintedPoolTexel(x - 1, y, c, R), paintedPoolTexel(x + 1, y, c, R), paintedPoolTexel(x, y - 1, c, R), paintedPoolTexel(x, y + 1, c, R)];
        // a texel brighter than every neighbour or darker than every neighbour is a dot; the centre's flat core is none
        if (n.every((q) => q < v - 1e-9) || n.every((q) => q > v + 1e-9)) alone++;
      }
    }
    expect(alone).toBe(0);
    expect(lightOf(1)).toBeGreaterThan(lightOf(0));
  });
});

describe('the night pool lies at the camera\'s slant (track #1204; the camera rule, DECISIONS 2026-12-07)', () => {
  test('the stamp is SQUASH as tall as it is wide, 0.50 within 0.02, and reaches the full radius across (P6, a world distance)', () => {
    const R = poolRadiusArt();
    const size = 2 * Math.ceil(R) + 4;
    const c = size / 2;
    // the shape of the area lit to each ring's level (its spread down over its spread across), averaged over the rings: the ground's ellipse; and the farthest lit texel across
    const ratios: number[] = [];
    let across = 0;
    for (let i = 0; i < PAINTED_POOL.edges.length; i++) {
      let sxx = 0;
      let syy = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          // the area lit at least to ring i's level
          const f = paintedPoolTexel(x, y, c, R);
          if (f <= 0 || f < PAINTED_POOL.levels[i]!) continue;
          const dx = x + 0.5 - c;
          const dy = y + 0.5 - c;
          sxx += dx * dx;
          syy += dy * dy;
          if (Math.abs(dy) < 1) across = Math.max(across, Math.abs(dx));
        }
      }
      ratios.push(Math.sqrt(syy / sxx));
    }
    expect(Math.abs(ratios.reduce((p, q) => p + q, 0) / ratios.length - 0.5)).toBeLessThanOrEqual(0.02);
    // the light runs out a little past the last edge (0.94 of the radius); the ground past the radius is never lit
    expect(across).toBeGreaterThan(0.94 * R - 8);
    expect(across).toBeLessThanOrEqual(R);
    expect(SQUASH).toBe(0.5);
  });
});

describe('the pool of a light she holds lies on the ground under it (track #1204, the manager at 1:1)', () => {
  test('its centre is her sole, not her hand: held at hand height, the pool still lies at the feet', () => {
    // her sole at world y 300.3 on a grid of 4 steps a world px; the lantern hangs at her hand, 10 world px up, which is the light's height and not the pool's place
    const at = heldPoolAt(123.4, 300.3, 4);
    expect(at).toEqual({ x: 123.5, y: 300.25 });
    expect(Math.abs(at.y - 300.3)).toBeLessThanOrEqual(1 / 8);
  });
});

describe('the held light\'s pool does not bob while she walks (track #1204, the manager)', () => {
  test('over a whole walk cycle the pool centre moves by at most 1 art px from frame to frame against her ground point', () => {
    // the lowest drawn rows of an old walk sheet's frames (human_down: 91 to 107), 22.336 world px a 128 px frame, 4 art px a world px
    const bottoms = [107, 99, 91, 99, 107, 100, 92, 100];
    const scale = 22.336 / 128;
    const ground = 300;
    const soles = bottoms.map((b) => b + 0.7);
    // the sole is the sheet's, not the frame's: read with the cycle starting at any frame (the one on screen), it is the same, the middle of the frames' soles
    const stand = standSole(soles);
    expect(stand).toBeCloseTo(100.2, 9);
    for (let k = 0; k < soles.length; k++) expect(standSole([...soles.slice(k), ...soles.slice(0, k)])).toBe(stand);
    expect(standSole([...soles].reverse())).toBe(stand);
    // read per frame instead, it would bob by more than the bar
    const perFrame = bottoms.map((b) => heldPoolAt(100, ground + (b + 0.7 - 94.7) * scale, 4).y * 4);
    expect(Math.max(...perFrame) - Math.min(...perFrame)).toBeGreaterThan(1);
  });
});

describe('a body in the dark is brighter than its ground by one named number (BODY_NIGHT, the manager\'s ruling of 20.12)', () => {
  test('it is on (the owner\'s pick of 21.12, C\'), 1.3, and 1 when off; the size is the owner\'s', () => {
    expect(BODY_NIGHT.on).toBe(true);
    expect(bodyNightLift()).toBe(1.3);
    expect(bodyNightLift({ ...BODY_NIGHT, on: false })).toBe(1);
    expect(BODY_NIGHT.lift).toBe(1.3);
    expect(bodyNightLift({ ...BODY_NIGHT, on: true })).toBe(1.3);
  });
  test('the twin\'s lift: none off or by day, the whole lift at night, kept under the noon light, in steps of 0.01', () => {
    const noon = [0.9043, 0.8754, 0.838];
    const dark = [0.27, 0.27, 0.34];
    const on = { ...BODY_NIGHT, on: true };
    const off = { ...BODY_NIGHT, on: false };
    expect(twinLift(1, dark, noon, off)).toBe(1);
    expect(twinLift(1, dark, noon)).toBe(1.3);
    expect(twinLift(1, dark, noon, on)).toBe(1.3);
    expect(twinLift(0, dark, noon, on)).toBe(1);
    expect(twinLift(0.5, dark, noon, on)).toBe(1.15);
    expect(twinLift(2, dark, noon, on)).toBe(1.3);
    // a ground light near noon's leaves no room: never past the noon light on any channel
    expect(twinLift(1, [0.85, 0.8, 0.8], noon, on)).toBe(1.04);
    expect(twinLift(1, noon, noon, on)).toBe(1);
    for (const night of [0, 0.25, 0.5, 0.75, 1]) for (const k of [0.3, 0.5, 0.7, 0.9]) {
      const base = noon.map((v) => v * k);
      const lift = twinLift(night, base, noon, on);
      for (let c = 0; c < 3; c++) expect(base[c]! * lift).toBeLessThanOrEqual(noon[c]! + 1e-9);
    }
  });
  test('a body\'s mean is CASTER_LIGHT.mean of the pool\'s plain level, over its twin\'s lift (the lamp adds once)', () => {
    expect(bodyMean()).toBe(CASTER_LIGHT.mean);
    expect(bodyMean(1.3)).toBeCloseTo(CASTER_LIGHT.mean / 1.3, 9);
    expect(CASTER_LIGHT.mean).toBe(0.5);
    expect(CASTER_LIGHT.high).toBe(1.5);
  });
});

describe('a lamp on still water (waterGain)', () => {
  const night = [0.1732, 0.1955, 0.3963];
  const lit = (gain: readonly number[], base: readonly number[]): number[] => gain.map((g, c) => base[c]! * ((1 + g) ** PAINTED_POOL.passes - 1));
  test('the light of every lamp keeps within the bounds of its own green, and its green is not touched', () => {
    for (const kind of PAINTED_LIGHT_KINDS) for (const base of [night, [0.45, 0.4, 0.42], [0.8, 0.78, 0.75]]) for (const strength of [0.3, 1]) {
      const gain = poolGain(base, strength, lampOf(kind));
      const water = waterGain(gain, base);
      const was = lit(gain, base);
      const now = lit(water, base);
      expect(water[1]).toBe(gain[1]);
      expect(now[0]!).toBeLessThanOrEqual(WATER_LAMP.red * was[1]! + 1e-9);
      expect(now[2]!).toBeGreaterThanOrEqual(WATER_LAMP.blue * was[1]! - 1e-9);
      // only ever less red and more blue
      expect(now[0]!).toBeLessThanOrEqual(was[0]! + 1e-9);
      expect(now[2]!).toBeGreaterThanOrEqual(was[2]! - 1e-9);
    }
  });
  test('a lamp held to noon: the blue given back stops at noon too, and never takes away what the light gives', () => {
    for (const base of [[0.6, 0.58, 0.65], [0.45, 0.4, 0.42], night, [0.9, 0.87, 0.9]]) for (const strength of [0.3, 0.75, 1]) {
      const noon = [0.907, 0.877, 0.838];
      const gain = poolGain(base, strength, lampOf('lamp'), noon);
      const water = waterGain(gain, base, noon);
      expect(base[2]! + lit(water, base)[2]!).toBeLessThanOrEqual(Math.max(base[2]!, noon[2]!) + 1e-9);
      expect(water[2]).toBeGreaterThanOrEqual(gain[2]! - 1e-12);
    }
    // the case that passed noon before the bound: 0.92 of 0.838
    const evening = [0.6, 0.58, 0.65];
    const gain = poolGain(evening, 0.75, lampOf('lamp'), [0.907, 0.877, 0.838]);
    expect(evening[2]! + lit(waterGain(gain, evening), evening)[2]!).toBeGreaterThan(0.838);
  });
  test('a light within the bounds is left as it is, and no light stays none', () => {
    const gain = poolGain(night, 1, [0.5, 0.5, 0.5]);
    expect(waterGain(gain, night)).toEqual(gain);
    expect(waterGain([0, 0, 0], night)).toEqual([0, 0, 0]);
  });
});
