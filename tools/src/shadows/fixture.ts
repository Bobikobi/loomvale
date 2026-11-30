/**
 * Cuts a window out of a capture folder into a small fixture for the shadows test: the frames of the two hours of PAIR (as drawn, cast pass out, plates only) cropped to the window, and the
 * record of the pieces whose foot lies in it, re-based to the window's corner with their masks cropped.
 *
 *   pnpm exec tsx tools/src/shadows/fixture.ts <capture dir> <view> <x0> <y0> <x1> <y1> <out dir> [--keep a,b]
 *
 * `--keep` lists piece names (`snag 350`) to keep whatever their foot, none of the others are. The fixtures in tools/test/fixtures/shadows were cut so, from a capture of the valley's engine at
 * develop, 30 November 2026; each folder's README says which window.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { CapturedPiece, CapturedView } from './capture';
import { packBits, unpackBits } from './image';
import { PAIR } from './measure';

export interface Window {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A piece's record cut to a window, or undefined when nothing of it is left. Its box is clipped to the window and its mask cropped to match. */
export function cutPiece(p: CapturedPiece, win: Window): CapturedPiece | undefined {
  const [l, t, w, h] = p.box;
  const alpha = unpackBits(p.mask, w, h);
  const nl = Math.max(l, win.x0);
  const nt = Math.max(t, win.y0);
  const nr = Math.min(l + w, win.x1);
  const nb = Math.min(t + h, win.y1);
  if (nr <= nl || nb <= nt) return undefined;
  const out = new Uint8Array((nr - nl) * (nb - nt));
  let any = false;
  for (let y = nt; y < nb; y++) {
    for (let x = nl; x < nr; x++) {
      const v = alpha[(y - t) * w + (x - l)]!;
      out[(y - nt) * (nr - nl) + (x - nl)] = v;
      if (v) any = true;
    }
  }
  if (!any) return undefined;
  const sh = (b: [number, number, number, number] | null): [number, number, number, number] | null => (b ? [b[0] - win.x0, b[1] - win.y0, b[2], b[3]] : null);
  return { ...p, box: [nl - win.x0, nt - win.y0, nr - nl, nb - nt], objBox: sh(p.objBox), objFoot: p.objFoot ? [p.objFoot[0] - win.x0, p.objFoot[1] - win.y0] : null, depthRow: p.depthRow === null ? null : p.depthRow - win.y0, mask: packBits(out) };
}

function crop(png: PNG, win: Window): PNG {
  const out = new PNG({ width: win.x1 - win.x0, height: win.y1 - win.y0 });
  PNG.bitblt(png, out, win.x0, win.y0, out.width, out.height, 0, 0);
  return out;
}

/** The lowest solid row of a piece's mask, in frame pixels. */
function footOf(p: CapturedPiece): number {
  const [, t, w, h] = p.box;
  const a = unpackBits(p.mask, w, h);
  for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) if (a[y * w + x]) return t + y;
  return t;
}

export function cutFixture(dir: string, view: string, win: Window, out: string, keep: readonly string[] = []): void {
  const rec = JSON.parse(readFileSync(join(dir, `${view}.json`), 'utf8')) as CapturedView;
  mkdirSync(out, { recursive: true });
  const hours = rec.hours
    .filter((h) => PAIR.includes(h.minute))
    .map((h) => {
      for (const tag of ['C', 'K', 'N']) writeFileSync(join(out, `${view}-${h.minute}-${tag}.png`), PNG.sync.write(crop(PNG.sync.read(readFileSync(join(dir, `${view}-${h.minute}-${tag}.png`))), win)));
      const pieces = h.pieces.flatMap((p) => {
        const name = p.kind === 'figure' ? 'figure' : `${p.objKind} ${p.id}`;
        const foot = footOf(p);
        const inside = foot >= win.y0 && foot < win.y1 && p.box[0] + p.box[2] > win.x0 && p.box[0] < win.x1;
        if (!inside && !keep.includes(name)) return [];
        const c = cutPiece(p, win);
        return c ? [c] : [];
      });
      return { ...h, pieces };
    });
  const small: CapturedView = { ...rec, box: [win.x0, win.y0, win.x1 - win.x0, win.y1 - win.y0], size: [win.x1 - win.x0, win.y1 - win.y0], hours };
  writeFileSync(join(out, `${view}.json`), JSON.stringify(small));
}

if (process.argv[1]?.endsWith('shadows/fixture.ts')) {
  const [dir, view, x0, y0, x1, y1, out, flag, list] = process.argv.slice(2);
  if (!dir || !view || !out) throw new Error('usage: fixture.ts <capture dir> <view> <x0> <y0> <x1> <y1> <out dir> [--keep a,b]');
  cutFixture(dir, view, { x0: +x0!, y0: +y0!, x1: +x1!, y1: +y1! }, out, flag === '--keep' ? (list ?? '').split(',') : []);
}
