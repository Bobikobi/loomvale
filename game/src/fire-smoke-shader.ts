import type { SmokePuff } from './fire-smoke';
import baked from './fire-smoke-noise.txt?raw';

export const NOISE_SIZE = 64;
export const SMOKE_SCALE = 3;
export const SMOKE_RADIUS = 0.68;
export const SMOKE_SUPPORT = 1.5;
export const SMOKE_REACH = SMOKE_RADIUS * SMOKE_SUPPORT;
export const SMOKE_PUFF_FLOATS = 10;
export const SMOKE_BODY_FLOATS = 10;
export const SMOKE_DIRECT_FLOATS = 11;
export const SMOKE_DIRECT_REACH = 0.96;

export function smokeFragments(box: SmokeBox, width: number, height: number, scale = 1): number {
  const span = (lo: number, hi: number, limit: number) =>
    Math.max(0, Math.min(limit, Math.ceil(hi * scale - 0.5)) - Math.max(0, Math.ceil(lo * scale - 0.5)));
  return span(box.left, box.right, width) * span(box.top, box.bottom, height);
}

export function smokeTexels(): Uint8Array {
  return Uint8Array.from(atob(baked), c => c.charCodeAt(0));
}

export type SmokeBox = { left: number; top: number; right: number; bottom: number };
export type SmokeMatrix = Pick<Phaser.GameObjects.Components.TransformMatrix, 'a' | 'b' | 'c' | 'd' | 'getX' | 'getY'>;

export function projectSmokePuff(out: SmokeBox, p: SmokePuff, m: SmokeMatrix, reach = SMOKE_REACH): void {
  const x = m.getX(p.x, p.y) / SMOKE_SCALE, y = m.getY(p.x, p.y) / SMOKE_SCALE;
  const rx = reach * (Math.abs(m.a) * p.rx + Math.abs(m.c) * p.ry) / SMOKE_SCALE;
  const ry = reach * (Math.abs(m.b) * p.rx + Math.abs(m.d) * p.ry) / SMOKE_SCALE;
  out.left = x - rx;
  out.top = y - ry;
  out.right = x + rx;
  out.bottom = y + ry;
}

/** Off-screen puffs must not widen a rectangle at the edge of the view. */
export function extendSmokeBounds(bounds: SmokeBox, puff: SmokeBox, width: number, height: number): void {
  if (puff.right <= 0 || puff.bottom <= 0 || puff.left >= width || puff.top >= height) return;
  bounds.left = Math.min(bounds.left, puff.left);
  bounds.top = Math.min(bounds.top, puff.top);
  bounds.right = Math.max(bounds.right, puff.right);
  bounds.bottom = Math.max(bounds.bottom, puff.bottom);
}

/** Leave a sample around the support for bilinear reconstruction. */
export function smokeRectangle(out: SmokeBox, box: SmokeBox, width: number, height: number): void {
  out.left = Math.max(0, Math.floor(box.left - 0.5));
  out.top = Math.max(0, Math.floor(box.top - 0.5));
  out.right = Math.min(width, Math.ceil(box.right + 0.5));
  out.bottom = Math.min(height, Math.ceil(box.bottom + 0.5));
}

export function writeSmokePuff(vertices: Float32Array, at: number, p: SmokePuff, m: SmokeMatrix,
  box: SmokeBox, clip: SmokeBox, offsetX: number, offsetY: number, weight: number, pigment: number): number {
  const left = Math.max(box.left, clip.left), right = Math.min(box.right, clip.right);
  const top = Math.max(box.top, clip.top), bottom = Math.min(box.bottom, clip.bottom);
  if (right <= left || bottom <= top) return at;
  const x = m.getX(p.x, p.y) / SMOKE_SCALE, y = m.getY(p.x, p.y) / SMOKE_SCALE;
  const det = (m.a * m.d - m.b * m.c) * SMOKE_RADIUS / SMOKE_SCALE;
  const cos = Math.cos(p.angle) * 20 * 0.38 / NOISE_SIZE;
  const sin = Math.sin(p.angle) * 20 * 0.38 / NOISE_SIZE;
  for (let i = 0; i < 4; i++) {
    const sx = i & 1 ? right : left;
    const sy = i & 2 ? bottom : top;
    const dx = sx - x, dy = sy - y;
    const lx = (m.d * dx - m.c * dy) / (p.rx * det);
    const ly = (m.a * dy - m.b * dx) / (p.ry * det);
    vertices[at++] = sx + offsetX;
    vertices[at++] = sy + offsetY;
    vertices[at++] = lx;
    vertices[at++] = ly;
    vertices[at++] = p.noise + lx * cos - ly * sin;
    vertices[at++] = p.noise * 1.7 + lx * sin + ly * cos;
    vertices[at++] = p.progress;
    vertices[at++] = p.warmth;
    vertices[at++] = p.wet + (pigment + 0.10) * 0.35;
    vertices[at++] = weight;
  }
  return at;
}

export const SMOKE_FIELD_VS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform vec2 uFieldSize;
attribute vec2 inPosition;
attribute vec4 inLocal;
attribute vec4 inPuff;
varying vec4 local;
varying vec4 puff;
void main () {
  vec2 clip = inPosition / uFieldSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  local = inLocal;
  puff = inPuff;
}
`;

export const SMOKE_FIELD_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uNoise;
uniform float uWeight;
varying vec4 local;
varying vec4 puff; // age, warmth, wet, weight

void main () {
  float torn = length(local.xy) + (0.5 - texture2D(uNoise, local.zw).r);
  float age = puff.x;
  float weight = max(0.0, 1.0 - torn * torn) * smoothstep(0.0, 0.08, age + 0.02)
    * (1.0 - smoothstep(0.35, 1.0, age)) * puff.w * uWeight;
  gl_FragColor = weight * vec4(1.0, puff.xyz);
}
`;

export const SMOKE_BODY_VS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform mat4 uProjectionMatrix;
attribute vec2 inPosition;
attribute vec2 inField;
attribute vec4 inRect;
attribute vec2 inLight;
varying vec2 field;
varying vec4 rect;
varying vec2 light;
void main () {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  field = inField;
  rect = inRect;
  light = inLight;
}
`;

export const SMOKE_BODY_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uField;
uniform vec2 uFieldSize;
uniform float uRelief;
uniform float uFieldGain;
uniform bool uManualFilter;
varying vec2 field;
varying vec4 rect;
varying vec2 light;

vec2 fieldUV(vec2 xy) {
  return vec2(xy.x / uFieldSize.x, 1.0 - xy.y / uFieldSize.y);
}

vec4 readField(vec2 xy) {
  xy = clamp(xy, rect.xy, rect.zw);
  if (!uManualFilter) return texture2D(uField, fieldUV(xy));
  vec2 base = floor(xy - 0.5) + 0.5;
  vec2 f = xy - base;
  vec2 next = min(base + 1.0, rect.zw);
  return mix(mix(texture2D(uField, fieldUV(base)), texture2D(uField, fieldUV(vec2(next.x, base.y))), f.x),
    mix(texture2D(uField, fieldUV(vec2(base.x, next.y))), texture2D(uField, fieldUV(next)), f.x), f.y);
}

float heightAt(vec2 xy) {
  return sqrt(readField(xy).r * uFieldGain);
}

void main () {
  vec4 sums = readField(field);
  float h = sqrt(sums.r * uFieldGain);
  float age = sums.g / max(sums.r, 0.000001);
  float threshold = 0.62 + 0.42 * age;
  float alpha = smoothstep(threshold, threshold + 0.10 + 0.25 * age, h)
    * mix(0.70, 0.20, smoothstep(0.15, 0.75, age)) * light.x;
  if (alpha <= 0.0) discard;

  // Use a sample on either side of the pixel to light the body's slope.
  float gx = uRelief * (heightAt(field + vec2(1.0, 0.0)) - heightAt(field - vec2(1.0, 0.0)));
  float gy = uRelief * (heightAt(field + vec2(0.0, 1.0)) - heightAt(field - vec2(0.0, 1.0)));
  float nz = inversesqrt(1.0 + gx * gx + gy * gy);
  float lit = ((gy * 0.75 + gx * 0.40) * 0.62 + 0.50) * nz;
  float tone = clamp(lit * 0.9 + 0.18, 0.0, 1.0) * 3.0;
  tone = floor(tone) + smoothstep(0.30, 0.70, fract(tone));
  vec3 rgb = mix(vec3(70.0, 64.0, 84.0), vec3(122.0, 113.0, 126.0), clamp(tone, 0.0, 1.0))
    + vec3(54.0, 54.0, 39.0) * clamp(tone - 1.0, 0.0, 1.0)
    + vec3(50.0, 49.0, 35.0) * clamp(tone - 2.0, 0.0, 1.0);
  float warmth = sums.b / sums.r;
  float warm = clamp(warmth * (0.25 + 0.90 * clamp(-gy * nz, 0.0, 1.0)), 0.0, 0.80);
  rgb = mix(rgb, vec3(232.0, 142.0, 72.0), warm);
  rgb += light.y * vec3(-8.0, -5.0, 5.0) + (sums.a / sums.r - 0.035) * vec3(13.0, 17.0, 18.0);
  gl_FragColor = vec4(rgb * (alpha / 255.0), alpha);
}
`;

// A sparse or clipped plume can cost less as direct quads than as a full shaping rectangle.
export function writeDirectSmokePuff(vertices: Float32Array, at: number, p: SmokePuff, matrix: SmokeMatrix,
  darkness: number, pigment: number): number {
  const cos = Math.cos(p.angle) * 20 / NOISE_SIZE;
  const sin = Math.sin(p.angle) * 20 / NOISE_SIZE;
  for (let i = 0; i < 4; i++) {
    const x = i & 1 ? SMOKE_DIRECT_REACH : -SMOKE_DIRECT_REACH;
    const y = i & 2 ? SMOKE_DIRECT_REACH : -SMOKE_DIRECT_REACH;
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

export const SMOKE_DIRECT_VS = `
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

export const SMOKE_DIRECT_FS = `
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
  float torn = distance + (0.5 - n) * mix(0.45, 1.45, age);
  // Low noise can open a hole even at the centre. Old puffs keep only the thicker folds.
  float grain = n + 0.32 * (0.59 - distance);
  float density = smoothstep(mix(0.0, 0.66, age), mix(0.50, 0.78, age), grain)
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
