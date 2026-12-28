/**
 * The doors of a painted land that lead into a room open and close (public #1521). One image per such door lies over its piece, cut from the piece's own sprite and narrowed by
 * door-leaf.ts; at rest (closed) there is no image, the picture is the plate's own pixels, and no frame is worked out for it. The world says which doors want to be open (`want`);
 * a door moves only while it is off its want, and a frame's image changes only when the swing crosses into another frame.
 */
import * as Phaser from 'phaser';
import { DOOR_FLOOR, FALLBACK_INSIDE, LEAF_FRAMES, fitRoom, frameOf, glowFrame, insideOf, leafFrame, leafWidth, openingCols, openingRows, swing, type DoorFloor, type RoomDoor, type RoomPicture } from './door-leaf';
import { houseView, roomPicture } from './door-room';
import type { PoolRoom } from './painted-pool';
import { PANE_GLOW } from './window-glow';

const ART = 4;
/** how often a door standing open re-reads its house's window light, ms */
const LIT_POLL_MS = 500;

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
  /** when the room's light was last read, ms */
  litAt: number;
  failed?: boolean;
  /** whether the room's drawn picture is in (a rig reads it) */
  room?: boolean;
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
      if (spr) this.entries.push({ door, spr, t: 0, want: false, held: false, built: '', tex: [], glowTex: [], shown: 0, litAt: 0 });
    }
  }

  /** The door on `tile` wants to be open (true) or closed. */
  want(tile: readonly [number, number], open: boolean): void {
    for (const e of this.entries) if (e.door.tile[0] === tile[0] && e.door.tile[1] === tile[1]) e.want = open;
  }

  /** Every door's want at once: the room door of the given tile open, and the one a character is walking through (`theirs`), the rest closed (a door with no room is never opened by this). */
  wantOnly(tile: readonly [number, number] | undefined, theirs?: readonly [number, number]): void {
    for (const e of this.entries) {
      const [x, y] = e.door.tile;
      e.want = e.door.room && ((!!tile && x === tile[0] && y === tile[1]) || (!!theirs && x === theirs[0] && y === theirs[1]));
    }
  }

  /** A rig's hold (the stills): the door on `tile` stands at `t` (0 closed, 1 open) until `release`. */
  hold(tile: readonly [number, number], t: number): void {
    for (const e of this.entries) {
      if (e.door.tile[0] !== tile[0] || e.door.tile[1] !== tile[1]) continue;
      e.held = true;
      e.t = Math.max(0, Math.min(1, t));
    }
  }

  /** The house (piece id) the room door on `tile` belongs to; undefined when no leaf is drawn there. */
  houseOf(tile: readonly [number, number]): string | undefined {
    return this.entries.find((q) => q.door.room && q.door.tile[0] === tile[0] && q.door.tile[1] === tile[1])?.door.house;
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

  private readonly roomsNow: PoolRoom[] = [];

  /** The lit rooms that show now: the part each open leaf frees over the threshold, and how lit it is. The night's pool leaves them out (painted-pool.ts PoolRoom). The list is the same one each call. */
  litRooms(): readonly PoolRoom[] {
    const out = this.roomsNow;
    out.length = 0;
    for (const e of this.entries) {
      const g = e.glow;
      if (!g?.visible || e.shown < 1) continue;
      const [x0, y0, x1, y1] = e.door.box;
      const leaf = leafWidth(x1 - x0, e.shown);
      out.push({ x: g.x + leaf / ART, y: g.y, w: (x1 - x0 - leaf) / ART, h: openingRows(y1 - y0) / ART, share: g.alpha, of: e.spr });
    }
    return out;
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
          // at rest nothing runs, except a door standing open: its picture is cut again if the swing found none (a streamed piece not yet in) or the piece's picture changed, and the room's
          // light follows the house's windows (a few times a second)
          if (e.want && !e.failed && (!e.img || (e.spr.visible ? e.spr.texture.key : '') !== e.built)) {
            // fall through to the rebuild below
          } else {
            if (e.want && e.img && e.shown > 0 && nowMs - e.litAt >= LIT_POLL_MS) this.light(e, nowMs);
            if (!e.img || e.shown === frameOf(e.t)) continue;
          }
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
      this.light(e, nowMs);
    }
  }

  /** The room's warm light of a door whose picture shows: on while its house's windows are lit, at their own share. */
  private light(e: Entry, nowMs: number): void {
    e.litAt = nowMs;
    if (!e.glow || !e.img) return;
    const a = this.lit?.(e.door.house) ?? 0;
    if (a > 0) e.glow.setTexture(e.glowTex[e.shown - 1]!).setAlpha(a).setVisible(true).setDepth(e.img.depth + 0.01);
    else e.glow.setVisible(false);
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

  /**
   * The room seen through a door of a box `w` x `h`: the drawn picture of the land's floor kind (`DOOR_FLOOR`, or `?debug&doorfloor=boards|tiles` for the stills that put the two side by side),
   * taken to the opening's size once per rebuild. A house with a finished room shows that room.
   */
  private room(w: number, h: number, door: RoomDoor): RoomPicture | undefined {
    const q = new URLSearchParams(window.location.search);
    const asked = q.has('debug') ? q.get('doorfloor') : null;
    const kind: DoorFloor | undefined = asked === 'boards' || asked === 'tiles' ? asked : undefined;
    const own = kind === undefined && door.room ? houseView(door.house) : undefined;
    return fitRoom(own ?? roomPicture(kind ?? DOOR_FLOOR), openingCols(w), openingRows(h));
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
      const room = this.room(w, h, e.door);
      e.room = !!room;
      for (let f = 1; f <= LEAF_FRAMES; f++) {
        const frame = leafFrame(colour, normal, w, h, f, inside, 'l', room);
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
        const g = this.world.textures.addCanvas(gk, mk(glowFrame(w, h, f, PANE_GLOW.glass[1], 'l', room)))!;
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
      this.drop(e);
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
