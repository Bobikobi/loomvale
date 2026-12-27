import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

import { isKey } from '../art/prune-pixels.js';
import { CORE_PALETTE, type Rgb, hexToRgb } from './palette.js';

export interface ImportOptions {
  width: number;
  height: number;
  frames?: number;
  anchor?: 'center' | 'bottom';
  palette: readonly string[];
  padding?: number;
  /**
   * Draw a one-pixel dark outline around each frame's silhouette (not under
   * the feet). Shrinking a big drawing loses its thin outlines; a character a
   * dozen pixels wide needs one back to read against the ground.
   */
  outline?: boolean;
  /**
   * EXPERIMENT (exp/rich-style): where a source colour sits between its two nearest palette colours,
   * alternate them in a 2x2 ordered pattern instead of snapping to one. Soft gradients in the drawing
   * survive the import as texture instead of becoming flat bands.
   */
  dither?: boolean;
  /**
   * `false` leaves the smooth patches that touch the background with no dark outline between: a drawing made over our own solid
   * may have an open, evenly coloured rim (a pit's earth, 22.12), which `clearGlows` would take for a painted glow.
   */
  glows?: boolean;
  /**
   * How the picture is to be read, when it should not be worked out: 1, it is drawn at its own size and every pixel of it is one
   * art pixel; N, it is an enlarged picture whose blocks are N pixels wide.
   */
  blocks?: number;
}

export interface ImportResult {
  png: Buffer;
  grid: number;
  logical: [number, number];
  colors: number;
  /** One sentence saying what the picture was taken for and how to say otherwise, where that was not certain. */
  note?: string;
}

interface ImageData {
  width: number;
  height: number;
  data: Uint8Array | Buffer;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface Component extends Box {
  id: number;
  size: number;
}

interface Cell {
  r: number;
  g: number;
  b: number;
  a: 0 | 255;
}

interface LogicalSprite {
  width: number;
  height: number;
  cells: Cell[];
}

const TRANSPARENT: Cell = { r: 0, g: 0, b: 0, a: 0 };

function decode(source: Buffer): ImageData {
  if (
    source.length >= 8
    && source[0] === 0x89
    && source[1] === 0x50
    && source[2] === 0x4e
    && source[3] === 0x47
  ) {
    const image = PNG.sync.read(source);
    return { width: image.width, height: image.height, data: image.data };
  }
  if (source.length >= 2 && source[0] === 0xff && source[1] === 0xd8) {
    const image = jpeg.decode(source, { formatAsRGBA: true, useTArray: true });
    return { width: image.width, height: image.height, data: image.data };
  }
  throw new Error('Unsupported image format: expected a PNG or JPEG');
}

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
}

function borderBackground(image: ImageData): readonly [number, number, number] {
  const channels: [number[], number[], number[]] = [[], [], []];
  const border = Math.min(8, Math.ceil(Math.min(image.width, image.height) / 2));
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (x >= border && x < image.width - border && y >= border && y < image.height - border) continue;
      const offset = (y * image.width + x) * 4;
      channels[0].push(image.data[offset] ?? 0);
      channels[1].push(image.data[offset + 1] ?? 0);
      channels[2].push(image.data[offset + 2] ?? 0);
    }
  }
  return [median(channels[0]), median(channels[1]), median(channels[2])];
}

function colorDistance(r: number, g: number, b: number, other: readonly [number, number, number]): number {
  return Math.hypot(r - other[0], g - other[1], b - other[2]);
}

/**
 * How far past the border's own noise a colour may sit and still be the background itself, painted where
 * the drawing leaves an opening: the noise is the 99.5th percentile of the border's distances, as for the
 * threshold, and the margin is a third of the threshold's.
 */
const TIGHT_MARGIN = 8;

/**
 * The share of an enclosed region that must be the background itself for the region to be an opening.
 * Not all of it: an opening's edge is a pixel or two of colour blended toward the drawing around it.
 */
const OPENING_SHARE = 0.9;

/**
 * The most an enclosed region of key-like pixels may be of the picture to be an opening on a key-coloured ground, whatever share of it
 * is the key itself: the gaps a drawer leaves are specks of the picture, and a patch of the drawing is far larger.
 */
const KEY_GAP_SHARE = 0.005;

/** The share of such a gap that must be the key itself, within the tight distance: a small pink part of the drawing has none of it. */
const KEY_GAP_CORE = 0.25;

/**
 * A glow: a smooth patch the model painted on the background (a light wedge, a halo). Its colour is far from the
 * background's, so the key does not take it, but it opens onto the background with no outline between. It is
 * flooded from the cleared background through pixels that are not the dark outline (`GLOW_DARK`, a luminance) and
 * differ from the last by at most `GLOW_STEP`; a flooded region is a glow only when all of these hold, each
 * measured on the raws of the drawn waves so that a sprite that imports cleanly is left alone:
 * - it is small: at most `GLOW_MAX_SHARE` of the picture and smaller than the rest of the drawing;
 * - it is a patch, not the halo that blends an outline into the background: at least `GLOW_CORE` of its pixels
 *   have a square of `2 x (shorter side / GLOW_BLOCK) + 1` pixels all inside it;
 * - it holds a narrow colour range: the 1st to 99th percentile of each channel within `GLOW_RANGE`;
 * - it is open: at least `GLOW_OPEN` of its rim touches the cleared background, which a sprite's own body, entered
 *   through a gap in its outline, does not (measured 0.01 to 0.02 against 0.65 to 0.73 for a glow).
 */
const GLOW_STEP = 36;
const GLOW_DARK = 80;
const GLOW_MAX_SHARE = 0.3;
const GLOW_RANGE = 90;
const GLOW_BLOCK = 48;
const GLOW_CORE = 0.25;
const GLOW_OPEN = 0.3;

/**
 * Grow regions of background-like pixels (`kind` above 0) from the queued pixels, four-connected,
 * marking each pixel reached; returns the queue's new end.
 */
function growRegion(
  kind: Uint8Array,
  marked: Uint8Array,
  width: number,
  queue: Int32Array,
  end: number,
): number {
  let head = 0;
  let tail = end;
  while (head < tail) {
    const index = queue[head++] ?? 0;
    const x = index % width;
    const visit = (neighbor: number): void => {
      if (kind[neighbor] !== 0 && marked[neighbor] === 0) {
        marked[neighbor] = 1;
        queue[tail++] = neighbor;
      }
    };
    if (x > 0) visit(index - 1);
    if (x + 1 < width) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index + width < kind.length) visit(index + width);
  }
  return tail;
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Clear the glows the model painted on the background: flood from the cleared background through pixels that are
 * neither the dark outline nor a step apart, and clear each flooded region that passes `GLOW_*` (see there).
 */
function clearGlows(image: ImageData, kind: Uint8Array, cleared: Uint8Array): void {
  const { width, height } = image;
  const count = width * height;
  const at = (index: number): readonly [number, number, number] => [image.data[index * 4] ?? 0, image.data[index * 4 + 1] ?? 0, image.data[index * 4 + 2] ?? 0];
  const eligible = (index: number): boolean => {
    if (cleared[index] !== 0 || kind[index] !== 0 || (image.data[index * 4 + 3] ?? 255) < 128) return false;
    const [r, g, b] = at(index);
    return luminance(r, g, b) >= GLOW_DARK;
  };
  const glow = new Uint8Array(count);
  const queue = new Int32Array(count);
  let tail = 0;
  for (let index = 0; index < count; index += 1) if (cleared[index] !== 0) queue[tail++] = index;
  const flooded: number[] = [];
  // the queue holds the cleared background first (a step from it is free), then the glow pixels as they join
  for (let head = 0; head < tail; head += 1) {
    const index = queue[head] ?? 0;
    const x = index % width;
    const r = image.data[index * 4] ?? 0;
    const g = image.data[index * 4 + 1] ?? 0;
    const b = image.data[index * 4 + 2] ?? 0;
    const visit = (neighbor: number): void => {
      if (glow[neighbor] !== 0 || !eligible(neighbor)) return;
      if (cleared[index] === 0) {
        const dr = (image.data[neighbor * 4] ?? 0) - r;
        const dg = (image.data[neighbor * 4 + 1] ?? 0) - g;
        const db = (image.data[neighbor * 4 + 2] ?? 0) - b;
        if (Math.hypot(dr, dg, db) > GLOW_STEP) return;
      }
      glow[neighbor] = 1;
      queue[tail++] = neighbor;
      flooded.push(neighbor);
    };
    if (x > 0) visit(index - 1);
    if (x + 1 < width) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index + width < count) visit(index + width);
  }
  if (flooded.length === 0) return;

  // a summed-area table of the flooded pixels, to ask whether a region holds a square block (a glow is a patch,
  // not the one-pixel halo that blends the drawing's outline into its background)
  const side = Math.max(2, Math.round(Math.min(width, height) / GLOW_BLOCK));
  const table = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += glow[y * width + x] ?? 0;
      table[(y + 1) * (width + 1) + x + 1] = (table[y * (width + 1) + x + 1] ?? 0) + row;
    }
  }
  const holdsBlock = (region: readonly number[]): number => {
    let blocks = 0;
    for (const index of region) {
      const x = index % width;
      const y = Math.floor(index / width);
      if (x < side || y < side || x + side >= width || y + side >= height) continue;
      const sum = (table[(y + side + 1) * (width + 1) + x + side + 1] ?? 0) - (table[(y - side) * (width + 1) + x + side + 1] ?? 0)
        - (table[(y + side + 1) * (width + 1) + x - side] ?? 0) + (table[(y - side) * (width + 1) + x - side] ?? 0);
      if (sum === (2 * side + 1) ** 2) blocks += 1;
    }
    return blocks;
  };

  let drawing = 0;
  for (let index = 0; index < count; index += 1) {
    if (cleared[index] === 0 && (image.data[index * 4 + 3] ?? 255) >= 128) drawing += 1;
  }
  // each connected region of the flooded pixels is judged on its own
  const seen = new Uint8Array(count);
  for (const start of flooded) {
    if (seen[start] !== 0) continue;
    seen[start] = 1;
    const region: number[] = [start];
    for (let head = 0; head < region.length; head += 1) {
      const index = region[head] ?? 0;
      const x = index % width;
      const visit = (neighbor: number): void => {
        if (glow[neighbor] !== 0 && seen[neighbor] === 0) {
          seen[neighbor] = 1;
          region.push(neighbor);
        }
      };
      if (x > 0) visit(index - 1);
      if (x + 1 < width) visit(index + 1);
      if (index >= width) visit(index - width);
      if (index + width < count) visit(index + width);
    }
    if (region.length > count * GLOW_MAX_SHARE || region.length * 2 > drawing) continue;
    if (holdsBlock(region) < region.length * GLOW_CORE) continue;
    const histogram = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)] as const;
    for (const index of region) {
      const colour = at(index);
      for (let c = 0; c < 3; c += 1) {
        const bin = histogram[c];
        const value = colour[c] ?? 0;
        if (bin !== undefined) bin[value] = (bin[value] ?? 0) + 1;
      }
    }
    const quantile = (bin: Uint32Array, share: number): number => {
      let sum = 0;
      for (let value = 0; value < 256; value += 1) {
        sum += bin[value] ?? 0;
        if (sum >= region.length * share) return value;
      }
      return 255;
    };
    let contact = 0;
    let rim = 0;
    for (const index of region) {
      const x = index % width;
      const around = [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1, index >= width ? index - width : -1, index + width < count ? index + width : -1];
      if (around.some((n) => n >= 0 && cleared[n] !== 0)) contact += 1;
      if (around.some((n) => n < 0 || glow[n] === 0)) rim += 1;
    }
    // a glow lies open to the background along much of its rim; a sprite's body that the flood leaked into through a gap in its outline does not
    if (contact < rim * GLOW_OPEN) continue;
    const narrow = histogram.every((bin) => quantile(bin, 0.99) - quantile(bin, 0.01) <= GLOW_RANGE);
    if (!narrow) continue;
    for (const index of region) cleared[index] = 1;
    drawing -= region.length;
  }
}

/**
 * The drawing: every pixel but the background. The background is what lies near the border's colour (or
 * in its magenta fringe) and reaches the picture's edge through such pixels. A region of that colour the
 * drawing encloses stays drawing (a pale face, a pink bowl), unless nearly all of it is the border's colour
 * within the border's own noise: then it is an opening the drawing leaves, and background too. A smooth glow
 * painted on the background and reaching it without the outline between is background as well (`clearGlows`).
 */
function initialMask(image: ImageData, background: readonly [number, number, number], glows: boolean): Uint8Array {
  const borderDistances: number[] = [];
  const border = Math.min(8, Math.ceil(Math.min(image.width, image.height) / 2));
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (x >= border && x < image.width - border && y >= border && y < image.height - border) continue;
      const offset = (y * image.width + x) * 4;
      borderDistances.push(colorDistance(
        image.data[offset] ?? 0,
        image.data[offset + 1] ?? 0,
        image.data[offset + 2] ?? 0,
        background,
      ));
    }
  }
  borderDistances.sort((a, b) => a - b);
  const noisyBorder = borderDistances[Math.floor(borderDistances.length * 0.995)] ?? 0;
  const threshold = Math.min(100, Math.max(65, noisyBorder + 24));
  // the noise of the background alone: a drawing that reaches the border is not noise
  const backgroundDistances = borderDistances.filter((distance) => distance <= threshold);
  const noise = backgroundDistances[Math.floor(backgroundDistances.length * 0.995)] ?? 0;
  const tight = Math.min(threshold, noise + TIGHT_MARGIN);

  const { width, height } = image;
  const count = width * height;
  // 0 drawing, 1 like the background, 2 the background itself (within the tight distance, or clear)
  const kind = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    const offset = index * 4;
    const r = image.data[offset] ?? 0;
    const g = image.data[offset + 1] ?? 0;
    const b = image.data[offset + 2] ?? 0;
    const a = image.data[offset + 3] ?? 255;
    const distance = colorDistance(r, g, b, background);
    const magentaFringe = r > 170 && b > 170 && g < Math.min(r, b) * 0.62;
    if (a < 128 || distance <= tight) kind[index] = 2;
    else if (magentaFringe || distance <= threshold) kind[index] = 1;
  }

  // the background around the drawing: flooded from the picture's edge through background-like pixels
  const cleared = new Uint8Array(count);
  const queue = new Int32Array(count);
  let queued = 0;
  const seed = (index: number): void => {
    if (kind[index] !== 0 && cleared[index] === 0) {
      cleared[index] = 1;
      queue[queued++] = index;
    }
  };
  for (let x = 0; x < width; x += 1) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  growRegion(kind, cleared, width, queue, queued);

  // each enclosed region is an opening when nearly all of it is the background itself, else drawing
  const seen = cleared.slice();
  for (let start = 0; start < count; start += 1) {
    if (kind[start] === 0 || seen[start] !== 0) continue;
    seen[start] = 1;
    queue[0] = start;
    const size = growRegion(kind, seen, width, queue, 1);
    let itself = 0;
    for (let at = 0; at < size; at += 1) if (kind[queue[at] ?? 0] === 2) itself += 1;
    // a small gap is mostly its own blended rim, so little of it is the key within the tight distance. On a key-coloured ground (what
    // `kit:gen` draws on) such a gap is the same opening, not a violet patch of drawing; a patch the drawing means is larger
    const smallKeyGap = isKey(background[0], background[1], background[2])
      && size <= count * KEY_GAP_SHARE
      && itself >= size * KEY_GAP_CORE;
    if (itself < size * OPENING_SHARE && !smallKeyGap) continue;
    for (let at = 0; at < size; at += 1) cleared[queue[at] ?? 0] = 1;
  }

  if (glows) clearGlows(image, kind, cleared);

  const mask = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) {
    if (cleared[index] === 0 && (image.data[index * 4 + 3] ?? 255) >= 128) mask[index] = 1;
  }
  return mask;
}

function connectedComponents(mask: Uint8Array, width: number, height: number): {
  labels: Int32Array;
  components: Component[];
} {
  const labels = new Int32Array(mask.length);
  const queue = new Int32Array(mask.length);
  const components: Component[] = [];
  let nextId = 1;

  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] === 0 || labels[start] !== 0) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = nextId;
    const firstX = start % width;
    const firstY = Math.floor(start / width);
    const component: Component = {
      id: nextId,
      size: 0,
      minX: firstX,
      maxX: firstX,
      minY: firstY,
      maxY: firstY,
    };

    while (head < tail) {
      const index = queue[head++] ?? 0;
      const x = index % width;
      const y = Math.floor(index / width);
      component.size += 1;
      component.minX = Math.min(component.minX, x);
      component.maxX = Math.max(component.maxX, x);
      component.minY = Math.min(component.minY, y);
      component.maxY = Math.max(component.maxY, y);

      const visit = (neighbor: number): void => {
        if (mask[neighbor] !== 0 && labels[neighbor] === 0) {
          labels[neighbor] = nextId;
          queue[tail++] = neighbor;
        }
      };
      if (x > 0) visit(index - 1);
      if (x + 1 < width) visit(index + 1);
      if (y > 0) visit(index - width);
      if (y + 1 < height) visit(index + width);
    }
    components.push(component);
    nextId += 1;
  }
  return { labels, components };
}

function cleanMask(image: ImageData, rawMask: Uint8Array): {
  mask: Uint8Array;
  components: Component[];
} {
  const found = connectedComponents(rawMask, image.width, image.height);
  const minimum = image.width * image.height * 0.002;
  const keptComponents = found.components.filter((component) => component.size >= minimum);
  const keptIds = new Uint8Array(found.components.length + 1);
  for (const component of keptComponents) keptIds[component.id] = 1;
  const mask = new Uint8Array(rawMask.length);
  for (let index = 0; index < mask.length; index += 1) {
    if (keptIds[found.labels[index] ?? 0] !== 0) mask[index] = 1;
  }
  return { mask, components: keptComponents };
}

function unionBox(boxes: readonly Box[]): Box {
  if (boxes.length === 0) throw new Error('No foreground subject found');
  return boxes.reduce<Box>((result, box) => ({
    minX: Math.min(result.minX, box.minX),
    minY: Math.min(result.minY, box.minY),
    maxX: Math.max(result.maxX, box.maxX),
    maxY: Math.max(result.maxY, box.maxY),
  }), { ...boxes[0] as Box });
}

function subjectBoxes(components: readonly Component[], frames: number): Box[] {
  if (components.length === 0) throw new Error('No foreground subject found');
  if (frames === 1) return [unionBox(components)];

  const sorted = [...components].sort((a, b) => a.minX - b.minX || b.size - a.size);
  const groups: (Box & { size: number })[] = [];
  for (const component of sorted) {
    const overlapping = groups.filter(
      (group) => component.minX <= group.maxX && component.maxX >= group.minX,
    );
    if (overlapping.length === 0) {
      groups.push({ ...component });
      continue;
    }
    const target = overlapping[0];
    if (target === undefined) continue;
    target.minX = Math.min(target.minX, component.minX);
    target.maxX = Math.max(target.maxX, component.maxX);
    target.minY = Math.min(target.minY, component.minY);
    target.maxY = Math.max(target.maxY, component.maxY);
    target.size += component.size;
    for (const extra of overlapping.slice(1)) {
      target.minX = Math.min(target.minX, extra.minX);
      target.maxX = Math.max(target.maxX, extra.maxX);
      target.minY = Math.min(target.minY, extra.minY);
      target.maxY = Math.max(target.maxY, extra.maxY);
      target.size += extra.size;
      groups.splice(groups.indexOf(extra), 1);
    }
  }

  if (groups.length < frames) {
    throw new Error(`Expected ${frames} subjects, found ${groups.length}`);
  }
  return groups
    .sort((a, b) => b.size - a.size)
    .slice(0, frames)
    .sort((a, b) => a.minX - b.minX);
}

export function nearestPaletteIndex(
  r: number,
  g: number,
  b: number,
  palette: readonly (readonly [number, number, number])[],
): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < palette.length; index += 1) {
    const candidate = palette[index];
    if (candidate === undefined) continue;
    const meanRed = (r + candidate[0]) / 2;
    const red = r - candidate[0];
    const green = g - candidate[1];
    const blue = b - candidate[2];
    const distance = (2 + meanRed / 256) * red * red
      + 4 * green * green
      + (2 + (255 - meanRed) / 256) * blue * blue;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

function paletteLabels(
  image: ImageData,
  mask: Uint8Array,
  palette: readonly (readonly [number, number, number])[],
): Int16Array {
  const labels = new Int16Array(mask.length);
  labels.fill(-1);
  for (let index = 0; index < mask.length; index += 1) {
    if (mask[index] === 0) continue;
    const offset = index * 4;
    labels[index] = nearestPaletteIndex(
      image.data[offset] ?? 0,
      image.data[offset + 1] ?? 0,
      image.data[offset + 2] ?? 0,
      palette,
    );
  }
  return labels;
}

function edgeWeights(
  labels: Int16Array,
  width: number,
  boxes: readonly Box[],
): { horizontal: Float64Array; vertical: Float64Array } {
  const horizontal = new Float64Array(width + 1);
  let maxY = 0;
  for (const box of boxes) maxY = Math.max(maxY, box.maxY);
  const vertical = new Float64Array(maxY + 2);
  for (const box of boxes) {
    for (let y = box.minY; y <= box.maxY; y += 1) {
      for (let x = box.minX + 1; x <= box.maxX; x += 1) {
        const left = labels[y * width + x - 1] ?? -1;
        const right = labels[y * width + x] ?? -1;
        if (left !== right) horizontal[x] = (horizontal[x] ?? 0) + (left < 0 || right < 0 ? 2 : 1);
      }
    }
    for (let y = box.minY + 1; y <= box.maxY; y += 1) {
      for (let x = box.minX; x <= box.maxX; x += 1) {
        const above = labels[(y - 1) * width + x] ?? -1;
        const below = labels[y * width + x] ?? -1;
        if (above !== below) vertical[y] = (vertical[y] ?? 0) + (above < 0 || below < 0 ? 2 : 1);
      }
    }
  }
  return { horizontal, vertical };
}

function periodicScore(weights: Float64Array, period: number): { score: number; phase: number } {
  let total = 0;
  for (const weight of weights) total += weight;
  if (total === 0) return { score: 0, phase: 0 };
  let bestScore = -1;
  let bestPhase = 0;
  const radius = Math.min(3, Math.max(1, Math.floor(period / 5)));
  for (let phase = 0; phase < period; phase += 1) {
    let score = 0;
    for (let position = 0; position < weights.length; position += 1) {
      const weight = weights[position] ?? 0;
      if (weight === 0) continue;
      const residue = ((position - phase) % period + period) % period;
      const distance = Math.min(residue, period - residue);
      if (distance <= radius) score += weight * (radius + 1 - distance) / (radius + 1);
    }
    if (score > bestScore) {
      bestScore = score;
      bestPhase = phase;
    }
  }
  const rawScore = bestScore / total;
  let chanceScore = 1 / period;
  for (let distance = 1; distance <= radius; distance += 1) {
    chanceScore += 2 * (radius + 1 - distance) / (radius + 1) / period;
  }
  return {
    score: Math.max(0, (rawScore - chanceScore) / (1 - chanceScore)),
    phase: bestPhase,
  };
}

function collectRunLengths(labels: Int16Array, width: number, boxes: readonly Box[]): number[] {
  const lengths: number[] = [];
  const addRuns = (values: number[]): void => {
    let start = 0;
    while (start < values.length) {
      let end = start + 1;
      while (end < values.length && values[end] === values[start]) end += 1;
      const length = end - start;
      if ((values[start] ?? -1) >= 0 && length >= 4 && length <= 256) lengths.push(length);
      start = end;
    }
  };
  for (const box of boxes) {
    for (let y = box.minY; y <= box.maxY; y += 1) {
      const values: number[] = [];
      for (let x = box.minX; x <= box.maxX; x += 1) values.push(labels[y * width + x] ?? -1);
      addRuns(values);
    }
    for (let x = box.minX; x <= box.maxX; x += 1) {
      const values: number[] = [];
      for (let y = box.minY; y <= box.maxY; y += 1) values.push(labels[y * width + x] ?? -1);
      addRuns(values);
    }
  }
  return lengths;
}

function runLengthScore(lengths: readonly number[], grid: number): number {
  let score = 0;
  let weightTotal = 0;
  let fundamental = 0;
  const tolerance = Math.max(2, grid * 0.12);
  for (const length of lengths) {
    const multiple = Math.max(1, Math.round(length / grid));
    const residual = Math.abs(length - multiple * grid);
    const weight = Math.sqrt(length);
    score += Math.exp(-(residual * residual) / (tolerance * tolerance)) * weight;
    weightTotal += weight;
    if (length >= grid * 0.65 && length <= grid * 1.35) fundamental += weight;
  }
  if (weightTotal === 0) return 0;
  return score / weightTotal + 0.12 * fundamental / weightTotal;
}

function detectGrid(
  labels: Int16Array,
  imageWidth: number,
  boxes: readonly Box[],
): { grid: number; phaseX: number; phaseY: number } {
  const weights = edgeWeights(labels, imageWidth, boxes);
  const runs = collectRunLengths(labels, imageWidth, boxes);
  const candidates: { grid: number; score: number; phaseX: number; phaseY: number }[] = [];
  for (let grid = 4; grid <= 64; grid += 1) {
    const x = periodicScore(weights.horizontal, grid);
    const y = periodicScore(weights.vertical, grid);
    const periodic = (x.score + y.score) / 2;
    candidates.push({
      grid,
      score: runLengthScore(runs, grid) + periodic * 0.15,
      phaseX: x.phase,
      phaseY: y.phase,
    });
  }
  let maximum = 0;
  for (const candidate of candidates) maximum = Math.max(maximum, candidate.score);
  const scoreAt = (grid: number): number => candidates[grid - 4]?.score ?? 0;
  const chosen = candidates
    .filter((candidate) => {
      const halfScore = candidate.grid < 8
        ? 0
        : Math.max(scoreAt(Math.floor(candidate.grid / 2)), scoreAt(Math.ceil(candidate.grid / 2)));
      return candidate.score >= maximum * 0.6
        && candidate.score >= 0.38
        && candidate.score >= halfScore * 0.8;
    })
    .sort((a, b) => b.grid - a.grid)[0]
    ?? candidates.sort((a, b) => b.score - a.score || b.grid - a.grid)[0];
  if (chosen === undefined) throw new Error('Could not detect the art-pixel grid');
  return chosen;
}

function alignedOrigin(start: number, phase: number, grid: number): number {
  return start - ((start - phase) % grid + grid) % grid;
}

function cellMedian(values: number[]): number {
  return median(values);
}

function resampleLogical(
  image: ImageData,
  mask: Uint8Array,
  box: Box,
  grid: number,
  phaseX: number,
  phaseY: number,
): LogicalSprite {
  const originX = alignedOrigin(box.minX, phaseX, grid);
  const originY = alignedOrigin(box.minY, phaseY, grid);
  const columns = Math.ceil((box.maxX + 1 - originX) / grid);
  const rows = Math.ceil((box.maxY + 1 - originY) / grid);
  const cells: Cell[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      let samples = 0;
      for (let y = originY + row * grid; y < originY + (row + 1) * grid; y += 1) {
        if (y < 0 || y >= image.height) continue;
        for (let x = originX + column * grid; x < originX + (column + 1) * grid; x += 1) {
          if (x < 0 || x >= image.width) continue;
          samples += 1;
          const index = y * image.width + x;
          if (mask[index] === 0) continue;
          const offset = index * 4;
          rs.push(image.data[offset] ?? 0);
          gs.push(image.data[offset + 1] ?? 0);
          bs.push(image.data[offset + 2] ?? 0);
        }
      }
      if (samples > 0 && rs.length >= samples / 2) {
        cells.push({ r: cellMedian(rs), g: cellMedian(gs), b: cellMedian(bs), a: 255 });
      } else {
        cells.push(TRANSPARENT);
      }
    }
  }
  return trimTransparent({ width: columns, height: rows, cells });
}

function trimTransparent(sprite: LogicalSprite): LogicalSprite {
  let minX = sprite.width;
  let minY = sprite.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sprite.height; y += 1) {
    for (let x = 0; x < sprite.width; x += 1) {
      if (sprite.cells[y * sprite.width + x]?.a !== 255) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) throw new Error('Subject disappeared while sampling its art-pixel grid');
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const cells: Cell[] = [];
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      cells.push(sprite.cells[y * sprite.width + x] ?? TRANSPARENT);
    }
  }
  return { width, height, cells };
}

function overlap(from: number, to: number, cellFrom: number, cellTo: number): number {
  return Math.max(0, Math.min(to, cellTo) - Math.max(from, cellFrom));
}

/**
 * Shrink by area vote. The vote counts palette colours, not exact source
 * colours: a tunic drawn in five shades of tan must outvote one flat skin tone.
 */
function scaleSprite(sprite: LogicalSprite, scale: number, palette: readonly Rgb[]): LogicalSprite {
  if (scale >= 1) return sprite;
  const width = Math.max(1, Math.floor(sprite.width * scale));
  const height = Math.max(1, Math.floor(sprite.height * scale));
  const cells: Cell[] = [];
  for (let y = 0; y < height; y += 1) {
    const sourceTop = y * sprite.height / height;
    const sourceBottom = (y + 1) * sprite.height / height;
    for (let x = 0; x < width; x += 1) {
      const sourceLeft = x * sprite.width / width;
      const sourceRight = (x + 1) * sprite.width / width;
      const weights = new Map<string, { weight: number; cell: Cell }>();
      let transparentWeight = 0;
      let totalWeight = 0;
      for (let sy = Math.floor(sourceTop); sy < Math.ceil(sourceBottom); sy += 1) {
        for (let sx = Math.floor(sourceLeft); sx < Math.ceil(sourceRight); sx += 1) {
          const weight = overlap(sourceLeft, sourceRight, sx, sx + 1)
            * overlap(sourceTop, sourceBottom, sy, sy + 1);
          if (weight <= 0) continue;
          totalWeight += weight;
          const cell = sprite.cells[sy * sprite.width + sx] ?? TRANSPARENT;
          if (cell.a === 0) {
            transparentWeight += weight;
          } else {
            const key = String(nearestPaletteIndex(cell.r, cell.g, cell.b, palette));
            const entry = weights.get(key);
            if (entry === undefined) weights.set(key, { weight, cell });
            else entry.weight += weight;
          }
        }
      }
      if (transparentWeight > totalWeight / 2) {
        cells.push(TRANSPARENT);
      } else {
        let best: { weight: number; cell: Cell } | undefined;
        for (const entry of weights.values()) {
          if (best === undefined || entry.weight > best.weight) best = entry;
        }
        cells.push(best?.cell ?? TRANSPARENT);
      }
    }
  }
  return { width, height, cells };
}

/** How far apart two neighbours must be, in any channel, to be two colours: twice the noise of a generated picture's block. */
const BLOCK_NOISE = 24;
/** The share of a picture's colour steps that must fall on the lines of one grid for its blocks to be proved. */
const BLOCK_SHARE = 0.97;
/** The block sizes the fitter knows: below 4 a picture no bigger than its frame is kept as it is, which looks the same. */
const BLOCK_MIN = 4;
const BLOCK_MAX = 32;

/**
 * The largest block size at which every block of the picture is one colour, or null. An enlarged picture changes colour only on the
 * lines between its blocks; a drawing made at its own size changes colour anywhere. A guess by score (`detectGrid`) says a grid for
 * both, which is how a 64 px drawing came in as 8 by 9 pixels in 2 colours while `pnpm check` passed (27.12).
 */
export function provedBlocks(image: ImageData): { grid: number; phaseX: number; phaseY: number } | null {
  const { width, height, data } = image;
  const differs = (a: number, b: number): boolean => {
    const solid = (data[a + 3] ?? 0) >= 128;
    if (solid !== (data[b + 3] ?? 0) >= 128) return true;
    if (!solid) return false;
    return Math.abs((data[a] ?? 0) - (data[b] ?? 0)) > BLOCK_NOISE
      || Math.abs((data[a + 1] ?? 0) - (data[b + 1] ?? 0)) > BLOCK_NOISE
      || Math.abs((data[a + 2] ?? 0) - (data[b + 2] ?? 0)) > BLOCK_NOISE;
  };
  const columns = new Float64Array(width);
  const rows = new Float64Array(height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (x > 0 && differs(at - 4, at)) columns[x] = (columns[x] ?? 0) + 1;
      if (y > 0 && differs(at - width * 4, at)) rows[y] = (rows[y] ?? 0) + 1;
    }
  }
  const onLines = (steps: Float64Array, grid: number): { share: number; phase: number } => {
    const sums = new Array<number>(grid).fill(0);
    let total = 0;
    steps.forEach((count, at) => {
      sums[at % grid] = (sums[at % grid] ?? 0) + count;
      total += count;
    });
    const most = Math.max(...sums);
    return { share: total === 0 ? 1 : most / total, phase: sums.indexOf(most) };
  };
  if (columns.every((count) => count === 0) && rows.every((count) => count === 0)) return null;
  for (let grid = Math.min(BLOCK_MAX, Math.floor(Math.min(width, height) / 2)); grid >= BLOCK_MIN; grid -= 1) {
    const x = onLines(columns, grid);
    const y = onLines(rows, grid);
    if (x.share >= BLOCK_SHARE && y.share >= BLOCK_SHARE) return { grid, phaseX: x.phase, phaseY: y.phase };
  }
  return null;
}

/** The part of a picture from column `left` to column `left + width`. */
function frameSlice(image: ImageData, mask: Uint8Array, left: number, width: number): LogicalSprite {
  const cells: Cell[] = [];
  for (let y = 0; y < image.height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      const index = y * image.width + x;
      const offset = index * 4;
      cells.push(mask[index] === 0
        ? TRANSPARENT
        : { r: image.data[offset] ?? 0, g: image.data[offset + 1] ?? 0, b: image.data[offset + 2] ?? 0, a: 255 });
    }
  }
  return { width, height: image.height, cells };
}

/**
 * The mask of a drawing made at its own size. Its outermost ring says what it stands on: mostly clear, and only clear pixels are
 * background; otherwise the ring's colour is, and it is flooded away from the edges within a block's noise, so a pale part of the
 * drawing stays. The key colour is no drawing's, so it goes from the openings inside too.
 */
function ownSizeMask(image: ImageData): Uint8Array {
  const { width, height, data } = image;
  const count = width * height;
  const mask = Uint8Array.from({ length: count }, (_, index) => ((data[index * 4 + 3] ?? 0) >= 128 ? 1 : 0));
  const ring: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const x = index % width;
    const y = Math.floor(index / width);
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) ring.push(index);
  }
  const solid = ring.filter((index) => mask[index] === 1);
  if (solid.length * 2 < ring.length) return mask;
  const ground = [0, 1, 2].map((c) => median(solid.map((index) => data[index * 4 + c] ?? 0))) as [number, number, number];
  const onGround = (index: number): boolean => ground.every((value, c) => Math.abs((data[index * 4 + c] ?? 0) - value) <= BLOCK_NOISE);
  const [r, g, b] = ground;
  if (r > 170 && b > 170 && g < Math.min(r, b) * 0.62) {
    for (let index = 0; index < count; index += 1) if (onGround(index)) mask[index] = 0;
    return mask;
  }
  const queue = ring.filter((index) => mask[index] === 0 || onGround(index));
  const seen = new Uint8Array(count);
  for (const index of queue) seen[index] = 1;
  for (let at = 0; at < queue.length; at += 1) {
    const index = queue[at] ?? 0;
    const x = index % width;
    mask[index] = 0;
    for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
      if (next < 0 || next >= count || seen[next] === 1 || !((data[next * 4 + 3] ?? 0) < 128 || onGround(next))) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return mask;
}

/** A drawing made at its own size: every pixel is an art pixel, so nothing is fitted, shrunk or dropped as a speck. */
function ownSizeFrames(image: ImageData, frames: number): LogicalSprite[] {
  const mask = ownSizeMask(image);
  const width = image.width / frames;
  const sprites = Array.from({ length: frames }, (_, frame) => frameSlice(image, mask, frame * width, width));
  if (sprites.some((sprite) => sprite.cells.every((cell) => cell.a === 0))) throw new Error('No foreground subject found');
  return sprites;
}

type Settings = Required<Omit<ImportOptions, 'palette' | 'blocks'>> & { blocks: number | undefined };

function validateOptions(options: ImportOptions): Settings {
  const dither = options.dither ?? false;
  const frames = options.frames ?? 1;
  const anchor = options.anchor ?? 'center';
  const padding = options.padding ?? 0;
  const outline = options.outline ?? false;
  if (!Number.isInteger(options.width) || options.width <= 0) throw new Error('width must be a positive integer');
  if (!Number.isInteger(options.height) || options.height <= 0) throw new Error('height must be a positive integer');
  if (!Number.isInteger(frames) || frames <= 0) throw new Error('frames must be a positive integer');
  if (!Number.isInteger(padding) || padding < 0) throw new Error('padding must be a non-negative integer');
  if (options.width <= padding * 2 || options.height <= padding * 2) throw new Error('padding leaves no output area');
  if (options.palette.length === 0) throw new Error('palette must contain at least one color');
  const blocks = options.blocks;
  if (blocks !== undefined && (!Number.isInteger(blocks) || blocks <= 0)) throw new Error('blocks must be a positive integer');
  return { width: options.width, height: options.height, frames, anchor, padding, outline, dither, glows: options.glows ?? true, blocks };
}

const BAYER_2X2 = [0.2, 0.7, 0.95, 0.45] as const;

/** The palette colour for a source colour at (x, y): the nearest, or, with dither, one of the nearest two by an ordered pattern. */
export function paletteColourAt(r: number, g: number, b: number, x: number, y: number, palette: readonly Rgb[], dither: boolean): Rgb | undefined {
  const first = nearestPaletteIndex(r, g, b, palette);
  const c1 = palette[first];
  if (!dither || c1 === undefined || palette.length < 2) return c1;
  let second = -1;
  let secondDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < palette.length; index += 1) {
    if (index === first) continue;
    const c = palette[index];
    if (c === undefined) continue;
    const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
    if (d < secondDistance) { secondDistance = d; second = index; }
  }
  const c2 = palette[second];
  if (c2 === undefined) return c1;
  // where the source sits on the segment c1 -> c2, 0 at c1 and 1 at c2
  const vx = c2[0] - c1[0];
  const vy = c2[1] - c1[1];
  const vz = c2[2] - c1[2];
  const length = vx * vx + vy * vy + vz * vz;
  if (length === 0) return c1;
  const t = Math.max(0, Math.min(1, ((r - c1[0]) * vx + (g - c1[1]) * vy + (b - c1[2]) * vz) / length));
  // only a real in-between colour dithers; a colour that is clearly one of the two stays flat
  if (t < 0.3 || t > 0.7) return t > 0.5 ? c2 : c1;
  const threshold = BAYER_2X2[(y % 2) * 2 + (x % 2)] ?? 0.5;
  return t > threshold ? c2 : c1;
}

export function importSprite(source: Buffer, options: ImportOptions): ImportResult {
  const settings = validateOptions(options);
  const image = decode(source);
  const palette = options.palette.map(hexToRgb);
  // A picture no bigger than its frame has nothing to be shrunk: only `blocks` says otherwise. A blocky drawing and an enlarged one
  // look the same, and keeping every pixel loses nothing of either.
  const fits = image.width % settings.frames === 0 && image.width / settings.frames <= settings.width && image.height <= settings.height;
  const proved = settings.blocks === undefined ? provedBlocks(image) : null;
  const ownSize = fits && (settings.blocks ?? 1) === 1;

  let grid = 1;
  let logicalSprites: LogicalSprite[];
  if (ownSize) {
    logicalSprites = ownSizeFrames(image, settings.frames);
  } else {
    const background = borderBackground(image);
    const cleaned = cleanMask(image, initialMask(image, background, settings.glows));
    const boxes = subjectBoxes(cleaned.components, settings.frames);
    const labels = paletteLabels(image, cleaned.mask, palette);
    let detected: { grid: number; phaseX: number; phaseY: number };
    if (settings.blocks !== undefined) {
      const weights = edgeWeights(labels, image.width, boxes);
      detected = {
        grid: settings.blocks,
        phaseX: periodicScore(weights.horizontal, settings.blocks).phase,
        phaseY: periodicScore(weights.vertical, settings.blocks).phase,
      };
    } else {
      detected = detectGrid(labels, image.width, boxes);
    }
    grid = detected.grid;
    logicalSprites = boxes.map((box) => resampleLogical(image, cleaned.mask, box, detected.grid, detected.phaseX, detected.phaseY));
  }
  // a frame drawn at its own size and at the frame's size stays where it was drawn
  const exact = ownSize && image.width === settings.width * settings.frames && image.height === settings.height;
  const drawn = ownSize ? logicalSprites.map((sprite) => trimTransparent(sprite)) : logicalSprites;
  if (!exact) logicalSprites = drawn;

  // an outline needs a pixel of room on each side and above, never below the feet
  const ring = settings.outline ? 1 : 0;
  const availableWidth = settings.width - settings.padding * 2 - ring * 2;
  const availableHeight = settings.height - settings.padding * 2 - ring * (settings.anchor === 'bottom' ? 1 : 2);
  let scale = 1;
  for (const sprite of exact ? [] : logicalSprites) {
    scale = Math.min(scale, availableWidth / sprite.width, availableHeight / sprite.height);
  }
  const sprites = logicalSprites.map((sprite) => scaleSprite(sprite, scale, palette));
  const output = new PNG({ width: settings.width * settings.frames, height: settings.height });
  output.data.fill(0);
  const usedColors = new Set<string>();

  for (let frame = 0; frame < sprites.length; frame += 1) {
    const sprite = sprites[frame];
    if (sprite === undefined) continue;
    const left = frame * settings.width + Math.floor((settings.width - sprite.width) / 2);
    let top = Math.floor((settings.height - sprite.height) / 2);
    if (settings.anchor === 'bottom' && !exact) top = settings.height - settings.padding - sprite.height;
    for (let y = 0; y < sprite.height; y += 1) {
      for (let x = 0; x < sprite.width; x += 1) {
        const cell = sprite.cells[y * sprite.width + x] ?? TRANSPARENT;
        if (cell.a === 0) continue;
        // a drawing's own pixels are not shading to be dithered
        const color = paletteColourAt(cell.r, cell.g, cell.b, x, y, palette, settings.dither && !ownSize);
        if (color === undefined) continue;
        const offset = ((top + y) * output.width + left + x) * 4;
        output.data[offset] = color[0];
        output.data[offset + 1] = color[1];
        output.data[offset + 2] = color[2];
        output.data[offset + 3] = 255;
        usedColors.add(`${color[0]},${color[1]},${color[2]}`);
      }
    }
  }
  if (settings.outline) drawOutline(output, settings.width, palette[0] ?? [0, 0, 0], usedColors);

  const first = drawn[0];
  if (first === undefined) throw new Error('No foreground subject found');
  const size = `${first.width}x${first.height}`;
  let note: string | undefined;
  if (settings.blocks === undefined) {
    if (ownSize) {
      const kept = scale < 1 ? 'then shrunk to fit its frame' : 'kept pixel for pixel';
      const other = proved === null ? 'N, the width of one of its blocks' : `${proved.grid}`;
      note = `Taken as a picture drawn at its own size and ${kept}; if it is an enlarged one, add --blocks=${other}.`;
    } else if (proved === null) {
      note = `Taken as an enlarged picture with blocks of about ${grid} pixels (${size}), though its blocks are not clean; if that is wrong, add --blocks=N (1 reads every pixel, then shrinks to fit).`;
    }
  }
  return { png: PNG.sync.write(output), grid, logical: [first.width, first.height], colors: usedColors.size, note };
}

/** Paint every empty pixel that touches a frame's silhouette. */
function drawOutline(output: PNG, frameWidth: number, color: Rgb, usedColors: Set<string>): void {
  const { width, height, data } = output;
  const opaque = (x: number, y: number): boolean => data[(y * width + x) * 4 + 3] === 255;
  const ring: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (opaque(x, y)) continue;
      const frameLeft = Math.floor(x / frameWidth) * frameWidth;
      const touches =
        (x > frameLeft && opaque(x - 1, y)) ||
        (x < frameLeft + frameWidth - 1 && opaque(x + 1, y)) ||
        (y < height - 1 && opaque(x, y + 1)) ||
        (y > 0 && opaque(x, y - 1));
      if (touches) ring.push(y * width + x);
    }
  }
  for (const index of ring) {
    data[index * 4] = color[0];
    data[index * 4 + 1] = color[1];
    data[index * 4 + 2] = color[2];
    data[index * 4 + 3] = 255;
  }
  if (ring.length > 0) usedColors.add(`${color[0]},${color[1]},${color[2]}`);
}

function runCli(args: readonly string[]): void {
  // a named option, so that the places of the others do not move; anything else that starts like one is a slip, not a position
  const unknown = args.find((arg) => arg.startsWith('--') && !/^--blocks=\d+$/.test(arg));
  if (unknown !== undefined) throw new Error(`Unknown option ${unknown}: the only one is --blocks=N, written with "=".`);
  const blocksText = args.find((arg) => arg.startsWith('--blocks='))?.slice('--blocks='.length);
  const [input, output, widthText, heightText, framesText, anchorText, outlineText] = args.filter((arg) => !arg.startsWith('--'));
  if (input === undefined || output === undefined || widthText === undefined || heightText === undefined) {
    throw new Error('Usage: import.ts <in> <out.png> <width> <height> [frames] [anchor] [outline] [--blocks=N]');
  }
  const anchor = anchorText === undefined ? undefined : anchorText;
  if (anchor !== undefined && anchor !== 'center' && anchor !== 'bottom') {
    throw new Error(`Invalid anchor: ${anchor}`);
  }
  const result = importSprite(readFileSync(input), {
    width: Number(widthText),
    height: Number(heightText),
    frames: framesText === undefined ? undefined : Number(framesText),
    anchor,
    palette: CORE_PALETTE,
    outline: outlineText === 'outline',
    blocks: blocksText === undefined ? undefined : Number(blocksText),
  });
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, result.png);
  process.stdout.write(`${JSON.stringify({ grid: result.grid, logical: result.logical, colors: result.colors })}\n`);
  if (result.note !== undefined) process.stderr.write(`${result.note}\n`);
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) runCli(process.argv.slice(2));
