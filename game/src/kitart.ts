/**
 * Kit art on two grids (NEXT 15): a sprite of density 1 has 16 art pixels per tile, one of density 4 has 64.
 * The world keeps 16 units per tile, so a density-4 image is shown at a quarter scale: its base scale is
 * 1 / density. Every kit image and sprite the scenes make goes through here, and every later scale write
 * (a sway, a squash, a fall) is relative to that base, or a density-4 sprite would grow fourfold.
 */
import type * as Phaser from 'phaser';
import { app } from './app';
import type { ClipSprite, CreatureSprite } from './clips';
import { groundFit } from './painted-scale';

type Art = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

/** Art pixels per tile side of a kit sprite (1 or 4); 1 for anything the bundle does not name, such as the fx textures. */
export function densityOf(ref: string): number {
  // a leaning sprite's sheared copy (swaymask.ts) is drawn at the density of the picture it was made from
  return app.bundle?.sprites[ref.replace(/~mask$/, '')]?.density ?? 1;
}

/** A kit sprite's size in world units (a frame's w x h at its density), or undefined for one the bundle lacks. */
export function unitOf(ref: string): { w: number; h: number } | undefined {
  const info = app.bundle?.sprites[ref];
  return info && { w: info.w / info.density, h: info.h / info.density };
}

/**
 * Where the feet stand in a sprite's frame, as a share of its height, for the sprite's origin: the bottom row (1) for a
 * sprite drawn to its feet, the ground point a stride sheet (tools/anim/anim.json `frame.anchor`) or a clip names for one with room below.
 */
export function footOrigin(ref: string): number {
  const info = app.bundle?.sprites[ref] as ClipSprite | undefined;
  // a stride sheet names its ground point, and so does a clip (kit `clip.anchor`, #742)
  const anchor = info?.stride?.anchor ?? info?.clip?.anchor;
  return info && anchor ? anchor[1] / info.h : 1;
}

/** The factor a clip sheet shows at on top of its density (kit `clip.fit_permille`, #742; a creature's sheet names it on `creature_clip`, one value per sheet; a painted land names one for a 16 px person, painted-scale.ts): 1 for every other texture. */
export function fitOf(ref: string): number {
  const info = app.bundle?.sprites[ref] as (ClipSprite & CreatureSprite & { stand_fit_permille?: number }) | undefined;
  return (info?.clip?.fit_permille ?? info?.creature_clip?.fit_permille ?? info?.stand_fit_permille ?? 1000) / 1000;
}

/** The scale an image of this texture shows at with no effect on it. */
export function baseScale(ref: string): number {
  return fitOf(ref) / densityOf(ref);
}

/** The sheet pixels the texture shows per world unit as drawn: its density, less the clip's fit. What the shadow layer measures a figure by. */
export function drawnDensity(ref: string): number {
  return densityOf(ref) / fitOf(ref);
}

/** The base scale an object was given, 1 for one that never was. */
export function baseOf(o: Phaser.GameObjects.GameObject): number {
  return (o.getData('base') as number | undefined) ?? 1;
}

/** The bundle's entry of a sprite or of its leaning sheared copy (swaymask.ts). */
const entryOf = (ref: string) => app.bundle?.sprites[ref.replace(/~mask$/, '')];

/**
 * A kit piece that is a light itself (a flame, a lamp's lit glass: the bundle marks it `emissive`, its mask lies beside its sheet): on a painted land's base it keeps its own
 * brightness at night, as under the standard's night shade.
 */
export function selfLit(ref: string): boolean {
  return entryOf(ref)?.emissive === true;
}

/** The lamp a sprite's picture draws (its content entry's `emitters`), or undefined: the night pool lights it, and does not light the post that carries it (world.ts). */
export function lampOf(ref: string): { at: [number, number]; foot: number } | undefined {
  return entryOf(ref)?.emitters?.find((e) => e.row === 'lamp');
}

/**
 * Where a sprite's lamp stands in the world, for a sprite drawn with its frame's bottom middle at (`cx`, `bottom`): the point its pool falls on and how far over it the light
 * is. `frame` is the frame's width and height in its own pixels, `density` how many of them a world unit holds, `flipped` a picture shown mirrored.
 */
export function lampPoint(lamp: { at: readonly [number, number]; foot: number }, frame: { w: number; h: number; density: number }, cx: number, bottom: number, flipped = false): { x: number; y: number; head: number } {
  const dx = (lamp.at[0] - frame.w / 2) / frame.density;
  return { x: cx + (flipped ? -dx : dx), y: bottom - (frame.h - lamp.foot) / frame.density, head: (lamp.foot - lamp.at[1]) / frame.density };
}

/** Whether a kit piece takes the hour's light through the lights pipeline: only on the painted base (painted.ts `lightKit`), only a piece of the bundle, never a light itself. */
export function takesHour(ref: string): boolean {
  return !!app.painted?.baseMode && !!app.bundle?.sprites[ref] && !selfLit(ref);
}

/** Gives an image or sprite its base scale from its texture; on the painted base, a piece made after the mount lit its first ones takes the hour's light at once. */
export function adopt<T extends Art>(o: T): T {
  const b = baseScale(o.texture.key);
  o.setData('base', b);
  o.setScale(b);
  if (o.scene?.lights?.active && takesHour(o.texture.key)) o.setLighting(true);
  return o;
}

export function kitImage(scene: Phaser.Scene, x: number, y: number, ref: string, frame?: string | number): Phaser.GameObjects.Image {
  return adopt(scene.add.image(x, y, ref, frame));
}

export function kitSprite(scene: Phaser.Scene, x: number, y: number, ref: string, frame?: string | number): Phaser.GameObjects.Sprite {
  return adopt(scene.add.sprite(x, y, ref, frame));
}

/** Marks an image as a find lying on the ground: it is drawn at the ground's share of its size (painted-scale.ts groundFit), through every swap of its texture. */
export function layOnGround<T extends Art>(o: T): T {
  o.setData('ground', true);
  const b = baseScale(o.texture.key) * groundFit(o.texture.key);
  o.setData('base', b);
  o.setScale(b);
  return o;
}

/** Swaps the texture and keeps whatever effect the scale carries (a squash, a breath) on the new base. */
export function retex<T extends Art>(o: T, ref: string, frame?: string | number): T {
  const old = baseOf(o);
  const rx = o.scaleX / old;
  const ry = o.scaleY / old;
  o.setTexture(ref, frame);
  const b = baseScale(ref) * (o.getData('ground') ? groundFit(ref) : 1);
  o.setData('base', b);
  o.setScale(rx * b, ry * b);
  return o;
}

/** A scale relative to the base: `rel(o, 1)` is at rest, `rel(o, 0.92)` a squash. Also the value a scale tween aims at. */
export function rel(o: Phaser.GameObjects.GameObject, sx: number, sy = sx): { x: number; y: number } {
  const b = baseOf(o);
  return { x: sx * b, y: sy * b };
}

/** Writes a relative scale. */
export function setRel<T extends Art>(o: T, sx: number, sy = sx): T {
  const s = rel(o, sx, sy);
  o.setScale(s.x, s.y);
  return o;
}

/** Draws a frame onto a canvas texture at a scale, nearest-neighbour: a density-1 tile at 4x on a 4 px per unit canvas. */
export function drawScaled(tex: Phaser.Textures.CanvasTexture, ref: string, frame: string | number | undefined, x: number, y: number, scale: number): void {
  const f = tex.manager.getFrame(ref, frame);
  if (!f) return;
  const cut = f.canvasData as { x: number; y: number };
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(f.source.image as CanvasImageSource, cut.x, cut.y, f.cutWidth, f.cutHeight, x, y, f.cutWidth * scale, f.cutHeight * scale);
}
