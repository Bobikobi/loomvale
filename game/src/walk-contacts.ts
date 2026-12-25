/**
 * The contact cells of the walk sheets (foot-track.ts), each sheet read once for all its cells through the alpha every pass shares (sheet-alpha.ts), and asked for before the
 * first stop: read one pixel at a time inside the frame a stop began, a sheet cost 111 to 255 ms there, once for each view.
 */
import type * as Phaser from 'phaser';
import { contactCells, soleRows } from './foot-track';
import { alphaKnown, readsWhole, sheetAlpha } from './sheet-alpha';
import { idleSlice, type IdleRunner, type Slice } from './stream';

/** How long a slice is waited for before it is asked for again, ms. */
const WAIT_MS = 1000;
/** The least a slice must have left for a step: in a busy frame nothing is read, the sheet waits for the next slice. */
const ROOM_MS = 6;

type Textures = Pick<Phaser.Textures.TextureManager, 'exists' | 'getFrame'>;

export class WalkContacts {
  private readonly cells = new Map<string, readonly number[]>();
  private readonly waiting = new Map<string, readonly [frames: number, sole?: number]>();
  private draining = false;

  constructor(private readonly textures: Textures, private readonly idle: IdleRunner = idleSlice) {}

  /** The sheet's contact cells; read now if no idle slice came before the first stop. */
  of(key: string, frames: number, sole?: number): readonly number[] {
    const known = this.cells.get(key);
    if (known) return known;
    this.waiting.delete(key);
    const made = contactCells(this.soles(key, frames), sole);
    this.cells.set(key, made);
    return made;
  }

  /** Reads these sheets in idle time, one step a slice: first a sheet's alpha, in the next slice its cells. A sheet that is not loaded is passed over. */
  ahead(sheets: Iterable<readonly [key: string, frames: number, sole?: number]>): void {
    for (const [key, frames, sole] of sheets) if (!this.cells.has(key)) this.waiting.set(key, [frames, sole]);
    if (this.draining || this.waiting.size === 0) return;
    this.draining = true;
    this.idle(this.step, WAIT_MS);
  }

  private readonly step = (slice: Slice): void => {
    const next = slice.timeRemaining() >= ROOM_MS ? this.waiting.entries().next().value : undefined;
    if (next) {
      const [key, [frames, sole]] = next;
      const image = this.textures.exists(key) ? this.imageOf(key) : undefined;
      if (!image) this.waiting.delete(key);
      else if (!alphaKnown(image)) sheetAlpha(image);
      else this.of(key, frames, sole);
    }
    if (this.waiting.size === 0) this.draining = false;
    else this.idle(this.step, WAIT_MS);
  };

  /** The picture the sheet's cells are cut from, where it can be read whole. */
  private imageOf(key: string): CanvasImageSource | undefined {
    const image = this.textures.getFrame(key, 0)?.source.image as CanvasImageSource | undefined;
    return image && readsWhole(image) ? image : undefined;
  }

  /** The sole rows of each cell of the sheet; none where the sheet cannot be read. */
  soles(key: string, frames: number): ReturnType<typeof soleRows> {
    const image = this.imageOf(key);
    const sheet = image && sheetAlpha(image);
    if (!sheet) return [];
    const cuts = Array.from({ length: frames }, (_, cell) => this.textures.getFrame(key, cell)!);
    const { cutWidth, cutHeight } = cuts[0]!;
    return soleRows((cell, x, y) => (sheet.alpha[(cuts[cell]!.cutY + y) * sheet.w + cuts[cell]!.cutX + x] ?? 0) > 0, frames, cutWidth, cutHeight);
  }
}
