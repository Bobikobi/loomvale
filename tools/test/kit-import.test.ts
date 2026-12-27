import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { speckProblem } from '../src/check.js';
import { importSprite, nearestPaletteIndex, paletteColourAt } from '../src/kit/import.js';
import { CORE_PALETTE, hexToRgb, paletteWithRamps } from '../src/kit/palette.js';

type Pixel = readonly [number, number, number] | null;

const fixtureDirectory = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'kit');
const outputDirectory = join(fixtureDirectory, 'out');

function originalSprite(): Pixel[] {
  const outline = hexToRgb(CORE_PALETTE[0] ?? '#000000');
  const green = hexToRgb(CORE_PALETTE[8] ?? '#000000');
  const light = hexToRgb(CORE_PALETTE[9] ?? '#000000');
  const earth = hexToRgb(CORE_PALETTE[13] ?? '#000000');
  const pixels: Pixel[] = [];
  for (let y = 0; y < 12; y += 1) {
    for (let x = 0; x < 12; x += 1) {
      const distance = Math.abs(x * 2 - 11) + Math.abs(y * 2 - 11);
      if (distance > 12) pixels.push(null);
      else if (distance >= 10) pixels.push(outline);
      else if ((x + y) % 7 === 0) pixels.push(light);
      else if (y >= 8 && x >= 4 && x <= 7) pixels.push(earth);
      else pixels.push(green);
    }
  }
  return pixels;
}

function noisyUpscale(
  sprites: readonly Pixel[][],
  spriteWidth: number,
  spriteHeight: number,
  grid: number,
  canvasWidth: number,
  canvasHeight: number,
  positions: readonly (readonly [number, number])[],
  addNoise: boolean,
): Buffer {
  const image = new PNG({ width: canvasWidth, height: canvasHeight });
  let state = 0x13579bdf;
  const noise = (): number => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % 25 - 12;
  };
  const clamp = (value: number): number => Math.max(0, Math.min(255, value));
  for (let y = 0; y < canvasHeight; y += 1) {
    for (let x = 0; x < canvasWidth; x += 1) {
      let color: readonly [number, number, number] = [255, 0, 255];
      for (let spriteIndex = 0; spriteIndex < sprites.length; spriteIndex += 1) {
        const position = positions[spriteIndex];
        const sprite = sprites[spriteIndex];
        if (position === undefined || sprite === undefined) continue;
        const logicalX = Math.floor((x - position[0]) / grid);
        const logicalY = Math.floor((y - position[1]) / grid);
        if (
          x >= position[0]
          && y >= position[1]
          && logicalX >= 0
          && logicalX < spriteWidth
          && logicalY >= 0
          && logicalY < spriteHeight
        ) {
          color = sprite[logicalY * spriteWidth + logicalX] ?? color;
        }
      }
      const offset = (y * canvasWidth + x) * 4;
      image.data[offset] = clamp(color[0] + (addNoise ? noise() : 0));
      image.data[offset + 1] = clamp(color[1] + (addNoise ? noise() : 0));
      image.data[offset + 2] = clamp(color[2] + (addNoise ? noise() : 0));
      image.data[offset + 3] = 255;
    }
  }
  return PNG.sync.write(image);
}

function decode(buffer: Buffer): PNG {
  return PNG.sync.read(buffer);
}

function decodedPixels(image: PNG): Pixel[] {
  const pixels: Pixel[] = [];
  for (let index = 0; index < image.width * image.height; index += 1) {
    const offset = index * 4;
    if (image.data[offset + 3] === 0) pixels.push(null);
    else pixels.push([
      image.data[offset] ?? 0,
      image.data[offset + 1] ?? 0,
      image.data[offset + 2] ?? 0,
    ]);
  }
  return pixels;
}

function majorityMask(source: readonly Pixel[], sourceWidth: number, sourceHeight: number, width: number, height: number): boolean[] {
  const result: boolean[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const left = x * sourceWidth / width;
      const right = (x + 1) * sourceWidth / width;
      const top = y * sourceHeight / height;
      const bottom = (y + 1) * sourceHeight / height;
      let opaque = 0;
      let total = 0;
      for (let sy = Math.floor(top); sy < Math.ceil(bottom); sy += 1) {
        for (let sx = Math.floor(left); sx < Math.ceil(right); sx += 1) {
          const area = Math.max(0, Math.min(right, sx + 1) - Math.max(left, sx))
            * Math.max(0, Math.min(bottom, sy + 1) - Math.max(top, sy));
          total += area;
          if (source[sy * sourceWidth + sx] !== null) opaque += area;
        }
      }
      result.push(opaque >= total / 2);
    }
  }
  return result;
}

/** The cells of `originalSprite` the tests below paint over: a 4x4 square in the middle of its fill. */
const CENTRE = new Set(Array.from({ length: 16 }, (_, i) => (4 + Math.floor(i / 4)) * 12 + 4 + (i % 4)));

/** `originalSprite` with its centre painted `centre` (null leaves it open, the background showing through). */
function spriteWithCentre(centre: Pixel): Pixel[] {
  return originalSprite().map((pixel, index) => (CENTRE.has(index) ? centre : pixel));
}

/** The drawing came back cell for cell: every cell of `expected` in its colour, and each centre cell opaque. */
function expectDrawingWithSolidCentre(image: PNG, expected: readonly Pixel[]): void {
  const pixels = decodedPixels(image);
  expect([image.width, image.height]).toEqual([12, 12]);
  expect(pixels.filter((_, index) => !CENTRE.has(index))).toEqual(expected.filter((_, index) => !CENTRE.has(index)));
  expect(pixels.filter((pixel, index) => CENTRE.has(index) && pixel === null)).toEqual([]);
}

function stripFrame(variant: number): Pixel[] {
  const outline = hexToRgb(CORE_PALETTE[0] ?? '#000000');
  const fill = hexToRgb(CORE_PALETTE[7 + variant] ?? '#000000');
  const accent = hexToRgb(CORE_PALETTE[22 + variant] ?? '#000000');
  const pixels: Pixel[] = [];
  for (let y = 0; y < 14; y += 1) {
    for (let x = 0; x < 10; x += 1) {
      const center = 4.5 + (variant - 1) * Math.max(0, 8 - y) * 0.08;
      const radius = y < 3 ? y + 1.5 : y > 11 ? 14 - y + 1.5 : 4.7;
      const inside = Math.abs(x - center) <= radius;
      if (!inside) pixels.push(null);
      else if (Math.abs(x - center) > radius - 1.1 || y === 0 || y === 13) pixels.push(outline);
      else if ((x + y + variant) % 6 === 0) pixels.push(accent);
      else pixels.push(fill);
    }
  }
  return pixels;
}

function assertPaletteImage(image: PNG): void {
  const palette = new Set(CORE_PALETTE.map((hex) => hexToRgb(hex).join(',')));
  for (let index = 0; index < image.width * image.height; index += 1) {
    const offset = index * 4;
    const alpha = image.data[offset + 3];
    expect(alpha === 0 || alpha === 255).toBe(true);
    if (alpha === 255) {
      expect(palette.has([
        image.data[offset] ?? 0,
        image.data[offset + 1] ?? 0,
        image.data[offset + 2] ?? 0,
      ].join(','))).toBe(true);
    }
  }
}

function nearestPreview(image: PNG, scale: number): Buffer {
  const preview = new PNG({ width: image.width * scale, height: image.height * scale });
  for (let y = 0; y < preview.height; y += 1) {
    for (let x = 0; x < preview.width; x += 1) {
      const sourceOffset = (Math.floor(y / scale) * image.width + Math.floor(x / scale)) * 4;
      const targetOffset = (y * preview.width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        preview.data[targetOffset + channel] = image.data[sourceOffset + channel] ?? 0;
      }
    }
  }
  return PNG.sync.write(preview);
}

/**
 * A drawing made at its own size, as a person draws it in a pixel editor: a slanted pipe in bands of shade with a dark edge, and a
 * spark of 4 pixels beside it (smaller than the specks the fitter drops from a generated picture). Palette colours, clear background.
 */
function handDrawing(background: readonly [number, number, number] | null = null): PNG {
  const image = new PNG({ width: 64, height: 64 });
  const put = (x: number, y: number, c: readonly [number, number, number] | null): void => {
    image.data.set(c === null ? [0, 0, 0, 0] : [...c, 255], (y * 64 + x) * 4);
  };
  const shade = [0, 13, 9, 8].map((index) => hexToRgb(CORE_PALETTE[index] ?? '#000000'));
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const along = x - y;
      const across = x + y - 63;
      let color = background;
      if (Math.abs(across) <= 9 && Math.abs(along) <= 41) {
        const edge = Math.abs(across) >= 8 || Math.abs(along) >= 39;
        color = shade[edge ? 0 : across < -3 ? 1 : across < 3 ? 2 : 3] ?? null;
      }
      if (x >= 11 && x < 13 && y >= 13 && y < 15) color = shade[2] ?? null;
      put(x, y, color);
    }
  }
  return image;
}

function enlarge(image: PNG, by: number): PNG {
  const out = new PNG({ width: image.width * by, height: image.height * by });
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      const from = (Math.floor(y / by) * image.width + Math.floor(x / by)) * 4;
      out.data.set(image.data.subarray(from, from + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}

const own = { width: 64, height: 64, palette: CORE_PALETTE };

/**
 * The drawing of 27.12, as it was: a slanted pipe 46 px across, each pixel one of five browns (none a palette colour), two dark
 * marks. The importer of that day made 8x9 pixels in 2 colours of it, and 46x46 in 5 colours of the same drawing enlarged 8 times.
 */
const SHADES_2712 = '2130040240410033010430401404430104123140424104412040404134323432211104243232400431213300442224343002' +
  '3002432320321403012113330133421342323110111103412201342442144034333303301013102400041402400143122423' +
  '0033332010223140142140420242121444214113114320023214232201013121344032003131320333011101431443214410' +
  '0041311021241422431023443414144031401113404024443040112004340032444412344341424131303320130120121213' +
  '1033111343231220202433032442400100220121323144';

function drawing2712(): PNG {
  const image = new PNG({ width: 64, height: 64 });
  image.data.fill(0);
  const browns = [[196, 160, 96], [176, 138, 80], [140, 100, 60], [216, 184, 120], [110, 78, 50]];
  let next = 0;
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const across = Math.abs(x + y - 63);
      const along = x - y;
      if (across > 5 || along < -40 || along > 40) continue;
      let color = browns[Number(SHADES_2712[next++])] ?? [0, 0, 0];
      if (((along >= -12 && along < -7) || (along >= 6 && along < 11)) && across <= 1) color = [27, 27, 46];
      image.data.set([...color, 255], (y * 64 + x) * 4);
    }
  }
  return image;
}

describe('a picture already on the grid (a drawing made at its own size was destroyed, 27.12)', () => {
  test('comes in pixel for pixel, a spark of 4 pixels too, and says what it took it for', () => {
    const drawing = handDrawing();
    const result = importSprite(PNG.sync.write(drawing), own);

    expect(decodedPixels(decode(result.png))).toEqual(decodedPixels(drawing));
    expect(result.grid).toBe(1);
    expect(result.note).toContain('--blocks=');
  });

  test('the drawing that was lost comes in whole, and enlarged 8 times as it did before', () => {
    const drawing = drawing2712();
    const palette = CORE_PALETTE.map(hexToRgb);
    const snapped = decodedPixels(drawing).map((p) => (p === null ? null : palette[nearestPaletteIndex(p[0], p[1], p[2], palette)]));

    const whole = importSprite(PNG.sync.write(drawing), own);
    expect(decodedPixels(decode(whole.png))).toEqual(snapped);
    expect([whole.grid, whole.logical, whole.colors]).toEqual([1, [46, 46], 5]);

    const large = importSprite(PNG.sync.write(enlarge(drawing, 8)), own);
    expect([large.grid, large.logical, large.colors]).toEqual([8, [46, 46], 5]);
  });

  test('on a plain background loses the background and nothing else', () => {
    const result = importSprite(PNG.sync.write(handDrawing([255, 0, 255])), own);

    expect(decodedPixels(decode(result.png))).toEqual(decodedPixels(handDrawing()));
  });

  test('drawn smaller than its frame keeps its size', () => {
    const result = importSprite(PNG.sync.write(handDrawing()), { width: 128, height: 128, palette: CORE_PALETTE });

    expect(result.grid).toBe(1);
    expect(result.logical).toEqual(importSprite(PNG.sync.write(handDrawing()), own).logical);
  });

  test('a strip of frames drawn at its own size keeps every frame where it was drawn', () => {
    const one = handDrawing();
    const strip = new PNG({ width: 128, height: 64 });
    for (const left of [0, 64]) PNG.bitblt(one, strip, 0, 0, 64, 64, left, 0);
    const result = importSprite(PNG.sync.write(strip), { ...own, frames: 2 });

    expect(decodedPixels(decode(result.png))).toEqual(decodedPixels(strip));
  });

  // an enlarged picture is drawn here on magenta: on a clear background the older path, kept as it was, takes a dark edge off
  test('enlarged, comes in by its blocks as before', () => {
    const result = importSprite(PNG.sync.write(enlarge(handDrawing([255, 0, 255]), 8)), own);

    expect(result.grid).toBe(8);
    expect(result.logical).toEqual(importSprite(PNG.sync.write(handDrawing()), own).logical);
    expect(result.note).toBeUndefined();
  });

  test('no bigger than its frame, is never fitted unless asked: a blocky drawing keeps every pixel and is told the other reading', () => {
    const four = PNG.sync.write(enlarge(originalOnMagenta(), 4));
    const source = { width: 64, height: 64, palette: CORE_PALETTE };

    const kept = importSprite(four, source);
    expect([kept.grid, kept.logical]).toEqual([1, [48, 48]]);
    expect(kept.note).toContain('--blocks=4');
    expect(importSprite(four, { ...source, blocks: 4 }).logical).toEqual([12, 12]);
  });

  test('a pale part of a drawing on white stays, and one erased pixel does not keep the white', () => {
    const image = new PNG({ width: 64, height: 64 });
    for (let index = 0; index < 4096; index += 1) image.data.set([255, 255, 255, 255], index * 4);
    const cream = [225, 220, 200] as const;
    for (let y = 2; y < 62; y += 1) for (let x = 2; x < 62; x += 1) image.data.set([...cream, 255], (y * 64 + x) * 4);
    image.data.set([0, 0, 0, 0], 0);
    const result = importSprite(PNG.sync.write(image), own);

    expect(result.logical).toEqual([60, 60]);
    expect(decodedPixels(decode(result.png))[0]).toBeNull();
  });

  test('a drawing shrunk to a speck is named by the check, the whole drawing is not', () => {
    const entry = { w: 64, h: 64, density: 4, frames: 1 };
    const speck = new PNG({ width: 64, height: 64 });
    speck.data.fill(0);
    for (let y = 27; y < 36; y += 1) for (let x = 28; x < 36; x += 1) speck.data.set([27, 26, 46, 255], (y * 64 + x) * 4);

    expect(speckProblem('items/reed-whistle', entry, speck)).toContain('--blocks=1');
    expect(speckProblem('items/reed-whistle', entry, handDrawing())).toBeUndefined();
    expect(speckProblem('props/pebble', entry, speck)).toBeUndefined();
  });

  // pictures of the kit that came through the importer (kit:gen), fed back to it
  test.each(['bandage', 'branch', 'berry'])('the kit\'s %s comes back byte for byte', (name) => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'kit', 'core');
    const kit = JSON.parse(readFileSync(join(root, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, { file: string; ramps?: string[] }> } };
    const entry = kit.kit.sprites[`items/${name}`];
    const bytes = readFileSync(join(root, entry?.file ?? ''));
    const result = importSprite(bytes, { width: 64, height: 64, palette: paletteWithRamps(entry?.ramps ?? []) });

    expect(result.png.equals(bytes)).toBe(true);
  });
});

describe('importSprite', () => {
  test('dither alternates the two nearest colours only for a colour between them', () => {
    const palette = CORE_PALETTE.map(hexToRgb);
    const a = palette[2] ?? [0, 0, 0];
    const b = palette[3] ?? [0, 0, 0];
    const mid = [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2), Math.round((a[2] + b[2]) / 2)] as const;
    const block = (r: number, g: number, bl: number, dither: boolean): Set<string> => new Set(
      [0, 1, 2, 3].map((i) => String(paletteColourAt(r, g, bl, i % 2, Math.floor(i / 2), palette, dither))),
    );
    expect(block(mid[0], mid[1], mid[2], true).size).toBe(2);
    expect(block(mid[0], mid[1], mid[2], false).size).toBe(1);
    expect(block(a[0], a[1], a[2], true)).toEqual(new Set([String(a)]));
  });

  test('recovers a noisy, exactly scaled palette sprite pixel for pixel', () => {
    const expected = originalSprite();
    const source = noisyUpscale([expected], 12, 12, 16, 400, 400, [[83, 97]], true);
    const result = importSprite(source, { width: 12, height: 12, palette: CORE_PALETTE });
    const image = decode(result.png);

    expect([image.width, image.height]).toEqual([12, 12]);
    expect(decodedPixels(image)).toEqual(expected);
    expect(result.grid).toBe(16);
  });

  // Background is what lies near the border's colour and reaches the picture's edge through such pixels
  // (DECISIONS.md, 2026-10-23: the rich sprites' holes). The pictures are on magenta, as kit:gen draws them.
  test('keeps a patch inside the drawing at distance 40 from the background', () => {
    const patch = [255, 40, 255] as const;
    const source = noisyUpscale([spriteWithCentre(patch)], 12, 12, 16, 400, 400, [[83, 97]], true);
    const result = importSprite(source, { width: 12, height: 12, palette: CORE_PALETTE });

    expectDrawingWithSolidCentre(decode(result.png), originalSprite());
    expect(result.grid).toBe(16);
  });

  test('clears an opening the drawing encloses where the background itself shows through', () => {
    const expected = spriteWithCentre(null);
    const source = noisyUpscale([expected], 12, 12, 16, 400, 400, [[83, 97]], true);
    const result = importSprite(source, { width: 12, height: 12, palette: CORE_PALETTE });

    expect(decodedPixels(decode(result.png))).toEqual(expected);
  });

  test('keeps a drawing that touches the picture\'s edge, its pale centre too', () => {
    const source = noisyUpscale([spriteWithCentre([255, 40, 255])], 12, 12, 16, 400, 400, [[0, 0]], true);
    const result = importSprite(source, { width: 12, height: 12, palette: CORE_PALETTE });

    expectDrawingWithSolidCentre(decode(result.png), originalSprite());
    expect(result.grid).toBe(16);
  });

  test('clears the background around the drawing as before, its near colours and magenta fringe too', () => {
    const expected = originalSprite();
    // the empty cells of the drawing's square, which reach the picture's edge, painted near the magenta
    // (distance 53, inside the threshold) and in its fringe (distance 98, outside it)
    const haloed = expected.map((pixel, index): Pixel => pixel ?? (index % 2 === 0 ? [230, 40, 230] : [200, 60, 200]));
    const source = noisyUpscale([haloed], 12, 12, 16, 400, 400, [[83, 97]], true);
    const result = importSprite(source, { width: 12, height: 12, palette: CORE_PALETTE });

    expect(decodedPixels(decode(result.png))).toEqual(expected);
  });

  test('area-downscales a sprite while preserving its alpha shape', () => {
    const original = originalSprite();
    const source = noisyUpscale([original], 12, 12, 16, 400, 400, [[83, 97]], true);
    const result = importSprite(source, { width: 8, height: 8, palette: CORE_PALETTE });
    const image = decode(result.png);
    const expectedMask = majorityMask(original, 12, 12, 8, 8);
    const actualMask = decodedPixels(image).map((pixel) => pixel !== null);
    let matching = 0;
    for (let index = 0; index < expectedMask.length; index += 1) {
      if (expectedMask[index] === actualMask[index]) matching += 1;
    }

    expect([image.width, image.height]).toEqual([8, 8]);
    expect(matching / expectedMask.length).toBeGreaterThanOrEqual(0.7);
    assertPaletteImage(image);
  });

  test('imports a bottom-aligned three-frame strip at one common scale', () => {
    const frames = [stripFrame(0), stripFrame(1), stripFrame(2)];
    const source = noisyUpscale(frames, 10, 14, 16, 620, 320, [[50, 40], [230, 40], [410, 40]], false);
    const result = importSprite(source, {
      width: 16,
      height: 24,
      frames: 3,
      anchor: 'bottom',
      palette: CORE_PALETTE,
    });
    const image = decode(result.png);

    expect([image.width, image.height]).toEqual([48, 24]);
    for (let frame = 0; frame < 3; frame += 1) {
      let lowest = -1;
      for (let y = 0; y < 24; y += 1) {
        for (let x = frame * 16; x < (frame + 1) * 16; x += 1) {
          if (image.data[(y * image.width + x) * 4 + 3] === 255) lowest = y;
        }
      }
      expect(lowest).toBe(23);
    }
  });

  test.each([
    ['tree_oak', 32, 32, 'bottom', 0.25],
    ['bush_berry', 16, 16, 'center', 0.25],
    ['item_berry', 16, 16, 'center', 0.30],
    ['item_stone', 16, 16, 'center', 0.30],
  ] as const)('imports real fixture %s', (name, width, height, anchor, minimumCoverage) => {
    const result = importSprite(readFileSync(join(fixtureDirectory, `${name}.jpg`)), {
      width,
      height,
      anchor,
      palette: CORE_PALETTE,
    });
    const image = decode(result.png);
    let opaque = 0;
    for (let index = 0; index < width * height; index += 1) {
      if (image.data[index * 4 + 3] === 255) opaque += 1;
    }

    expect([image.width, image.height]).toEqual([width, height]);
    assertPaletteImage(image);
    expect(opaque / (width * height)).toBeGreaterThanOrEqual(minimumCoverage);
    expect([
      image.data[3],
      image.data[(width - 1) * 4 + 3],
      image.data[((height - 1) * width) * 4 + 3],
      image.data[(width * height - 1) * 4 + 3],
    ]).toEqual([0, 0, 0, 0]);
    expect(result.grid).toBeGreaterThanOrEqual(8);
    expect(result.grid).toBeLessThanOrEqual(32);

    mkdirSync(outputDirectory, { recursive: true });
    writeFileSync(join(outputDirectory, `${name}.png`), result.png);
    writeFileSync(join(outputDirectory, `${name}@8x.png`), nearestPreview(image, 8));
  });
});

describe('the background key and the glows the model paints on it', () => {
  const SIZE = 400;
  const GRID = 20;
  const AT: readonly [number, number] = [130, 110];
  const options = { width: 64, height: 64, palette: CORE_PALETTE, anchor: 'bottom' as const };

  /** A wedge of warm light on the background, a smooth gradient that touches the sprite's outline. */
  function withWedge(png: Buffer): Buffer {
    const image = decode(png);
    for (let y = 60; y < 170; y += 1) {
      for (let x = 60; x < 230; x += 1) {
        const o = (y * SIZE + x) * 4;
        const background = image.data[o] === 255 && image.data[o + 1] === 0 && image.data[o + 2] === 255;
        if (!background || x + y < 300) continue;
        image.data[o] = 232 - Math.floor(x / 12);
        image.data[o + 1] = 146 - Math.floor(y / 10);
        image.data[o + 2] = 96;
      }
    }
    return PNG.sync.write(image);
  }

  /** The 12x12 diamond with an orange upper half and a dark lower half, and an optional gap in its outline. */
  function orangeSprite(gap: boolean): Pixel[] {
    const outline = hexToRgb(CORE_PALETTE[0] ?? '#000000');
    const orange: Pixel = [230, 120, 50];
    return originalSprite().map((pixel, index) => {
      if (pixel === null) return null;
      const y = Math.floor(index / 12);
      if (gap && index === 12 + 5) return null;
      const isOutline = pixel[0] === outline[0] && pixel[1] === outline[1] && pixel[2] === outline[2];
      return isOutline || y >= 6 ? outline : orange;
    });
  }

  const upscale = (sprite: Pixel[]): Buffer => noisyUpscale([sprite], 12, 12, GRID, SIZE, SIZE, [AT], false);

  test('a glow that touches the background is dropped: the drawing imports as if it were not there', () => {
    const clean = upscale(originalSprite());
    const plain = importSprite(clean, options);
    const glowed = importSprite(withWedge(clean), options);
    expect(glowed.png.equals(plain.png)).toBe(true);
    expect(glowed.logical).toEqual(plain.logical);
  });

  test('with glows off an open, evenly coloured patch stays drawing: the rim of a pit drawn over our own solid', () => {
    const wedge = withWedge(upscale(originalSprite()));
    expect(importSprite(wedge, { ...options, glows: false }).png.equals(importSprite(wedge, options).png)).toBe(false);
  });

  test('a sprite with no glow is untouched by the key', () => {
    const noisy = noisyUpscale([originalSprite()], 12, 12, GRID, SIZE, SIZE, [AT], true);
    expect(importSprite(upscale(originalSprite()), options).logical).toEqual([12, 12]);
    expect(importSprite(noisy, options).logical).toEqual([12, 12]);
  });

  test('a smooth body behind a gap in the outline is not mistaken for a glow', () => {
    const whole = importSprite(upscale(orangeSprite(false)), options);
    const gapped = importSprite(upscale(orangeSprite(true)), options);
    const count = (png: Buffer): number => {
      const image = decode(png);
      let opaque = 0;
      for (let i = 0; i < image.width * image.height; i += 1) if (image.data[i * 4 + 3] === 255) opaque += 1;
      return opaque;
    };
    expect(count(gapped.png)).toBeGreaterThan(count(whole.png) * 0.9);
  });
});

describe('a gap the drawing encloses, left in the key colour', () => {
  const SIZE = 400;
  const GRID = 20;
  const AT: readonly [number, number] = [130, 110];
  const options = { width: 64, height: 64, palette: CORE_PALETTE, anchor: 'bottom' as const };
  const violets = CORE_PALETTE.map(hexToRgb).filter(([r, g, b]) => Math.min(r, b) - g > 20 && Math.abs(r - b) < 80);

  /**
   * The 12x12 diamond with a 1x1 logical gap inside its body, as a drawer leaves one: the key in the middle of the cell and a rim of
   * shades of it, none of them the exact key. `rim` paints the cell wholly in `rim` instead (a small part of the drawing).
   */
  function gapped(rim: readonly [number, number, number], core: boolean): Buffer {
    const sprite = originalSprite().map((pixel, index) => (index === 5 * 12 + 5 ? null : pixel));
    const image = decode(noisyUpscale([sprite], 12, 12, GRID, SIZE, SIZE, [AT], false));
    for (let y = 0; y < GRID; y += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const o = ((AT[1] + 5 * GRID + y) * SIZE + AT[0] + 5 * GRID + x) * 4;
        const inside = core && x >= 4 && x < GRID - 4 && y >= 4 && y < GRID - 4;
        const wobble = (x * 7 + y * 13) % 5;
        image.data[o] = inside ? 255 - wobble : rim[0] - wobble;
        image.data[o + 1] = inside ? wobble : rim[1] + wobble;
        image.data[o + 2] = inside ? 255 - wobble : rim[2] - wobble;
      }
    }
    return PNG.sync.write(image);
  }

  /** The alpha at cell (cellX, cellY) of the drawing, counted from the corner of its opaque box (the picture may pad it). */
  const alphaAt = (png: Buffer, cellX: number, cellY: number): number => {
    const image = decode(png);
    let left = image.width;
    let top = image.height;
    for (let y = 0; y < image.height; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        if ((image.data[(y * image.width + x) * 4 + 3] ?? 0) < 128) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
      }
    }
    return image.data[((top + cellY) * image.width + left + cellX) * 4 + 3] ?? 0;
  };

  test('a gap with the key in its middle and a shaded rim is see-through, not a patch of violet', () => {
    const result = importSprite(gapped([215, 30, 215], true), options);
    const image = decode(result.png);
    let violet = 0;
    for (let i = 0; i < image.width * image.height; i += 1) {
      if ((image.data[i * 4 + 3] ?? 0) < 128) continue;
      const [r, g, b] = [image.data[i * 4] ?? 0, image.data[i * 4 + 1] ?? 0, image.data[i * 4 + 2] ?? 0];
      if (violets.some((v) => v[0] === r && v[1] === g && v[2] === b)) violet += 1;
    }
    expect(violet).toBe(0);
    expect(alphaAt(result.png, 5, 5)).toBeLessThan(128);
  });

  test('a small pink part of the drawing, with none of the key in it, stays', () => {
    const result = importSprite(gapped([255, 50, 255], false), options);
    expect(alphaAt(result.png, 5, 5)).toBeGreaterThanOrEqual(128);
  });

  test('a purple the drawing means stays', () => {
    const result = importSprite(gapped([150, 60, 170], false), options);
    expect(alphaAt(result.png, 5, 5)).toBeGreaterThanOrEqual(128);
  });
});

/** The 12 by 12 test sprite at one pixel a pixel, on a 16 by 16 magenta ground. */
function originalOnMagenta(): PNG {
  const image = new PNG({ width: 16, height: 16 });
  for (let index = 0; index < 256; index += 1) image.data.set([255, 0, 255, 255], index * 4);
  originalSprite().forEach((color, index) => {
    if (color !== null) image.data.set([...color, 255], ((Math.floor(index / 12) + 2) * 16 + (index % 12) + 2) * 4);
  });
  return image;
}

describe('the kit:import command', () => {
  test('makes the folder of the picture it writes, as a first picture of a new kit needs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kit-import-'));
    try {
      writeFileSync(join(dir, 'in.png'), noisyUpscale([originalSprite()], 12, 12, 8, 128, 128, [[16, 16]], false));
      const out = join(dir, 'kit', 'items', 'out.png');
      const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'kit', 'import.ts');
      execFileSync(process.execPath, ['--import', 'tsx', cli, join(dir, 'in.png'), out, '16', '16'], { stdio: 'pipe' });
      expect(PNG.sync.read(readFileSync(out)).width).toBe(16);
      expect(() => execFileSync(process.execPath, ['--import', 'tsx', cli, join(dir, 'in.png'), out, '16', '16', '--blocks', '8'], { stdio: 'pipe' })).toThrow();
      // the named option may stand anywhere after the picture, and the positions of the others do not move
      execFileSync(process.execPath, ['--import', 'tsx', cli, join(dir, 'in.png'), out, '16', '16', '--blocks=8'], { stdio: 'pipe' });
      expect(PNG.sync.read(readFileSync(out)).width).toBe(16);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
