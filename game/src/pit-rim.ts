/**
 * The pit at night. Its hole is lost in the dark (GAME_RULES G30), but the rule a player avoids it by is that it lies where the floor is broken, so the broken rim stays drawn. One picture
 * is made of the pit's own: the rim at RIM_NIGHT of its strength, everything inside at the hole's. Nothing is drawn anew and nothing more is drawn a frame: the sprite changes its picture at dusk.
 */
import type Phaser from 'phaser';

/** how much of the hole shows at night, as before */
export const HOLE_NIGHT = 0.12;
/** how much of the broken rim shows at night (the owner's to judge) */
export const RIM_NIGHT = 0.6;
/** how deep the rim goes in from the drawing's own edge, art px: its dark outline and the broken earth behind it */
export const RIM_PX = 5;

/** The alpha of every pixel of the night's picture, from the day's rgba: 0 where nothing is drawn, the rim's share within RIM_PX of the drawing's edge, the hole's share further in. */
export function rimAlpha(rgba: ArrayLike<number>, w: number, h: number, rim = RIM_NIGHT, hole = HOLE_NIGHT): Uint8ClampedArray {
  const there = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3]! > 0;
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!there(x, y)) continue;
    let edge = false;
    for (let dy = -RIM_PX; dy <= RIM_PX && !edge; dy++) for (let dx = -RIM_PX; dx <= RIM_PX && !edge; dx++) {
      // the picture's own border is no edge of the hole: a rim cut by it is still inside
      if (dx * dx + dy * dy <= RIM_PX * RIM_PX && x + dx >= 0 && x + dx < w && !there(x + dx, y + dy)) edge = true;
    }
    out[y * w + x] = Math.round(rgba[(y * w + x) * 4 + 3]! * (edge ? rim : hole));
  }
  return out;
}

/** The key of the pit's picture for the night, made once from the day's; undefined while the day's picture is not there to read. */
export function nightPit(textures: Phaser.Textures.TextureManager, key: string): string | undefined {
  const made = `${key}:night`;
  if (textures.exists(made)) return made;
  const src = textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const tex = src.width > 0 ? textures.createCanvas(made, src.width, src.height) : null;
  if (!tex) return undefined;
  const ctx = tex.getContext();
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, src.width, src.height);
  rimAlpha(img.data, src.width, src.height).forEach((a, i) => { img.data[i * 4 + 3] = a; });
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return made;
}
