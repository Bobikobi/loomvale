import { describe, expect, it } from 'vitest';
import { ROWS_OF } from '../src/feel-record';

/** A sheet of RGBA pixels the stubs below read, and a frame cut out of it the way Phaser describes one (trim offset x,y; real size; the cut's place on the sheet). */
interface Sheet { w: number; h: number; a: Uint8Array }
interface FrameStub { realWidth: number; realHeight: number; x: number; y: number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; name: string; source: { image: Sheet } }

/** The page's side of the reader: a scratch canvas that copies a cut of a sheet, and the texture manager's per-pixel alpha (Phaser's own arithmetic, `TextureManager.getPixelAlpha`). */
function page(sheet: Sheet, f: FrameStub, calls: { n: number }) {
  const canvas = { width: 0, height: 0 };
  let buf = new Uint8ClampedArray(0);
  const ctx = {
    canvas,
    clearRect: () => { buf = new Uint8ClampedArray(canvas.width * canvas.height * 4); },
    drawImage: (src: Sheet, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) => {
      for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
        const X = dx + i, Y = dy + j;
        if (X < 0 || Y < 0 || X >= canvas.width || Y >= canvas.height) continue;
        buf[(Y * canvas.width + X) * 4 + 3] = src.a[(sy + j) * src.w + sx + i]!;
      }
    },
    getImageData: () => { calls.n++; return { data: buf }; },
  };
  const textures = {
    getPixelAlpha: (x: number, y: number) => {
      x = x - f.x + f.cutX; y = y - f.y + f.cutY;
      return x >= f.cutX && x < f.cutX + f.cutWidth && y >= f.cutY && y < f.cutY + f.cutHeight ? sheet.a[y * sheet.w + x]! : null;
    },
  };
  return { document: { createElement: () => ({ getContext: () => ctx }) }, textures };
}

function readers(sheet: Sheet, f: FrameStub, opts: { breakDraw?: boolean } = {}) {
  const calls = { n: 0 };
  const pg = page(sheet, f, calls);
  if (opts.breakDraw) pg.document.createElement = () => { throw new Error('no 2d context'); };
  const R = { rows: {} as Record<string, number>, bots: {} as Record<string, number>, rowFault: undefined as string[] | undefined };
  const g = { world: { textures: pg.textures } };
  const make = new Function('R', 'g', 'document', `${ROWS_OF}; return { rowOf, botOf };`) as (R: unknown, g: unknown, d: unknown) => { rowOf: (p: unknown, k: string) => number; botOf: (p: unknown, k: string) => number };
  const { rowOf, botOf } = make(R, g, pg.document);
  const p = { frame: f, texture: { key: 'sheet' } };
  return { rowOf: (k: string) => rowOf(p, k), botOf: (k: string) => botOf(p, k), R, calls };
}

/** What today's recorder (before this change) read: the first and last opaque row by getPixelAlpha, every second column from 0. */
function oldRows(sheet: Sheet, f: FrameStub): [number, number] {
  const alpha = (x: number, y: number) => { x = x - f.x + f.cutX; y = y - f.y + f.cutY; return x >= f.cutX && x < f.cutX + f.cutWidth && y >= f.cutY && y < f.cutY + f.cutHeight ? sheet.a[y * sheet.w + x]! : 0; };
  let top = f.realHeight, bot = -1;
  for (let y = 0; y < f.realHeight && top === f.realHeight; y++) for (let x = 0; x < f.realWidth; x += 2) if (alpha(x, y) > 0) { top = y; break; }
  for (let y = f.realHeight - 1; y >= 0 && bot < 0; y--) for (let x = 0; x < f.realWidth; x += 2) if (alpha(x, y) > 0) { bot = y; break; }
  return [top, bot];
}

function seeded(seed: number) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

function randomCase(rnd: () => number): { sheet: Sheet; f: FrameStub } {
  const w = 20 + Math.floor(rnd() * 40), h = 20 + Math.floor(rnd() * 40);
  const a = new Uint8Array(w * h);
  // a blob that does not touch every row, and a stray pixel on an ODD column the every-second-column scan must not see
  const x0 = Math.floor(rnd() * (w / 2)), y0 = Math.floor(rnd() * (h / 2)), x1 = x0 + 2 + Math.floor(rnd() * (w - x0 - 2)), y1 = y0 + 2 + Math.floor(rnd() * (h - y0 - 2));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = rnd() < 0.7 ? 255 : 0;
  a[Math.floor(rnd() * h) * w + 2 * Math.floor(rnd() * (w / 2)) + 1] = 90;
  const cutX = Math.floor(rnd() * 6), cutY = Math.floor(rnd() * 6), cutWidth = w - cutX - Math.floor(rnd() * 6), cutHeight = h - cutY - Math.floor(rnd() * 6);
  const trimX = Math.floor(rnd() * 4), trimY = Math.floor(rnd() * 4);
  const f: FrameStub = { realWidth: cutWidth + trimX + Math.floor(rnd() * 4), realHeight: cutHeight + trimY + Math.floor(rnd() * 4), x: trimX, y: trimY, cutX, cutY, cutWidth, cutHeight, name: 'f', source: { image: { w, h, a } } };
  return { sheet: { w, h, a }, f };
}

describe('the recorder reads a frame\'s head and sole rows once, and gets today\'s rows', () => {
  it('on 300 random trimmed and cut frames the batch read equals the per-pixel scan', () => {
    const rnd = seeded(7);
    for (let i = 0; i < 300; i++) {
      const { sheet, f } = randomCase(rnd);
      const r = readers(sheet, f);
      const [top, bot] = oldRows(sheet, f);
      expect([r.rowOf('k'), r.botOf('k')], `case ${i}`).toEqual([top, bot]);
      expect(r.R.rowFault).toBeUndefined();
    }
  });

  it('reads the pixels once for a frame key however often asked (the per-pixel scan read a pixel a call)', () => {
    const { sheet, f } = randomCase(seeded(3));
    const r = readers(sheet, f);
    for (let i = 0; i < 50; i++) { r.rowOf('k'); r.botOf('k'); }
    expect(r.calls.n).toBe(1);
  });

  it('an empty frame has no head row and no sole row, as before', () => {
    const f: FrameStub = { realWidth: 6, realHeight: 9, x: 0, y: 0, cutX: 0, cutY: 0, cutWidth: 6, cutHeight: 9, name: 'f', source: { image: { w: 6, h: 9, a: new Uint8Array(54) } } };
    const r = readers(f.source.image, f);
    expect([r.rowOf('k'), r.botOf('k')]).toEqual([9, -1]);
  });

  it('when the batch read throws, the per-pixel scan answers with today\'s rows and the throw is kept', () => {
    const { sheet, f } = randomCase(seeded(11));
    const r = readers(sheet, f, { breakDraw: true });
    expect([r.rowOf('k'), r.botOf('k')]).toEqual(oldRows(sheet, f));
    expect(r.R.rowFault?.[0]).toContain('no 2d context');
  });
});
