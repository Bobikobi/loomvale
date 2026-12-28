import type * as Phaser from 'phaser';

import { alphaKnown, keepAlpha, readsWhole, type SheetAlpha } from './sheet-alpha';

export type CoverTextures = Pick<Phaser.Textures.TextureManager, 'exists' | 'get'>;
export type NearCover = { o: { frame: Phaser.Textures.Frame; visible: boolean; active: boolean } };

interface Ask {
  source: HTMLCanvasElement | ImageBitmap;
  key: string;
  live: () => boolean;
}

/** One sheet at a time, taking new arrivals before the older sheets still waiting. */
export class CoverAlphaAhead {
  private readonly asked = new WeakMap<CanvasImageSource, string>();
  private readonly canvases = new Map<string, WeakMap<CanvasImageSource, SheetAlpha>>();
  private readonly pending: Ask[] = [];
  private current?: Ask;
  private worker?: Worker;
  private stopped = false;

  canvasOf(source: CanvasImageSource): SheetAlpha | undefined {
    const key = this.asked.get(source);
    return key === undefined ? undefined : this.canvases.get(key)?.get(source);
  }

  askNear(list: readonly NearCover[], textures: CoverTextures, skip: ((o: object) => unknown) | undefined, hasNormalAlpha: (frame: Phaser.Textures.Frame) => boolean): void {
    if (this.stopped || typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    for (const { o } of list) {
      if (!o.visible || !o.active || skip?.(o)) continue;
      const { texture, source: textureSource } = o.frame;
      // The scene can draw more frames into a CanvasTexture after a snapshot.
      if ('getContext' in texture) continue;
      const source = textureSource.image;
      if (!(source instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap))) continue;
      if (this.asked.has(source) || alphaKnown(source) || !readsWhole(source) || hasNormalAlpha(o.frame)) continue;
      const key = texture.key;
      this.asked.set(source, key);
      this.pending.push({
        source,
        key,
        live: () => textures.exists(key) && textures.get(key) === texture && texture.source.includes(textureSource) && textureSource.image === source,
      });
    }
    this.next();
  }

  stop(): void {
    this.stopped = true;
    this.worker?.terminate();
    this.worker = undefined;
    this.current = undefined;
    this.pending.length = 0;
  }

  private next(): void {
    if (this.current || this.stopped) return;
    let ask = this.pending.pop();
    while (ask && (!ask.live() || alphaKnown(ask.source))) ask = this.pending.pop();
    if (!ask) return;
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./cover-alpha-worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event: MessageEvent<SheetAlpha | null>) => this.finish(event.data);
        this.worker.onerror = () => this.stop();
        this.worker.onmessageerror = () => this.stop();
      }
      this.current = ask;
      void this.send(this.worker, ask);
    } catch {
      this.stop();
    }
  }

  private async send(worker: Worker, ask: Ask): Promise<void> {
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(ask.source);
      if (this.current === ask && ask.live() && !alphaKnown(ask.source)) {
        worker.postMessage(bitmap, [bitmap]);
        return;
      }
    } catch {
      // A failed snapshot leaves this sheet on the synchronous path.
    }
    bitmap?.close();
    if (this.current === ask) this.finish(null);
  }

  private finish(read: SheetAlpha | null): void {
    const ask = this.current;
    this.current = undefined;
    if (ask && read && ask.live()) {
      if (ask.source instanceof HTMLCanvasElement) {
        // Keep the canvas copy local to FrameAlpha.
        let sheets = this.canvases.get(ask.key);
        if (!sheets) this.canvases.set(ask.key, (sheets = new WeakMap()));
        sheets.set(ask.source, read);
      } else keepAlpha(ask.source, read);
    }
    this.next();
  }
}
