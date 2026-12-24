/**
 * The soft dark patch under the player's feet in a room, so the figure stands on the boards and does not float over them (the valley has its own: painted.ts stepContact). One texture for
 * every room, made once; it lies on the floor's layer, under the night's shade, and moves only when the body does. A keeper needs none: the counter hides their feet.
 */
import * as Phaser from 'phaser';

const KEY = 'fx-room-contact';
/** The texture's size: a radial fall drawn wide, so it is smooth at any size it is laid at. */
const TEX = { w: 64, h: 16 } as const;
/** Half its width and half its height, as shares of the figure's height: a little wider than the feet of a body that stands. */
const WIDE = 0.23;
const HIGH = 0.07;
/** How far its middle lies over the front sole, a share of the figure's height: from the side the far foot stands higher on the screen, and the patch touches both. */
const UP = 0.02;
/** How dark its middle is; from CORE of the way out it falls to nothing at the edge. */
export const CONTACT_ALPHA = 0.6;
const CORE = 0.35;
/** On the floor, over its rug and the light on it, under everything that stands. */
export const CONTACT_DEPTH = 1.6;

/** The patch under a figure `tall` world units high. */
export function contactSize(tall: number): { w: number; h: number } {
  return { w: 2 * WIDE * tall, h: 2 * HIGH * tall };
}

/** How far over its sheet's bottom edge a figure's soles are drawn, world units, at `scale` units a sheet pixel. */
export function solesUp(rows: { bottom: number; h: number }, scale: number): number {
  return (rows.h - 1 - rows.bottom) * scale;
}

/** The share of the full darkness at `r` of the way from the middle (0) to the edge (1). */
export function contactFall(r: number): number {
  const t = Math.min(1, Math.max(0, (r - CORE) / (1 - CORE)));
  return 1 - t * t * (3 - 2 * t);
}

export function roomContact(scene: Phaser.Scene, tall: number, ink: number): Phaser.GameObjects.Image {
  if (!scene.textures.exists(KEY)) {
    const tex = scene.textures.createCanvas(KEY, TEX.w, TEX.h)!;
    const ctx = tex.getContext();
    const img = ctx.createImageData(TEX.w, TEX.h);
    for (let y = 0; y < TEX.h; y++) {
      for (let x = 0; x < TEX.w; x++) {
        const r = Math.hypot((2 * (x + 0.5)) / TEX.w - 1, (2 * (y + 0.5)) / TEX.h - 1);
        img.data.set([255, 255, 255, Math.round(255 * contactFall(r))], (y * TEX.w + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
    // a canvas upload puts the game's own nearest filter back, so the smooth one is set after it
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
  const { w, h } = contactSize(tall);
  return scene.add.image(0, 0, KEY).setOrigin(0.5, 0.5 + UP / (2 * HIGH)).setDisplaySize(w, h).setTint(ink).setAlpha(CONTACT_ALPHA).setDepth(CONTACT_DEPTH);
}
