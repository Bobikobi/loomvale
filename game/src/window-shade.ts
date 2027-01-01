import { houseHash, type HouseRank } from './light';
import type { paneGlow } from './window-glow';

export const SHADE_MS = 2700;
export const SHADE_W = 8;
/** Places a pixel of the glass is crossed in: between two pixels the shade's edge is that share of both, so it glides. */
export const SHADE_SUB = 4;
const BODY = ['..####..', '.######.', '.######.', '.######.', '..####..', '..####..', '.######.',
  '########', '########', '########', '########', '########', '########'];
export function shadePass(house: string, { k, n }: HouseRank, minute: number, ms: number, light: number, awake?: boolean): 1 | -1 | undefined {
  if (light <= 0 || awake === false) return undefined;
  // Disjoint slots within a repeating four-minute block keep even adjacent houses apart.
  const block = Math.max(Math.ceil(240_000 / ms), Math.ceil(SHADE_MS / ms) * n);
  if (minute % block !== Math.floor(k * block / n)) return undefined;
  const hash = houseHash(house, minute);
  if (hash / 0x100000000 < block * ms / 420_000) return hash & 1 ? 1 : -1;
}

export function shadePixels(pane: ReturnType<typeof paneGlow>, out: Uint8ClampedArray, left: number): void {
  const { w, h, data, bars } = pane;
  for (let y = Math.max(1, h - 1 - BODY.length); y < h - 1; y++) {
    const row = BODY[y - (h - 1 - BODY.length)]!;
    const col = Math.floor(left);
    const part = left - col;
    for (let x = Math.max(1, col + 1); x < Math.min(w - 1, col + 2 + SHADE_W); x++) {
      const at = x - col - 1;
      const cover = (row[at] === '#' ? 1 - part : 0) + (row[at - 1] === '#' ? part : 0);
      if (bars[(y - 1) * (w - 2) + x - 1] || cover === 0) continue;
      const i = (y * w + x) * 4;
      out[i] = data[i]! * (1 - cover * (1 - 0.42));
      out[i + 1] = data[i + 1]! * (1 - cover * (1 - 0.42 * 0.93));
      out[i + 2] = data[i + 2]! * (1 - cover * (1 - 0.42 * 0.95));
    }
  }
}
