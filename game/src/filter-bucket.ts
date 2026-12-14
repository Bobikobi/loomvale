/**
 * The filter camera of a sprite whose filter frame is bigger than the sprite's own frame (the see-through and grass masks' bucket, painted.ts `bucketFilter`).
 * Phaser lays the filtered picture back with its pixel (origin x filter) on the sprite's position (Filters.renderWebGLFilters), and the masks are placed for a frame in the middle of the bucket.
 * So the camera's origin is the fraction of the bucket at which the sprite's own origin pixel lies, and the centre is the one Phaser's own focus takes for the bare frame.
 */
export function bucketCamera(pos: number, o: number, frame: number, filter: number): { origin: number; centre: number } {
  return { origin: ((filter - frame) / 2 + o * frame) / filter, centre: pos + (0.5 - o) * frame };
}
