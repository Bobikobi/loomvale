/**
 * The D frame's area filter (frame-reduce.ts), its shader text and its twin on the CPU, kept apart from the renderer so the unit tests read them without loading Phaser
 * (the shape of grade-shader.ts).
 */

/** The most drawing pixels one canvas pixel's box can cross along a side, plus one: the loop's bound (a box of `scale` pixels starting anywhere crosses ceil(scale) + 1). */
export const MAX_CROSS = 6;

/** The largest reduction the pass takes: a box must fit the loop's bound. */
export const MAX_SCALE = MAX_CROSS - 1;

/**
 * The area filter. Each canvas pixel's box in the drawing runs from its left edge times the scale to its right edge times the scale (per side); every drawing pixel it
 * touches is weighed by the length of the overlap along x times along y. The box is counted from the top-left on both (the camera lays the world out from the top), and
 * `uFlip` turns the drawing's rows when its framebuffer stores them the other way up.
 */
export const REDUCE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 uSrc;
uniform vec2 uDst;
uniform float uFlip;
varying vec2 outTexCoord;
void main() {
  vec2 scale = uSrc / uDst;
  // the canvas pixel, counted from the top-left
  vec2 o = vec2(gl_FragCoord.x - 0.5, uDst.y - gl_FragCoord.y - 0.5);
  vec2 lo = o * scale;
  vec2 hi = lo + scale;
  vec2 first = floor(lo);
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int j = 0; j < ${MAX_CROSS}; j++) {
    float ty = first.y + float(j);
    if (ty >= hi.y) break;
    float wy = min(hi.y, ty + 1.0) - max(lo.y, ty);
    float row = uFlip > 0.5 ? uSrc.y - 1.0 - ty : ty;
    for (int i = 0; i < ${MAX_CROSS}; i++) {
      float tx = first.x + float(i);
      if (tx >= hi.x) break;
      float w = (min(hi.x, tx + 1.0) - max(lo.x, tx)) * wy;
      sum += texture2D(uMainSampler, vec2(tx + 0.5, row + 0.5) / uSrc) * w;
      all += w;
    }
  }
  gl_FragColor = sum / max(all, 1e-6);
}
`;

/** The area filter on the CPU, the same sums as REDUCE_FS: an RGBA picture of `sw` x `sh` reduced to `dw` x `dh` (for the tests, and the reference a still is checked by). */
export function reduceArea(src: Uint8Array | Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const sx = sw / dw;
  const sy = sh / dh;
  for (let oy = 0; oy < dh; oy++) {
    const y0 = oy * sy;
    const y1 = y0 + sy;
    for (let ox = 0; ox < dw; ox++) {
      const x0 = ox * sx;
      const x1 = x0 + sx;
      const acc = [0, 0, 0, 0];
      let all = 0;
      for (let ty = Math.floor(y0); ty < y1 && ty < sh; ty++) {
        const wy = Math.min(y1, ty + 1) - Math.max(y0, ty);
        for (let tx = Math.floor(x0); tx < x1 && tx < sw; tx++) {
          const w = (Math.min(x1, tx + 1) - Math.max(x0, tx)) * wy;
          const i = (ty * sw + tx) * 4;
          for (let c = 0; c < 4; c++) acc[c]! += src[i + c]! * w;
          all += w;
        }
      }
      for (let c = 0; c < 4; c++) out[(oy * dw + ox) * 4 + c] = acc[c]! / all;
    }
  }
  return out;
}
