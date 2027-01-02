/**
 * The torch copy's drawing (#1204, held-torch.ts), pure and free of the page: the same steps run on the main thread (held-torch.ts, the fallback) and in the torch's
 * worker (torch-worker.ts), on a canvas or an OffscreenCanvas, so the copy is the same picture by either road. Nothing here touches the page or Phaser.
 */
import data from './held-torch.data.json';

/** a piece cut loose by the box is dropped under this many art pixels */
const LOOSE = 220;
/** the kit's ink, #1b1a2e (tools/src/kit/ink.ts INK_HEX), opaque */
const INK = [27, 26, 46, 255] as const;

interface Piece {
  /** what the patch replaces, in the stand frame's pixels: left, top, right, bottom (inclusive) */
  box: number[];
  /** the patch's lowest drawn row: a walking frame is its own below it */
  cut: number;
  /** the top of the torch's head, where the flame sits */
  flame: number[];
}

export const PIECES = data.pieces as Readonly<Record<string, Piece>>;
const SHEETS = data.sheets as unknown as Readonly<Record<string, readonly (readonly number[])[] | null>>;
type Rect = readonly [number, number, number, number];
/** by sheet and frame: the old swinging hand a walking frame still shows under the cut, rubbed out (left, top, right, bottom, inclusive), one rectangle or several */
const RUB = data.rub as unknown as Readonly<Record<string, Readonly<Record<string, Rect | readonly Rect[]>>>>;
/** by sheet and frame: the patch's lowest row where her other arm swings before the torch, so the frame keeps that arm whole (the stand's rows, as `cut`) */
const FRONT = data.front as unknown as Readonly<Record<string, Readonly<Record<string, number>>>>;

/** The rectangles rubbed out of a frame. */
export function rubsOf(name: string, frame: number): readonly Rect[] {
  const r = RUB[name]?.[frame];
  return r === undefined ? [] : typeof r[0] === 'number' ? [r as Rect] : (r as readonly Rect[]);
}

/** A sheet that takes a torch: its race, view and name, the kit folder it lies in, whether every frame is the stand (`still`) and whether it walks. */
export interface TorchSheet {
  race: string;
  view: string;
  name: string;
  kit: string;
  still: boolean;
  walking: boolean;
}

/** What a sheet's torch copy is made of, or none for a sheet that takes no torch (carrying, lifting, fishing, a view with no patch). */
export function torchSheetOf(key: string): TorchSheet | undefined {
  const m = /^(.*chars\/)((human|elf|skeleton)_(hit|idle|jog|slow_walk)_(front|left|back)(_v2)?)$/.exec(key);
  if (!m) return undefined;
  const [, kit, name, race, verb, view] = m as unknown as string[];
  if (!(name! in SHEETS) || !PIECES[`${race}_${view}`]) return undefined;
  return { race: race!, view: view!, name: name!, kit: kit!, still: SHEETS[name!] === null, walking: verb === 'jog' || verb === 'slow_walk' };
}

/** The frame's offset from the stand, art px; past the sheet's drawn frames the last one's. */
export function torchOffset(name: string, frame: number): readonly [number, number] {
  const at = SHEETS[name];
  const p = at?.[Math.min(at.length - 1, Math.max(0, frame))];
  return p ? [p[0]!, p[1]!] : [0, 0];
}

/** Empties the loose pieces of a frame: what is not joined to anything of `LOOSE` pixels or more. */
export function dropLoose(rgba: Uint8ClampedArray, w: number, h: number, limit = LOOSE): void {
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || rgba[start * 4 + 3]! < 128) continue;
    const part = [start];
    seen[start] = 1;
    for (let i = 0; i < part.length; i++) {
      const at = part[i]!;
      const x = at % w;
      const y = (at - x) / w;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const n = ny * w + nx;
          if (!seen[n] && rgba[n * 4 + 3]! >= 128) {
            seen[n] = 1;
            part.push(n);
          }
        }
    }
    if (part.length < limit) for (const at of part) rgba[at * 4 + 3] = 0;
  }
}

/** The ink line on the edge a rub cut: the kit's own rule (an opaque pixel that touches a transparent one is ink), only round the rubbed rectangle. */
export function inkRubbed(rgba: Uint8ClampedArray, w: number, h: number, rect: readonly number[]): void {
  const [a, b, c, d] = rect as [number, number, number, number];
  const clear = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || rgba[(y * w + x) * 4 + 3]! < 128;
  for (let y = Math.max(0, b - 1); y <= Math.min(h - 1, d + 1); y++)
    for (let x = Math.max(0, a - 1); x <= Math.min(w - 1, c + 1); x++)
      if (!clear(x, y) && (clear(x - 1, y) || clear(x + 1, y) || clear(x, y - 1) || clear(x, y + 1))) rgba.set(INK, (y * w + x) * 4);
}

/** A 2D context of either kind: the page's canvas or a worker's OffscreenCanvas. */
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type Picture = CanvasImageSource & { width: number; height: number };

/**
 * Whether `p` is a picture of whole `w` x `h` frames, one at least. A picture cut in another cell is refused: the torch's patch and the stand it is laid by are read by the sheet's own
 * cell, and a patch drawn for another one would lie off the hand.
 */
export const whole = (p: { width: number; height: number }, w: number, h: number): boolean => p.width >= w && p.height >= h && p.width % w === 0 && p.height % h === 0;

/** What a stepped job is doing now (a proof rig's label: held-torch.ts names the steps that ran long by it). */
export const composeStage = { at: '' };

/**
 * Draws one sheet's torch copy onto `ctx`, cell by cell. `scale` is the picture's pixels per frame pixel (1 for the colours, 0.5 for a normal map), `stand` the
 * sheet a held frame is drawn from. It yields after each cell, so a caller can spread the sheet over frames (`torchPump`).
 */
export function* paint(ctx: Ctx2D, sheet: Picture, stand: Picture, patch: Picture, s: TorchSheet, w: number, h: number, scale: number): Generator<void, number> {
  const piece = PIECES[`${s.race}_${s.view}`]!;
  const [x0, y0, x1, y1raw] = piece.box as [number, number, number, number];
  const y1 = s.walking ? Math.min(y1raw, piece.cut) : y1raw;
  const cw = Math.round(w * scale);
  const ch = Math.round(h * scale);
  const cols = Math.max(1, Math.round(ctx.canvas.width / cw));
  const count = cols * Math.max(1, Math.round(ctx.canvas.height / ch));
  const sx = Math.floor(x0 * scale);
  const sy = Math.floor(y0 * scale);
  const sw = Math.ceil((x1 + 1) * scale) - sx;
  for (let i = 0; i < count; i++) {
    const cx = (i % cols) * cw;
    const cy = Math.floor(i / cols) * ch;
    const [dx, dy] = torchOffset(s.name, i);
    const sh = Math.ceil((Math.min(y1, FRONT[s.name]?.[i] ?? y1) + 1) * scale) - sy;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cw, ch);
    ctx.clip();
    ctx.clearRect(cx, cy, cw, ch);
    ctx.drawImage(s.still ? stand : sheet, s.still ? 0 : cx, s.still ? 0 : cy, cw, ch, cx, cy, cw, ch);
    const tx = cx + sx + Math.round(dx * scale);
    const ty = cy + sy + Math.round(dy * scale);
    ctx.clearRect(tx, ty, sw, sh);
    ctx.drawImage(patch, sx, sy, sw, sh, tx, ty, sw, sh);
    for (const [a, b, c, d] of rubsOf(s.name, i)) {
      ctx.clearRect(cx + Math.floor(a * scale), cy + Math.floor(b * scale), Math.ceil((c + 1) * scale) - Math.floor(a * scale), Math.ceil((d + 1) * scale) - Math.floor(b * scale));
    }
    ctx.restore();
    yield;
  }
  return count;
}

/**
 * The copy's clean-up, cell by cell, on the cells `paint` drew: what the box cut loose from her body is dropped and the edge a rub cut is inked (`dropLoose`, `inkRubbed`).
 * It yields after each cell.
 */
export function* cleanCells(ctx: Ctx2D, s: TorchSheet, w: number, h: number, count: number): Generator<void> {
  const cols = Math.max(1, Math.round(ctx.canvas.width / w));
  for (let i = 0; i < count; i++) {
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    const t0 = performance.now();
    const cell = ctx.getImageData(x, y, w, h);
    const t1 = performance.now();
    dropLoose(cell.data, w, h);
    for (const rub of rubsOf(s.name, i)) inkRubbed(cell.data, w, h, rub);
    const t2 = performance.now();
    ctx.putImageData(cell, x, y);
    composeStage.at = `cell ${w}x${h} get ${(t1 - t0).toFixed(0)} drop ${(t2 - t1).toFixed(0)} put ${(performance.now() - t2).toFixed(0)}`;
    yield;
  }
}
