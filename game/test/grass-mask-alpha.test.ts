import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameMasks } from '../src/frame-masks';
import { alphaKnown, maskOfSheet, sheetAlpha } from '../src/sheet-alpha';

afterEach(() => vi.unstubAllGlobals());

const W = 32;
const H = 8;
/** a sheet of four frames whose alphas run over every value, the rule's own 16 and 17 among them */
const sheet = { width: W, height: H, px: Uint8ClampedArray.from({ length: W * H * 4 }, (_, q) => (q % 4 === 3 ? ((q >> 2) * 37) % 256 : 9)) };

/** A canvas that knows drawImage of the sheet and getImageData; it counts the reads. */
function stubCanvas(): { reads: number } {
  const seen = { reads: 0 };
  vi.stubGlobal('document', {
    createElement: () => {
      let from: [number, number] = [0, 0];
      return {
        getContext: () => ({
          drawImage: (_img: unknown, ...a: number[]) => { from = a.length > 2 ? [a[0]!, a[1]!] : [0, 0]; },
          getImageData: (x: number, y: number, w: number, h: number) => {
            seen.reads++;
            const data = new Uint8ClampedArray(w * h * 4);
            for (let j = 0; j < h; j++) for (let i = 0; i < w * 4; i++) data[j * w * 4 + i] = sheet.px[((from[1] + y + j) * W + from[0] + x) * 4 + i] ?? 0;
            return { data };
          },
        }),
      };
    },
  });
  return seen;
}

const frame = (k: number) => ({ source: { image: sheet }, texture: { key: 'figure' }, name: String(k), cutX: k * 8, cutY: 0, cutWidth: 8, cutHeight: H });
const masks = () => { const m = new FrameMasks(); return { maskOf: (f: unknown) => m.of(f as Parameters<FrameMasks['of']>[0]) }; };

describe("a frame's mask cut from the shared read of its sheet", () => {
  it('is the mask the frame gives read by itself, and costs no read', () => {
    const seen = stubCanvas();
    const own = masks();
    const alone = [0, 1, 2, 3].map((k) => own.maskOf(frame(k))!);
    expect(seen.reads).toBe(4);
    expect(alphaKnown(sheet as unknown as CanvasImageSource)).toBe(false);
    sheetAlpha(sheet as unknown as CanvasImageSource);
    expect(seen.reads).toBe(5);
    const cut = masks();
    expect([0, 1, 2, 3].map((k) => cut.maskOf(frame(k))!)).toEqual(alone);
    expect(seen.reads).toBe(5);
    expect(new Set(alone[0]!.d)).toEqual(new Set([0, 1]));
  });

  it('is not cut for a frame that reaches past its sheet', () => {
    expect(maskOfSheet({ w: 4, h: 4, alpha: new Uint8Array(16) }, 2, 0, 4, 4, 16)).toBeNull();
  });
});
