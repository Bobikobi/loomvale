import type * as Phaser from 'phaser';
import { inReach, leanBoxOf, pieceLean, type LeanBox } from './painted-wind';

const CHUNK_SIZE = 32; // world pixels (two tiles), independent of the larger texture streaming units; chosen by draws a frame on a walk (decisions/2026-12-27-off-view-squares-of-two-tiles.md)
const MARGIN = 32;

type Piece = Parameters<typeof pieceLean>[0];
type View = Parameters<typeof inReach>[1];
type Filtered = { cameraFilter: number };

/** The widest frame the sprite can show, including wind padding (also before its sheet arrives). */
export function paintedPieceBounds(spr: { x: number; y: number }, piece: Piece, art: number): LeanBox {
  return leanBoxOf(spr.x, spr.y, piece.w, piece.h, pieceLean(piece), art);
}

interface Chunk<Child> {
  key: string;
  bounds: LeanBox;
  children: Set<Child>;
  off: boolean;
}

/** The render candidates form a subsequence of the scene's own display list. */
export class PaintedOffview<Child extends Filtered> {
  private readonly chunks = new Map<string, Chunk<Child>>();
  private readonly members = new Map<Child, Chunk<Child>>();
  private readonly drawOnly = new Set<Child>();
  private readonly taken = new Set<Child>();
  private readonly candidates: Child[] = [];
  private cameraId = 0;
  private stale = true;
  rebuilt = 0;

  add(child: Child, bounds: LeanBox): void {
    const key = this.keyOf(bounds);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = { key, bounds, children: new Set(), off: false };
      this.chunks.set(key, chunk);
    } else {
      const [l, t, r, b] = chunk.bounds;
      chunk.bounds = [Math.min(l, bounds[0]), Math.min(t, bounds[1]), Math.max(r, bounds[2]), Math.max(b, bounds[3])];
    }
    this.join(child, chunk);
  }

  /** Cull the scene submission while keeping the object available to other renderers. */
  addDraw(child: Child & { getBounds(): { left: number; top: number; right: number; bottom: number } }, padding = 0): void {
    const { left, top, right, bottom } = child.getBounds();
    const bounds: LeanBox = [left - padding, top - padding, right + padding, bottom + padding];
    const chunk = this.members.get(child);
    if (chunk) {
      const [l, t, r, b] = chunk.bounds;
      if (this.drawOnly.has(child) && l <= bounds[0] && t <= bounds[1] && r >= bounds[2] && b >= bounds[3]) return;
      this.remove(child);
    }
    this.drawOnly.add(child);
    this.add(child, bounds);
  }

  /** A row cut from a piece is contained by the same bounds as the whole sprite. */
  addPart(child: Child, parent: Child): void {
    const chunk = this.members.get(parent);
    if (chunk) this.join(child, chunk);
  }

  private join(child: Child, chunk: Chunk<Child>): void {
    chunk.children.add(child);
    this.members.set(child, chunk);
    // A new piece in an off-view chunk gets the bit immediately. The next view
    // check uses the expanded bounds and can bring the whole chunk back in.
    if (chunk.off) this.hide(child);
    this.invalidate();
  }

  /**
   * An object the scene put on its display list (`inList`) or on another one (a layer's, a container's: not walked here). A piece joins through `add` and is
   * rebuilt there; anything else on the list (a burst, a mark, a figure) is never culled, so it goes onto the end of the candidates as it went onto the end
   * of the list, and the mirrored depth sort puts it where the list's puts it: a walk's bursts do not rebuild the list.
   */
  added(child: Child, inList: boolean): void {
    if (!inList || this.members.has(child) || this.stale) return;
    this.candidates.push(child);
  }

  remove(child: Child): void {
    const chunk = this.members.get(child);
    if (chunk) {
      if (this.taken.delete(child)) child.cameraFilter &= ~this.cameraId;
      this.members.delete(child);
      this.drawOnly.delete(child);
      chunk.children.delete(child);
      // A surviving chunk can keep its old bounds. This only leaves extra pieces in the draw list.
      if (chunk.children.size === 0) this.chunks.delete(chunk.key);
      this.invalidate();
      return;
    }
    // what is not a piece leaves the candidates as it left the list (one that was never on them, a layer's, changes nothing)
    if (this.stale) return;
    const i = this.candidates.indexOf(child);
    if (i >= 0) this.candidates.splice(i, 1);
  }

  invalidate(): void {
    this.stale = true;
    this.candidates.length = 0;
  }

  // A stable sort commutes with taking a subsequence. Mirror every Phaser depth
  // sort so even ties created after a depth change keep the same drawing order.
  // Only the depth sort is mirrored: a reorder by bringToTop, sendToBack, moveTo or swap on the scene's list
  // (none in game/src) would leave the candidates in the old order until the next rebuild; such a call must invalidate().
  sort(compare: (a: Child, b: Child) => number): void {
    if (!this.stale) this.candidates.sort(compare);
  }

  prepare(children: Child[], view: View | undefined, cameraId: number): Child[] {
    this.rebuilt = 0;
    if (!view || this.cameraId !== cameraId) this.reveal();
    if (!view || !cameraId) return children;
    this.cameraId = cameraId;
    let anyOff = false;
    for (const chunk of this.chunks.values()) {
      const off = !inReach(chunk.bounds, view, MARGIN);
      this.setOff(chunk, off);
      anyOff ||= off;
    }
    if (!anyOff) return children;
    if (this.stale) {
      this.rebuilt = children.length;
      for (const child of children) if (!this.members.get(child)?.off) this.candidates.push(child);
      this.stale = false;
    }
    return this.candidates;
  }

  reveal(): void {
    if (!this.cameraId) return;
    for (const chunk of this.chunks.values()) this.setOff(chunk, false);
    this.cameraId = 0;
  }

  private keyOf(bounds: LeanBox): string {
    return `${Math.floor((bounds[0] + bounds[2]) / (2 * CHUNK_SIZE))},${Math.floor(bounds[3] / CHUNK_SIZE)}`;
  }

  private hide(child: Child): void {
    if (this.drawOnly.has(child) || (child.cameraFilter & this.cameraId)) return;
    child.cameraFilter |= this.cameraId;
    this.taken.add(child);
  }

  private setOff(chunk: Chunk<Child>, off: boolean): void {
    if (chunk.off === off) return;
    chunk.off = off;
    if (off) {
      for (const child of chunk.children) this.hide(child);
    } else {
      for (const child of chunk.children) if (this.taken.delete(child)) child.cameraFilter &= ~this.cameraId;
    }
    this.invalidate();
  }
}

type Camera = Phaser.Cameras.Scene2D.Camera;
type GameObject = Phaser.GameObjects.GameObject;

export interface OffviewWork {
  full: number;
  walked: number;
  submitted: number;
  rebuilt: number;
}

/** `worldView` comes from Phaser's preRender. Fall back for effects that move its actual edges. */
function cullView(camera: Camera): View | undefined {
  if (camera.shakeEffect.isRunning || camera.originX !== 0.5 || camera.originY !== 0.5) return undefined;
  const { a, b, c, d } = camera.getViewMatrix(true);
  if (b || c || a <= 0 || d <= 0) return undefined;
  return camera.worldView;
}

/** Hook this scene only. Phaser still handles the final flags/filters and renders its own sorted order. */
export function installPaintedOffview(scene: Phaser.Scene, held: () => boolean, work: OffviewWork): PaintedOffview<GameObject> {
  const cull = new PaintedOffview<GameObject>();
  const list = scene.children;
  const cameras = scene.cameras;
  const depthSort = list.depthSort;
  const getVisibleChildren = cameras.getVisibleChildren;
  const added = (obj: GameObject): void => cull.added(obj, obj.displayList === list);
  const removed = (obj: GameObject): void => cull.remove(obj);

  list.depthSort = function () {
    const sorting = this.sortChildrenFlag;
    depthSort.call(this);
    if (sorting) cull.sort(this.sortByDepth);
  };
  cameras.getVisibleChildren = function (children, camera) {
    if (camera !== this.main || children !== list.list) return getVisibleChildren.call(this, children, camera);
    const candidates = cull.prepare(children, held() ? undefined : cullView(camera), camera.id);
    const visible = getVisibleChildren.call(this, candidates, camera);
    work.full = children.length;
    work.walked = candidates.length;
    work.submitted = visible.length;
    work.rebuilt = cull.rebuilt;
    return visible;
  };
  scene.events.on('addedtoscene', added);
  scene.events.on('removedfromscene', removed);
  const cleanup = (): void => {
    scene.events.off('shutdown', cleanup);
    scene.events.off('destroy', cleanup);
    scene.events.off('addedtoscene', added);
    scene.events.off('removedfromscene', removed);
    list.depthSort = depthSort;
    cameras.getVisibleChildren = getVisibleChildren;
    cull.reveal();
  };
  scene.events.once('shutdown', cleanup);
  scene.events.once('destroy', cleanup);
  return cull;
}
