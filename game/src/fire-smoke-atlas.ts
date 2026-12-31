/** Six ribbons sampled at seven ages. The canvas stays at 240 x 280 art px. */
export const WISP_WIDTH = 40;
export const WISP_HEIGHT = 40;
export const WISP_SEEDS = 6;
export const WISP_AGES = 7;
export const WISP_COLUMNS = 6;
export const WISP_COUNT = WISP_SEEDS * WISP_AGES;
export const wispFrames = Array.from({ length: WISP_COUNT }, (_, i) => String(i));

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

function noise(grain: Float32Array, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  const at = j * 16 + i;
  return mix(mix(grain[at]!, grain[at + 1]!, u), mix(grain[at + 16]!, grain[at + 17]!, u), v);
}

const STEPS_PER_AGE = 3;
const FLOW_STEPS = (WISP_AGES - 1) * STEPS_PER_AGE;
const BAKE_BUDGET_MS = 1.8;

export function smokeShapes(rng: () => number) {
  const seeds = Array.from({ length: WISP_SEEDS }, () => {
    const phase = rng() * 2 * Math.PI, turn = rng() * 2 * Math.PI;
    const side = rng() < 0.5 ? -1 : 1;
    const flow = Array.from({ length: FLOW_STEPS }, (_, i) => ({
      across: phase + i * mix(0.11, 0.19, rng()),
      along: turn - i * mix(0.09, 0.14, rng()),
    }));
    return { grain: Float32Array.from({ length: 16 * 16 }, rng), side, phase, turn, flow };
  });
  return seeds.flatMap(seed => Array.from({ length: WISP_AGES }, (_, age) => ({ seed, age })));
}

type WispShape = ReturnType<typeof smokeShapes>[number];

/** Trace the material at each grid point back through the same flow at every age.
 * Alternating orthogonal shears integrate the curl of a separable stream function.
 * Each shear preserves area exactly. Backtracing avoids diffusing the sheet at every step. */
export function smokeTexel(shape: WispShape, x: number, y: number, out: Uint8ClampedArray, at: number): void {
  const { age, seed: { grain, phase, turn, side, flow } } = shape;
  const time = age / (WISP_AGES - 1);
  let u = x, v = y;
  for (let i = age * STEPS_PER_AGE - 1; i >= 0; i--) {
    const { across, along } = flow[i]!;
    v -= 0.105 * Math.sin(4.2 * u + along);
    u -= 0.105 * (Math.sin(3.4 * v + across) + 0.35 * Math.sin(7.2 * v + turn));
  }
  const light = 0.46 + 0.49 * smooth(0.65 - 0.55 * x + 0.24 * Math.sin(v * 7 + phase));
  out[at] = out[at + 1] = out[at + 2] = light * 255;
  if (Math.abs(v) >= 0.97 || Math.abs(u) >= 0.92) {
    out[at + 3] = 0;
    return;
  }
  const grainCoarse = noise(grain, u * 3.8 + 7.5, v * 4.5 + 7.5);
  const grainFine = noise(grain, u * 6.2 + 7.5, v * 7.2 + 7.5);
  const center = side * (0.16 * Math.sin(v * 3 + phase) + 0.09 * v);
  const span = (0.39 + 0.22 * grainCoarse) * (1 - 0.49 * v * v);
  const transverse = (u - center) / span;
  const sheet = smooth((1 - Math.abs(transverse)) / 0.53);
  const length = smooth((0.97 - Math.abs(v)) / 0.36);
  const folds = Math.sin(6 * transverse + 4.5 * v + turn);
  const seam = 0.67 * grainCoarse + 0.33 * grainFine + 0.19 * folds;
  const torn = smooth((seam - mix(-0.2, 0.44, time)) / 0.22);
  const rim = smooth((0.975 - Math.abs(x)) * 8) * smooth((0.975 - Math.abs(y)) * 8);
  out[at + 3] = 255 * sheet * length * torn * rim;
}

/** Each call bakes a bounded slice into the same buffer. Publish copies a finished frame. */
export function smokeAtlasBaker(rng: () => number, rgba: Uint8ClampedArray, publish: (frame: number) => void): () => boolean {
  const shapes = smokeShapes(rng);
  let frame = 0, row = 0;
  return () => {
    const until = performance.now() + BAKE_BUDGET_MS;
    // A scanline is the largest indivisible bake step, even at the oldest age.
    while (frame < shapes.length && performance.now() < until) {
      for (let x = 0; x < WISP_WIDTH; x++) {
        smokeTexel(shapes[frame]!, 2 * (x + 0.5) / WISP_WIDTH - 1, 2 * (row + 0.5) / WISP_HEIGHT - 1,
          rgba, (row * WISP_WIDTH + x) * 4);
      }
      if (++row === WISP_HEIGHT) {
        publish(frame++);
        row = 0;
      }
    }
    return frame === shapes.length;
  };
}

/** Trim transparent canvas from each quad, with a transparent texel for linear sampling. */
export function wispBounds(rgba: Uint8ClampedArray) {
  let left = WISP_WIDTH, top = WISP_HEIGHT, right = -1, bottom = -1;
  for (let y = 0; y < WISP_HEIGHT; y++) for (let x = 0; x < WISP_WIDTH; x++) {
    if (rgba[(y * WISP_WIDTH + x) * 4 + 3] === 0) continue;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left) return { x: 0, y: 0, width: 1, height: 1 };
  const x = Math.max(0, left - 1), y = Math.max(0, top - 1);
  return { x, y, width: Math.min(WISP_WIDTH, right + 2) - x, height: Math.min(WISP_HEIGHT, bottom + 2) - y };
}
