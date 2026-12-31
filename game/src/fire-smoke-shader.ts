import baked from './fire-smoke-textures.txt?raw';

// Both fold rates repeat together after 100 texture cycles.
export const SMOKE_LOOP = 3.15 * 100 / 0.78;
export const SHEET_WIDTH = 128, SHEET_HEIGHT = 256, WARP_SIZE = 64;

/** A periodic greyscale sheet and two warp channels baked by the offline proof. */
export function smokeTexels(): readonly [Uint8Array, Uint8Array] {
  const bytes = Uint8Array.from(atob(baked), c => c.charCodeAt(0));
  const split = SHEET_WIDTH * SHEET_HEIGHT;
  return [bytes.subarray(0, split), bytes.subarray(split)];
}

export const SMOKE_VS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform mat4 uProjectionMatrix;
attribute vec2 inPosition;
attribute vec4 inPlume;
attribute vec2 inAir;
varying vec4 plume;
varying vec2 air;
void main () {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  plume = inPlume;
  air = inAir;
}
`;

export const SMOKE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uSheet;
uniform sampler2D uWarp;
uniform float uTime;
uniform vec4 uAir; // darkness, heat, rain, pigment
uniform float uOpacity;
varying vec4 plume; // across, age, density, feed
varying vec2 air;

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float q = age / 2.5, shear = air.x;
  float v = (age - 0.78 * uTime) / 3.15;
  vec2 shift = texture2D(uWarp, vec2(0.5 + u * 0.29, v + 0.12 * u * shear)).rg - 0.5;
  float open = smoothstep(0.0, 0.68, q);
  float w = u + open * (1.31 * shift.x);
  float skew = u * shear * open;
  float big = texture2D(uSheet, vec2(0.50 + 0.45 * w, v + 0.135 * open * shift.y + 0.084 * skew)).r;
  float small = texture2D(uSheet, vec2(0.52 - 0.66 * w, v * 1.63 + 0.39 - 0.19 * open * shift.x - 0.104 * skew)).r;
  float cut = 0.14 + 0.325 * smoothstep(0.46, 0.95, q) + 0.67 * smoothstep(0.91, 1.0, q);
  float broad = smoothstep(cut, cut + 0.20, big) * smoothstep(0.0, 0.77, 1.0 - abs(w));
  float fine = smoothstep(cut + 0.06, cut + 0.22, small) * smoothstep(0.0, 0.49, 1.0 - abs(w + 0.30 * shift.y));
  float body = (0.58 + 0.42 * big) * smoothstep(0.0, 0.72, 1.0 - abs(u));
  float folds = max(0.76 * broad + 0.34 * fine, 0.67 * smoothstep(0.0, 1.0, abs(shear))
      * (1.0 - smoothstep(0.71, 0.92, q)) * smoothstep(0.0, 0.70, 1.0 - abs(w)));
  float ribs = mix(body, folds, smoothstep(0.0, 0.19, q));
  float edge = smoothstep(0.0, 0.31, 1.0 - abs(u));
  float volume = 1.0 + 0.34 * smoothstep(0.0, 0.16, q) - 0.47 * smoothstep(0.20, 0.83, q)
      + 0.18 * smoothstep(0.0, 0.08, q) * (1.0 - smoothstep(0.11, 0.23, q));
  float alpha = min(mix(0.59 + 0.18 * fuel, 0.345, uAir.z), 0.49 * ink * edge * ribs * volume
      * mix(0.07, 1.0, smoothstep(0.0, 0.14, age))) * air.y * uOpacity;
  float tone = clamp(0.67 + 0.39 * (big - 0.5) + 0.18 * (small - 0.5) - 0.23 * fuel - 0.081 * u + uAir.w, 0.26, 0.96);
  float grey = 67.0 + (130.0 - 23.0 * uAir.x) * mix(tone, 0.62, 0.8 * uAir.z)
    - (1.0 - uAir.x) * 54.0 * (1.0 - smoothstep(0.10, 0.52, age));
  float foot = 1.0 - smoothstep(0.0, 0.19, age);
  vec3 rgb = vec3(grey) + vec3(4.0 - 12.0 * foot, 1.0, -5.0 + 13.0 * foot)
    + uAir.x * (vec3(-8.0, -1.0, 10.0) + uAir.y * foot * vec3(64.0, 21.0, -24.0));
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
