/**
 * The doors of a painted land that lead into a room open and close (public #1521). One image per such door lies over its piece, cut from the piece's own sprite and narrowed by
 * door-leaf.ts; at rest (closed) there is no image, the picture is the plate's own pixels, and no frame is worked out for it. The world says which doors want to be open (`want`);
 * a door moves only while it is off its want, and a frame's image changes only when the swing crosses into another frame.
 */
import * as Phaser from 'phaser';
import { FALLBACK_INSIDE, FLOOR_DEPTH, KIT_BASE, LEAF_FRAMES, REVEAL_COLS, ROOM_CUTS, flattenWall, warm, frameOf, glowFrame, insideOf, leafFrame, swing, type Pix, type RoomDoor, type RoomKit } from './door-leaf';
import { PANE_GLOW } from './window-glow';

const ART = 4;

interface Entry {
  door: RoomDoor;
  spr: Phaser.GameObjects.Sprite;
  /** how far open, 0..1 */
  t: number;
  want: boolean;
  /** held by a rig (the stills): `t` stays where it was set */
  held: boolean;
  /** the texture key of the piece the frames were cut from, or '' */
  built: string;
  tex: string[];
  img?: Phaser.GameObjects.Image;
  /** the room's warm light over the freed part of the opening: one unlit image, shown only while the door is open and its house's windows are lit */
  glow?: Phaser.GameObjects.Image;
  glowTex: string[];
  shown: number;
  failed?: boolean;
  /** whether the room's kit pieces were cut (a rig reads it) */
  kit?: boolean;
  /** the reason a leaf could not be cut, for a rig to read */
  error?: string;
}

export class PaintedDoors {
  readonly entries: Entry[] = [];
  /** the depth a leaf lies at on a piece drawn row by row (painted-stand-draw.ts `over`) */
  depthOver?: (obj: number, x0: number, y0: number, x1: number, y1: number) => number | undefined;
  /**
   * How lit a house's windows are now (0-1: the night's gate times the house's own share, painted-windows.ts `shareOf`). The room's warm light behind an open door follows it, so a
   * house whose windows are out has a dark inside too. Asked only on a frame in which a door's picture changes, never at rest.
   */
  lit?: (house: string) => number;
  private inside: [number, number, number] | undefined;
  private readonly sprites: readonly (Phaser.GameObjects.Sprite | undefined)[];
  private last = 0;

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    doors: readonly RoomDoor[],
    sprites: readonly (Phaser.GameObjects.Sprite | undefined)[],
    /** the doors the land draws open already (their pixels give the inside's colour): a piece's sprite and the box in its px */
    private readonly drawnOpen: readonly { obj: number; box: readonly [number, number, number, number] }[],
    /** a piece's relief (RGBA, the piece's own w x h), once it can be read: painted.ts pieceMaps; undefined while the piece's unit is still being laid */
    private readonly reliefOf: (obj: number) => { data: Uint8ClampedArray; w: number } | undefined,
  ) {
    this.sprites = sprites;
    for (const door of doors) {
      const spr = sprites[door.obj];
      if (spr) this.entries.push({ door, spr, t: 0, want: false, held: false, built: '', tex: [], glowTex: [], shown: 0 });
    }
  }

  /** The door on `tile` wants to be open (true) or closed. */
  want(tile: readonly [number, number], open: boolean): void {
    for (const e of this.entries) if (e.door.tile[0] === tile[0] && e.door.tile[1] === tile[1]) e.want = open;
  }

  /** Every door's want at once: the room door of the given tile open, the rest closed (a door with no room is never opened by this). */
  wantOnly(tile: readonly [number, number] | undefined): void {
    for (const e of this.entries) e.want = !!tile && e.door.room && e.door.tile[0] === tile[0] && e.door.tile[1] === tile[1];
  }

  /** A rig's hold (the stills): the door on `tile` stands at `t` (0 closed, 1 open) until `release`. */
  hold(tile: readonly [number, number], t: number): void {
    for (const e of this.entries) {
      if (e.door.tile[0] !== tile[0] || e.door.tile[1] !== tile[1]) continue;
      e.held = true;
      e.t = Math.max(0, Math.min(1, t));
    }
  }

  /** The opening of the room door on `tile`, in world px: its two edges and its sill; undefined when no leaf is drawn there. */
  opening(tile: readonly [number, number]): { left: number; right: number; sill: number } | undefined {
    const e = this.entries.find((q) => q.door.room && q.door.tile[0] === tile[0] && q.door.tile[1] === tile[1]);
    if (!e) return undefined;
    const [x0, , x1, y1] = e.door.box;
    const o = e.spr;
    const left = o.x - o.displayWidth / 2;
    return { left: left + x0 / ART, right: left + x1 / ART, sill: o.y - o.displayHeight + y1 / ART };
  }

  release(): void {
    for (const e of this.entries) e.held = false;
  }

  /** Once a frame: only a door off its want, or held, is looked at; at rest, nothing runs. */
  step(nowMs: number): void {
    const dt = this.last ? Math.min(100, nowMs - this.last) : 0;
    this.last = nowMs;
    for (const e of this.entries) {
      if (!e.held) {
        if (e.want ? e.t >= 1 : e.t <= 0) {
          if (!e.img || e.shown === frameOf(e.t)) continue;
        } else e.t = swing(e.t, e.want, dt);
      }
      const frame = frameOf(e.t);
      const key = e.spr.visible ? e.spr.texture.key : '';
      if (frame > 0 && key !== e.built) this.rebuild(e, key);
      if (!e.img) continue;
      if (frame === 0 || !e.spr.visible) {
        e.img.setVisible(false);
        e.glow?.setVisible(false);
        e.shown = 0;
        continue;
      }
      if (frame !== e.shown) e.img.setTexture(e.tex[frame - 1]!);
      e.shown = frame;
      const [x0, y0, x1, y1] = e.door.box;
      const depth = (this.depthOver?.(e.door.obj, x0, y0, x1, y1) ?? e.spr.depth) + 0.04;
      e.img.setVisible(true).setDepth(depth);
      if (e.glow) {
        const a = this.lit?.(e.door.house) ?? 0;
        if (a > 0) e.glow.setTexture(e.glowTex[frame - 1]!).setAlpha(a).setVisible(true).setDepth(depth + 0.01);
        else e.glow.setVisible(false);
      }
    }
  }

  /** the colour the doors drawn open show inside, read once from their own pixels */
  private insideColour(): [number, number, number] {
    if (this.inside) return this.inside;
    const boxes: Uint8ClampedArray[] = [];
    for (const d of this.drawnOpen) {
      const spr = this.sprites[d.obj];
      if (!spr || !spr.visible) continue;
      const px = this.read(spr, d.box);
      if (px) boxes.push(px);
    }
    if (boxes.length === 0) return [...FALLBACK_INSIDE];
    this.inside = insideOf(boxes);
    return this.inside;
  }

  /** a cut of a kit picture (RGBA), or undefined while the kit has not that picture in this scene */
  private cut(ref: string, x: number, y: number, w: number, h: number): Pix | undefined {
    const key = KIT_BASE + ref;
    if (!this.world.textures.exists(key)) return undefined;
    const frame = this.world.textures.getFrame(key);
    const src = frame?.source?.image as CanvasImageSource | undefined;
    if (!frame || !src) return undefined;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, frame.cutX + x, frame.cutY + y, w, h, 0, 0, w, h);
    return { w, h, data: ctx.getImageData(0, 0, w, h).data };
  }

  /** The room seen through a door of a box `w` x `h`, cut from the kit (boards or flagstones by `?doorfloor=`), or undefined when the kit has none of it, then the plain depth stands. */
  private roomKit(w: number, h: number): RoomKit | undefined {
    const which = new URLSearchParams(window.location.search).get('doorfloor') === 'stone' ? ROOM_CUTS.stone : ROOM_CUTS.boards;
    const cutFloor = this.cut(which.ref, which.x, which.y, w, FLOOR_DEPTH);
    const floor = cutFloor && warm(cutFloor, which.warm);
    const wall = this.cut(ROOM_CUTS.wall.ref, ROOM_CUTS.wall.x, ROOM_CUTS.wall.y, w, h);
    if (!floor || !wall) return undefined;
    const o = ROOM_CUTS.object;
    const obj = this.cut(o.ref, o.x, o.y, o.w, o.h);
    // the thing stands by the back wall at the far side, its foot on the floor's back edge
    const object = obj && { ...obj, x: w - REVEAL_COLS - o.w, y: h - 2 - FLOOR_DEPTH - o.h + 2 };
    return { floor, wall: flattenWall(wall), object };
  }

  /** a box of a piece's colour (or its normal map) as RGBA, or undefined while the piece has no picture */
  private read(spr: Phaser.GameObjects.Sprite, box: readonly [number, number, number, number]): Uint8ClampedArray | undefined {
    const frame = spr.frame;
    const src = frame.source?.image as CanvasImageSource | undefined;
    const [x0, y0, x1, y1] = box;
    const w = x1 - x0;
    const h = y1 - y0;
    if (!src || w < 1 || h < 1) return undefined;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, frame.cutX + x0, frame.cutY + y0, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  }

  /** the frames are cut again from the texture the piece shows now (a streamed piece has none until its unit comes in) */
  private rebuild(e: Entry, key: string): void {
    e.built = key;
    this.drop(e);
    if (!key || key === '__DEFAULT' || e.failed) return;
    const [x0, y0, x1, y1] = e.door.box;
    const w = x1 - x0;
    const h = y1 - y0;
    try {
      const colour = this.read(e.spr, e.door.box);
      const relief = this.reliefOf(e.door.obj);
      if (!colour || !relief) {
        // the piece's pictures are not all in yet (a streamed unit): try again on a later frame
        e.built = '';
        return;
      }
      const normal = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) normal.set(relief.data.subarray(((y0 + y) * relief.w + x0) * 4, ((y0 + y) * relief.w + x1) * 4), y * w * 4);
      const inside = this.insideColour();
      const kit = this.roomKit(w, h);
      e.kit = !!kit;
      for (let f = 1; f <= LEAF_FRAMES; f++) {
        const frame = leafFrame(colour, normal, w, h, f, inside, 'l', kit);
        const tex = `painted:door:${e.door.obj}:${f}`;
        const mk = (data: Uint8ClampedArray): HTMLCanvasElement => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d')!.putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
          return c;
        };
        const t = this.world.textures.addCanvas(tex, mk(frame.colour))!;
        t.setFilter(Phaser.Textures.FilterMode.NEAREST);
        t.setDataSource(mk(frame.normal));
        e.tex.push(tex);
        const gk = `painted:door:${e.door.obj}:glow:${f}`;
        const g = this.world.textures.addCanvas(gk, mk(glowFrame(w, h, f, PANE_GLOW.glass[1], 'l', kit)))!;
        g.setFilter(Phaser.Textures.FilterMode.NEAREST);
        e.glowTex.push(gk);
      }
      const o = e.spr;
      // the piece's top-left in the world: its sprite stands at (the middle of its frame, the frame's bottom) with the origin there
      const left = o.x - o.displayWidth / 2 + x0 / ART;
      const top = o.y - o.displayHeight + y0 / ART;
      e.img = this.world.add.image(left, top, e.tex[0]!).setOrigin(0, 0).setScale(1 / ART).setLighting(true).setDepth(o.depth + 0.04).setVisible(false).setData('laidOn', o);
      this.world.noCast.add(e.img);
      // the room's light is the lamp's glass over the opening, unlit as the windows' panes are: it is the light
      e.glow = this.world.add.image(left, top, e.glowTex[0]!).setOrigin(0, 0).setScale(1 / ART).setDepth(o.depth + 0.05).setVisible(false);
      this.world.noCast.add(e.glow);
      e.shown = 0;
    } catch (err) {
      e.failed = true;
      e.error = err instanceof Error ? (err.stack ?? err.message) : String(err);
      console.warn('painted: a door leaf could not be cut', err);
    }
  }

  private drop(e: Entry): void {
    if (e.img) this.world.noCast.delete(e.img);
    e.img?.destroy();
    e.img = undefined;
    if (e.glow) this.world.noCast.delete(e.glow);
    e.glow?.destroy();
    e.glow = undefined;
    for (const t of e.glowTex) if (this.world.textures.exists(t)) this.world.textures.remove(t);
    e.glowTex = [];
    for (const t of e.tex) if (this.world.textures.exists(t)) this.world.textures.remove(t);
    e.tex = [];
    e.shown = 0;
  }

  destroy(): void {
    for (const e of this.entries) this.drop(e);
    this.entries.length = 0;
  }
}
