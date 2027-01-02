import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMPFIRE_SPLIT } from '../src/effects';
import { shapeColdFlame } from '../src/flame-bend';
import { FlameOver } from '../src/flame-over';
import { prepareFlameSheet } from '../src/flame-sheets';
import { sendNext } from '../src/halo-away';

afterEach(() => vi.unstubAllGlobals());

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});

// The night copy of the camp fire's loop is cut by the covers once and kept (flame-over.ts). A fire's answer (a flare, a lean, a breath) is a scale and a
// turn about the foot: it must reach the drawn copy and cost no new cut and no new upload.
const ART = 4;
if (typeof ImageData === 'undefined') (globalThis as { ImageData?: unknown }).ImageData = class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} };

function rig() {
  const put = vi.fn();
  const drawn = vi.fn();
  const ctx = { imageSmoothingEnabled: false, clearRect: vi.fn(), drawImage: drawn, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }), putImageData: put };
  const canvas = { width: 0, height: 0, getContext: () => ctx, setFilter: vi.fn(), refresh: vi.fn() };
  const textures = {
    exists: () => false,
    remove: vi.fn(),
    createCanvas: (_key: string, w: number, h: number) => Object.assign(canvas, { width: w, height: h }),
  };
  const mk = () => ({
    originX: 0, originY: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, visible: false, crop: undefined as number[] | undefined, depth: 0, alpha: 1,
    setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setScale(x: number, y: number) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(r: number) { this.rotation = r; return this; },
    setDepth(d: number) { this.depth = d; return this; },
    isTinted: false, tint: 0xffffff,
    get tintTopLeft() { return this.tint; },
    setTint(tint: number) { this.tint = tint; this.isTinted = tint !== 0xffffff; return this; },
    setAlpha(a: number) { this.alpha = a; return this; },
    setVisible(v: boolean) { this.visible = v; return this; },
    texture: { key: '' },
    frame: { name: '' },
    setTexture(key: string, frame = '__BASE') { this.texture.key = key; return this.setFrame(frame); },
    setFrame(name: string) { this.frame.name = name; return this; },
    setCrop(...c: number[]) { this.crop = c.length ? c : undefined; return this; },
  });
  const img = mk();
  const bands = Array.from({ length: CAMPFIRE_SPLIT.bands - 1 }, mk);
  const logs = mk();
  // made in the order the copy asks: the lowest band, the upper bands (top first), the logs
  const made = [img, ...bands, logs];
  const scene = { textures, add: { image: (_x: number, _y: number, key: string) => made.shift()?.setTexture(key) } };
  return { over: new FlameOver(scene as never, 'flame-over-test', 1), ctx, put, img, bands, logs };
}

/** A loop sprite 10 x 14 world px at its frame, origin on the foot (0.5, 0.9), answered by scale (sx, sy) and a turn. */
function loop(sx: number, sy: number, rotation = 0, originY = 0.9) {
  return { x: 100, y: 50, originX: 0.5, originY, displayWidth: 10 * sx, displayHeight: 14 * sy, rotation, alpha: 1, frame: { texture: { key: 'campfire' }, name: '3', source: { image: {} }, cutX: 0, cutY: 0, cutWidth: 40, cutHeight: 56 } };
}

describe('the night copy of a fire answers by transform, not by a new cut', () => {
  it('draws the unanswered frame as before when there is no answer', () => {
    const { over, put, img } = rig();
    over.show(loop(1, 1) as never, [], ART);
    expect(put).toHaveBeenCalledTimes(1);
    expect([img.scaleX, img.scaleY, img.rotation]).toEqual([1 / ART, 1 / ART, 0]);
    // the foot (origin) stands where the sprite's does
    expect([img.originX, img.originY]).toEqual([0.5, 0.9]);
    // the cut sits on the art grid as it always did: the foot is within one art px of the sprite's
    expect(Math.abs(img.x - 100)).toBeLessThanOrEqual(1 / ART);
    expect(Math.abs(img.y - 50)).toBeLessThanOrEqual(1 / ART);
  });

  it('a flare, a lean and a breath change the drawn scale and turn and cut and upload nothing again', () => {
    const { over, put, img } = rig();
    over.show(loop(1, 1) as never, [], ART);
    over.show(loop(1.25, 1.6, 0.3) as never, [], ART, 1.25, 1.6);
    over.show(loop(0.88, 0.62, -0.3) as never, [], ART, 0.88, 0.62);
    expect(put).toHaveBeenCalledTimes(1);
    expect(img.scaleX).toBeCloseTo(0.88 / ART, 10);
    expect(img.scaleY).toBeCloseTo(0.62 / ART, 10);
    expect(img.rotation).toBe(-0.3);
    expect(img.visible).toBe(true);
  });

  it('a pulsing marker\'s copy is as clear as the marker, and its pulse cuts nothing again', () => {
    const { over, put, img } = rig();
    over.show({ ...loop(1, 1), alpha: 0.3 } as never, [], ART);
    expect(img.alpha).toBe(0.3);
    over.show({ ...loop(1, 1), alpha: 0.6 } as never, [], ART);
    expect(img.alpha).toBe(0.6);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('a changed cover list still cuts again', () => {
    const { over, put } = rig();
    over.show(loop(1, 1) as never, [], ART);
    over.show(loop(1.2, 1.2) as never, [{ key: 'a-bush#1', view: { bx: 0, by: 0, bw: 1, bh: 1, cutX: 0, cutY: 0, cutW: 1, cutH: 1, flipX: false }, alpha: new Uint8Array(1), aw: 1, ah: 1 }] as never, ART, 1.2, 1.2);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('uses the live texture directly until a cover needs the current pixels', () => {
    const { over, img, put } = rig();
    const sprite = loop(1, 1);
    const cover = { key: 'bush', view: { bx: 0, by: 0, bw: 1, bh: 1, cutX: 0, cutY: 0, cutW: 1, cutH: 1, flipX: false }, alpha: new Uint8Array(1), aw: 1, ah: 1 };
    const show = (revision: number, covers: typeof cover[]) =>
      over.show(sprite as never, covers, ART, 1, 1, undefined, undefined, undefined, true, undefined, 1, revision);
    show(1, []);
    show(2, []);
    expect(img.texture.key).toBe('campfire');
    expect(put).not.toHaveBeenCalled();
    show(2, [cover]);
    show(2, [cover]);
    expect(put).toHaveBeenCalledTimes(1);
    show(3, [cover]);
    expect(put).toHaveBeenCalledTimes(2);
    show(3, []);
    expect(img.texture.key).toBe('campfire');
  });

  it('reads the cold silhouette even when the hot sheet had the same frame number', () => {
    const { over, ctx, put } = rig();
    const split = { ...CAMPFIRE_SPLIT, foot: 50 };
    const sprite = loop(1, 1, 0, 40 / 56);
    over.show(sprite as never, [], ART, 1, 1, split);
    sprite.frame.texture.key = 'cold-campfire';
    const cold = shapeColdFlame(new Uint8ClampedArray(40 * 56 * 4).fill(255), 40, 56, split.row, 20);
    // The day sheet and the night copy use the same pixels ahead of any cover.
    ctx.getImageData = () => ({ data: cold });
    over.show(sprite as never, [], ART, 1, 1, split, undefined, undefined, false);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.lastCall?.[0].data).toEqual(cold);
  });

  it('cools the flame and hides its logs without changing the cut', () => {
    const { over, put, img, bands, logs } = rig();
    const split = { ...CAMPFIRE_SPLIT, foot: 50 };
    const sprite = loop(1, 1, 0, 40 / 56);
    over.show(sprite as never, [], ART, 1, 1, split);
    expect(logs.visible).toBe(true);
    const cool = { ...sprite, alpha: 0.8, isTinted: true, tintTopLeft: 0xe09050 };
    over.show(cool as never, [], ART, 1, 1, split, undefined, undefined, false);
    for (const band of [img, ...bands]) {
      expect(band.tint).toBe(0xe09050);
      expect(band.alpha).toBe(0.8);
    }
    expect(logs.visible).toBe(false);
    expect(logs.tint).toBe(0xffffff);
    over.show({ ...sprite, tintTopLeft: 0xffffff } as never, [], ART, 1, 1, split);
    expect([img, ...bands].every((band) => band.tint === 0xffffff && band.alpha === 1)).toBe(true);
    expect(logs.visible).toBe(true);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('a split frame is drawn in pieces from one cut: the flame in level bands bent from the cut line, the logs unanswered at the foot', () => {
    const { over, put, img, bands, logs } = rig();
    // the flame sprite's origin is the cut line (row 40 of 56), the foot is row 50
    const split = { ...CAMPFIRE_SPLIT, foot: 50 };
    const flame = (sx: number, sy: number) => ({ ...loop(sx, sy, 0, 40 / 56), x: 100, y: 50 });
    const none = new Array(CAMPFIRE_SPLIT.bands).fill(0) as number[];
    over.show(flame(1, 1) as never, [], ART, 1, 1, split, none);
    const bend = none.map((_, i, all) => (i === all.length - 1 ? 0 : (all.length - 1 - i) * 0.5));
    over.show(flame(1.25, 1.6) as never, [], ART, 1.25, 1.6, split, bend);
    over.show(flame(0.88, 0.62) as never, [], ART, 0.88, 0.62, split, bend);
    // one cut, one upload, however the answer moves
    expect(put).toHaveBeenCalledTimes(1);
    // every band: the flame's scale, no turn, origin on the cut line, its own level rows, moved by its own shift; the one on the logs stays where it is
    expect(bands.length).toBe(CAMPFIRE_SPLIT.bands - 1);
    for (const [i, band] of bands.entries()) {
      expect([band.scaleX, band.scaleY, band.rotation]).toEqual([0.88 / ART, 0.62 / ART, 0]);
      expect(band.originY).toBeCloseTo(40 / 56, 10);
      expect(band.visible).toBe(true);
      expect(band.x - img.x).toBeCloseTo(bend[i]!, 10);
      expect(band.crop?.[1] ?? -1).toBeGreaterThanOrEqual(0);
    }
    // the bands tile the flame part without a gap or an overlap, down to the lowest, which also reaches one seam row under the logs
    const rows = [...bands, img].map((band) => [band.crop![1]!, band.crop![1]! + band.crop![3]!]);
    for (let i = 1; i < rows.length; i++) expect(rows[i]![0]).toBe(rows[i - 1]![1]);
    expect([img.scaleX, img.scaleY, img.rotation]).toEqual([0.88 / ART, 0.62 / ART, 0]);
    // the logs: the frame's own size, level and no turn, origin on the foot, cropped from the cut line down
    expect([logs.scaleX, logs.scaleY, logs.rotation]).toEqual([1 / ART, 1 / ART, 0]);
    expect(logs.originY).toBeCloseTo(50 / 56, 10);
    expect(logs.visible).toBe(true);
    expect(logs.depth).toBeGreaterThan(img.depth);
    const cut = logs.crop?.[1] ?? 0;
    expect(cut).toBeGreaterThan(0);
    // the lowest band reaches the cut line, so no crack opens between the flame and the logs
    expect(img.crop![1]! + img.crop![3]!).toBeGreaterThanOrEqual(cut);
    over.hide();
    expect([img, logs, ...bands].map((o) => o.visible)).toEqual(new Array(CAMPFIRE_SPLIT.bands + 1).fill(false));
  });
});

it('asks for a whole flame sheet once and draws the current frame while two fires wait', async () => {
  const postMessage = vi.fn();
  let maker: { onmessage?: (e: object) => void } = {};
  vi.stubGlobal('Worker', class { constructor() { maker = this as typeof maker; } postMessage = postMessage; });
  vi.stubGlobal('OffscreenCanvas', class {});
  const cut = vi.fn(async () => ({ close: () => undefined }));
  vi.stubGlobal('createImageBitmap', cut);
  const sprite = loop(1, 1);
  const other = { ...sprite, frame: { ...sprite.frame, name: '4', cutX: 40 } };
  const source = { image: sprite.frame.source.image, width: 80, height: 56 };
  const texture = { source: [source] };
  Object.assign(sprite.frame.source, source);
  prepareFlameSheet(texture as never);
  prepareFlameSheet(texture as never);
  expect(sendNext()).toBe(true);
  const a = rig();
  const b = rig();
  a.over.show(sprite as never, [], ART);
  b.over.show(other as never, [], ART);
  expect([a.img.visible, a.img.frame.name, b.img.visible, b.img.frame.name]).toEqual([true, '3', true, '4']);
  a.over.show(other as never, [], ART);
  expect(a.img.frame.name).toBe('4');
  expect(a.put).not.toHaveBeenCalled();
  expect(b.put).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
  expect(cut).toHaveBeenCalledWith(source.image, 0, 0, 80, 56);
  const rgba = new Uint8ClampedArray(80 * 56 * 4);
  rgba.set([11, 22, 33, 129]);
  rgba.set([33, 22, 11, 192], 40 * 4);
  maker.onmessage!({ data: { id: postMessage.mock.calls[0]![0].id, sheet: { px: rgba, cw: 80, ch: 56 } } });
  a.over.show(sprite as never, [], ART);
  b.over.show(other as never, [], ART);
  expect(a.put.mock.lastCall?.[0].data.slice(0, 4)).toEqual(rgba.slice(0, 4));
  expect(b.put.mock.lastCall?.[0].data.slice(0, 4)).toEqual(rgba.slice(160, 164));
  expect(a.ctx.drawImage).not.toHaveBeenCalled();
  expect(b.ctx.drawImage).not.toHaveBeenCalled();
  expect(sendNext()).toBe(false);
});
