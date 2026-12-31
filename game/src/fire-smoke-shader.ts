import baked from './fire-smoke-textures.txt?raw';

// Both fold rates repeat together after 100 texture cycles.
export const SMOKE_LOOP = 3.15 * 100 / 0.52;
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
attribute vec3 inAir;
varying vec4 plume;
varying vec3 air; // shear, distance, open to the sky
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
varying vec3 air; // shear, distance, open to the sky

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float q = age / 2.5, shear = air.x;
  // Sample along distance travelled, so a slow or sideways turn keeps the same fold scale.
  float v = air.y / 26.0 - 0.52 * uTime / 3.15;
  vec2 shift = texture2D(uWarp, vec2(0.5 + u * 0.29, v + 0.10 * u * shear)).rg - 0.5;
  float open = mix(0.44, 1.0, smoothstep(0.0, 0.64, q));
  float w = u + open * (1.72 * shift.x);
  float skew = u * shear * open;
  float big = texture2D(uSheet, vec2(0.50 + 0.45 * w, v + 0.11 * open * shift.y + 0.082 * skew)).r;
  float small = texture2D(uSheet, vec2(0.52 - 0.66 * w, v * 1.63 + 0.39 - 0.13 * open * shift.x - 0.10 * skew)).r;
  float cut = 0.30 + 0.20 * smoothstep(0.27, 0.90, q);
  float broad = smoothstep(cut, cut + 0.23, big) * smoothstep(0.0, 0.60, 1.0 - abs(w + 0.11));
  float fine = smoothstep(cut + 0.015, cut + 0.21, small) * smoothstep(0.0, 0.64, 1.0 - abs(u - 0.23 + 0.92 * shift.y));
  float taper = 1.0 - smoothstep(0.37, 0.99, q + 0.13 * (1.0 - big) * smoothstep(0.3, 0.8, q));
  float edge = smoothstep(0.0, 0.36, 1.0 - abs(u));
  float entry = mix(0.63, 1.0, smoothstep(0.0, 0.12, age));
  float ribs = 0.15 * (1.0 - smoothstep(0.15, 0.50, q)) + 0.69 * broad + 0.54 * fine;
  // A small wet fire still releases a thread at its tip before the rain disperses it.
  float root = 1.0 - smoothstep(0.08, 0.48, age);
  float density = 1.98 * ink * (1.0 + 0.70 * uAir.z * root);
  float alpha = mix(0.291 + 0.009 * fuel, 0.18, uAir.z)
    * (1.0 - exp(-density * edge * ribs * taper * entry)) * air.z * uOpacity;
  float grey = 168.0 - 17.0 * uAir.x + 53.0 * (big - 0.5) + 22.0 * (small - 0.5) - 12.0 * fuel + 78.0 * uAir.w;
  float foot = 1.0 - smoothstep(0.04, 0.31, age);
  vec3 lit = vec3(14.0, 5.0, -5.0) * foot * uAir.y;
  vec3 sky = vec3(-5.0, -2.0, 14.0 + 22.0 * uAir.x) * (1.0 - foot);
  vec3 rgb = vec3(grey) + lit + sky;
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
