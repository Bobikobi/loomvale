/**
 *   pnpm painted:origin --shot engine.png --view view.json --box x,y,w,h [--scene valley-blk2x3] [--out dir]
 *
 * Rule: for each image, subtract the mean RGB of the four-art-pixel ring around the box.
 * Average the absolute differences between the resulting RGB channels over the box, capped
 * at 255 per channel and expressed as a percentage. At 8% or less, the plate carries the
 * local contrast (PLATE). Above 8%, the engine changes it (ENGINE). The ring cancels a
 * uniform colour offset from grading.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import type { PaintedScene } from '../../game/src/painted';
import { unitKey } from '../../game/src/painted-stream';
import { intersect, plateCrop, type Rect } from './painted-plate';
import { openPaintedScene, type PaintedReader } from './painted-store';
import type { PaintedView } from './painted-view';

const USAGE = 'usage: pnpm painted:origin --shot engine.png --view view.json --box x,y,w,h [--scene valley-blk2x3] [--out dir]';
const RING = 4;
const MAX_PLATE_DIFF = 8;
const ZOOM = 4;

function artBounds([x0, y0, x1, y1]: PaintedView['box']): Rect {
  const x = Math.floor(x0);
  const y = Math.floor(y0);
  return { x, y, w: Math.ceil(x1) - x, h: Math.ceil(y1) - y };
}

function engineCrop(shot: PNG, [x0, y0, x1, y1]: PaintedView['box'], crop: Rect): PNG {
  const engine = new PNG({ width: crop.w, height: crop.h });
  const nearest = (p: number, start: number, end: number, size: number): number =>
    Math.min(size - 1, Math.max(0, Math.floor((p + 0.5 - start) * size / (end - start))));
  for (let y = 0; y < crop.h; y++) {
    const sy = nearest(crop.y + y, y0, y1, shot.height);
    for (let x = 0; x < crop.w; x++) {
      const sx = nearest(crop.x + x, x0, x1, shot.width);
      const from = (sy * shot.width + sx) * 4;
      shot.data.copy(engine.data, (y * crop.w + x) * 4, from, from + 4);
    }
  }
  return engine;
}

function surround(plate: PNG, engine: PNG, box: Rect): [number[], number[]] {
  const p = [0, 0, 0];
  const e = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < plate.height; y++) {
    for (let x = 0; x < plate.width; x++) {
      if (x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h) continue;
      const i = (y * plate.width + x) * 4;
      if (!plate.data[i + 3] || !engine.data[i + 3]) continue;
      for (let c = 0; c < 3; c++) {
        p[c]! += plate.data[i + c]!;
        e[c]! += engine.data[i + c]!;
      }
      count++;
    }
  }
  if (!count) throw new Error('the defect box needs visible plate pixels around it');
  return [p.map((sum) => sum / count), e.map((sum) => sum / count)];
}

function compare(plate: PNG, engine: PNG, box: Rect): { png: PNG; diff: number } {
  const [p, e] = surround(plate, engine, box);
  const delta = new PNG({ width: box.w, height: box.h });
  let total = 0;
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const i = ((box.y + y) * plate.width + box.x + x) * 4;
      const j = (y * box.w + x) * 4;
      if (!plate.data[i + 3] || !engine.data[i + 3]) throw new Error('the defect box includes pixels with no plate or still colour');
      for (let c = 0; c < 3; c++) {
        const distance = Math.min(255, Math.abs((plate.data[i + c]! - p[c]!) - (engine.data[i + c]! - e[c]!)));
        total += distance;
        delta.data[j + c] = Math.round(distance);
      }
      delta.data[j + 3] = 255;
    }
  }

  const png = new PNG({ width: box.w * ZOOM * 3, height: box.h * ZOOM });
  const images = [plate, engine, delta];
  for (const [panel, image] of images.entries()) {
    const left = panel === 2 ? 0 : box.x;
    const top = panel === 2 ? 0 : box.y;
    for (let y = 0; y < png.height; y++) {
      for (let x = 0; x < box.w * ZOOM; x++) {
        const from = ((top + Math.floor(y / ZOOM)) * image.width + left + Math.floor(x / ZOOM)) * 4;
        const to = (y * png.width + panel * box.w * ZOOM + x) * 4;
        image.data.copy(png.data, to, from, from + 4);
      }
    }
  }
  return { png, diff: 100 * total / (3 * 255 * box.w * box.h) };
}

export async function paintedOrigin(args: string[], open: (scene: string) => PaintedReader = openPaintedScene): Promise<string> {
  const { values } = parseArgs({ args, options: {
    shot: { type: 'string' }, view: { type: 'string' }, box: { type: 'string' },
    scene: { type: 'string', default: 'valley-blk2x3' },
    out: { type: 'string', default: join('.scratch', 'stills-painted-origin') },
  } });
  if (!values.shot || !values.view || !values.box) throw new Error(USAGE);
  if (!/^\d+,\d+,\d+,\d+$/.test(values.box)) throw new Error('--box needs four whole screen pixel values x,y,w,h');
  const [sx, sy, sw, sh] = values.box.split(',').map(Number) as [number, number, number, number];
  const shot = PNG.sync.read(readFileSync(values.shot));
  if (!sw || !sh || sx + sw > shot.width || sy + sh > shot.height) throw new Error('--box must have a positive size and fit inside the still');
  const view = JSON.parse(readFileSync(values.view, 'utf8')) as PaintedView | null;
  if (!Array.isArray(view?.box) || view.box.length !== 4 || !view.box.every(Number.isFinite)
    || view.box[2] <= view.box[0] || view.box[3] <= view.box[1]) {
    throw new Error('--view needs a positive scene art pixel box [x0,y0,x1,y1]');
  }
  const [x0, y0, x1, y1] = view.box;
  const artX = (x: number): number => x0 + (x / shot.width) * (x1 - x0);
  const artY = (y: number): number => y0 + (y / shot.height) * (y1 - y0);
  const art = artBounds([artX(sx), artY(sy), artX(sx + sw), artY(sy + sh)]);
  const read = open(values.scene);
  const scene = JSON.parse(Buffer.from(await read('scene.json')).toString('utf8')) as PaintedScene;
  if (scene.tiles?.format !== 1) throw new Error(`${values.scene}: needs a painted scene cut into units`);
  const { units } = scene.tiles;
  const land = { x: 0, y: 0, w: scene.width, h: scene.height };
  const covered = intersect(art, land);
  if (covered.w !== art.w || covered.h !== art.h) throw new Error('--box must map inside the painted scene');
  const unit = units.find((u) => art.x >= u.x && art.x < u.x + u.w && art.y >= u.y && art.y < u.y + u.h);
  if (!unit) throw new Error('--box does not start in a painted unit');

  const visible = intersect(land, artBounds(view.box));
  const crop = intersect(visible, { x: art.x - RING, y: art.y - RING, w: art.w + 2 * RING, h: art.h + 2 * RING });
  const plate = await plateCrop(read, units, crop);
  const engine = engineCrop(shot, view.box, crop);
  const { diff, png } = compare(plate, engine, { ...art, x: art.x - crop.x, y: art.y - crop.y });

  const key = unitKey(unit);
  const tile = `${Math.floor(art.x / scene.cell)},${Math.floor(art.y / scene.cell)}`;
  const localX = art.x - unit.x;
  const localY = art.y - unit.y;
  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, `origin-${key}-${localX}_${localY}.png`), PNG.sync.write(png));
  return `ORIGIN ${diff <= MAX_PLATE_DIFF ? 'PLATE' : 'ENGINE'} ${key} ${tile} ${localX},${localY},${art.w},${art.h} ${diff.toFixed(2)}%`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  paintedOrigin(process.argv.slice(2)).then(
    (line) => console.log(line),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    },
  );
}
