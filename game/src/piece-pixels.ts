import { coloursNear, type SheetColours } from './sheet-colours';

export interface PiecePixels {
  colour: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  alpha: Uint8Array;
  colours?: SheetColours;
}

/** A piece with no pixel at least half opaque takes no turn in the pool. */
export function piecePixels(colour: Uint8ClampedArray, normal: Uint8ClampedArray): PiecePixels {
  const n = colour.length / 4;
  const alpha = new Uint8Array(n);
  let opaque = false;
  for (let k = 0; k < n; k++) {
    const a = colour[k * 4 + 3]!;
    alpha[k] = a;
    if (a >= 128) opaque = true;
  }
  return { colour, normal, alpha, colours: opaque ? coloursNear(colour, n) : undefined };
}
