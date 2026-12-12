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
