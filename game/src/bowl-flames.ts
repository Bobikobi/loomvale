import type Phaser from 'phaser';
import { prepareFlameSheet } from './flame-sheets';
import { CAMPFIRE_SPLIT, EFFECTS, frameAt } from './effects';
import { FIRE_ANSWER_LOOK, hissOf } from './fire-answer';
import { toward } from './rain-core';

/**
 * The fire in a stone fire bowl burns: with motion on, the camp fire's own loop (its flame rows, without the logs) stands in the bowl in place of the drawn flame's tips. The bowl is
 * then shown from its back rim down, so the drawn flame's heart stays inside it, behind the loop. With motion off the picture shows whole, as drawn.
 * Rain presses the flame down as it does the camp fire's, by half as much; its light on the ground stays (the look lead and the manager, 24.12).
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
  /** the rain the flame answers now, 0 to 1, eased as the camp fire's answer is, and when it was last eased */
  wet: number;
  at: number;
}

/** A bowl's flame takes this share of the camp fire's own answer to rain (FIRE_ANSWER_LOOK): at the whole of it the flame read as a bowl of embers. */
export const BOWL_RAIN = 0.5;
/** A bowl's crackle beside the camp fire's at the same distance: a smaller fire. */
export const BOWL_CRACKLE = 0.5;

/** The hiss of `rain` (the scene's `rainOnFires`, 0 to 1) on a fire at full wood, as a gain on how near it is: a stone bowl's and the camp's built fire both take the whole of it, so a change here is heard at both. The flame's half of the answer was lost under the rain's own sound (24.12). */
export const bowlHiss = (rain: number): number => hissOf(Math.min(1, Math.max(0, rain)));

/** the rows the flame loses in a full rain: it goes down a row at a time, so its pixels stay whole */
const ROWS_LOST = Math.round(CAMPFIRE_SPLIT.row * FIRE_ANSWER_LOOK.rainHeight * BOWL_RAIN);
/** the pressed flames' sheet: a row of the loop's frames for each row lost. `fx-` keeps it out of the night pool's bodies, as the loop's own sheet is */
export const WET_KEY = 'fx-bowl-wet';
const wetFrame = (lost: number, n: number): string => `wet-${lost}-${n}`;

/** How big the flame stands when it has lost `lost` rows: its width goes with its height, by whole pixels on both sides of the middle. */
export function wetSize(lost: number): { w: number; h: number } {
  const [w] = EFFECTS.campfire.frame;
  return { w: 2 * Math.round((w * (1 - (FIRE_ANSWER_LOOK.rainWidth * BOWL_RAIN * lost) / ROWS_LOST)) / 2), h: CAMPFIRE_SPLIT.row - lost };
}

/** Bakes every pressed flame once, at the first rain a burning bowl sees: the loop's flame rows by nearest pixel, each in a cell of the dry flame's size on its foot and middle, so the sprite and its copy over the night never change size. */
function bakeWet(flame: Phaser.GameObjects.Sprite): boolean {
  const { textures } = flame.scene;
  if (textures.exists(WET_KEY)) return true;
  const { frames, frame: [w], texture } = EFFECTS.campfire;
  const row = CAMPFIRE_SPLIT.row;
  const sheet = textures.createCanvas(WET_KEY, w * frames, row * ROWS_LOST);
  if (!sheet) return false;
  const g = sheet.getContext();
  g.imageSmoothingEnabled = false;
  for (let lost = 1; lost <= ROWS_LOST; lost++) {
    const size = wetSize(lost);
    for (let n = 0; n < frames; n++) {
      const from = textures.get(texture).get(n);
      g.drawImage(from.source.image as CanvasImageSource, from.cutX, from.cutY, w, row, n * w + (w - size.w) / 2, lost * row - size.h, size.w, size.h);
      sheet.add(wetFrame(lost, n), 0, n * w, (lost - 1) * row, w, row);
    }
  }
  sheet.refresh();
  prepareFlameSheet(sheet);
  sheet.setFilter(1); // Phaser.Textures.FilterMode.NEAREST: this file takes Phaser's types only
  return true;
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
  prepareFlameSheet(flame.texture);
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
  const bowl = { post, flame, phase: seed % (EFFECTS.campfire.frames * EFFECTS.campfire.ms), wet: 0, at: 0 };
  stepBowl(bowl, 0, motion, 0);
  return bowl;
}

/** The loop's frame at the scene clock `now`, shown while its post is and motion is on (a player may turn it off as they play): else the post shows its whole picture. The post stands by its foot, so the shorter frame moves nothing. `rain` is the scene's `rainAir`, 0 to 1. */
export function stepBowl(b: BurningBowl, now: number, motion: boolean, rain: number): void {
  const shown = motion && b.post.visible;
  if (b.flame.visible !== shown) b.flame.setVisible(shown);
  const frame = motion ? BARE : '__BASE';
  if (b.post.frame.name !== frame) b.post.setFrame(frame);
  if (!shown) return;
  b.wet = toward(b.wet, Math.min(1, Math.max(0, rain)), Math.max(0, now - b.at) / FIRE_ANSWER_LOOK.easeMs);
  b.at = now;
  const lost = Math.round(ROWS_LOST * b.wet);
  const pressed = lost > 0 && bakeWet(b.flame);
  const n = frameAt(EFFECTS.campfire, now + b.phase) ?? 0;
  const key = pressed ? WET_KEY : EFFECTS.campfire.texture;
  const name = pressed ? wetFrame(lost, n) : flameFrame(n);
  if (b.flame.texture.key !== key) b.flame.setTexture(key, name);
  else if (b.flame.frame.name !== name) b.flame.setFrame(name);
}
