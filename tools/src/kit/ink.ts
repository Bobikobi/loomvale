/**
 * The ink edge (owner's decision of 23.10, PR #305): "The outline is the one-pixel ink line #1b1a2e, on
 * every sprite." Every opaque pixel of a sprite frame that touches a transparent pixel (4-neighbours), or
 * the border of its frame, becomes ink. The pass recolours the sprite's own edge pixels: it adds no ring
 * outside the silhouette and never changes the size. It is idempotent.
 *
 * `pnpm kit:ink <kit folder>` applies it in place to that kit's density 4 sprites (not the ground tiles). The folder
 * is asked for: a bare run used to repaint the core kit under a creator who meant their own.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PNG } from 'pngjs';

import { CORE_PALETTE, hexToRgb } from './palette.js';

/** The ink colour: the first colour of the core palette, the outline of every sprite. */
export const INK_HEX: string = CORE_PALETTE[0]!;
const INK = hexToRgb(INK_HEX);

/** RGBA rows, as pngjs reads them; the anim tool's `Picture` has the same shape. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * The one definition of the ink edge, used by the kit check, `kit:ink` and the anim tool: an opaque pixel is
 * solid, and a frame's border counts as outside. `frameWidth` splits a strip into frames (a single picture:
 * its width); `frameHeight` does the same down a wrapped sheet (a single row: the height).
 */
const solidAt = (r: Raster, x: number, y: number, x0: number, frameWidth: number, y0 = 0, frameHeight: number = r.height): boolean =>
  x >= x0 && x < x0 + frameWidth && y >= y0 && y < y0 + frameHeight && r.data[(y * r.width + x) * 4 + 3] === 255;

function frameCheck(r: Raster, frameWidth: number, frameHeight: number): void {
  if (!Number.isInteger(frameWidth) || frameWidth <= 0 || r.width % frameWidth !== 0) {
    throw new Error(`frame width ${frameWidth} does not divide the image width ${r.width}`);
  }
  if (!Number.isInteger(frameHeight) || frameHeight <= 0 || r.height % frameHeight !== 0) {
    throw new Error(`frame height ${frameHeight} does not divide the image height ${r.height}`);
  }
}

/** Edge pixels of a frame: solid pixels with a 4-neighbour that is not solid or lies outside the frame. */
export function edgePixels(r: Raster, frameWidth: number = r.width, frameHeight: number = r.height): number[] {
  frameCheck(r, frameWidth, frameHeight);
  const out: number[] = [];
  const solid = (x: number, y: number, x0: number, y0: number): boolean => solidAt(r, x, y, x0, frameWidth, y0, frameHeight);
  for (let y0 = 0; y0 < r.height; y0 += frameHeight) {
    for (let x0 = 0; x0 < r.width; x0 += frameWidth) {
      for (let y = y0; y < y0 + frameHeight; y++) {
        for (let x = x0; x < x0 + frameWidth; x++) {
          if (!solid(x, y, x0, y0)) continue;
          if (!solid(x - 1, y, x0, y0) || !solid(x + 1, y, x0, y0) || !solid(x, y - 1, x0, y0) || !solid(x, y + 1, x0, y0)) out.push(y * r.width + x);
        }
      }
    }
  }
  return out;
}

/** The pixels just outside a silhouette (clear, with a solid 4-neighbour in the frame): where a ring of ink goes. */
export function ringPixels(r: Raster, frameWidth: number = r.width, frameHeight: number = r.height): number[] {
  frameCheck(r, frameWidth, frameHeight);
  const out: number[] = [];
  const solid = (x: number, y: number, x0: number, y0: number): boolean => solidAt(r, x, y, x0, frameWidth, y0, frameHeight);
  for (let y0 = 0; y0 < r.height; y0 += frameHeight) {
    for (let x0 = 0; x0 < r.width; x0 += frameWidth) {
      for (let y = y0; y < y0 + frameHeight; y++) {
        for (let x = x0; x < x0 + frameWidth; x++) {
          if (solid(x, y, x0, y0)) continue;
          if (solid(x - 1, y, x0, y0) || solid(x + 1, y, x0, y0) || solid(x, y - 1, x0, y0) || solid(x, y + 1, x0, y0)) out.push(y * r.width + x);
        }
      }
    }
  }
  return out;
}

/** Whether pixel `p` of the raster is exactly the ink colour. */
export const isInk = (r: Raster, p: number): boolean => r.data[p * 4] === INK[0] && r.data[p * 4 + 1] === INK[1] && r.data[p * 4 + 2] === INK[2];

/** Paint pixel `p` the ink colour, fully opaque. */
export function paintInk(r: Raster, p: number): void {
  r.data[p * 4] = INK[0];
  r.data[p * 4 + 1] = INK[1];
  r.data[p * 4 + 2] = INK[2];
  r.data[p * 4 + 3] = 255;
}

/** The PNG with its edge pixels recoloured to ink, frame by frame. Returns the new bytes. */
export function applyInk(buffer: Buffer, frameWidth: number, frameHeight?: number): Buffer {
  const png = PNG.sync.read(buffer);
  for (const p of edgePixels(png, frameWidth, frameHeight)) paintInk(png, p);
  return PNG.sync.write(png);
}

/** The share (0 to 1) of a sprite's edge pixels that are ink. A sprite with no opaque pixel has no edge: 1. */
export function inkShare(buffer: Buffer, frameWidth: number, frameHeight?: number): number {
  return inkShareOf(PNG.sync.read(buffer), frameWidth, frameHeight);
}

/** `inkShare` for a picture already decoded. */
export function inkShareOf(png: Raster, frameWidth: number, frameHeight?: number): number {
  const edge = edgePixels(png, frameWidth, frameHeight);
  if (edge.length === 0) return 1;
  const ink = edge.filter((p) => isInk(png, p)).length;
  return ink / edge.length;
}

/** Where a generated kit sprite came from (kit.json `source`): its `pnpm kit:gen` spec file and the manifest line of its run, as `<path>:<line>`. */
export interface SpriteSource {
  spec: string;
  manifest: string;
}

interface KitFile {
  kit: { sprites: Record<string, { file: string; w: number; h?: number; cols?: number; frames?: number; density?: number; source?: SpriteSource }> };
}

/**
 * Whether a sprite's own spec entry asked for no outline (`"outline": false`, a flame: the owner, 21.12), read through its `source`: the
 * manifest line names the entry (and its spec file), the spec file holds it. `false` for a sprite with no source, which keeps the ink edge
 * (DECISIONS 2026-10-23); `null` when it has a source the files do not resolve, so a caller can say why a flame is held to the edge. The
 * files are read once per reader.
 */
export function outlineReader(root: string | undefined): (source: SpriteSource | undefined) => boolean | null {
  const texts = new Map<string, string | null>();
  const read = (rel: string): string | null => {
    if (root === undefined) return null;
    if (!texts.has(rel)) {
      try {
        texts.set(rel, readFileSync(join(root, rel), 'utf8'));
      } catch {
        texts.set(rel, null);
      }
    }
    return texts.get(rel) ?? null;
  };
  return (source) => {
    if (source === undefined) return false;
    const at = /^(.+):(\d+)$/.exec(source.manifest);
    const manifest = at === null ? null : read(at[1]!);
    const spec = read(source.spec);
    if (at === null || manifest === null || spec === null) return null;
    try {
      const line = JSON.parse(manifest.split('\n')[Number(at[2]) - 1] ?? '') as { name?: unknown; spec?: unknown };
      if (line.spec !== undefined && line.spec !== source.spec) return null;
      const entries = ((JSON.parse(spec) as { entries?: { name?: unknown; outline?: unknown }[] }).entries ?? []).filter((e) => e.name === line.name);
      return entries.length === 0 ? null : entries.some((e) => e.outline === false);
    } catch {
      return null;
    }
  };
}

/**
 * The sprites `kit:ink` and the check cover: density 4, and neither seamless ground (`tiles/`) nor an animal (`creatures/`, pick C of 31.10),
 * nor one whose spec entry asked for no outline (`noOutline`, see `outlineReader`).
 */
export function inkSprites(sprites: KitFile['kit']['sprites'], noOutline: (source: SpriteSource | undefined) => boolean | null = () => false): [string, { file: string; w: number; h?: number; cols?: number; frames?: number }][] {
  return Object.entries(sprites).filter(([name, s]) => s.density === 4 && !name.startsWith('tiles/') && !name.startsWith('creatures/') && noOutline(s.source) !== true);
}

/** The repository root, which a sprite's `source` paths start from. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Apply the pass in place to the kit at `kitDir`. Returns the files it changed. */
export function inkKit(kitDir: string, root = ROOT): string[] {
  const kit = JSON.parse(readFileSync(join(kitDir, 'kit.json'), 'utf8')) as KitFile;
  const changed: string[] = [];
  for (const [, s] of inkSprites(kit.kit.sprites, outlineReader(root))) {
    const path = join(kitDir, s.file);
    const before = readFileSync(path);
    const after = applyInk(before, s.w, s.cols === undefined ? undefined : s.h);
    if (!PNG.sync.read(before).data.equals(PNG.sync.read(after).data)) {
      writeFileSync(path, after);
      changed.push(s.file);
    }
  }
  return changed;
}

function runCli(args: readonly string[]): void {
  if (args[0] === undefined) {
    process.stderr.write('Name the kit folder: pnpm kit:ink content/kit/<your-handle> (content/kit/core for the core art). Nothing was changed.\n');
    process.exitCode = 2;
    return;
  }
  const dir = resolve(args[0]);
  const changed = inkKit(dir);
  process.stdout.write(`${changed.length} sprite(s) changed${changed.length > 0 ? `: ${changed.join(', ')}` : ''}\n`);
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) runCli(process.argv.slice(2));
