/**
 * Pixel facts for the prune rules that must look at the picture (R8): measured by code from a small copy of the picture, never
 * by a model. The rules in `prune.ts` stay pure; the CLI measures the few candidates and hands the numbers in.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';

/** Side of the grid the leak is measured on: a 64 px cut is enlarged to it by nearest neighbour and a 1024 px draw is sampled down to it, so the two of a pair read alike (averaging would blend a dither into key colour). */
export const MEASURE_SIDE = 256;
/** A patch of key colour smaller than this many pixels of the grid is picture noise (jpeg), not a patch. */
export const MIN_PATCH = 8;

/** A pixel that reads as the magenta key colour (and its darker and lighter shades): red and blue both well above green, and near each other. */
export function isKey(r: number, g: number, b: number): boolean {
  return Math.min(r, b) - g > 70 && Math.abs(r - b) < 80;
}

export interface Leak {
  /** Key-coloured pixels that the background cannot reach from the picture's edge, as a share of the object (its pixels plus those). */
  share: number;
  /** How many separate patches of key colour sit inside the object: bleed is many small ones, a legitimate hole (a key's ring, a rope's loop) is one or two. */
  patches: number;
  /** The share of the whole picture that is the key colour, background included. */
  keyShare: number;
  /** The object's pixels: what is not background. */
  object: number;
}

/**
 * The key colour inside the object. The background is the key-coloured area that touches the picture's edge; whatever key-coloured
 * pixels remain are enclosed by the object. A hole in a handle is enclosed too, so the caller sets its line above what holes give.
 */
export function measureLeak(png: PNG): Leak {
  const { width: w, height: h, data } = png;
  const key = new Uint8Array(w * h);
  let keys = 0;
  for (let i = 0; i < w * h; i += 1) {
    if ((data[i * 4 + 3] ?? 0) < 128) continue;
    if (isKey(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)) { key[i] = 1; keys += 1; }
  }
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number): void => {
    const i = y * w + x;
    if (key[i] === 1 && bg[i] === 0) { bg[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < w; x += 1) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y += 1) { push(0, y); push(w - 1, y); }
  let bgCount = 0;
  while (stack.length > 0) {
    const i = stack.pop()!;
    bgCount += 1;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  const object = w * h - bgCount;
  // count the enclosed patches (4-connected)
  let patches = 0;
  for (let i = 0; i < w * h; i += 1) {
    if (key[i] !== 1 || bg[i] === 1) continue;
    bg[i] = 1;
    stack.push(i);
    let area = 0;
    while (stack.length > 0) {
      const j = stack.pop()!;
      area += 1;
      const x = j % w;
      const y = (j - x) / w;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    }
    if (area >= MIN_PATCH) patches += 1;
  }
  return { share: object === 0 ? 0 : (keys - bgCount) / object, patches, keyShare: keys / (w * h), object };
}

/** A picture file of any kind the store holds (png, jpg), cut down to a small png by ffmpeg, or null when it cannot be read. */
export function smallPng(file: string, side = MEASURE_SIDE): PNG | null {
  const work = mkdtempSync(join(tmpdir(), 'art-prune-px-'));
  try {
    const out = join(work, 'small.png');
    const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `scale=${side}:${side}:force_original_aspect_ratio=decrease:flags=neighbor`, '-frames:v', '1', out], { encoding: 'utf8' });
    if (run.status !== 0) return null;
    return PNG.sync.read(readFileSync(out));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** A picture's own pixel size by ffprobe, or null when it cannot be read. */
export function imageSize(file: string): [number, number] | null {
  const run = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file], { encoding: 'utf8' });
  if (run.status !== 0) return null;
  const m = /^(\d+)x(\d+)/.exec(run.stdout.trim());
  return m === null ? null : [Number(m[1]), Number(m[2])];
}
