/**
 * Whether a thing is seen by any camera, asked before something is made for it (an animal's grass mask, a new own shadow). Read from where each camera stands and its zoom and size, so a
 * second camera (the maze's peek) and a resized window count. No Phaser here.
 */

/** How far round a view a thing still counts as in it, in world px. A camera that follows moves at the draw, after this is asked, so the margin is many frames' worth of a run (about 1 px each). */
export const VIEW_MARGIN = 16;

interface Seeing { scrollX: number; scrollY: number; width: number; height: number; zoomX: number; zoomY: number }

export function inViews(cameras: readonly Seeing[], left: number, top: number, right: number, bottom: number): boolean {
  return cameras.some((c) => {
    const x = c.scrollX + c.width / 2, y = c.scrollY + c.height / 2;
    const w = c.width / c.zoomX / 2 + VIEW_MARGIN, h = c.height / c.zoomY / 2 + VIEW_MARGIN;
    return right >= x - w && left <= x + w && bottom >= y - h && top <= y + h;
  });
}

/** A sprite's frame as it is drawn, against the views. */
export function spriteInViews(cameras: readonly Seeing[], s: { x: number; y: number; originX: number; originY: number; displayWidth: number; displayHeight: number }): boolean {
  const left = s.x - s.originX * s.displayWidth, top = s.y - s.originY * s.displayHeight;
  return inViews(cameras, left, top, left + s.displayWidth, top + s.displayHeight);
}
