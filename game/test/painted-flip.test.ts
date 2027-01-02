/**
 * A streamed unit's picture is uploaded the right way up (public #1013). The engine reads every texture bottom row first: an image or a canvas is turned over by the browser's
 * flip flag at upload, a bitmap is not (WebGL 1.0, 5.14.8), so a bitmap that feeds a texture is made already flipped, and the plain one stays as the image the CPU readers draw
 * from. v0.1.15 uploaded the units' layers from the plain bitmap, and the valley's ground, walls and pieces showed turned over inside each unit. No test here has a GPU, so this
 * holds the source: every bitmap the painted engine decodes is either flipped or the plain half of a pair whose flipped half is the upload.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const src = readFileSync(join(__dirname, '..', 'src', 'painted.ts'), 'utf8');

describe('a bitmap that feeds a texture is decoded flipped', () => {
  test('the stream decodes a unit both ways, never to one plain bitmap', () => {
    expect(src).toMatch(/decode: \(b, layer, unit\) => this\.decodeUnit\(b, layer, unit\),/);
    // a unit laid over with the land's own cuts is decoded once for the canvas and the pair is made of that canvas; the ground's painted grass is laid
    // over on a canvas the same way (`plain`, or the blob itself when that fails); every other unit goes straight to the pair
    const unit = src.slice(src.indexOf('private async decodeUnit('), src.indexOf('/** Whether a unit layer\'s flipped bitmap outlives'));
    expect([...unit.matchAll(/return [^;]+;/g)].map((m) => m[0])).toEqual([
      // an objects sheet whose seats the build laid needs no worker and no cuts: the pair at once
      'return pair(b);',
      'return this.grassGround(b, layer, unit);',
      // the worker's answer for a ground with seats and for an objects sheet with them is a pair already (grass-bake-worker.ts)
      'return this.groundPicture({ base: b, w: layer.w, h: layer.h, normal: false, readMask: false, bands: false, seatUnit }, unit);',
      'return made;', 'return pair(source);',
      'return paint(b);', 'return paint(b);', 'return paint(laid);',
    ]);
    expect(unit).toMatch(/const pair = [^\n]+ => decodeLayer\(src, layer, \(from, x, y, w, h, o\) => createImageBitmap\(from, x, y, w, h, o\)\);/);
    // decodeLayer (painted-stream.ts) gives the flipped picture first and the plain one second, both cut to the layer's index size
    expect(readFileSync(join(__dirname, '..', 'src', 'painted-stream.ts'), 'utf8')).toMatch(/Promise\.all\(\[make\(b, 0, 0, l\.w, l\.h, \{ imageOrientation: 'flipY' \}\), make\(b, 0, 0, l\.w, l\.h\)\]\);/);
    expect(src).not.toMatch(/decode: \(b\) => createImageBitmap\(b\)/);
  });

  test('decodeBoth gives the flipped bitmap first and the plain one second', () => {
    expect(src).toMatch(/return Promise\.all\(\[createImageBitmap\(b, \{ imageOrientation: 'flipY' \}\), createImageBitmap\(b\)\]\);/);
  });

  test('a unit is uploaded from the flipped bitmap, whole and by bands, and keeps the plain one as its image', () => {
    expect(src).toMatch(/textures\.addImage\(key, pair\[0\] as unknown as HTMLImageElement\)/);
    expect(src).toMatch(/t\.source\[0\]!\.image = pair\[1\] as unknown as HTMLImageElement;/);
    expect(src).toMatch(/this\.laidByBands\(tex, flipped, `band\.\$\{layer\.name\}`, undefined, pair\.cuts\)/);
  });

  test('no plain bitmap of a whole picture is made outside a pair', () => {
    // every `createImageBitmap(x)` with one argument: the plain half of decodeBoth and of the wind sheets' pair, and the ones only drawn to a canvas and closed, including the one a unit's cuts are laid on and the one handed to the worker; a new one that feeds a texture must come with its flipped half
    const plain = [...src.matchAll(/createImageBitmap\((\w+)\)/g)].map((m) => m[0]);
    expect(plain).toEqual(['createImageBitmap(blob)', 'createImageBitmap(b)', 'createImageBitmap(source)', 'createImageBitmap(b)']);
  });
});
