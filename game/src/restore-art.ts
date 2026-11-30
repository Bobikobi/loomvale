/**
 * Whether the pixel art of a restore (its before-tile and, once it is mended, its after-tile) is drawn.
 *
 * On the pixel ground the tiles are the place: the before-tile until the restore is done, the after-tile after it.
 * On a painted page the painting's own layer stands for the place both before and after, so neither pixel tile is
 * laid over it (the arch's purple rubble, the bridge tiles, then the ruin floor over the painted arch). What a
 * restore does in the game (the walk, the quest flags, the world lock) is the kernel's and does not read this.
 */
export function restoreArtShown(painted: boolean): boolean {
  return !painted;
}
