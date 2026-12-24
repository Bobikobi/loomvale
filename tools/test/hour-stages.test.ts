import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { FLOWERS, FRAMES, hourFrames, hourSheet } from '../src/kit/hour-stages';

const PROPS = join(__dirname, '..', '..', 'content', 'kit', 'core', 'props');
const read = (name: string) => PNG.sync.read(readFileSync(join(PROPS, `${name}.png`)));
const colour = (px: Uint8Array, i: number) => (px[i + 3] ? px.subarray(i, i + 3).join(',') : '');
const solid = (px: Uint8Array) => Array.from({ length: px.length / 4 }, (_, i) => (px[i * 4 + 3] ? '#' : '.')).join('');

describe.each(Object.entries(FLOWERS))('the frames of %s by the hour', (name, flower) => {
  const src = read(name);
  const frames = hourFrames(src.data, src.width, src.height, flower);

  it('are what the committed sheet holds (pnpm kit:hours)', () => {
    expect(Buffer.from(read(`${name}_hours`).data).equals(Buffer.from(hourSheet(src, flower).data))).toBe(true);
  });

  it('end on the drawing itself and take no colour from outside it', () => {
    expect(frames).toHaveLength(FRAMES);
    expect(solid(frames.at(-1)!)).toBe(solid(src.data));
    const own = new Set(Array.from({ length: src.width * src.height }, (_, i) => colour(src.data, i * 4)));
    for (const f of frames) for (let i = 0; i < f.length; i += 4) expect(own.has(colour(f, i))).toBe(true);
  });

  it('show the tips of the petals when closed, so a shut flower does not read as a leaf', () => {
    const shut = new Set(Array.from({ length: src.width * src.height }, (_, i) => Buffer.from(frames[0]!.subarray(i * 4, i * 4 + 3)).toString('hex')));
    expect(flower.petals.some((c) => shut.has(c))).toBe(true);
  });

  it('keep the green foot on the same pixels', () => {
    const [, cy] = flower.heart;
    const petals = new Set(flower.petals);
    for (let i = 0; i < src.data.length; i += 4) {
      const hex = Buffer.from(src.data.subarray(i, i + 3)).toString('hex');
      if (!src.data[i + 3] || hex === flower.ink || petals.has(hex) || Math.floor(i / 4 / src.width) <= cy) continue;
      for (const f of frames) expect(colour(f, i)).toBe(colour(src.data, i));
    }
  });

  it('tell closed from open by shape: the bud is far narrower and a new shape at each step', () => {
    const width = (px: Uint8Array) => {
      const xs = [...solid(px)].flatMap((c, i) => (c === '#' ? [i % src.width] : []));
      return Math.max(...xs) - Math.min(...xs) + 1;
    };
    expect(width(frames[0]!)).toBeLessThan(width(frames.at(-1)!) * 0.6);
    for (let i = 1; i < frames.length; i++) expect(Buffer.from(frames[i]!).equals(Buffer.from(frames[i - 1]!))).toBe(false);
  });
});
