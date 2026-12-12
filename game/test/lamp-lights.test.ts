import { describe, expect, test } from 'vitest';
import { GATES, PAINTED_POOL, PAINTED_LIGHTS, POOL_RADIUS, lampLights, lightNow, paintedLamps, windowLights } from '../src/light.js';
import emittersFile from '../painted/valley-v1.emitters.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { lampHeads, parseEmitters } from '../src/painted-emitters.js';
import { parsePieces } from '../src/painted-pieces.js';

/** The valley sits one tile in from the map's corner (painted.ts x0 = y0 = 1), so its scene px start at world 16. */
const ORIGIN = 16;
/** The valley's 9 lamp posts as its scene.json places them (scene number, the piece's corner); the heads are the ones derived from the emitters file (painted-emitters.test.ts holds them to the typed triples). */
const PLACED = [
  { i: 8, x0: 1293, y0: 6 }, { i: 11, x0: 997, y0: 10 }, { i: 12, x0: 1092, y0: 12 }, { i: 60, x0: 1494, y0: 83 }, { i: 73, x0: 762, y0: 117 },
  { i: 93, x0: 1332, y0: 167 }, { i: 94, x0: 1523, y0: 168 }, { i: 100, x0: 996, y0: 212 }, { i: 101, x0: 1098, y0: 213 },
];
const heads = lampHeads(parseEmitters(emittersFile, 'valley-v1'), parsePieces(piecesFile, 'valley-v1'), PLACED);
const lamps = paintedLamps(heads, ORIGIN, ORIGIN);
const everywhere = { x: -1e4, y: -1e4, width: 2e4, height: 2e4 };

describe('the painted lamps light the night pool (#1204)', () => {
  test('every lamp head of the valley emitters is a pool light at 22:30, its pool at the post foot under the glass, its light at the glass', () => {
    expect(heads).toHaveLength(9);
    const lights = lampLights(lamps, 22 * 60 + 30, everywhere);
    expect(lights).toHaveLength(heads.length);
    for (const [x, y, foot] of heads) {
      const at = lights.find((l) => l.x === ORIGIN + x / 4 && l.y === ORIGIN + foot / 4);
      expect(at, `lamp ${x},${y}`).toMatchObject({ kind: 'lamp', share: 1, high: (foot - y) / 4 });
    }
    // the light layer's glow reads the same list: the head stands over the foot by the post's height
    for (const [k, [x, y, foot]] of heads.entries()) expect(lamps[k]).toEqual({ x: ORIGIN + x / 4, y: ORIGIN + foot / 4, head: (foot - y) / 4 });
  });

  test('the lamps keep their hours: none by day, half at 17:00, whole by 19:00', () => {
    expect(lampLights(lamps, 13 * 60, everywhere)).toEqual([]);
    expect(lampLights(lamps, GATES.lamp.on, everywhere).every((l) => l.share === GATES.lamp.from)).toBe(true);
    expect(lampLights(lamps, GATES.lamp.full, everywhere).every((l) => l.share === 1)).toBe(true);
  });

  test('a lamp whose pool cannot reach the view is left out, one at its edge stays', () => {
    const reach = (PAINTED_POOL.radius * PAINTED_LIGHTS.lamp.reach) / 4;
    const one = [{ x: 100, y: 100, head: 10 }];
    const view = (x: number) => ({ x, y: 50, width: 160, height: 90 });
    expect(lampLights(one, 1350, view(100 + reach - 1))).toHaveLength(1);
    expect(lampLights(one, 1350, view(100 + reach + 1))).toHaveLength(0);
  });
});

describe('a lit window is one more kind of the night pool (track #1204)', () => {
  const windows = [{ x: 300, y: 220, head: 10 }];
  test('at 22:30 it is a pool light at its ground point in front of the wall, its light at the glass; none by day; half at 17:00', () => {
    expect(windowLights(windows, 22 * 60 + 30, everywhere)).toEqual([{ x: 300, y: 220, kind: 'window', seed: 71, share: 1, high: 10 }]);
    expect(windowLights(windows, 13 * 60, everywhere)).toEqual([]);
    expect(windowLights(windows, GATES.window.on, everywhere)[0]!.share).toBe(GATES.window.from);
  });
  test('its pool reaches a tile across, as the light layer\'s window pool did, steady', () => {
    expect(lightNow(PAINTED_LIGHTS.window, 2).radius / 4).toBe(POOL_RADIUS.window[0] * 16);
    expect(PAINTED_LIGHTS.window.flicker.every).toBe(0);
  });
});
