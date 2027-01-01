import type { SmokePuff } from './fire-smoke';
import baked from './fire-smoke-noise.txt?raw';

export const NOISE_SIZE = 64;
export const SMOKE_FLOATS = 11;
/** The density falls to zero at this distance, even on the noisiest edge. */
export const SMOKE_REACH = 0.96;

export function smokeTexels(): Uint8Array {
  return Uint8Array.from(atob(baked), c => c.charCodeAt(0));
}

type SmokeMatrix = {
  getX(x: number, y: number): number;
  getY(x: number, y: number): number;
};

export function writeSmokeQuad(vertices: Float32Array, at: number, p: SmokePuff, matrix: SmokeMatrix,
  darkness: number, pigment: number): number {
  const cos = Math.cos(p.angle) * 20 / NOISE_SIZE;
  const sin = Math.sin(p.angle) * 20 / NOISE_SIZE;
  for (let i = 0; i < 4; i++) {
    const x = i & 1 ? SMOKE_REACH : -SMOKE_REACH;
    const y = i & 2 ? SMOKE_REACH : -SMOKE_REACH;
    const wx = p.x + x * p.rx;
    const wy = p.y + y * p.ry;
    vertices[at++] = matrix.getX(wx, wy);
    vertices[at++] = matrix.getY(wx, wy);
    vertices[at++] = x;
    vertices[at++] = y;
    vertices[at++] = p.noise + x * cos - y * sin;
    vertices[at++] = p.noise * 1.7 + x * sin + y * cos;
    vertices[at++] = p.alpha * p.cover;
    vertices[at++] = p.progress;
    vertices[at++] = p.warmth;
    vertices[at++] = darkness;
    vertices[at++] = p.wet + pigment * 0.35;
  }
  return at;
}

export const SMOKE_VS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform mat4 uProjectionMatrix;
attribute vec2 inPosition;
attribute vec4 inLocal;
attribute vec4 inSmoke;
attribute float inWet;
varying vec4 smoke;
varying vec4 local;
varying float wet;
void main () {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  local = inLocal;
  smoke = inSmoke;
  wet = inWet;
}
`;

export const SMOKE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uNoise;
uniform float uOpacity;
varying vec4 local;
varying vec4 smoke; // alpha, life fraction, warmth, darkness
varying float wet;

void main () {
  float n = texture2D(uNoise, local.zw).r;
  float age = smoke.y;
  float distance = length(local.xy);
  float torn = distance + (0.5 - n) * mix(0.78, 1.33, age);
  // Low noise can open a hole even at the centre. Old puffs keep only the thicker folds.
  float grain = n + 0.32 * (0.59 - distance);
  float density = smoothstep(mix(0.19, 0.56, age), mix(0.50, 0.72, age), grain)
    * smoothstep(0.0, 0.70, 0.96 - distance)
    * smoothstep(0.0, 0.49, 0.89 - torn)
    * mix(1.0, 0.36, smoothstep(0.22, 0.90, age));
  float alpha = smoke.x * density * uOpacity;
  vec3 sky = vec3(141.0, 145.0, 149.0) + smoke.w * vec3(-8.0, -5.0, 5.0);
  // Sky lands on the upper folds. At the root the fire lights the underside.
  float face = local.y + 0.28 * local.x + (0.5 - n) * 0.58;
  float daylight = smoothstep(-0.48, 0.61, -face);
  float firelight = smoke.z * smoothstep(-0.33, 0.64, face);
  vec3 rgb = sky + mix(vec3(-57.0, -50.0, -40.0), vec3(35.0, 36.0, 35.0), daylight)
    + smoke.z * vec3(13.0, 3.0, -12.0) + firelight * vec3(83.0, 32.0, -25.0)
    + (n - 0.5) * 12.0 + wet * vec3(13.0, 17.0, 18.0);
  gl_FragColor = vec4(rgb * (alpha / 255.0), alpha);
}
`;
