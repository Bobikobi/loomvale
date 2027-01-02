import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { OccIndex, type OccRect } from '../src/painted-occlude';
import { hoopDepth, TORCH_HOOP_CELL, TORCH_HOOP_PLACES } from '../src/scenes/torch-hoops';

// On 2.1.2027 the stair's post, a strip with a lower foot than the hoop's, hid the hoop's right torch and its flame.
test('no strip of the wall behind a hoop is drawn over it', () => {
  const { rects } = JSON.parse(readFileSync(new URL('../painted/valley-v1.occluders.json', import.meta.url), 'utf8')) as { rects: OccRect[] };
  const [w, h] = TORCH_HOOP_CELL;
  const index = new OccIndex({ format: 1, scene: 'valley-v1', rects }, [{ x: 0, y: 0, w: 8192, h: 8192 }]);
  for (const [x, y, foot] of Object.values(TORCH_HOOP_PLACES)) {
    const behind = rects.filter(([rx, ry, rw, rh]) => rx! < x + w && rx! + rw! > x && ry! < y + h && ry! + rh! > y);
    expect(behind.length).toBeGreaterThan(0);
    expect(foot).toBe(Math.max(...behind.map((r) => r[4]!)));
    // nor does one of them cut its flame by night
    for (const oy of [0, 37.25, 1000]) {
      const covers = new Set<number>();
      index.query(x, y, x + w, y + h, hoopDepth(oy, foot) - oy, 4, covers);
      expect([...covers]).toEqual([]);
    }
  }
});
