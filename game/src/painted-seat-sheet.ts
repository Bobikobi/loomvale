/**
 * One small picture of the ground under every seat that can change (a tree that is felled, a stone that is carried off): the build writes it, the ground's worker reads it, so that
 * a changed seat never asks for a whole ground. A seat's slot is its box twice, one over the other, and both are opaque so that no px is changed on the way:
 * - above, the bare ground, black outside the land;
 * - below, in red the shade of every other seat as the build laid them, in green the seat's own, in blue what the ground is made of (its place in `MATERIALS` and one).
 * The shades lie beside the ground and not in it, because one px takes the darkest of its seats and is rounded once.
 */
import type { SeatBox, SeatGround, SeatMaterial } from './painted-seat';

export const MATERIALS: readonly SeatMaterial[] = ['grass', 'earth', 'sand', 'paving', 'water'];

export interface BareSeats {
  file: string;
  /** a seat's box on the land (x, y, w, h), then its slot's corner in the picture */
  at: Readonly<Record<string, readonly [number, number, number, number, number, number]>>;
}

export const slotHeight = (box: SeatBox): number => box.h * 2;

export function writeSlot(sheet: ImageData, sx: number, sy: number, box: SeatBox, ground: SeatGround, others: Uint8Array, own: Uint8Array): void {
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    const above = ((sy + y) * sheet.width + sx + x) * 4;
    const below = above + box.h * sheet.width * 4;
    const i = y * box.w + x;
    sheet.data.set([...ground.rgb(box.x + x, box.y + y), 255], above);
    sheet.data.set([others[i]!, own[i]!, MATERIALS.indexOf(ground.material(box.x + x, box.y + y)) + 1, 255], below);
  }
}

export class SeatSlot {
  readonly box: SeatBox;
  readonly ground: SeatGround;
  private readonly from: number;
  private readonly below: number;

  constructor(private readonly sheet: ImageData, [x, y, w, h, sx, sy]: BareSeats['at'][string]) {
    this.box = { x, y, w, h };
    this.from = (sy * sheet.width + sx) * 4;
    this.below = h * sheet.width * 4;
    const { data } = sheet;
    this.ground = {
      rgb: (x, y) => {
        const i = this.at(x, y);
        return [data[i]!, data[i + 1]!, data[i + 2]!];
      },
      material: (x, y) => MATERIALS[data[this.at(x, y) + this.below + 2]! - 1]!,
    };
  }

  private at(x: number, y: number): number {
    return this.from + ((y - this.box.y) * this.sheet.width + x - this.box.x) * 4;
  }

  covers({ x, y, w, h }: SeatBox): boolean {
    const box = this.box;
    return x >= box.x && y >= box.y && x + w <= box.x + box.w && y + h <= box.y + box.h;
  }

  bare(rect: SeatBox): ImageData {
    const image = new ImageData(rect.w, rect.h);
    for (let y = 0; y < rect.h; y++) {
      const from = this.at(rect.x, rect.y + y);
      image.data.set(this.sheet.data.subarray(from, from + rect.w * 4), y * rect.w * 4);
    }
    return image;
  }

  /** The shade of every other seat over a rectangle of the slot, and the seat's own when it stands as the build laid it. */
  shade(rect: SeatBox, own: boolean): Uint8Array {
    const { data } = this.sheet;
    const shade = new Uint8Array(rect.w * rect.h);
    for (let y = 0; y < rect.h; y++) {
      let from = this.at(rect.x, rect.y + y) + this.below;
      for (let i = y * rect.w; i < (y + 1) * rect.w; i++, from += 4) {
        shade[i] = own ? Math.max(data[from]!, data[from + 1]!) : data[from]!;
      }
    }
    return shade;
  }
}
