/**
 * The water's copy of the shadows goes to the card as the box round the unit's water, into its place in the whole texture: the same pixels the water read before, fewer sent.
 */
import { describe, expect, test } from 'vitest';
import { shadeBox, uploadShadeBox } from '../src/shade-upload';

const UNIT = { x: 1280, y: 896, w: 1280, h: 896 };

/** A canvas texture on a WebGL 2 card that writes down what it is asked, in order. */
function card(flipY: boolean, webgl2 = true) {
  const log: string[] = [];
  const gl: Record<string, unknown> = {
    TEXTURE_2D: 'T2D', UNSIGNED_BYTE: 'UB', UNPACK_SKIP_PIXELS: webgl2 ? 'SKIP_X' : undefined, UNPACK_SKIP_ROWS: webgl2 ? 'SKIP_Y' : undefined,
    pixelStorei: (k: string, v: number) => void log.push(`${k}=${v}`),
    texSubImage2D: (...a: unknown[]) => void log.push(`sub ${a.slice(0, 8).join(' ')} ${a[8] === canvas ? 'canvas' : '?'}`),
  };
  const canvas = {};
  const g = {
    flipY, pma: true, format: 'RGBA',
    renderer: { gl, glTextureUnits: { bind: (t: unknown, unit: number) => void log.push(`bind ${t === g ? 'own' : '?'} ${unit}`) }, glWrapper: { updateTexturing: (s: { texturing: object }) => void log.push(`unpack ${JSON.stringify(s.texturing)}`) } },
  };
  const tex = { canvas, width: 1280, height: 896, source: [{ glTexture: g as unknown }], refresh: () => void log.push('whole') };
  return { tex, log, g };
}

describe('the box round a unit\'s water', () => {
  test('is the rectangles\' reach in the unit\'s own pixels, a cell wider, and never past the unit', () => {
    const rects = [{ x: 1280 + 100, y: 896 + 40, w: 200, h: 300 }, { x: 1280 + 250, y: 896 + 500, w: 400, h: 396 }];
    expect(shadeBox(UNIT, rects, 1)).toEqual({ x: 99, y: 39, w: 552, h: 857 });
    expect(shadeBox(UNIT, [{ x: 1280, y: 896, w: 1280, h: 896 }], 1)).toEqual({ x: 0, y: 0, w: 1280, h: 896 });
    // every rectangle lies inside the box
    const b = shadeBox(UNIT, rects, 1)!;
    for (const r of rects) expect([r.x - UNIT.x >= b.x, r.y - UNIT.y >= b.y, r.x - UNIT.x + r.w <= b.x + b.w, r.y - UNIT.y + r.h <= b.y + b.h]).toEqual([true, true, true, true]);
  });

  test('is not named when the unit names no rectangles: the water may read all of it', () => {
    expect(shadeBox(UNIT, undefined, 1)).toBeUndefined();
    expect(shadeBox(UNIT, [], 1)).toBeUndefined();
  });
});

describe('the upload of the box', () => {
  const box = { x: 99, y: 39, w: 552, h: 857 };

  test('a flipped texture takes the part by rows counted from the canvas\'s bottom, on both sides, and the skips are put back', () => {
    const { tex, log } = card(true);
    uploadShadeBox(tex, box);
    expect(log).toEqual([
      'bind own 0',
      'unpack {"flipY":true,"premultiplyAlpha":true}',
      'SKIP_X=99',
      'SKIP_Y=0',
      'sub T2D 0 99 0 552 857 RGBA UB canvas',
      'SKIP_X=0',
      'SKIP_Y=0',
    ]);
    log.length = 0;
    uploadShadeBox(tex, { x: 10, y: 20, w: 30, h: 40 });
    expect(log.slice(2, 5)).toEqual(['SKIP_X=10', 'SKIP_Y=836', 'sub T2D 0 10 836 30 40 RGBA UB canvas']);
  });

  test('a texture that is not flipped takes it by the canvas\'s own rows', () => {
    const { tex, log } = card(false);
    uploadShadeBox(tex, { x: 10, y: 20, w: 30, h: 40 });
    expect(log.slice(2, 5)).toEqual(['SKIP_X=10', 'SKIP_Y=20', 'sub T2D 0 10 20 30 40 RGBA UB canvas']);
  });

  test('with no box, no card or a card that cannot take a part of a canvas, the whole canvas goes as before', () => {
    const whole = card(true);
    uploadShadeBox(whole.tex, undefined);
    const old = card(true, false);
    uploadShadeBox(old.tex, box);
    const none = card(true);
    none.tex.source[0]!.glTexture = undefined;
    uploadShadeBox(none.tex, box);
    const bare = card(true);
    bare.tex.source[0]!.glTexture = { webGLTexture: {} };
    uploadShadeBox(bare.tex, box);
    for (const c of [whole, old, none, bare]) expect(c.log).toEqual(['whole']);
  });
});
