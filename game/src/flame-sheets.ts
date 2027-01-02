import type Phaser from 'phaser';
import { canSendAway, sendAway } from './halo-away';
import type { AwayMade } from './halo-worker';

interface FlameSheet {
  /** undefined while away, null if the worker could not read the sheet */
  pixels?: AwayMade['sheet'] | null;
  frames: Map<string, Uint8ClampedArray>;
}

const sheets = new WeakMap<object, FlameSheet>();

/** Ask for a static loop or marker when it is made, before it needs a night copy. Frame windows of the same sheet share the read. */
export function prepareFlameSheet(texture: Phaser.Textures.Texture): void {
  if (!canSendAway()) return;
  for (const { image, width: w, height: h } of texture.source) {
    if (!image || sheets.has(image)) continue;
    const sheet: FlameSheet = { frames: new Map() };
    sheets.set(image, sheet);
    sendAway({ job: 'sheet', cut: { source: image as ImageBitmapSource, x: 0, y: 0, w, h } }, (made) => {
      sheet.pixels = made?.sheet ?? null;
    });
  }
}

export function flameSheet(frame: Phaser.Textures.Frame): FlameSheet | undefined {
  const { image } = frame.source;
  return image ? sheets.get(image) : undefined;
}

/** Take a frame's own window at the copy's art size, as drawImage with smoothing off did. */
export function flameFrame(sheet: FlameSheet, key: string, frame: Phaser.Textures.Frame, w: number, h: number): Uint8ClampedArray {
  const kept = sheet.frames.get(key);
  if (kept) return kept;
  const { px, cw } = sheet.pixels!;
  const { cutX, cutY, cutWidth, cutHeight } = frame;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = ((cutY + Math.floor(((y + 0.5) * cutHeight) / h)) * cw + cutX) * 4;
    for (let x = 0; x < w; x++) {
      const from = row + Math.floor(((x + 0.5) * cutWidth) / w) * 4;
      const to = (y * w + x) * 4;
      rgba[to] = px[from]!;
      rgba[to + 1] = px[from + 1]!;
      rgba[to + 2] = px[from + 2]!;
      rgba[to + 3] = px[from + 3]!;
    }
  }
  sheet.frames.set(key, rgba);
  return rgba;
}
