/**
 * The ground's shade under the thread grass (painted-grass-edge.ts `unitShade`), baked into a copy of a unit's painted ground in the shade worker: the main thread gets back the picture to lay
 * over the one it has, so the ground's shader does no work more. The picture the main thread reads (the blades' colours) stays the painted one.
 */
import { flowerTest, plantsOf, shadeReads, unitShade, type Flowers, type PaintedPlant } from './painted-grass-edge';

export interface GrassGroundAsk {
  t: 'grass-ground';
  unit: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the unit's own ground picture */
  ground: string;
  /** every unit of the land, with its ground and its meadow mask */
  units: readonly { x: number; y: number; w: number; h: number; ground: string; mask: string }[];
  plants: readonly PaintedPlant[];
  flowers: Flowers;
}

export interface GrassGroundBaked {
  t: 'grass-ground';
  unit: string;
  /** the unit's ground with its shade, stored bottom row first as the upload takes it; none when the bake failed */
  bitmap?: ImageBitmap;
  ms: number;
}

const picture = async (url: string): Promise<ImageBitmap> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return createImageBitmap(await res.blob());
};

const surface = (w: number, h: number): OffscreenCanvasRenderingContext2D => {
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('no 2d context');
  return c;
};

export async function bakeGrassGround(ask: GrassGroundAsk): Promise<GrassGroundBaked> {
  const from = performance.now();
  const read = shadeReads(ask.x, ask.y, ask.w, ask.h);
  const ground = surface(read.w, read.h);
  const mask = surface(read.w, read.h);
  const over = ask.units.filter((u) => u.x < read.x + read.w && u.x + u.w > read.x && u.y < read.y + read.h && u.y + u.h > read.y);
  let own: ImageBitmap | undefined;
  await Promise.all(
    over.map(async (u) => {
      const [g, m] = await Promise.all([picture(u.ground), picture(u.mask)]);
      // the unit's own width: a picture may be wider than its unit
      ground.drawImage(g, 0, 0, u.w, u.h, u.x - read.x, u.y - read.y, u.w, u.h);
      mask.drawImage(m, u.x - read.x, u.y - read.y);
      m.close();
      if (u.ground === ask.ground) own = g;
      else g.close();
    }),
  );
  if (!own) throw new Error(`the unit ${ask.unit} is not among the land's`);
  const set = mask.getImageData(0, 0, read.w, read.h).data;
  const meadow = (x: number, y: number): boolean => {
    const i = x - read.x;
    const j = y - read.y;
    return i >= 0 && j >= 0 && i < read.w && j < read.h && set[(j * read.w + i) * 4]! > 127 && set[(j * read.w + i) * 4 + 3]! > 127;
  };
  const patch = { x: read.x, y: read.y, w: read.w, h: read.h, data: ground.getImageData(0, 0, read.w, read.h).data };
  const shade = unitShade(ask.x, ask.y, ask.w, ask.h, patch, meadow, plantsOf(ask.plants), flowerTest(ask.flowers));
  const copy = surface(own.width, own.height);
  copy.drawImage(own, 0, 0);
  own.close();
  const image = copy.getImageData(0, 0, copy.canvas.width, copy.canvas.height);
  const d = image.data;
  for (let j = 0; j < ask.h; j++) {
    for (let i = 0; i < ask.w; i++) {
      const s = shade[j * ask.w + i]!;
      if (!s) continue;
      const q = (j * image.width + i) * 4;
      const k = (255 - s) / 255;
      d[q] = d[q]! * k;
      d[q + 1] = d[q + 1]! * k;
      d[q + 2] = d[q + 2]! * k;
    }
  }
  const bitmap = await createImageBitmap(image, { imageOrientation: 'flipY' });
  return { t: 'grass-ground', unit: ask.unit, bitmap, ms: performance.now() - from };
}
