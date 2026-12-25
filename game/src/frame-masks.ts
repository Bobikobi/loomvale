/**
 * Which pixels of a frame are drawn, read once a frame of a sheet and kept: the grass asks it for what stands in it (painted-blades.ts), and the see-through window for the kit's plants over the
 * figure (see-marks.ts). It stood in the grass before, so on a land without blades the window did not see those plants at all.
 */
import type * as Phaser from 'phaser';
import { alphaKnown, maskOfSheet, sheetAlpha } from './sheet-alpha';

export interface FrameMask { w: number; h: number; d: Uint8Array; sat?: Int32Array }

/** alpha over this is drawn: a faint rim px is drawn too */
const OVER = 16;

export class FrameMasks {
  private readonly kept = new Map<string, FrameMask | null>();

  /** A frame's alpha as a mask; null when its picture cannot be read. */
  of(f: Phaser.Textures.Frame): FrameMask | null {
    const key = `${f.texture.key}|${f.name}`;
    const had = this.kept.get(key);
    if (had !== undefined) return had;
    const out = read(f);
    this.kept.set(key, out);
    return out;
  }
}

function read(f: Phaser.Textures.Frame): FrameMask | null {
  const img = f.source.image as CanvasImageSource | undefined;
  if (!img) return null;
  const { cutWidth: w, cutHeight: h } = f;
  // a sheet another pass has read already (sheet-alpha.ts) costs no read of its own
  const sheet = alphaKnown(img) ? sheetAlpha(img) : null;
  const cut = sheet && maskOfSheet(sheet, f.cutX, f.cutY, w, h, OVER);
  if (cut) return { w, h, d: cut };
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(img, f.cutX, f.cutY, w, h, 0, 0, w, h);
  const px = x.getImageData(0, 0, c.width, c.height).data;
  const d = new Uint8Array(c.width * c.height);
  for (let q = 0; q < d.length; q++) d[q] = (px[q * 4 + 3] ?? 0) > OVER ? 1 : 0;
  return { w: c.width, h: c.height, d };
}
