import Phaser from 'phaser';

import { AIR_PREFIX } from './idle-air';

/**
 * The light on a thing just made, on a painted land: one smooth fall from its heart to its edge, at the reach and near the levels of the three stepped discs the pixel world draws
 * (`fx-glow`). Stretched over the painting the discs read as squares (light on the ground is drawn smooth: DECISIONS 2026-12-14).
 */
export const MADE_LIGHT = `${AIR_PREFIX}made`;
/** px across; it is drawn over `MADE_LIGHT_SPAN` world units, about the painting's own pixels at the usual zoom */
const SIZE = 256;
/** its colour: the warm yellow of the discs' heart (world.ts PALETTE, yellow over gold) */
const RGB = [244, 205, 86] as const;
/** world units across: the 25 px disc at the doubled size the success light is given */
export const MADE_LIGHT_SPAN = 50;

/** The light's share at `r`, 0 at the heart and 1 at the edge: level at both ends, so neither shows as a ring. */
export function madeLightAt(r: number): number {
  const t = Math.min(1, Math.max(0, r));
  return 0.42 * (1 - t * t * (3 - 2 * t));
}

/** What its heart gives the red channel, of 1. */
export const MADE_LIGHT_RED = (RGB[0] / 255) * madeLightAt(0);

/** The light's texture, made once a scene's texture store. */
export function madeLight(scene: Phaser.Scene): string | undefined {
  if (scene.textures.exists(MADE_LIGHT)) return MADE_LIGHT;
  const tex = scene.textures.createCanvas(MADE_LIGHT, SIZE, SIZE);
  if (!tex) return undefined;
  const g = tex.getContext();
  const img = g.createImageData(SIZE, SIZE);
  const half = SIZE / 2;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      img.data.set([...RGB, Math.round(255 * madeLightAt(Math.hypot(x + 0.5 - half, y + 0.5 - half) / half))], i);
    }
  }
  g.putImageData(img, 0, 0);
  tex.refresh();
  // after the upload, which sets the game's own nearest filter again
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return MADE_LIGHT;
}
