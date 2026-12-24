/**
 * Which pixels of an elf's sheet are bare skin, so the skin can shine at night while hair and clothes do not (the owner, 24.12). Pure: it reads the sheet's colours (sheet-colours.ts), and draws nothing.
 *
 * Seven colours are skin wherever they lie. Two golds are the skin's and the hair's alike: there a frame's hair is its largest joined piece of gold, and the other gold is skin. Where a strand touches
 * a shoulder the piece runs on into the skin, so a gold pixel of it with skin on most sides is skin too.
 */
import type { SheetColours } from './sheet-colours';

/** The mark a skin pixel carries, the bit the body's shader reads beside a flame's 4 and a glass's 1 and 2 (gpu-body-light.ts uFlags). */
export const SKIN_FLAG = 8;

const SKIN = [0xf6a07f, 0xf3c7a0, 0xd38c66, 0xfae3c8, 0xb4764f, 0x9e6b3c, 0xc99a5e];
const GOLD = [0xeda83a, 0xb8661f];
/** how far round a gold pixel its neighbours are read, and the share of them that must be skin */
const ROUND = 3;
const MOSTLY = 0.55;

/** Whether the sheet under this key is an elf's. */
export function isElfSheet(key: string): boolean {
  return /(?:^|\/)elf_/.test(key);
}

/** The marks of an `aw` x `ah` sheet of frames `fw` x `fh`: SKIN_FLAG where a pixel is skin, else 0. Yields after each frame, so a caller can spread it (normal-maps.ts). */
export function* skinSteps(colours: SheetColours, alpha: Uint8Array, aw: number, ah: number, fw: number, fh: number): Generator<void, Uint8Array> {
  const { idx, pal } = colours;
  // 1 skin, 2 gold, by palette index
  const kind = new Uint8Array(pal.length / 3);
  for (let c = 0; c < kind.length; c++) {
    const rgb = (pal[c * 3]! << 16) | (pal[c * 3 + 1]! << 8) | pal[c * 3 + 2]!;
    kind[c] = SKIN.includes(rgb) ? 1 : GOLD.includes(rgb) ? 2 : 0;
  }
  const out = new Uint8Array(aw * ah);
  // the frame's kinds with a clear border, so no neighbour is asked for its place
  const b = ROUND;
  const W = fw + 2 * b;
  const k = new Uint8Array(W * (fh + 2 * b));
  const piece = new Uint16Array(k.length);
  const stack = new Int32Array(fw * fh);
  for (let fy = 0; fy + fh <= ah; fy += fh)
    for (let fx = 0; fx + fw <= aw; fx += fw) {
      let gold = false;
      for (let y = 0; y < fh; y++) {
        let from = (fy + y) * aw + fx;
        let to = (y + b) * W + b;
        for (let x = 0; x < fw; x++, from++, to++) {
          const v = alpha[from]! < 128 ? 0 : kind[idx[from]!]!;
          k[to] = v;
          if (v === 1) out[from] = SKIN_FLAG;
          else if (v === 2) gold = true;
        }
      }
      if (gold) {
        const hair = largest(k, piece, stack, W);
        for (let y = 0; y < fh; y++)
          for (let x = 0; x < fw; x++) {
            const at = (y + b) * W + x + b;
            if (k[at] === 2 && (piece[at] !== hair || amongSkin(k, at, W))) out[(fy + y) * aw + fx + x] = SKIN_FLAG;
          }
      }
      yield;
    }
  return out;
}

/** Numbers the joined pieces of gold (corners join) in `piece` and gives the largest one's number. */
function largest(k: Uint8Array, piece: Uint16Array, stack: Int32Array, W: number): number {
  piece.fill(0);
  let n = 0;
  let best = 0;
  let most = 0;
  for (let s = 0; s < k.length; s++) {
    if (k[s] !== 2 || piece[s]) continue;
    piece[s] = ++n;
    stack[0] = s;
    let size = 0;
    for (let top = 1; top > 0; ) {
      const at = stack[--top]!;
      size++;
      for (let dy = -W; dy <= W; dy += W)
        for (let q = at + dy - 1; q <= at + dy + 1; q++)
          if (k[q] === 2 && !piece[q]) {
            piece[q] = n;
            stack[top++] = q;
          }
    }
    if (size > most) {
      most = size;
      best = n;
    }
  }
  return best;
}

/** Whether most of the figure's own colours round a gold pixel are skin. One with no skin beside it is deep in the hair, and is not read further. */
function amongSkin(k: Uint8Array, at: number, W: number): boolean {
  if (k[at - 1] !== 1 && k[at + 1] !== 1 && k[at - W] !== 1 && k[at + W] !== 1 && k[at - W - 1] !== 1 && k[at - W + 1] !== 1 && k[at + W - 1] !== 1 && k[at + W + 1] !== 1) return false;
  let skin = 0;
  let all = 0;
  for (let dy = -ROUND; dy <= ROUND; dy++)
    for (let dx = -ROUND; dx <= ROUND; dx++) {
      const v = k[at + dy * W + dx]!;
      if (v === 1) skin++;
      if (v) all++;
    }
  return skin >= MOSTLY * all;
}
