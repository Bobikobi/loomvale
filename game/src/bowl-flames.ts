import type Phaser from 'phaser';
import { CAMPFIRE_SPLIT, EFFECTS, frameAt } from './effects';
import { FIRE_ANSWER_LOOK } from './fire-answer';
import { RAIN_TRIAL } from './painted-rain';

/**
 * The fire in a stone fire bowl burns: with motion on, the camp fire's own loop (its flame rows, without the logs) stands in the bowl in place of the drawn flame's tips. The bowl is
 * then shown from its back rim down, so the drawn flame's heart stays inside it, behind the loop. With motion off the picture shows whole, as drawn.
 */
export interface BowlFlame {
  /** the first row of the picture that stays: the bowl's back rim */
  rim: number;
  /** the row the flame stands on, and the column of its middle, in the picture's pixels */
  foot: number;
  mid: number;
}

export const BOWL_FLAMES: Readonly<Record<string, BowlFlame>> = {
  'core/base-kit:props/lantern_post_stone': { rim: 61, foot: 74, mid: 32 },
  'core/base-kit:props/lantern_post_stone_b': { rim: 81, foot: 88, mid: 32 },
  'core/base-kit:props/lantern_post_stone_c': { rim: 75, foot: 86, mid: 34 },
};

/** Screen pixels to a world unit at the painted valley's view on a 1920 x 1080 screen. */
const VIEW = 12;

/**
 * The loop's scale in a bowl drawn at `post`: a whole number of screen pixels to each of its own at the full view, the one nearest a tenth over the bowl's (a flame of the bowl's own
 * pixel size left both sides of the coals bare). Between two whole numbers some of its pixels stood wider than their neighbours, and the pattern jumped from frame to frame (the look lead, 22.12).
 */
export const flameScale = (post: number): number => Math.max(1, Math.round(post * 1.1 * VIEW)) / VIEW;

/** A post whose bowl burns: the post, the loop's sprite over it and where in the loop it starts. */
export interface BurningBowl {
  post: Phaser.GameObjects.Image;
  flame: Phaser.GameObjects.Sprite;
  phase: number;
}

/** TRIAL, never lands: `?torchr=50|100` gives that share (percent) of the camp fire's own answer to a full rain. */
const TORCH = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('torchr') ?? 0) / 100;
const TORCH_MS = 6000;

/** The loop's flame rows drawn again at a whole number of pixels, by nearest pixel: shorter and narrower, every pixel the flame's own size. */
function wetFrame(flame: Phaser.GameObjects.Sprite, n: number, wet: number): string {
  const tex = flame.scene.textures;
  const from = tex.get(EFFECTS.campfire.texture).get(n);
  const w = 2 * Math.round((from.cutWidth * (1 - FIRE_ANSWER_LOOK.rainWidth * wet)) / 2);
  const h = Math.round(CAMPFIRE_SPLIT.row * (1 - FIRE_ANSWER_LOOK.rainHeight * wet));
  const key = `bowl-wet-${w}x${h}-${n}`;
  if (!tex.exists(key)) {
    const g = tex.createCanvas(key, w, h)!;
    const c = g.getContext();
    c.imageSmoothingEnabled = false;
    c.drawImage(from.source.image as CanvasImageSource, from.cutX, from.cutY, from.cutWidth, CAMPFIRE_SPLIT.row, 0, 0, w, h);
    g.setFilter(1);
    g.refresh();
    // the frame's own name: the copy over the night's pool keys its cut by it (flame-over.ts)
    g.add(key, 0, 0, 0, w, h);
  }
  return key;
}

const BARE = 'bowl-bare';
const flameFrame = (n: number): string => `flame-${n}`;

/** A window of a texture's frame as a frame of its own. A texture's first added frame becomes the one it shows when none is named, so the whole picture is put back as that. */
function addWindow(tex: Phaser.Textures.Texture, name: string, of: Phaser.Textures.Frame, y: number, h: number): void {
  if (tex.has(name)) return;
  const first = tex.firstFrame;
  tex.add(name, of.sourceIndex, of.cutX, of.cutY + y, of.cutWidth, h);
  tex.firstFrame = first;
}

/** Lights the bowl of `post` when its picture is a fire bowl; undefined for any other piece, or while the loop's sheet is not there. `make` gives the loop's sprite (effect-layer.ts). */
export function burnBowl(post: Phaser.GameObjects.Image, make: () => Phaser.GameObjects.Sprite | undefined, seed: number, motion: boolean): BurningBowl | undefined {
  const at = BOWL_FLAMES[post.texture.key];
  const flame = at && make();
  if (!at || !flame) return undefined;
  const whole = post.texture.get('__BASE');
  addWindow(post.texture, BARE, whole, at.rim, whole.cutHeight - at.rim);
  for (let n = 0; n < EFFECTS.campfire.frames; n++) addWindow(flame.texture, flameFrame(n), flame.texture.get(n), 0, CAMPFIRE_SPLIT.row);
  const side = (at.mid - whole.cutWidth / 2) * post.scaleX;
  flame
    .setFrame(flameFrame(0))
    .setOrigin(0.5, 1)
    .setFlipX(post.flipX)
    .setScale(flameScale(post.scaleX), flameScale(post.scaleY))
    .setPosition(post.x + (post.flipX ? -side : side), post.y - (whole.cutHeight - at.foot) * post.scaleY)
    .setDepth(post.depth + 0.01);
  const bowl = { post, flame, phase: seed % (EFFECTS.campfire.frames * EFFECTS.campfire.ms) };
  stepBowl(bowl, 0, motion);
  return bowl;
}

/** The loop's frame at the scene clock `now`, shown while its post is and motion is on (a player may turn it off as they play): else the post shows its whole picture. The post stands by its foot, so the shorter frame moves nothing. */
export function stepBowl(b: BurningBowl, now: number, motion: boolean): void {
  const shown = motion && b.post.visible;
  if (b.flame.visible !== shown) b.flame.setVisible(shown);
  const frame = motion ? BARE : '__BASE';
  if (b.post.frame.name !== frame) b.post.setFrame(frame);
  if (!shown) return;
  const n = frameAt(EFFECTS.campfire, (RAIN_TRIAL ? TORCH_MS : now) + b.phase) ?? 0;
  if (TORCH > 0) {
    const key = wetFrame(b.flame, n, TORCH);
    if (b.flame.texture.key !== key) b.flame.setTexture(key, key).setOrigin(0.5, 1);
    return;
  }
  const name = flameFrame(n);
  if (b.flame.frame.name !== name) b.flame.setFrame(name);
}
