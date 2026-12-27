/**
 * A streamed ground picture is laid by bands, one a frame, into a storage that starts empty, and stands under its name from the first. The wet ground reads its height off it once and keeps it,
 * so a picture read before its last band stayed wrong for as long as the unit was held.
 */
import { describe, expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { layerKey } from '../src/painted-stream';
import type { WetNow, WetUnit } from '../src/painted-wet';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const UNITS = [0, 1].map((ux) => ({ ux, uy: 0, x: ux * 1280, y: 0, w: 1280, h: 896, layers: [] }));
const [WEST, EAST] = UNITS.map((u) => layerKey(u, 'ground')) as [string, string];

/** The mount's own wet step over two units in view: what it hands the wet ground, with `laying` still under way. */
function handed(there: string[], laying: string[]): string[] {
  let now: WetNow | undefined;
  const player = { visible: false, frame: { x: 0, y: 0, cutWidth: 1, cutHeight: 1, realWidth: 1, realHeight: 1 }, scaleX: 1, scaleY: 1, originX: 0.5, originY: 1 };
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world: {
      b: { params: { day_length_ms: 1_200_000 } },
      player,
      rainTick: () => 0,
      cameras: { main: { worldView: { x: 0, y: 0, width: 640, height: 224 }, scrollX: 0, scrollY: 0 } },
      textures: { exists: (key: string) => there.includes(key) },
    },
    ground: {},
    lit: { sun: [1, 1, 1], amb: [1, 1, 1], fill: 0, shift: 0, elev: 1 },
    origin: [0, 0],
    scene: { id: 'a-land', width: 2560, height: 896 },
    tiles: { units: UNITS },
    stream: {},
    bandJobs: new Map(laying.map((key) => [key, {}])),
    houseSeed: () => 7,
    drawnSole: () => [0, 0],
    wet: { step: (_land: unknown, given: WetNow) => (now = given) },
  });
  (mount as unknown as { stepWet(time: number): void }).stepWet(0);
  return now!.units().map((u: WetUnit) => u.key);
}

describe('the ground pictures the wet ground may read', () => {
  test('a whole one in view is handed over, one not there is not', () => {
    expect(handed([WEST, EAST], [])).toEqual([WEST, EAST]);
    expect(handed([WEST], [])).toEqual([WEST]);
  });

  test('one still being laid by bands waits for its last band', () => {
    expect(handed([WEST, EAST], [EAST])).toEqual([WEST]);
  });
});
