import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WindField, WindGrid } from '../src/wind-field';
import { WindTexture } from '../src/wind-texture';

const SRC = join(__dirname, '../src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

// the parity rigs draw in a bare context of their own, where no picture was ever laid
const OWN_CONTEXT = new Set(['box-parity.ts', 'body-parity.ts']);

describe('the wind on the graphics card', () => {
  it('goes up as it is, whatever a picture laid before it left on', () => {
    const state = { flipY: true, premultiplyAlpha: true };
    const sent: { flipY: boolean; premultiplyAlpha: boolean }[] = [];
    const renderer = {
      contextLost: false,
      gl: { texSubImage2D: () => sent.push({ ...state }) },
      glTextureUnits: { units: new Array(16), bind: () => undefined },
      glWrapper: { updateBindingsActiveTexture: () => undefined, updateTexturing: (s: { texturing: typeof state }) => Object.assign(state, s.texturing) },
      createTexture2D: () => ({}),
    };
    const grid = new WindGrid(new WindField());
    grid.field.set(100, { strength: 1, direction: 0.4, gustiness: 0.4 }, 0, 0);
    grid.build(0, 0, 640, 360);
    const texture = new WindTexture(renderer as never, grid);
    texture.upload();
    Object.assign(state, { flipY: true, premultiplyAlpha: true });
    texture.upload();
    expect(sent).toEqual([{ flipY: false, premultiplyAlpha: false }, { flipY: false, premultiplyAlpha: false }]);
  });

  it('no file lays pixels into a texture by hand without saying how they are read', () => {
    const silent = files(SRC).filter((f) => !OWN_CONTEXT.has(f.slice(SRC.length + 1))).filter((f) => {
      const text = readFileSync(f, 'utf8');
      return /\bgl[!?]?\.texSubImage2D\(/.test(text) && !/updateTexturing\(/.test(text);
    });
    expect(silent.map((f) => f.slice(SRC.length + 1))).toEqual([]);
  });
});
