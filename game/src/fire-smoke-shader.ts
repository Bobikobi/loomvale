import baked from './fire-smoke-textures.txt?raw';

// The parcel waves and texture offsets wrap together.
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
uniform float uCalm;
varying vec4 plume; // across, age, density, feed
varying vec3 air; // shear, distance, cover

float lobe(float x, float width) {
  return 1.0 - smoothstep(0.0, width, abs(x));
}

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float along = air.y * uInvLength;
  float root = 1.0 - smoothstep(0.06, mix(0.38, 0.54, uAir.z), age);
  float birth = (uTime - age) / 78.75;
  float turn = 6.2831853 * birth;
  float roll = sin(111.0 * turn + 0.82 * sin(49.0 * turn));
  float v = -39.0 * birth + 0.11 * age;
  vec2 shift = texture2D(uWarp, vec2(0.5 + u * 0.29, v)).rg - 0.5;
  float grain = texture2D(uSheet, vec2(0.5 + 0.47 * u, v + 0.07 * shift.y)).r - 0.5;
  float x = u + (0.15 * shift.x + 0.13 * grain) * (1.0 - root);

  float bend = uCalm * smoothstep(0.035, 0.46, along)
    * (0.21 * sin(31.0 * turn + 1.7 * age) + 0.11 * sin(17.0 * turn - 2.4 * age));
  float stemEdge = mix(0.77, 0.65, uCalm);
  float stem = (1.0 - smoothstep(0.10, stemEdge, abs(x - bend)))
    * (1.34 + 0.18 * roll * smoothstep(0.025, 0.17, along));
  stem = mix(stem, (1.39 + 2.40 * uAir.z) * lobe(x, mix(0.84, 0.76, uCalm)), root);

  // Folds follow different birth phases and spread away from the stem as they cool.
  float shear = air.x;
  float wind = smoothstep(0.22, 0.83, abs(shear));
  float splay = smoothstep(0.07, 0.42, along);
  float smear = smoothstep(0.48, 0.89, along);
  float low = step(0.0, shear);
  float lag = 0.95 * wind * splay;
  vec3 phase = vec3(58.0, 84.0, 47.0) * turn
    + vec3(0.70, -0.75, 0.62) * age + vec3(0.4, 2.2, -2.0)
    - lag * vec3(1.0 - low, 0.0, low);
  vec3 fold = sin(phase);
  vec3 path = vec3(-0.54, -0.04, 0.57) + fold * vec3(0.23, 0.38, 0.18);
  // The low fold lags and loses its outline sooner in a crosswind.
  path.x -= (1.0 - low) * 0.11 * wind;
  path.z += low * 0.11 * wind;
  vec3 center = mix(vec3(-0.13, 0.02, 0.13), path, splay) + bend * (1.0 - 0.48 * splay);
  vec3 width = vec3(0.25, 0.21, 0.22) + smear * vec3(0.23, 0.17, 0.24)
    + 0.055 * sin(phase + 1.4);
  vec3 across = abs(vec3(x) - center);
  vec3 profile = 1.0 - smoothstep(vec3(0.0), width, across);
  vec3 packet = smoothstep(vec3(-0.79), vec3(0.75), sin(phase + vec3(1.6, -1.0, -1.7) + 1.3 * grain));
  vec3 weight = mix(vec3(0.96, 0.27, 0.98), vec3(1.96, 1.72, 1.98), packet);
  vec3 release = vec3(0.72, 0.64 + 0.06 * wind, 0.76) + fold * vec3(0.055, 0.070, 0.044);
  release.x -= (1.0 - low) * 0.08 * wind;
  release.z -= low * 0.075 * wind;
  vec3 fade = 1.0 - smoothstep(release, release + vec3(0.15, 0.17, 0.13), vec3(along));
  float opening = smoothstep(0.12, 0.36, along);
  float shape = mix(stem, dot(profile * weight, fade), opening);
  float density = ink * shape * smoothstep(0.0, 0.16, 1.0 - abs(u))
    * (1.0 - smoothstep(0.83, 0.90, along));
  float fuelInk = 0.041 + uCalm * 0.045 * (1.0 - smoothstep(0.22, 0.48, along));
  float alpha = mix(0.291 + fuelInk * fuel, 0.18, uAir.z)
    * (1.0 - exp(-density)) * air.z * uOpacity;
  float grey = 168.0 - 17.0 * uAir.x + 3.5 * roll - 12.0 * fuel + 78.0 * uAir.w;
  float foot = 1.0 - smoothstep(0.04, 0.31, age);
  vec3 lit = vec3(14.0, 5.0, -5.0) * foot * uAir.y;
  vec3 sky = vec3(-5.0, -2.0, 14.0 + 22.0 * uAir.x) * (1.0 - foot);
  vec3 rgb = vec3(grey) + lit + sky;
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
