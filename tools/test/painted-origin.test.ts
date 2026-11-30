import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { paintedOrigin } from '../src/painted-origin.js';
import { makeManifest, openPaintedScene } from '../src/painted-store.js';

function grey(w: number, h: number, pixel: (x: number, y: number) => [number, number]): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [colour, alpha] = pixel(x, y);
      png.data.fill(colour, i, i + 3);
      png.data[i + 3] = alpha;
    }
  }
  return PNG.sync.write(png);
}

test('locates a painted patch and an engine-only patch in a graded still', async () => {
  const root = mkdtempSync(join(tmpdir(), 'painted-origin-'));
  try {
    const source = join(root, 'source');
    const manifests = join(root, 'manifests');
    const store = join(root, 'store');
    const out = join(root, 'comparison');
    mkdirSync(join(source, 'tiles'), { recursive: true });
    mkdirSync(manifests);
    const layer = (name: string) => ({ name, file: `tiles/${name}.png`, w: 16, h: 16 });
    const units = [0, 1].map((ux) => ({
      ux, uy: 0, x: ux * 16, y: 0, w: 16, h: 16,
      layers: ux === 0 ? [layer('ground')] : [layer('ground'), layer('walls')],
    }));
    writeFileSync(join(source, 'scene.json'), JSON.stringify({
      id: 'fixture', width: 32, height: 16, cell: 4, tiles: { format: 1, units },
    }));
    const hasPatch = (x: number, y: number, left: number, top: number): boolean =>
      x >= left && x < left + 2 && y >= top && y < top + 2;
    writeFileSync(join(source, 'tiles', 'ground.png'), grey(16, 16, () => [200, 255]));
    writeFileSync(join(source, 'tiles', 'walls.png'), grey(16, 16, (x, y) =>
      hasPatch(x, y, 1, 4) ? [40, 128] : [0, 0]));
    writeFileSync(join(manifests, 'fixture.json'), JSON.stringify({ ...makeManifest(source, store), store }));

    const shot = join(root, 'engine.png');
    const view = join(root, 'view.json');
    writeFileSync(view, JSON.stringify({ box: [14, 2, 30, 11] }));
    writeFileSync(shot, grey(1920, 1080, (x, y) => {
      const ax = 14 + Math.floor(x / 120);
      const ay = 2 + Math.floor(y / 120);
      return [hasPatch(ax, ay, 17, 4) || hasPatch(ax, ay, 25, 8) ? 140 : 220, 255];
    }));
    const open = (scene: string) => openPaintedScene(scene, {
      manifests, cache: join(root, 'cache'), out: join(root, 'public'),
    });
    const args = ['--shot', shot, '--view', view, '--scene', 'fixture', '--out', out];
    expect(await paintedOrigin([...args, '--box', '360,240,240,240'], open)).toBe('ORIGIN PLATE 1,0 4,1 1,4,2,2 0.00%');
    expect(await paintedOrigin([...args, '--box', '1320,720,240,240'], open)).toBe('ORIGIN ENGINE 1,0 6,2 9,8,2,2 31.37%');

    const png = PNG.sync.read(readFileSync(join(out, 'origin-1,0-9_8.png')));
    expect([png.width, png.height]).toEqual([24, 8]);
    expect([png.data[0], png.data[8 * 4], png.data[16 * 4]]).toEqual([200, 140, 80]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
