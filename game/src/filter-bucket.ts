/**
 * The place a sprite's filter camera is centred on when its filter frame is bigger than the sprite's own frame (the see-through masks' bucket, painted.ts `bucketFilter`).
 * The camera (origin o, zoom z, set by Phaser's own focus) maps a point X of the world to (X - scroll - o W) z + o W, and `centerOn(c)` sets scroll = c - W / 2.
 * The sprite's origin P must land where its frame puts it inside the bigger filter, (W - w) / 2 + o w across (w the frame, W the filter, both in frame pixels).
 */
export function bucketCentre(pos: number, o: number, frame: number, filter: number, zoom: number): number {
  return pos + (0.5 - o) * (filter - (filter - frame) / zoom);
}

/** where the camera puts the world point `x` on the filter's own pixels, for a camera centred on `centre` */
export function cameraMaps(x: number, centre: number, o: number, filter: number, zoom: number): number {
  const scroll = centre - filter / 2;
  return (x - scroll - o * filter) * zoom + o * filter;
}
