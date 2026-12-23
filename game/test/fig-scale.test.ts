/** The figure's drawn height, which the see-through window, the front windows and the cover points are sized by (painted.ts figScale): the race's own sheet at its own scale, whatever she plays when it is first read. */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { PaintedMount } from '../src/painted';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const OWN = 'kit:chars/human_down';
const CLIP = 'kit:chars/human_idle_front';
const DENSITY = 5.36;
/** one 128 px frame, opaque from row 20 to row 89: 70 rows */
const px = new Uint8ClampedArray(128 * 128 * 4);
for (let y = 20; y < 90; y++) for (let x = 50; x < 78; x++) px[(y * 128 + x) * 4 + 3] = 255;
const frame = { cutX: 0, cutY: 0, cutWidth: 128, cutHeight: 128 };
const texture = (key: string) => ({ key, getFrameNames: () => ['0'], get: () => frame, getSourceImage: () => ({ width: 128, height: 128 }) });

/** The scale and the sampled points read while she plays `playing`, shown at `fit` of its density. */
function read(playing: string, fit: number): { k: number; pts: number[][] } {
  (app as { bundle?: unknown }).bundle = { sprites: { [OWN]: { density: DENSITY }, [CLIP]: { density: DENSITY, clip: { fit_permille: Math.round(fit * 1000) } } } };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: () => {}, getImageData: () => ({ data: px }) }) }) });
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    figK: 0, figPts: [], bundle: { races: { r: { sprite: OWN } } }, session: { state: { player: { race: 'r' } } },
    world: { textures: { exists: (k: string) => k === OWN, get: texture } },
  }) as unknown as { figScale(p: object): number; figPts: number[][] };
  const k = mount.figScale({ texture: texture(playing), displayHeight: (128 * fit) / DENSITY });
  return { k, pts: mount.figPts };
}

afterEach(() => { vi.unstubAllGlobals(); delete (app as { bundle?: unknown }).bundle; });

describe("the figure's drawn height", () => {
  test('is the rows of the base sheet at its own scale: 70 rows of a sheet at density 5.36 are 52 art px', () => {
    expect(read(OWN, 1).k).toBeCloseTo((70 / DENSITY) * 4 / 52, 5);
  });
  // the shares the three races' clips from the front, standing and walking alike, are shown at (kit.json clip.fit_permille)
  test.each([['human', 0.698], ['elf', 0.79], ['skeleton', 0.562]])('is the same when it is first read on a standing or walking clip, which is shown smaller: %s', (_race, fit) => {
    const still = read(OWN, 1);
    const onClip = read(CLIP, fit);
    expect(onClip.k).toBe(still.k);
    expect(still.pts.length).toBeGreaterThan(0);
    expect(onClip.pts).toEqual(still.pts);
  });
});
