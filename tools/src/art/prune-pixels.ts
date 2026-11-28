/**
 * Pixel facts for the prune rules that must look at the picture (R8): measured by code from a small copy of the picture, never
 * by a model. The rules in `prune.ts` stay pure; the CLI measures the few candidates and hands the numbers in.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';

/** Side of the small copy the leak is measured on: enough for the outline of a 64 px object and a 1024 px draw alike. */
export const MEASURE_SIDE = 256;

/** A pixel that reads as the magenta key colour (and its darker and lighter shades): red and blue both well above green, and near each other. */
export function isKey(r: number, g: number, b: number): boolean {
  return Math.min(r, b) - g > 70 && Math.abs(r - b) < 80;
}

export interface Leak {
  /** Key-coloured pixels that the background cannot reach from the picture's edge, as a share of the object (its pixels plus those). */
  share: number;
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
  return { share: object === 0 ? 0 : (keys - bgCount) / object, keyShare: keys / (w * h), object };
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
