/**
 * One decode per PNG per process. The checks (kit.json against the sheet, the colour measure, the holes)
 * each read the same sheets, and the redrawn clip sheets are large, so reading each file once is most of what
 * keeps `pnpm check` and every test that assembles the content quick. A file that changes on disk is read again.
 *
 * What says a file is the same is its bytes, never its modification time and size: a file system stamps a write with a coarse clock
 * (a jiffy, 1 to 4 ms), so a picture rewritten in place with the same size inside one tick keeps its stamp, and a stamp-keyed cache
 * served the old decode (a flake in `kit-ink.test.ts`, 13.12). Every call reads the bytes (a page-cache hit) and hashes them; the
 * decode, the expensive part, is done once per content.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';

/**
 * The decode itself, shared by content: a test world copies the whole kit into a new folder each time, and keying the decode by
 * path alone kept one more full set of decoded sheets (about 200 MB of off-heap buffers, never freed) per world, which grew a
 * vitest worker to several GB. Copies of one picture at any path are one decode.
 */
const byContent = new Map<string, PNG>();

const derived = new WeakMap<object, Map<string, unknown>>();
/**
 * What a check works out from one decoded picture, kept on that picture: the decode is shared by content (above), so every copy of a
 * picture a test world makes is the same object, and a pixel measure is done once per picture and the arguments that change its
 * answer (`key`), not once per world. It frees with the picture. A decoded picture is read-only; one a caller changes in place
 * and asks about again gets the first answer, so a changed drawing is a new picture.
 */
export function derivedOf<T>(owner: object, key: string, compute: () => T): T {
  let byKey = derived.get(owner);
  if (byKey === undefined) {
    byKey = new Map();
    derived.set(owner, byKey);
  }
  if (!byKey.has(key)) byKey.set(key, compute());
  return byKey.get(key) as T;
}

/** The decoded PNG at `abs`; throws as `PNG.sync.read` does when the file is missing or not a PNG. */
export function readPng(abs: string): PNG {
  const bytes = readFileSync(abs);
  const digest = createHash('sha1').update(bytes).digest('hex');
  let png = byContent.get(digest);
  if (png === undefined) {
    png = PNG.sync.read(bytes);
    byContent.set(digest, png);
  }
  return png;
}

/** The distinct opaque-or-partly-opaque colours of a picture, each as `r * 65536 + g * 256 + b`, and how many pixels are half-transparent. */
export function packedColors(data: Uint8Array | Buffer): { colors: Set<number>; soft: number } {
  const found = derivedOf(data, 'packedColors', () => packedColorsOf(data));
  return { colors: new Set(found.colors), soft: found.soft };
}

function packedColorsOf(data: Uint8Array | Buffer): { colors: Set<number>; soft: number } {
  const colors = new Set<number>();
  let soft = 0;
  let last = -1;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]!;
    if (alpha === 0) continue;
    if (alpha !== 255) soft++;
    const packed = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    if (packed === last) continue; // runs of one colour are common in drawn art
    last = packed;
    colors.add(packed);
  }
  return { colors, soft };
}

/** A packed colour as the palette writes it, lower case. */
export function hexOfPacked(packed: number): string {
  return `#${packed.toString(16).padStart(6, '0')}`;
}
