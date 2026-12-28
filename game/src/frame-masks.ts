/**
 * Which pixels of a frame are drawn, read once a frame of a sheet and kept: the grass asks it for what stands in it (painted-blades.ts), and the see-through window for the kit's plants over the
 * figure (see-marks.ts). It stood in the grass before, so on a land without blades the window did not see those plants at all.
 */
import type * as Phaser from 'phaser';
import { sendAway } from './halo-away';
import { alphaKnown, drawnMask, maskOfSheet, sheetAlpha } from './sheet-alpha';

export interface FrameMask { w: number; h: number; d: Uint8Array; sat?: Int32Array }

/** alpha over this is drawn: a faint rim px is drawn too */
const OVER = 16;

export class FrameMasks {
  private readonly kept = new Map<string, FrameMask | null>();
  /** the frames the worker reads now, or will */
  private readonly away = new Set<string>();

  /** `sheets`: a sheet's alpha where another reader holds it in plain memory by its key (normal-maps.ts alphaOf): a kit piece's picture is a canvas of the graphics card, and reading it back waits for the card */
  constructor(private readonly sheets?: (key: string) => { alpha: Uint8Array; aw: number; ah: number } | undefined) {}

  /** A frame's alpha as a mask; null when its picture cannot be read. */
  of(f: Phaser.Textures.Frame): FrameMask | null {
    const key = `${f.texture.key}|${f.name}`;
    const had = this.kept.get(key);
    if (had !== undefined) return had;
    const out = this.held(f) ?? read(f);
    this.kept.set(key, out);
    return out;
  }

  /** The mask where it costs no read of a picture; else undefined, and the worker reads it for the next that asks. */
  soon(f: Phaser.Textures.Frame): FrameMask | null | undefined {
    const key = `${f.texture.key}|${f.name}`;
    const had = this.kept.get(key);
    if (had !== undefined) return had;
    const out = this.held(f);
    if (out) this.kept.set(key, out);
    else if (!this.away.has(key)) {
      this.away.add(key);
      const { cutWidth: w, cutHeight: h } = f;
      sendAway({ job: 'mask', frame: f, over: OVER }, (made) => {
        this.away.delete(key);
        if (!this.kept.has(key)) this.kept.set(key, made?.mask ? { w, h, d: made.mask } : read(f));
      });
    }
    return out ?? undefined;
  }

  /** Cut from a read another pass has done already: of the picture (sheet-alpha.ts), or of its sheet by the key. */
  private held(f: Phaser.Textures.Frame): FrameMask | null {
    const img = f.source?.image as unknown as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (!img) return null;
    const { cutX, cutY, cutWidth: w, cutHeight: h } = f;
    const own = alphaKnown(img) ? sheetAlpha(img) : null;
    // by the key: of the very picture the frame is cut from, and no other source of the texture
    const kept = own || f.source !== f.texture.source?.[0] ? undefined : this.sheets?.(f.texture.key);
    const sheet = own ?? (kept && kept.aw === img.width && kept.ah === img.height ? { w: kept.aw, h: kept.ah, alpha: kept.alpha } : null);
    const d = sheet && maskOfSheet(sheet, cutX, cutY, w, h, OVER);
    return d && { w, h, d };
  }
}

function read(f: Phaser.Textures.Frame): FrameMask | null {
  const img = f.source?.image as CanvasImageSource | undefined;
  if (!img) return null;
  const { cutWidth: w, cutHeight: h } = f;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(img, f.cutX, f.cutY, w, h, 0, 0, w, h);
  return { w: c.width, h: c.height, d: drawnMask(x.getImageData(0, 0, c.width, c.height).data, OVER) };
}
