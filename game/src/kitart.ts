/**
 * Kit art on two grids (NEXT 15): a sprite of density 1 has 16 art pixels per tile, one of density 4 has 64.
 * The world keeps 16 units per tile, so a density-4 image is shown at a quarter scale: its base scale is
 * 1 / density. Every kit image and sprite the scenes make goes through here, and every later scale write
 * (a sway, a squash, a fall) is relative to that base, or a density-4 sprite would grow fourfold.
 */
import type * as Phaser from 'phaser';
import { app } from './app';
import { type ClipSprite, type CreatureSprite, isGaitSheet } from './clips';
import { BODY_ART_PX, bottomRow, feetBelowAnchor, topRow, isBodyPath } from './contact';
import { BASE_FRAME } from './figure-base';
import { untorched } from './held-torch';
import { castFactor, groundFit } from './painted-scale';
import { standingFrame } from './work';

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
 * sprite drawn to its feet, the ground point a stride sheet (tools/anim/anim.json `frame.anchor`) or a clip (kit `clip.anchor`, #742) names for one with room below.
 * A person's body on a painted land is drawn at `BODY_ART_PX` of the kit's native size (16.12) and its ground point stands over the drawn feet, so it is not the sole: given the sprite,
 * the origin moves up the sheet by the rows between the point and the sole times what the smaller body gives back, which keeps her sole where the native body stood it (the body's box and the cast
 * bands were set to that row).
 */
export function footOrigin(ref: string, spr?: Art): number {
  const info = app.bundle?.sprites[ref] as ClipSprite | undefined;
  const anchor = info?.stride?.anchor ?? info?.clip?.anchor;
  if (!info || !anchor) return 1;
  const body = spr && bodyOf(ref) < 1 ? feetRowsOf(spr.texture.key, spr.texture) * (1 / bodyOf(ref) - 1) : 0;
  return (anchor[1] - body) / info.h;
}

/** The share of the native size a person's body is drawn at on a painted land (`BODY_ART_PX`), 1 for every other sprite and on the pixel ground. */
export function bodyOf(ref: string): number {
  // a torch copy of a sheet (held-torch.ts) is the body of the sheet it was made from
  const k = untorched(ref);
  return castFactor.has(k) && isBodyPath(k.slice(k.indexOf(':') + 1)) ? BODY_ART_PX : 1;
}

// per sheet: the rows its standing frame is drawn on, read once from the pixels
const standRows = new WeakMap<Phaser.Textures.Texture, { top: number; bottom: number; h: number }>();

/** The first and the last opaque row of a sheet's standing frame and the frame's height, in the texture's own rows (-1 when the frame is empty), read once per texture. */
export function standingRows(tex: Phaser.Textures.Texture): { top: number; bottom: number; h: number } {
  let rows = standRows.get(tex);
  if (rows === undefined) {
    const f = tex.get(standingFrame(app.bundle?.sprites[tex.key], BASE_FRAME));
    const c = document.createElement('canvas');
    c.width = f.cutWidth;
    c.height = f.cutHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, c.width, c.height, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const at = (_: number, x: number, y: number): number => px[(y * c.width + x) * 4 + 3] ?? 0;
    rows = { top: topRow(0, c.width, c.height, at), bottom: bottomRow(0, c.width, c.height, at), h: c.height };
    standRows.set(tex, rows);
  }
  return rows;
}

/** The rows from a sprite's ground point down to its drawn sole in its standing frame, in sheet rows (0 for a sheet that names no ground point), read once per texture. */
function feetRowsOf(key: string, tex: Phaser.Textures.Texture): number {
  const info = app.bundle?.sprites[key] as ClipSprite | undefined;
  const anchor = info?.stride?.anchor ?? info?.clip?.anchor;
  if (!info || !anchor) return 0;
  const { bottom, h } = standingRows(tex);
  return feetBelowAnchor(bottom, (anchor[1] / info.h) * h);
}

/**
 * How far under its ground point a figure's feet are drawn standing, in world units at the sprite's size; 0 for a sheet that names no ground point (its bottom edge
 * is the point). One frame of the sheet, the one it rests on, so neither a stride's lifted foot nor a knock's jump in a clip moves it.
 */
export function feetBelow(spr: Art): number {
  const rows = feetRowsOf(spr.texture.key, spr.texture);
  // a person's body on a painted land has its origin lifted (footOrigin), so its drawn sole stands where the native body's did: the same rows over the smaller body's row height
  return rows === 0 ? 0 : (rows * spr.displayHeight) / spr.frame.cutHeight / bodyOf(spr.texture.key);
}

/**
 * How tall a sheet draws its standing figure, in world units at the size a sprite shows it with no effect on it (a squash or a stretch does not count): from the drawn sole's row to the highest row. 0 for a sheet
 * that names no ground point: `feetBelow` has not read its pixels, and this reads none for it.
 */
export function standingTall(ref: string, tex: Phaser.Textures.Texture): number {
  const info = app.bundle?.sprites[ref] as ClipSprite | undefined;
  if (!info?.stride?.anchor && !info?.clip?.anchor) return 0;
  const { top, bottom } = standingRows(tex);
  return top < 0 || bottom <= top ? 0 : (bottom - top) * baseScale(ref);
}

/** `feetBelow` of a sheet that is not on a sprite now, at the size a sprite shows it with no effect on it: where a walking figure will stand. */
export function feetBelowSheet(ref: string, tex: Phaser.Textures.Texture): number {
  return (feetRowsOf(ref, tex) * baseScale(ref)) / bodyOf(ref);
}

/** The factor a clip sheet shows at on top of its density (kit `clip.fit_permille`, #742; a creature's sheet names it on `creature_clip`, one value per sheet; a painted land names one for a 16 px person, painted-scale.ts): 1 for every other texture. */
export function fitOf(ref: string): number {
  const info = app.bundle?.sprites[ref] as (ClipSprite & CreatureSprite & { stand_fit_permille?: number }) | undefined;
  return (info?.clip?.fit_permille ?? info?.creature_clip?.fit_permille ?? info?.stand_fit_permille ?? 1000) / 1000;
}

/** Whether this texture is a sheet she walks by (clips.ts isGaitSheet). */
export function showsGait(ref: string): boolean {
  return isGaitSheet(app.bundle?.sprites[ref]);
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

/** The lamps a sprite's picture draws (its content entry's `emitters`): the night pool lights each, and does not light the post that carries them (world.ts). */
export function lampsOf(ref: string): readonly { at: [number, number]; foot: number }[] {
  return entryOf(ref)?.emitters?.filter((e) => e.row === 'lamp') ?? [];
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
  return retexAt(o, ref, frame, baseScale(ref) * (o.getData('ground') ? groundFit(ref) : 1));
}

/** `retex` at a base scale the caller names: a room draws a sheet the valley shows reduced at the size it is drawn for. */
export function retexAt<T extends Art>(o: T, ref: string, frame: string | number | undefined, b: number): T {
  const old = baseOf(o);
  const rx = o.scaleX / old;
  const ry = o.scaleY / old;
  o.setTexture(ref, frame);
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
