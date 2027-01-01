import baked from './fire-smoke-textures.txt?raw';

// The texture offsets wrap together after a whole number of turns.
export const SMOKE_LOOP = 3.15 * 25;
export const SHEET_WIDTH = 128, SHEET_HEIGHT = 256, WARP_SIZE = 64;

/** A periodic greyscale density sheet and two periodic warp channels. */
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
uniform float uCalm;
varying vec4 plume; // across, age, density, feed
varying vec3 air; // shear, distance, cover

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float along = air.y * uInvLength;
  float spread = smoothstep(0.035, 0.45, along);
  float wind = smoothstep(0.15, 0.82, abs(air.x));
  float lowSide = max(0.0, u * sign(air.x));
  float lag = 0.41 * wind * lowSide * spread;

  // Sample older birth times on the low side. Increasing the age gradient
  // slows the climb of broad billows while the fine folds keep turning over.
  float flight = age + lag;
  float cooled = max(0.0, flight - 0.38);
  float birth = flight - uTime;
  float invLoop = 1.0 / 78.75;
  vec2 coarseUV = vec2(0.47 + u * mix(0.22, 0.47, spread),
    (9.0 * birth + 5.0 * flight + 13.0 * along + 7.6 * cooled * cooled) * invLoop);
  vec2 warp = texture2D(uWarp, coarseUV + vec2(0.13, 0.19)).rg - 0.5;
  float coarse = texture2D(uSheet, coarseUV + 0.17 * warp).r;
  vec2 fineUV = vec2(0.17 + 0.71 * u, 0.37 + (14.0 * birth + 5.0 * flight + 19.0 * along + 4.3 * cooled * cooled) * invLoop);
  float fine = texture2D(uSheet, fineUV + 0.22 * warp + 0.12 * (coarse - 0.5)).r;
  float cloud = mix(coarse, fine, mix(0.49, 0.34, spread));

  float drift = spread * (0.62 * warp.x + 0.24 * (coarse - 0.5));
  float across = abs(u + drift);
  float envelope = -0.84 * smoothstep(mix(0.14, 0.79, spread), mix(0.66, 1.08, spread), across);
  float root = 1.0 - smoothstep(0.06, mix(0.29, 0.50, uAir.z), age);
  envelope += root * (0.24 + 0.48 * uAir.z);
  float cut = mix(0.19, 0.65, smoothstep(0.29, 0.90, along));
  float soft = mix(0.44, 0.61, spread);
  float density = smoothstep(cut, cut + soft, cloud + envelope);
  float release = 1.0 - smoothstep(0.65, 0.90, along + 0.16 * lag);
  density *= mix(0.96, 4.25, spread) * ink * release * smoothstep(0.0, 0.14, 1.0 - abs(u));
  float fuelInk = 0.041 + uCalm * 0.045 * (1.0 - smoothstep(0.22, 0.48, along));
  float alpha = mix(0.279 + fuelInk * fuel, 0.18, uAir.z)
    * (1.0 - exp(-density)) * air.z * uOpacity;
  float grey = 180.0 - 17.0 * uAir.x + 17.0 * (cloud - 0.5)
    - 19.0 * smoothstep(0.11, 0.92, along) - 12.0 * fuel + 78.0 * uAir.w;
  float foot = 1.0 - smoothstep(0.04, 0.31, age);
  vec3 lit = vec3(14.0, 5.0, -5.0) * foot * uAir.y;
  vec3 sky = vec3(-5.0, -2.0, 14.0 + 22.0 * uAir.x) * (1.0 - foot);
  vec3 rgb = vec3(grey) + lit + sky;
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
