/**
 * A sprite's emissive mask (`<name>_e.png`, beside the sprite, its own size): white where the picture is a light itself, clear elsewhere. The night's pool shows those pixels
 * at their drawn colours (game/src/normal-maps.ts reads the mask); the bundle marks a sprite `emissive` when the file is there. The pixels are the ones drawn in the kit's
 * `fire` ramp (palette.ts CORE_RAMPS): a flame, its embers, a lamp's lit glass.
 */
import { PNG } from 'pngjs';
import { CORE_RAMPS } from './palette';

/** The file of a sprite's mask: `props/lantern_post.png` -> `props/lantern_post_e.png`. */
export function emissiveFileOf(spriteFile: string): string {
  return spriteFile.replace(/\.png$/, '_e.png');
}

const FIRE: ReadonlySet<number> = new Set(CORE_RAMPS.find((r) => r.id === 'fire')!.steps.map((c) => parseInt(c.slice(1), 16)));

/** Which pixels of a picture (RGBA) are drawn in the fire ramp: one byte a pixel, 1 for a flame's. */
export function glowOf(rgba: ArrayLike<number>, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3]! >= 128 && FIRE.has((rgba[i * 4]! << 16) | (rgba[i * 4 + 1]! << 8) | rgba[i * 4 + 2]!)) out[i] = 1;
  return out;
}

/** The mask of a picture: the same size, white and opaque on its glowing pixels, clear on every other. */
export function emissiveMask(src: PNG): PNG {
  const out = new PNG({ width: src.width, height: src.height });
  out.data.fill(0);
  glowOf(src.data, src.width * src.height).forEach((lit, i) => {
    if (lit) out.data.fill(255, i * 4, i * 4 + 4);
  });
  return out;
}

/**
 * What is wrong with a sprite's mask, or undefined: a mask is the sheet's own size, marks exactly the pixels the picture draws in the fire ramp (at least one), and lies beside
 * a piece that carries a normal map (`covered`, normals.ts normalsCover): the night's pool reads a mask with the map, so beside anything else nothing reads it.
 */
export function maskProblem(picture: PNG, mask: PNG, name: string, covered: boolean): string | undefined {
  if (!covered) return `is a mask nothing reads: only a standing piece that carries a normal map (a prop) can be lit by one`;
  if (mask.width !== picture.width || mask.height !== picture.height) return `is ${mask.width}x${mask.height}, its sheet is ${picture.width}x${picture.height}: run pnpm kit:emissive ${name}`;
  const want = glowOf(picture.data, picture.width * picture.height);
  if (!want.includes(1)) return `marks a picture that draws no pixel in the fire ramp: delete it`;
  if (want.some((lit, i) => (mask.data[i * 4 + 3]! >= 128 ? 1 : 0) !== lit)) return `is out of date with its picture: run pnpm kit:emissive ${name}`;
  return undefined;
}

/** What is wrong with a light point of a sprite's `w` x `h` frame, or undefined: it lies in the frame, at or above the row its pool falls on. */
export function emitterProblem(e: { row: string; at: readonly [number, number] | readonly number[]; foot: number }, frame: { w: number; h: number }): string | undefined {
  if (e.at[0]! < frame.w && e.at[1]! < frame.h && e.at[1]! <= e.foot && e.foot <= frame.h) return undefined;
  return `emitter ${e.row} at [${e.at.join(', ')}], foot ${e.foot}: the light lies in the ${frame.w}x${frame.h} frame, at or above its foot`;
}
