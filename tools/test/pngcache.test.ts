import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { derivedOf, hexOfPacked, packedColors, readPng } from '../src/pngcache.js';

function picture(rgba: number[][]): Buffer {
  const png = new PNG({ width: rgba.length, height: 1 });
  rgba.forEach((px, i) => px.forEach((v, k) => (png.data[i * 4 + k] = v)));
  return PNG.sync.write(png);
}

describe('one decode per PNG', () => {
  test('a file is decoded once, and read again when it changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pngcache-'));
    try {
      const file = join(dir, 'a.png');
      writeFileSync(file, picture([[1, 2, 3, 255]]));
      const first = readPng(file);
      expect(readPng(file)).toBe(first);
      writeFileSync(file, picture([[1, 2, 3, 255], [9, 9, 9, 255]]));
      expect(readPng(file).width).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a file rewritten in place with the same size within the same clock tick is read again (the stamp is the content, not mtime and size)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pngcache-'));
    try {
      const file = join(dir, 'x.png');
      const one = picture([[1, 2, 3, 255]]);
      const two = picture([[9, 9, 9, 255]]);
      expect(two.length).toBe(one.length);
      expect(two.equals(one)).toBe(false);
      const tick = 1_700_000_000.5; // seconds: one instant, exact in a double
      writeFileSync(file, one);
      utimesSync(file, tick, tick);
      const first = readPng(file);
      expect([...first.data.subarray(0, 3)]).toEqual([1, 2, 3]);
      // the file system stamps a write with a coarse clock (a jiffy of 1 to 4 ms), so two writes in one test can share an mtime: make it so
      writeFileSync(file, two);
      utimesSync(file, tick, tick);
      expect([...readPng(file).data.subarray(0, 3)]).toEqual([9, 9, 9]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('copies of one picture at different paths share one decode (a test world copies the whole kit into a new folder each time)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pngcache-'));
    try {
      const bytes = picture([[1, 2, 3, 255], [4, 5, 6, 255]]);
      const a = join(dir, 'a.png');
      const b = join(dir, 'b.png');
      writeFileSync(a, bytes);
      writeFileSync(b, bytes);
      expect(readPng(b)).toBe(readPng(a));
      writeFileSync(b, picture([[7, 7, 7, 255]]));
      expect(readPng(b).width).toBe(1);
      expect(readPng(a).width).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('colours are the distinct drawn ones, clear pixels skipped, half-transparent ones counted', () => {
    const { data } = PNG.sync.read(picture([[27, 26, 46, 255], [27, 26, 46, 255], [245, 244, 239, 255], [0, 0, 0, 0], [5, 5, 5, 100]]));
    const { colors, soft } = packedColors(data);
    expect([...colors].map(hexOfPacked).sort()).toEqual(['#050505', '#1b1a2e', '#f5f4ef']);
    expect(soft).toBe(1);
  });
});

describe('what a picture yields is worked out once', () => {
  /** The picture's bytes with their length reads counted: the colour scan reads it on every pixel. */
  class Counted extends Uint8Array {
    reads = 0;
    override get length(): number {
      this.reads += 1;
      return super.length;
    }
  }
  const bytes = (rgba: number[][]): Counted => {
    const data = new Counted(rgba.length * 4);
    rgba.forEach((px, i) => data.set(px, i * 4));
    data.reads = 0;
    return data;
  };

  test('the colours of one picture are scanned once and the second answer is the same', () => {
    const data = bytes([[27, 26, 46, 255], [245, 244, 239, 255], [5, 5, 5, 100]]);
    const first = packedColors(data);
    const worked = data.reads;
    expect(worked).toBeGreaterThan(0);
    expect(packedColors(data)).toEqual(first);
    expect(data.reads).toBe(worked);
  });

  test('a picture changed by one pixel gives its own colours: the fault it makes and the clean one it loses', () => {
    const clean = bytes([[27, 26, 46, 255], [27, 26, 46, 255]]);
    const stray = bytes([[27, 26, 46, 255], [27, 26, 47, 255]]); // one channel of one pixel
    const half = bytes([[27, 26, 46, 255], [27, 26, 46, 128]]); // one alpha: now half-transparent
    expect(packedColors(clean).colors.size).toBe(1);
    expect(packedColors(stray).colors.size).toBe(2);
    expect(packedColors(half).soft).toBe(1);
    expect(packedColors(clean).soft).toBe(0);
    expect(packedColors(clean).colors.size).toBe(1);
  });

  test('a caller that edits the colours does not change the next answer', () => {
    const data = bytes([[27, 26, 46, 255]]);
    packedColors(data).colors.clear();
    expect(packedColors(data).colors.size).toBe(1);
  });

  test('derivedOf computes once per picture and key, and keeps nothing on another picture', () => {
    const a = {};
    const b = {};
    let works = 0;
    const work = () => ++works;
    expect([derivedOf(a, 'k', work), derivedOf(a, 'k', work), derivedOf(a, 'other', work), derivedOf(b, 'k', work)]).toEqual([1, 1, 2, 3]);
  });
});
