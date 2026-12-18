/**
 * Phaser's and the game's GLSL ES 1.00 shaders said in 3.00 on the game's WebGL2 context (game/src/glsl3.ts): the dialect's words change and nothing else,
 * and every shader Phaser ships comes out with no 1.00 word left, so a Phaser upgrade that adds one fails here and not on the screen.
 */
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRAG_OUT, needsGlsl3, toGlsl3 } from '../src/glsl3';

const require = createRequire(import.meta.url);
const SHADERS = join(dirname(require.resolve('phaser/package.json')), 'src', 'renderer', 'webgl', 'shaders');

describe('toGlsl3', () => {
  test('a fragment shader: version first, derivatives extension gone, texture2D and gl_FragColor renamed, reserved names kept clear', () => {
    const src = [
      '#extension GL_OES_standard_derivatives : enable',
      'precision mediump float;',
      'varying vec2 vUv;',
      'uniform sampler2D uMain;',
      'vec4 tint(vec4 texture) { return texture * 0.5; }',
      'void main() { vec4 sample = texture2D(uMain, vUv); float d = dFdx(vUv.x); gl_FragColor = tint(sample) + d; }',
    ].join('\n');
    const out = toGlsl3(src, false);
    expect(out.split('\n')[0]).toBe('#version 300 es');
    expect(out).not.toMatch(/#extension|texture2D|gl_FragColor|\bvarying\b|\bsample\b|\btexture\b(?!\()/);
    expect(out).toContain(`out mediump vec4 ${FRAG_OUT};`);
    expect(out).toContain('in vec2 vUv;');
    expect(out).toContain('texture(uMain, vUv)');
    expect(out).toContain('vec4 tint(vec4 texture_) { return texture_ * 0.5; }');
    expect(out).toContain('dFdx(vUv.x)');
  });

  test('a vertex shader: attribute in, varying out', () => {
    const out = toGlsl3('attribute vec2 p;\nvarying vec2 vUv;\nvoid main() { vUv = p; gl_Position = vec4(p, 0.0, 1.0); }', true);
    expect(out).toBe('#version 300 es\nin vec2 p;\nout vec2 vUv;\nvoid main() { vUv = p; gl_Position = vec4(p, 0.0, 1.0); }');
  });

  test('only a shader that takes derivatives is said in 3.00: every other one compiles as written', () => {
    expect(needsGlsl3('#extension GL_OES_standard_derivatives : enable\nvoid main() {}')).toBe(true);
    expect(needsGlsl3('void main() { float d = fwidth(1.0); }')).toBe(true);
    expect(needsGlsl3('void main() { gl_FragColor = vec4(1.0); }')).toBe(false);
    expect(needsGlsl3('#version 300 es\nvoid main() { float d = dFdx(1.0); }')).toBe(false);
  });

  test('an outside name that 3.00 reserves is refused, and every other outside name is kept', () => {
    expect(() => toGlsl3('uniform vec4 active;\nvoid main() { gl_FragColor = active; }', false)).toThrow(/active/);
    expect(() => toGlsl3('uniform sampler2D texture;\nvoid main() { gl_FragColor = texture2D(texture, vec2(0.0)); }', false)).toThrow(/texture/);
    const out = toGlsl3('uniform mediump vec4 uTint;\nvarying vec2 outTexCoord;\nvoid main() { vec4 smooth = uTint; gl_FragColor = smooth; }', false);
    expect(out).toContain('uniform mediump vec4 uTint;');
    expect(out).toContain('in vec2 outTexCoord;');
    expect(out).toContain('vec4 smooth_ = uTint;');
  });

  test('a 3.00 shader is left as it is', () => {
    const src = '#version 300 es\nprecision highp float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }';
    expect(toGlsl3(src, false)).toBe(src);
  });

  test('every shader Phaser ships comes out with no GLSL ES 1.00 word left', () => {
    const files = readdirSync(SHADERS).filter((f) => f.endsWith('.js') && f !== 'index.js');
    expect(files.length).toBeGreaterThan(20);
    let said = 0;
    for (const f of files) {
      const src = require(join(SHADERS, f)) as unknown;
      if (typeof src !== 'string') continue;
      said++;
      const out = toGlsl3(src, f.endsWith('-vert.js'));
      expect(out, f).not.toMatch(/texture2D|textureCube|gl_FragColor|gl_FragData|\battribute\b|\bvarying\b|GL_OES_standard_derivatives/);
      // the outside names come out as they went in (Phaser looks its uniforms and attributes up by them)
      const names = (t: string) => [...t.matchAll(/\b(?:uniform|attribute|varying|in|out)\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(\w+)\s*;/g)].map((m) => m[1]).filter((n) => n !== 'glsl3_FragColor');
      expect(names(out), f).toEqual(names(src));
    }
    expect(said).toBeGreaterThan(40);
  });
});
