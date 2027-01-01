import baked from './fire-smoke-textures.txt?raw';

// Over 25 billow cycles the edge texture makes 13 full turns.
export const SMOKE_LOOP = 3.15 * 25;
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
varying vec3 air; // shear, distance, cover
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
uniform float uInvLength;
varying vec4 plume; // across, age, density, feed
varying vec3 air; // shear, distance, cover

float lobe(float x, float width) {
  return 1.0 - smoothstep(0.0, width, abs(x));
}

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float q = age / 2.5, shear = air.x;
  // The sheet only wears the silhouette. The body changes over broad lobes
  // carried in parcel age, so a stretched turn cannot pull it into creases.
  float v = air.y / 26.0 - 0.52 * uTime / 3.15;
  vec2 shift = texture2D(uWarp, vec2(0.5 + u * 0.29, v)).rg - 0.5;
  float grain = texture2D(uSheet, vec2(0.5 + 0.47 * u, v + 0.07 * shift.y)).r - 0.5;
  float edge = smoothstep(0.0, 0.47, 1.0 - abs(u) + 0.06 * shift.x + 0.10 * grain);
  edge *= smoothstep(0.0, 0.16, 1.0 - abs(u));

  float root = 1.0 - smoothstep(0.06, mix(0.38, 0.54, uAir.z), age);
  float along = air.y * uInvLength;
  float open = smoothstep(0.53, 0.86, along);
  float phase = 6.2831853 * (0.56 * age - uTime / 3.15);
  float roll = sin(phase + 0.4 * shear);
  float swell = sin(phase + 1.5 + 0.55 * roll);
  float billow = 1.0 + (1.0 - root) * (0.18 * roll + 0.045 * swell);
  float left = mix(-0.20 + 0.10 * swell, -0.44 + 0.09 * swell, open) * (1.0 - root);
  float right = mix(0.22 + 0.07 * roll, 0.43 + 0.10 * roll, open);
  // Let each wisp thin over its own stretch of the column.
  float leftEnd = 1.0 - smoothstep(0.59, 0.83 + 0.035 * swell, along);
  float rightEnd = 1.0 - smoothstep(0.64, 0.94 + 0.02 * roll, along);
  float veil = (1.0 - 0.58 * smoothstep(0.53, 0.99, q))
    * (1.0 - smoothstep(0.64, 0.96, along));
  float broad = lobe(u - left, billow * mix(0.84, 0.48, open)) * (0.93 + 0.29 * roll) * leftEnd;
  float wisp = lobe(u - right, billow * mix(0.80, 0.47, open)) * (0.78 - 0.25 * roll) * rightEnd;
  float join = (0.45 + 2.40 * uAir.z) * root + 0.27 * (1.0 - root) * (1.0 - open);
  float density = ink * edge * veil * (broad + wisp * (1.0 - 0.62 * root)
    + join * lobe(u, 0.77 * billow));
  float alpha = mix(0.291 + 0.009 * fuel, 0.18, uAir.z)
    * (1.0 - exp(-density)) * air.z * uOpacity;
  float grey = 168.0 - 17.0 * uAir.x + 8.0 * roll - 12.0 * fuel + 78.0 * uAir.w;
  float foot = 1.0 - smoothstep(0.04, 0.31, age);
  vec3 lit = vec3(14.0, 5.0, -5.0) * foot * uAir.y;
  vec3 sky = vec3(-5.0, -2.0, 14.0 + 22.0 * uAir.x) * (1.0 - foot);
  vec3 rgb = vec3(grey) + lit + sky;
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
