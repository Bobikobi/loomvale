import { SMOKE_AGE, type FireSmoke } from '../src/fire-smoke';
import { SHEET_HEIGHT, SHEET_WIDTH, SMOKE_LOOP, smokeTexels, WARP_SIZE } from '../src/fire-smoke-shader';
import { recordedSmoke, RECORDED_FRAMES, type SmokeScene } from './fire-smoke-recording';

export const FIRE_WIDTH = 28;
export const PICTURE = { width: 288, height: 208, x: 72, y: 180 };
export const GROUND = 64;
export const VISIBLE = 5;

const [sheet, warp] = smokeTexels();
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, n));
const smooth = (lo: number, hi: number, x: number) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const lobe = (x: number, width: number) => 1 - smooth(0, width, Math.abs(x));
const wrap = (n: number, size: number) => n & (size - 1);

function sample(data: Uint8Array, width: number, height: number, u: number, v: number, stride = 1, channel = 0) {
  const x = u * width - 0.5, y = v * height - 0.5;
  const ix = Math.floor(x), iy = Math.floor(y);
  const x0 = stride === 1 ? clamp(ix, width - 1) : wrap(ix, width);
  const x1 = stride === 1 ? clamp(ix + 1, width - 1) : wrap(ix + 1, width);
  const row0 = wrap(iy, height) * width, row1 = wrap(iy + 1, height) * width;
  return mix(mix(data[(row0 + x0) * stride + channel]!, data[(row0 + x1) * stride + channel]!, x - ix),
    mix(data[(row1 + x0) * stride + channel]!, data[(row1 + x1) * stride + channel]!, x - ix), y - iy) / 255;
}

export function smokePicture(view: typeof PICTURE & { zoom?: number; worldX?: number; worldY?: number } = PICTURE, cell = 1) {
  const { width, height, x, y } = view;
  return { width, height, x, y, cell, zoom: view.zoom ?? 4, worldX: view.worldX ?? 0, worldY: view.worldY ?? 0, alpha: new Float32Array(width * height), luma: new Float32Array(width * height) };
}

type SmokeNode = FireSmoke['nodes'][number];

/** CPU rasterization of the same indexed triangles and edge samples as WebGL. */
export function paintSmoke(picture: ReturnType<typeof smokePicture>, smoke: FireSmoke, dark = smoke.air.dark,
  section?: (at: number, age: number, across: number, width: number, distance: number) => void) {
  const { width, height, cell, zoom, worldX, worldY, alpha, luma } = picture;
  alpha.fill(0);
  luma.fill(GROUND);
  const time = (smoke.last / 1000 + smoke.phase) % SMOKE_LOOP;
  const rain = smoke.wet, scale = zoom / cell;
  const x = picture.x - worldX * scale, y = picture.y - worldY * scale;
  const length = smoke.nodes[smoke.nodeCount - 1]?.distance ?? 0;
  let area = 0;

  function triangle(a: SmokeNode, b: SmokeNode, second: boolean): void {
    const ax = x + (a.x + (second ? 1 : -1) * a.width * a.nx) * scale;
    const ay = y + (a.y + (second ? 1 : -1) * a.width * a.ny) * scale;
    const bx = x + (a.x + a.width * a.nx) * scale;
    const by = y + (a.y + a.width * a.ny) * scale;
    const cx = x + (b.x - b.width * b.nx) * scale;
    const cy = y + (b.y - b.width * b.ny) * scale;
    const dx = second ? x + (b.x + b.width * b.nx) * scale : cx;
    const dy = second ? y + (b.y + b.width * b.ny) * scale : cy;
    const ex = (second ? cx : bx) - ax, ey = (second ? cy : by) - ay;
    const fx = dx - ax, fy = dy - ay;
    const determinant = ex * fy - fx * ey;
    if (!determinant) return;
    area += Math.abs(determinant) * cell * cell * 0.5;
    const left = Math.max(0, Math.ceil(Math.min(ax, ax + ex, dx) - 0.5));
    const right = Math.min(width, Math.ceil(Math.max(ax, ax + ex, dx) - 0.5));
    const top = Math.max(0, Math.ceil(Math.min(ay, ay + ey, dy) - 0.5));
    const bottom = Math.min(height, Math.ceil(Math.max(ay, ay + ey, dy) - 0.5));
    for (let py = top; py < bottom; py++) {
      const ty = py + 0.5 - ay;
      for (let px = left; px < right; px++) {
        const tx = px + 0.5 - ax;
        const e = (tx * fy - ty * fx) / determinant, f = (ex * ty - ey * tx) / determinant;
        if (e < 0 || f < 0 || e + f > 1 || (second && f === 0)) continue;
        const t = second ? e + f : f, u = second ? 1 - 2 * e : -1 + 2 * e;
        const age = mix(a.age, b.age, t), q = age / SMOKE_AGE;
        const shear = mix(a.ny, b.ny, t), ink = mix(a.ink, b.ink, t), feed = mix(a.feed, b.feed, t);
        const v = mix(a.distance, b.distance, t) / 26 - 0.52 * time / 3.15;
        const shiftX = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v, 2) - 0.5;
        const shiftY = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v, 2, 1) - 0.5;
        const grain = sample(sheet, SHEET_WIDTH, SHEET_HEIGHT, 0.5 + 0.47 * u, v + 0.07 * shiftY) - 0.5;
        const side = 1 - Math.abs(u);
        const edge = smooth(0, 0.47, side + 0.06 * shiftX + 0.10 * grain) * smooth(0, 0.16, side);
        const root = 1 - smooth(0.06, mix(0.38, 0.54, rain), age);
        const along = mix(a.distance, b.distance, t) / length;
        const open = smooth(0.53, 0.86, along);
        const phase = 6.2831853 * (0.56 * age - time / 3.15);
        const roll = Math.sin(phase + 0.4 * shear);
        const swell = Math.sin(phase + 1.5 + 0.55 * roll);
        const billow = 1 + (1 - root) * (0.18 * roll + 0.045 * swell);
        const left = mix(-0.20 + 0.10 * swell, -0.44 + 0.09 * swell, open) * (1 - root);
        const right = mix(0.22 + 0.07 * roll, 0.43 + 0.10 * roll, open);
        const leftEnd = 1 - smooth(0.59, 0.83 + 0.035 * swell, along);
        const rightEnd = 1 - smooth(0.64, 0.94 + 0.02 * roll, along);
        const veil = (1 - 0.58 * smooth(0.53, 0.99, q)) * (1 - smooth(0.64, 0.96, along));
        const broad = lobe(u - left, billow * mix(0.84, 0.48, open)) * (0.93 + 0.29 * roll) * leftEnd;
        const wisp = lobe(u - right, billow * mix(0.80, 0.47, open)) * (0.78 - 0.25 * roll) * rightEnd;
        const join = (0.45 + 2.40 * rain) * root + 0.27 * (1 - root) * (1 - open);
        const density = ink * edge * veil * (broad + wisp * (1 - 0.62 * root)
          + join * lobe(u, 0.77 * billow));
        const opacity = mix(0.291 + 0.009 * feed, 0.18, rain) * -Math.expm1(-density) * mix(a.cover, b.cover, t);
        const grey = 168 - 17 * dark + 8 * roll - 12 * feed + 78 * smoke.pigment;
        const foot = 1 - smooth(0.04, 0.31, age);
        const red = clamp(grey + 14 * foot * smoke.glow - 5 * (1 - foot), 255);
        const green = clamp(grey + 5 * foot * smoke.glow - 2 * (1 - foot), 255);
        const blue = clamp(grey - 5 * foot * smoke.glow + (14 + 22 * dark) * (1 - foot), 255);
        const at = py * width + px;
        alpha[at] = mix(alpha[at]!, 1, opacity);
        luma[at] = mix(luma[at]!, 0.2126 * red + 0.7152 * green + 0.0722 * blue, opacity);
        section?.(at, q, u, 2 * mix(a.width, b.width, t) * scale, mix(a.distance, b.distance, t));
      }
    }
  }

  for (let n = 1; n < smoke.nodeCount; n++) {
    const a = smoke.nodes[n - 1]!, b = smoke.nodes[n]!;
    triangle(a, b, false);
    triangle(a, b, true);
  }
  return { count: smoke.nodeCount ? 1 : 0, vertices: smoke.nodeCount * 2, area };
}

export const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

export function readPicture(picture: ReturnType<typeof smokePicture>, tipX: number, tipY: number, bandHeight = 8, firstHeight = FIRE_WIDTH) {
  const { width, height, x, y, alpha, luma, cell } = picture;
  let ink = 0, densest = 0, reach = 0, thick = 0, side = 0, left = Infinity, right = -Infinity, grey = 0;
  let near = 0, foot = 0, footSide = 0, gap = Infinity, footPeak = 0, span = 0;
  const bands = Array.from({ length: Math.ceil((y * cell - tipY) / bandHeight) }, () => 0);
  for (let row = 0; row < height; row++) {
    const up = (y - row - 0.5) * cell - tipY;
    let mass = 0, occupied = 0;
    for (let col = 0; col < width; col++) {
      const at = row * width + col, a = alpha[at]!;
      if (!a) continue;
      const across = (col + 0.5 - x) * cell - tipX;
      ink += a;
      grey += luma[at]! - GROUND;
      densest = Math.max(densest, a);
      if (up >= 0 && up <= 12 && Math.abs(across) <= 14) footPeak = Math.max(footPeak, Math.abs(luma[at]! - GROUND));
      if (up < 0) continue;
      bands[Math.floor(up / bandHeight)]! += a * cell * cell;
      if (luma[at]! - GROUND >= VISIBLE) {
        if (Math.abs(across) <= Math.max(4, firstHeight * 0.35)) gap = Math.min(gap, up - cell / 2);
        if (up <= Math.max(4, firstHeight / 3)) {
          foot += a;
          footSide += a * across;
        }
      }
      if (a < 0.06) continue;
      mass += a;
      occupied++;
      side += a * across;
      span += a;
      left = Math.min(left, across);
      right = Math.max(right, across);
      if (up <= firstHeight) near += a;
    }
    if (mass) {
      reach = Math.max(reach, up + cell / 2);
      thick = Math.max(thick, occupied * cell);
    }
  }
  return { ink: ink * cell * cell, densest, reach, thick, width: Math.max(0, right - left),
    right: Math.max(0, right), side: side / (span || 1),
    near: near * cell * cell, nearSide: foot ? footSide / foot : Infinity, gap: Math.max(0, gap), bands, footPeak,
    grey: grey / (ink || 1) + GROUND };
}

/** Maximum diagonal-connected excursion from the live foot, at the same luma cut as the picture bars. */
function connectedReach(picture: ReturnType<typeof smokePicture>, tipX: number, tipY: number) {
  const { width, height, x, y, luma } = picture;
  const seen = new Uint8Array(luma.length);
  const queue: number[] = [];
  let far = 0;
  const visit = (col: number, row: number) => {
    if (col < 0 || col >= width || row < 0 || row >= height) return;
    const at = row * width + col;
    if (seen[at] || luma[at]! - GROUND < VISIBLE) return;
    seen[at] = 1;
    queue.push(at);
    far = Math.max(far, col + 0.5 - x - tipX);
  };
  const tip = Math.round(y - tipY), foot = Math.round(x + tipX);
  for (let row = tip - 4; row < tip; row++) for (let col = foot - 7; col <= foot + 7; col++) visit(col, row);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!, col = at % width, row = Math.floor(at / width);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) visit(col + dx, row + dy);
  }
  return far;
}

export function plumePicture(scene: SmokeScene, hz: number, cap: number) {
  const rows: ReturnType<typeof readPicture>[] = [], reaches: number[] = [], gaps: number[] = [], widths: number[] = [], folds: number[] = [];
  let count = 0, vertices = 0, area = 0, jump = 0;
  const replay = recordedSmoke(scene, cap, hz);
  const view = { width: 350, height: 220, x: 74, y: 206, worldX: 520, worldY: 192 };
  let pixels = smokePicture(view), previous = smokePicture(view);
  let joint = new Uint8Array(pixels.luma.length), previousJoint = new Uint8Array(pixels.luma.length);
  const begin = 2.5 * hz;
  for (let frame = 0; frame < RECORDED_FRAMES * hz / 60 - (hz / 60 - 1); frame++) {
    const smoke = replay.step(frame);
    if (frame < begin) continue;
    joint.fill(0);
    const stats = paintSmoke(pixels, smoke, 0, (at, age) => {
      if (age < 0.30 / SMOKE_AGE) joint[at] = 1;
    });
    count = Math.max(count, stats.count);
    vertices = Math.max(vertices, stats.vertices);
    area = Math.max(area, stats.area);
    if ((frame - begin) % (hz / 10) === 0) {
      const tipX = 4 * (smoke.x - smoke.hearthX), tipY = 4 * (smoke.hearthY - smoke.y + smoke.tipRise!);
      rows.push(readPicture(pixels, tipX, tipY));
      reaches.push(connectedReach(pixels, tipX, tipY));
      const { width, x, y, luma } = pixels;
      let open = 0, inside = 0;
      for (let i = 1; i < smoke.nodeCount; i++) {
        const node = smoke.nodes[i]!;
        const sampleBand = (t: number) => {
          const col = Math.floor(x + 4 * (node.x - view.worldX + t * node.width * node.nx));
          const row = Math.floor(y + 4 * (node.y - view.worldY + t * node.width * node.ny));
          return (row >= 0 && row < pixels.height && col >= 0 && col < width) ? luma[row * width + col]! - GROUND : 0;
        };
        if (node.age >= 0.12 && node.age <= 0.42) {
          const core = [-0.5, -0.25, 0, 0.25, 0.5].map(sampleBand);
          folds.push(Math.max(...core) - Math.min(...core));
        }
        if (node.age < 1.6 || node.age > 2.2) continue;
        for (const t of [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66]) {
          inside++;
          if (sampleBand(t) < VISIBLE) open++;
        }
      }
      gaps.push(open / (inside || 1));
      const root = smoke.nodes[0]!, top = smoke.nodes[smoke.nodeCount - 1]!;
      widths.push(top.width / root.width);
    }
    if (frame > begin) {
      let square = 0, n = 0;
      for (let i = 0; i < pixels.luma.length; i++) {
        if (joint[i] || previousJoint[i]) continue;
        const a = pixels.luma[i]!, b = previous.luma[i]!;
        if (a - GROUND < VISIBLE && b - GROUND < VISIBLE) continue;
        square += (a - b) ** 2;
        n++;
      }
      jump = Math.max(jump, Math.sqrt(square / (n || 1)));
    }
    [pixels, previous] = [previous, pixels];
    [joint, previousJoint] = [previousJoint, joint];
  }
  return { height: median(rows.map(r => r.reach)), footPeak: median(rows.map(r => r.footPeak)),
    downwind: median(reaches), gaps: median(gaps), topRoot: median(widths), folds: median(folds),
    peakAlpha: Math.max(...rows.map(r => r.densest)),
    count, vertices, area, jump, frames: rows.length };
}

/** Largest two-pixel loss of alpha along the final quarter of the centre line, including beyond the mesh. */
export function centerCut(picture: ReturnType<typeof smokePicture>, smoke: FireSmoke) {
  const { x, y, worldX, worldY, zoom, width, height, alpha } = picture;
  const last = smoke.nodeCount - 1, length = smoke.nodes[last]!.distance;
  let loss = 0, segment = 0, older = 0, previous = 0;
  for (let px = Math.floor(0.75 * length * zoom) - 2; px <= Math.ceil(length * zoom) + 2; px++) {
    while (segment < last - 1 && smoke.nodes[segment + 1]!.distance < px / zoom) segment++;
    const a = smoke.nodes[segment]!, b = smoke.nodes[segment + 1]!;
    const t = (px / zoom - a.distance) / (b.distance - a.distance);
    const sx = x + zoom * (mix(a.x, b.x, t) - worldX) - 0.5;
    const sy = y + zoom * (mix(a.y, b.y, t) - worldY) - 0.5;
    const col = Math.floor(sx), row = Math.floor(sy);
    if (col < 0 || row < 0 || col >= width - 1 || row >= height - 1) throw new Error('End outside the picture');
    const i = row * width + col;
    const value = mix(mix(alpha[i]!, alpha[i + 1]!, sx - col),
      mix(alpha[i + width]!, alpha[i + width + 1]!, sx - col), sy - row);
    loss = Math.max(loss, older - value);
    older = previous;
    previous = value;
  }
  return loss;
}
