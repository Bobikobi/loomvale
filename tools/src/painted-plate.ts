import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { decodeLayer, type StreamLayerMeta, type StreamUnitMeta } from '../../game/src/painted-stream';
import type { PaintedReader } from './painted-store';

/** The gate's flat plate, in draw order. Standing pieces have their own sprites cut from a sheet. */
export const PAINTED_PLATE_LAYERS = ['ground', 'walls'] as const;

export type Rect = { x: number; y: number; w: number; h: number };

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
}

/** A rectangle of a picture as a picture of its own. */
function cut(from: PNG, x: number, y: number, w: number, h: number): PNG {
  const to = new PNG({ width: w, height: h });
  PNG.bitblt(from, to, x, y, w, h, 0, 0);
  return to;
}

/** A unit's layer picture, decoded with its alpha and cut to its index size by the game's own rule (`decodeLayer`): a file may be padded past it. `exact`: a sheet of pieces is never padded, so one of another size is not the index's and is refused. */
export async function readLayer(read: PaintedReader, layer: Pick<StreamLayerMeta, 'file' | 'w' | 'h'>, exact = false): Promise<PNG> {
  const file = await readFileOf(read, layer);
  if (file.width < layer.w || file.height < layer.h) throw new Error(`${layer.file}: ${file.width} x ${file.height}, smaller than its index (${layer.w} x ${layer.h})`);
  if (file.width === layer.w && file.height === layer.h) return file;
  if (exact) throw new Error(`${layer.file}: ${file.width} x ${file.height}, not its index's ${layer.w} x ${layer.h}`);
  const [, upright] = await decodeLayer(file, layer, async (b, x, y, w, h) => cut(b, x, y, w, h));
  return upright;
}

async function readFileOf(read: PaintedReader, layer: Pick<StreamLayerMeta, 'file'>): Promise<PNG> {
  const bytes = await read(layer.file);
  if (layer.file.endsWith('.png')) return PNG.sync.read(Buffer.from(bytes));
  // Decode the shipped WebP at its native size, with its alpha channel.
  const dir = mkdtempSync(join(tmpdir(), 'painted-plate-'));
  try {
    const input = join(dir, 'layer.webp');
    const output = join(dir, 'layer.png');
    writeFileSync(input, bytes);
    const run = spawnSync('python3', ['-c', [
      'from PIL import Image',
      'from sys import argv',
      'with Image.open(argv[1]) as im:',
      '    im.convert("RGBA").save(argv[2], compress_level=1)',
    ].join('\n'), input, output], { stdio: 'inherit' });
    if (run.error) throw new Error(`${layer.file}: could not run Python (${run.error.message})`);
    if (run.status !== 0) throw new Error(`${layer.file}: could not decode WebP with Pillow`);
    return PNG.sync.read(readFileSync(output));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Composites the plate in scene art pixels, loading only units that overlap the crop. */
export async function plateCrop(read: PaintedReader, units: readonly StreamUnitMeta[], crop: Rect): Promise<PNG> {
  const plate = new PNG({ width: crop.w, height: crop.h });
  for (const unit of units) {
    const area = intersect(unit, crop);
    if (area.w <= 0 || area.h <= 0) continue;
    for (const name of PAINTED_PLATE_LAYERS) {
      const layer = unit.layers.find((l) => l.name === name);
      if (!layer) continue;
      const image = await readLayer(read, layer);
      if (image.width !== unit.w || image.height !== unit.h) throw new Error(`${layer.file}: the plate size differs from its unit rectangle`);
      for (let y = area.y; y < area.y + area.h; y++) {
        for (let x = area.x; x < area.x + area.w; x++) {
          const from = ((y - unit.y) * unit.w + x - unit.x) * 4;
          const to = ((y - crop.y) * crop.w + x - crop.x) * 4;
          const alpha = image.data[from + 3]! / 255;
          if (alpha === 0) continue;
          const under = (plate.data[to + 3]! / 255) * (1 - alpha);
          for (let c = 0; c < 3; c++) {
            plate.data[to + c] = Math.round((image.data[from + c]! * alpha + plate.data[to + c]! * under) / (alpha + under));
          }
          plate.data[to + 3] = Math.round((alpha + under) * 255);
        }
      }
    }
  }
  return plate;
}
