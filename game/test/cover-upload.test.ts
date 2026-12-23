/**
 * The cover's shade is read linear (its bake is half size). Every upload of its canvas must carry the filter: a plain `refresh()` sets it back to nearest, with the game's
 * antialias off. The three places that upload it are run here on a canvas that stands for the real one.
 */
import { expect, test, vi } from 'vitest';
import { GL_LINEAR, uploadCover } from '../src/cover-upload';
import { PaintedMount } from '../src/painted';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const NEAREST = 0x2600;

/** A canvas texture as Phaser keeps it: `refresh()` uploads with the game's own nearest, an upload through the wrapper with what it names. */
function canvas() {
  const gl = {
    filter: NEAREST,
    uploads: 0,
    flipY: true,
    wrapS: 1,
    wrapT: 1,
    format: 2,
    update(...a: unknown[]): void {
      this.uploads++;
      this.filter = a[6] === a[7] ? (a[6] as number) : NEAREST;
    },
  };
  const ctx = { clearRect() {}, drawImage() {}, putImageData() {} };
  const tex = { canvas: {}, width: 4, height: 4, source: [{ glTexture: gl }], getContext: () => ctx, refresh: () => gl.update(0, 0, 0, 0, 0, 0, NEAREST, NEAREST) };
  return { tex, gl, ctx };
}

const run = (name: string, self: object, ...args: unknown[]): void => (PaintedMount.prototype as unknown as Record<string, (...a: unknown[]) => void>)[name]!.apply(self, args);

test('one upload, with the filter named; without a GL texture the plain refresh', () => {
  const { tex, gl } = canvas();
  uploadCover(tex);
  expect([gl.uploads, gl.filter]).toEqual([1, GL_LINEAR]);
  const plain = { ...tex, source: [{}], refresh: vi.fn() };
  uploadCover(plain);
  expect(plain.refresh).toHaveBeenCalledTimes(1);
});

test("the shade worker's bake leaves the cover read linear", () => {
  const { tex, gl } = canvas();
  const m = { w: 4, h: 4 };
  run('coverBaked', { coverM: m, coverTex: tex, coverLink: { answer: () => ({ lay: true }) }, shadeReader: undefined }, { id: 1, bitmap: { close() {} } });
  expect([gl.uploads, gl.filter]).toEqual([1, GL_LINEAR]);
});

test('the sliced bake leaves the cover read linear', () => {
  const { tex, gl, ctx } = canvas();
  vi.stubGlobal('ImageData', class {});
  const job = { gen: { next: () => ({ done: true }) }, tex, tmp: { getContext: () => ctx }, out: new Uint8ClampedArray(64), m: { w: 4, h: 4 } };
  run('stepCoverBake', { coverJob: job, coverTex: tex, settled: () => true, turnCover() {} });
  expect([gl.uploads, gl.filter]).toEqual([1, GL_LINEAR]);
  vi.unstubAllGlobals();
});

test("a land that is not streamed bakes at once and leaves the cover read linear", () => {
  const { tex, gl, ctx } = canvas();
  vi.stubGlobal('ImageData', class {});
  const m = { w: 4, h: 4, cfg: {}, wood: new Uint8Array(16), ray: new Uint8Array(16) };
  const self = {
    coverImg: { setVisible() {}, setTint() {} }, coverM: m, coverTex: tex, coverTmp: { getContext: () => ctx }, coverData: new Uint8ClampedArray(64),
    castSun: () => ({ up: true, sx: 0, sy: 0 }), hold: new Set<string>(), stream: undefined, turnCover() {},
  };
  run('lightCover', self, 600, 0xffffff);
  expect([gl.uploads, gl.filter]).toEqual([1, GL_LINEAR]);
  vi.unstubAllGlobals();
});
