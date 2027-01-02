import { describe, expect, test } from 'vitest';
import { GATES, PAINTED_POOL, PAINTED_LIGHTS, POOL_RADIUS, lampLights, lightDepth, lightNow, noonBound, paintedLamps, windowLights } from '../src/light.js';
import emittersFile from '../painted/valley-v1.emitters.json';
import manifest from '../painted/valley-v1.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { lampHeads, parseEmitters } from '../src/painted-emitters.js';
import { parsePieces } from '../src/painted-pieces.js';
import { LAMP_PICTURES, LAMP_SCENE_SHA, PLACED } from './valley-lamps.js';

/** The valley sits one tile in from the map's corner (painted.ts x0 = y0 = 1), so its scene px start at world 16. */
const ORIGIN = 16;
const emitters = parseEmitters(emittersFile, 'valley-v1');
const pieces = parsePieces(piecesFile, 'valley-v1');
const heads = lampHeads(emitters, pieces, PLACED);
const lamps = paintedLamps(heads, ORIGIN, ORIGIN);
const everywhere = { x: -1e4, y: -1e4, width: 2e4, height: 2e4 };

describe('the valley lamp pictures at 20:33', () => {
  test('the inventory covers the scene cut in the manifest', () => {
    expect(manifest.files.find(({ path }) => path === 'scene.json')?.sha256, 'Review the lamp pictures after a scene recut').toBe(LAMP_SCENE_SHA);
  });

  const inventory = LAMP_PICTURES.map((piece) => {
    const lamp = paintedLamps(lampHeads(emitters, pieces, [piece]), ORIGIN, ORIGIN);
    const [light] = lampLights(lamp, 20 * 60 + 33, everywhere);
    const status = light ? 'lit (lamp emitter)' : `not lit (${piece.darkReason ?? 'missing an active lamp emitter and a written reason'})`;
    return { ...piece, light, status };
  });

  test.each(inventory)('piece $i ($id) is $status', ({ i, id, light, darkReason }) => {
    expect(pieces?.pieces[String(i)]).toBe(id);
    if (light) {
      expect(light.share).toBe(1);
      expect(darkReason).toBeUndefined();
    } else {
      expect(darkReason?.trim(), 'A dark lamp needs a written reason').toBeTruthy();
    }
  });
});

describe('the painted lamps light the night pool (#1204)', () => {
  test('every lamp head of the valley emitters is a pool light at 22:30, its pool at the post foot under the glass, its light at the glass', () => {
    expect(heads).toHaveLength(PLACED.length);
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

  test('the torch hoop uses lamp hours and bounds with a steady orange pool', () => {
    const hoop = [{ x: 100, y: 100, head: 8, kind: 'hoop' as const }];
    expect(lampLights(hoop, 12 * 60, everywhere)).toEqual([]);
    const [light] = lampLights(hoop, 23 * 60, everywhere);
    expect(light).toMatchObject({ kind: 'hoop', share: 1, high: 8 });
    expect(lightDepth(light!, 0.5)).toBe(1);
    expect(noonBound(light!.kind)).toBe(true);
    expect(PAINTED_LIGHTS.hoop).toMatchObject({
      lamp: PAINTED_LIGHTS.torch.lamp, reach: 0.9, strength: 0.9, flicker: { strength: 0, radius: 0, every: 0 },
    });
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
