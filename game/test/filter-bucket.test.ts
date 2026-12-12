import { describe, expect, test } from 'vitest';

import { bucketCamera } from '../src/filter-bucket.js';

/**
 * Phaser draws a filtered sprite in two steps, and both are modelled here, in world units:
 * its filter camera (origin o, centre c, zoom z, a frame F pixels wide) puts the world point X on the filter's pixel (X - (c - F / 2) - o F) z + o F,
 * then the filter's picture is laid back so that its pixel o F sits on the sprite's position (Filters.renderWebGLFilters: translate(-width * originX)).
 */
const filtered = (X: number, pos: number, cam: { origin: number; centre: number }, F: number, z: number): number => (X - (cam.centre - F / 2) - cam.origin * F) * z + cam.origin * F;
const laidBack = (f: number, pos: number, cam: { origin: number }, F: number, z: number): number => pos + (f - cam.origin * F) / z;

describe('a filter frame bigger than the sprite (the bucket) changes nothing on screen', () => {
  // [origin, own frame, filter, zoom]: crowns at 1 / 4 (zoom 4) with the origin at the foot, a centred axis, the carry sheet (192 in 256) on the figure's foot origin and mirrored, a frame that fills its bucket
  const cases: [number, number, number, number][] = [
    [1, 72, 128, 4],
    [0.5, 85, 129, 4],
    [1, 180, 256, 4],
    [0.865, 192, 256, 5.05],
    [0.37, 180, 256, -4],
    [0.5, 200, 256, 4],
    [0.711, 128, 128, 5.05],
  ];
  for (const [o, w, F, z] of cases) {
    const pos = 1234.5;
    const cam = bucketCamera(pos, o, w, F);
    /** the sprite's own left (or top) edge in the world */
    const edge = pos - (o * w) / z;

    test(`origin ${o}, frame ${w} in ${F} at zoom ${z}: the sprite is laid back where it stands`, () => {
      expect(laidBack(filtered(edge, pos, cam, F, z), pos, cam, F, z)).toBeCloseTo(edge, 6);
    });

    test(`origin ${o}, frame ${w} in ${F} at zoom ${z}: its frame lies in the middle of the filter, where the masks are placed`, () => {
      expect(filtered(edge, pos, cam, F, z)).toBeCloseTo((F - w) / 2, 6);
    });
  }
});

describe('a crown and the figure carrying a stone are drawn 0 px from their own place', () => {
  // the two that showed it: a tree crown (foot origin, drawn at 1 / 4) and the elf's carry sheet (192 px in a filter of 256, her foot's origin, drawn at 1 / 5.05)
  const things = [
    { what: 'a tree crown', size: [180, 200], origin: [0.5, 1], filter: [256, 256], zoom: 4 },
    { what: 'the figure carrying a stone', size: [192, 192], origin: [0.5, 0.865], filter: [256, 256], zoom: 5.05 },
  ] as const;
  for (const t of things) {
    test(t.what, () => {
      const offset = [0, 1].map((i) => {
        const pos = 640;
        const cam = bucketCamera(pos, t.origin[i]!, t.size[i]!, t.filter[i]!);
        const edge = pos - (t.origin[i]! * t.size[i]!) / t.zoom;
        // in the sprite's own pixels
        return (laidBack(filtered(edge, pos, cam, t.filter[i]!, t.zoom), pos, cam, t.filter[i]!, t.zoom) - edge) * t.zoom;
      });
      expect(offset[0]).toBeCloseTo(0, 6);
      expect(offset[1]).toBeCloseTo(0, 6);
    });
  }
});
