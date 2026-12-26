/**
 * Which pixels of an elf's sheet are bare skin, so the skin can shine at night while hair and clothes do not (the owner, 24.12). Pure: it reads the sheet's colours (sheet-colours.ts), and draws nothing.
 *
 * Seven colours are skin wherever they lie. Two golds are the skin's and the hair's alike: there a frame's hair is its largest joined piece of gold, and the other gold is skin. Where a strand touches
 * a shoulder the piece runs on into the skin, so a gold pixel of it with skin on most sides is skin too. A lock that flies free of it (a run's ponytail) is hair as well: a large piece no lower than the
 * hair, with little skin along it. And the hair's own lights are drawn in skin's colours: a tan pixel among the hair with no rose skin near it, and a fleck the hair closes in on, are hair.
 */
import type { SheetColours } from './sheet-colours';

/** The mark a skin pixel carries, the bit the body's shader reads beside a flame's 4 and a glass's 1 and 2 (8 is kept for a storm's panes) (gpu-body-light.ts uFlags). */
export const SKIN_FLAG = 16;

const SKIN = [0xf6a07f, 0xf3c7a0, 0xd38c66, 0xfae3c8, 0xb4764f, 0x9e6b3c, 0xc99a5e];
const GOLD = [0xeda83a, 0xb8661f];
/** the two of the skin's colours that also shade the hair */
const TAN = [0x9e6b3c, 0xc99a5e];
/** how far round a gold pixel its neighbours are read, and the share of them that must be skin */
const ROUND = 3;
const MOSTLY = 0.55;
/** a loose lock: at least this many pixels, and skin beside fewer than this share of them */
const LOCK = 40;
const LOCK_SKIN = 0.3;
/** the share of hair round a tan pixel, and round any skin's, that makes it the hair's */
const IN_HAIR = 0.2;
const DEEP_IN_HAIR = 0.75;
/** the deep tan a shovel is drawn in: on such a sheet it is the tool's, and the skin's few shades in it take the light as before */
const WOOD = 0x9e6b3c;
/** the rows of the reed-walker's hat, crown and brim */
const HAT_ROWS = 14;

/** Whether the sheet under this key is an elf's. */
export function isElfSheet(key: string): boolean {
  return /(?:^|\/)elf_/.test(key);
}

/** What a sheet draws in the skin's own colours that is no skin: a wooden tool in the hands, and how many rows from the figure's top a hat takes. */
export interface NotSkin {
  wood?: boolean;
  hat?: number;
}

/** The shovel is drawn into the digging sheets, in the skin's deep tan; the reed-walker's straw hat in its light one. Every other tool is a picture of its own. */
export function notSkin(key: string): NotSkin {
  return /(?:^|\/)elf_dig_/.test(key) ? { wood: true } : /(?:^|\/)elf_reed-walker_/.test(key) ? { hat: HAT_ROWS } : {};
}

/** The marks of an `aw` x `ah` sheet of frames `fw` x `fh`: SKIN_FLAG where a pixel is skin, else 0. Yields after each frame, so a caller can spread it (normal-maps.ts). */
export function* skinSteps(colours: SheetColours, alpha: Uint8Array, aw: number, ah: number, fw: number, fh: number, not: NotSkin = {}): Generator<void, Uint8Array> {
  const { idx, pal } = colours;
  // 1 rose skin, 3 tan skin, 2 gold, by palette index
  const kind = new Uint8Array(pal.length / 3);
  for (let c = 0; c < kind.length; c++) {
    const rgb = (pal[c * 3]! << 16) | (pal[c * 3 + 1]! << 8) | pal[c * 3 + 2]!;
    kind[c] = not.wood && rgb === WOOD ? 0 : TAN.includes(rgb) ? 3 : SKIN.includes(rgb) ? 1 : GOLD.includes(rgb) ? 2 : 0;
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
      // the figure's own box in the frame: nothing past it is looked at again
      let x0 = fw;
      let x1 = 0;
      let y0 = fh;
      let y1 = 0;
      for (let y = 0; y < fh; y++) {
        let from = (fy + y) * aw + fx;
        let to = (y + b) * W + b;
        for (let x = 0; x < fw; x++, from++, to++) {
          const v = alpha[from]! < 128 ? 0 : kind[idx[from]!]!;
          k[to] = v;
          if (!v) continue;
          if (v === 2) gold = true;
          else out[from] = SKIN_FLAG;
          if (x < x0) x0 = x;
          if (x >= x1) x1 = x + 1;
          if (y < y0) y0 = y;
          y1 = y + 1;
        }
      }
      if (gold) {
        const { hair, low } = hairOf(k, piece, stack, W, (y0 + b) * W, (y1 + b) * W);
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const at = (y + b) * W + x + b;
            if (!k[at]) continue;
            if (k[at] === 2) {
              if (!hair[piece[at]!] || amongSkin(k, at, W)) out[(fy + y) * aw + fx + x] = SKIN_FLAG;
            } else if (y + b <= low && hairsLight(k, piece, hair, at, W)) out[(fy + y) * aw + fx + x] = 0;
          }
      }
      if (not.hat) for (let y = y0; y < Math.min(y0 + not.hat, y1); y++) out.fill(0, (fy + y) * aw + fx, (fy + y) * aw + fx + fw);
      yield;
    }
  return out;
}

/** Numbers the joined pieces of gold (corners join) between two places of the frame in `piece` and says of each number whether it is hair: the largest one, and the loose locks. `low` is the largest one's last row. */
function hairOf(k: Uint8Array, piece: Uint16Array, stack: Int32Array, W: number, from: number, to: number): { hair: boolean[]; low: number } {
  piece.fill(0);
  // by number: the pixels, those with skin beside them, the sum of their rows
  const size = [0];
  const bare = [0];
  const rows = [0];
  let low = 0;
  let best = 0;
  for (let s = from; s < to; s++) {
    if (k[s] !== 2 || piece[s]) continue;
    const n = size.length;
    piece[s] = n;
    stack[0] = s;
    let px = 0;
    let by = 0;
    let row = 0;
    let last = 0;
    for (let top = 1; top > 0; ) {
      const at = stack[--top]!;
      const y = (at / W) | 0;
      px++;
      row += y;
      if (y > last) last = y;
      let skin = 0;
      for (let dy = -W; dy <= W; dy += W)
        for (let q = at + dy - 1; q <= at + dy + 1; q++) {
          const v = k[q]!;
          if (v & 1) skin = 1;
          else if (v && !piece[q]) {
            piece[q] = n;
            stack[top++] = q;
          }
        }
      by += skin;
    }
    size.push(px);
    bare.push(by);
    rows.push(row);
    if (px > size[best]!) {
      best = n;
      low = last;
    }
  }
  const hair = size.map((px, n) => n > 0 && (n === best || (px >= LOCK && bare[n]! < LOCK_SKIN * px && rows[n]! <= low * px)));
  return { hair, low };
}

/** Whether a skin-coloured pixel is a light in the hair. */
function hairsLight(k: Uint8Array, piece: Uint16Array, hair: readonly boolean[], at: number, W: number): boolean {
  // most pixels are deep in the skin: a neighbour tells, and the square is not read
  if (k[at] === 3 ? k[at - 1] === 1 || k[at + 1] === 1 || k[at - W] === 1 || k[at + W] === 1 : k[at - 1] !== 2 && k[at + 1] !== 2 && k[at - W] !== 2 && k[at + W] !== 2) return false;
  let hairs = 0;
  let rose = 0;
  for (let dy = -ROUND; dy <= ROUND; dy++)
    for (let dx = -ROUND; dx <= ROUND; dx++) {
      const q = at + dy * W + dx;
      if (k[q] === 1) rose++;
      else if (k[q] === 2 && hair[piece[q]!]) hairs++;
    }
  const all = (2 * ROUND + 1) ** 2;
  return hairs >= DEEP_IN_HAIR * all || (k[at] === 3 && rose === 0 && hairs >= IN_HAIR * all);
}

/** Whether most of the figure's own colours round a gold pixel are skin. One with no skin beside it is deep in the hair, and is not read further. */
function amongSkin(k: Uint8Array, at: number, W: number): boolean {
  let beside = false;
  for (let dy = -W; dy <= W && !beside; dy += W) for (let q = at + dy - 1; q <= at + dy + 1; q++) if (k[q]! & 1) beside = true;
  if (!beside) return false;
  let skin = 0;
  let all = 0;
  for (let dy = -ROUND; dy <= ROUND; dy++)
    for (let dx = -ROUND; dx <= ROUND; dx++) {
      const v = k[at + dy * W + dx]!;
      if (v & 1) skin++;
      if (v) all++;
    }
  return skin >= MOSTLY * all;
}
