/**
 * What counts as standing near a body for its covers (world.ts coversOf): the things whose feet are in front of hers (a few tiles at most, nothing the land draws is taller) and not
 * far to the side (with two tiles for her to go). One test, read by the scan of the scene's list and by the table the later re-lists of a gather read, so the two cannot differ.
 */
import { T } from './config';

/** Whether a thing whose feet stand at (`atX`, `atY`) is near a body at (`px`, `py`). */
export function nearBy(atX: number, atY: number, px: number, py: number): boolean {
  return Math.abs(atX - px) <= 6 * T && atY >= py - 3 * T && atY <= py + 7 * T;
}
