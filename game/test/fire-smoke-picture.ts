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
        const along = mix(a.distance, b.distance, t) / length;
        const root = 1 - smooth(0.06, mix(0.38, 0.54, rain), age);
        const birth = (time - age) / SMOKE_LOOP;
        const turn = 2 * Math.PI * birth;
        const beat = 111 * turn + 2 * Math.PI * 0.13 * Math.sin(49 * turn);
        const roll = Math.sin(beat);
        const leftRoll = Math.sin(beat + 1.6 + 1.06 * age);
        const rightRoll = Math.sin(93 * turn - 0.96 * age + 0.6 * roll);
        const v = -39 * birth + 0.11 * age;
        const shiftX = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v, 2) - 0.5;
        const shiftY = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v, 2, 1) - 0.5;
        const grain = sample(sheet, SHEET_WIDTH, SHEET_HEIGHT, 0.5 + 0.47 * u, v + 0.07 * shiftY) - 0.5;
        const x = u + (0.08 * shiftX + 0.07 * grain) * (1 - root);
        const curl = (1 - root) * smooth(0.10, 0.26, along);
        const center = curl * 0.022 * (rightRoll - leftRoll);
        const cross = x - center;
        const lee = clamp(0.5 + 0.7 * Math.sign(cross) * shear);
        const rim = 0.77 + 0.091 * curl * (cross < 0 ? leftRoll : rightRoll);
        let body = (1 - smooth(mix(0.23, 0.08, lee), rim, Math.abs(cross))) * (1.32 + 0.15 * curl * roll);
        const wake = smooth(0.39, 0.78, Math.abs(shear)) * smooth(0.16, 0.34, along)
          * (1 - smooth(0.54, 0.75, along)) * smooth(-0.15, 0.82, Math.sin(beat - 1.2 + age));
        body += 0.25 * wake * lobe(x - Math.sign(shear) * (0.69 + 0.09 * rightRoll), 0.36);
        body = mix(body, (1.39 + 2.40 * rain) * lobe(x, 0.84), root);
        const open = smooth(0.598, 0.74, along);
        const gust = smooth(0.39, 0.78, Math.abs(shear));
        const gap = 0.725 + 0.019 * gust + 0.014 * Math.sin(42 * turn + 0.8 * x);
        const thinning = mix(0.10 + 0.39 * rain, 1, smooth(0.004, 0.132, Math.abs(along - gap)));
        const left = lobe(x + 0.28 + 0.08 * leftRoll, 0.58)
          * (0.47 + 0.19 * leftRoll) * (1 - smooth(0.755, 0.89, along));
        const right = lobe(x - 0.32 - 0.08 * rightRoll, 0.58)
          * (0.53 + 0.25 * gust + 0.20 * rightRoll) * (1 - smooth(0.777, 0.90, along));
        let shape = mix(body, left + right, open);
        let fade = thinning;
        let pulse = mix(1, 0.87 + 0.13 * roll, curl * (1 - open));
        const calm = smoke.calm;
        if (calm > 0) {
          const unfold = smooth(0.23, 0.57, along);
          const veils = smooth(0.44, 0.69, along);
          const bend = unfold * (0.039 * (rightRoll - leftRoll) + 0.12 * shiftX);
          const fold = x - bend;
          const edge = fold < 0 ? leftRoll : rightRoll;
          const rim = mix(0.63, 0.81 + 0.087 * edge, unfold);
          let stem = (1 - smooth(0.10, rim, Math.abs(fold))) * (1.39 + 0.20 * curl * roll);
          stem = mix(stem, (1.39 + 2.40 * rain) * lobe(x, 0.76), root);
          const reach = mix(0.18, 0.47, veils);
          const spreadX = fold + veils * (0.15 * shiftX + 0.10 * grain);
          const leftFade = 1 - smooth(0.755 + 0.028 * leftRoll, 0.881, along);
          const rightFade = 1 - smooth(0.78 + 0.022 * rightRoll, 0.90, along);
          const leftVeil = lobe(spreadX + reach + 0.10 * leftRoll, 0.64)
            * (0.80 + 0.15 * leftRoll + 0.13 * grain) * leftFade;
          const rightVeil = lobe(spreadX - reach - 0.10 * rightRoll, 0.66)
            * (0.87 + 0.16 * rightRoll - 0.12 * grain) * rightFade;
          const looseGap = 0.716 + 0.019 * Math.sin(42 * turn + 0.74 * spreadX);
          const loose = mix(0.11, 1, smooth(0, 0.115, Math.abs(along - looseGap)));
          shape = mix(shape, mix(stem, leftVeil + rightVeil, veils), calm);
          fade = mix(fade, loose, calm);
          const carry = smooth(0.022, 0.10, along) * (1 - veils);
          pulse = mix(pulse, mix(1, 0.82 + 0.18 * roll, carry), calm);
        }
        const density = ink * shape * smooth(0.0, 0.15, 1 - Math.abs(u));
        const fuelInk = 0.041 + calm * 0.045 * (1 - smooth(0.22, 0.48, along));
        const opacity = mix(0.291 + fuelInk * feed, 0.18, rain) * -Math.expm1(-density)
          * pulse * fade * mix(a.cover, b.cover, t);
        const grey = 168 - 17 * dark + 3.5 * roll - 12 * feed + 78 * smoke.pigment;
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

export function seenSmokeRows(picture: ReturnType<typeof smokePicture>, tip: number) {
  const { alpha, luma, width } = picture;
  let top = 0;
  while (top < tip && !luma.subarray(top * width, (top + 1) * width).some(value => value - GROUND >= VISIBLE)) top++;
  return [0.15, 0.35, 0.55, 0.75, 0.90].map(fraction => {
    const row = Math.round(mix(tip, top, fraction));
    const values = alpha.subarray(row * width, (row + 1) * width);
    const half = Math.max(...values) * 0.5;
    const left = values.findIndex(value => value > 0 && value >= half);
    const right = values.findLastIndex(value => value > 0 && value >= half);
    return { row, center: (left + right) * 0.5, span: left < 0 ? 0 : right - left + 1 };
  });
}

/** Track changes in the bright core's luma as it climbs. */
export function toneClimb(before: ReturnType<typeof smokePicture>, after: typeof before,
  section: ReturnType<typeof seenSmokeRows>[number]) {
  const { width, height, luma } = before;
  const center = Math.round(section.center), half = Math.max(16, Math.round(section.span * 0.70));
  const upLimit = 35, downLimit = 20, radius = 13, step = 6;
  const margin = radius + step;
  if (center - half < 0 || center + half >= width
    || section.row - margin - upLimit < 0 || section.row + margin + downLimit >= height) {
    throw new Error('Tone patch outside the picture');
  }
  const core = (pixels: typeof luma, row: number) => {
    const left = row * width + center - half, right = left + 2 * half;
    let peak = 0, sum = 0, n = 0;
    for (let i = left; i <= right; i++) peak = Math.max(peak, pixels[i]! - GROUND);
    for (let i = left; i <= right; i++) {
      const value = pixels[i]! - GROUND;
      if (value < 0.65 * peak) continue;
      sum += value;
      n++;
    }
    return sum / (n || 1);
  };
  const start = section.row - margin - upLimit;
  const profile = Array.from({ length: 2 * margin + upLimit + downLimit + 1 }, (_, i) => core(after.luma, start + i));
  const reference = Array.from({ length: 2 * radius + 1 }, (_, i) => {
    const y = section.row - radius + i;
    return core(luma, y - step) - core(luma, y + step);
  });
  let best = -Infinity, climb = 0;
  const n = reference.length;
  for (let up = -downLimit; up <= upLimit; up++) {
    let same = 0, first = 0, second = 0, sumP = 0, sumQ = 0;
    for (let i = 0; i < n; i++) {
      const at = i + upLimit - up;
      const p = reference[i]!, q = profile[at]! - profile[at + 2 * step]!;
      same += p * q;
      first += p * p;
      second += q * q;
      sumP += p;
      sumQ += q;
    }
    const score = (same - sumP * sumQ / n) / Math.sqrt((first - sumP * sumP / n) * (second - sumQ * sumQ / n));
    if (score > best || (score === best && Math.abs(up) < Math.abs(climb))) {
      best = score;
      climb = up;
    }
  }
  return climb;
}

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

/** Read smoke along the strip at the captured scale, in fractions of its drawn length. */
export function plumeSections(picture: ReturnType<typeof smokePicture>, smoke: FireSmoke) {
  const { x, y, worldX, worldY, zoom, width, height, alpha } = picture;
  const crown = smoke.nodes[smoke.nodeCount - 1]!;
  let segment = 0;
  return Array.from({ length: 101 }, (_, i) => {
    const distance = crown.distance * i / 100;
    while (segment < smoke.nodeCount - 2 && smoke.nodes[segment + 1]!.distance < distance) segment++;
    const a = smoke.nodes[segment]!, b = smoke.nodes[segment + 1]!;
    const t = (distance - a.distance) / (b.distance - a.distance);
    const cx = mix(a.x, b.x, t), cy = mix(a.y, b.y, t);
    const nx = mix(a.nx, b.nx, t), ny = mix(a.ny, b.ny, t);
    const radius = mix(a.width, b.width, t);
    const row = Array.from({ length: 41 }, (_, j) => {
      const u = (j / 20 - 1) * radius;
      const sx = x + zoom * (cx + u * nx - worldX) - 0.5;
      const sy = y + zoom * (cy + u * ny - worldY) - 0.5;
      const col = Math.floor(sx), line = Math.floor(sy);
      if (col < 0 || line < 0 || col >= width - 1 || line >= height - 1) return 0;
      const at = line * width + col;
      return mix(mix(alpha[at]!, alpha[at + 1]!, sx - col),
        mix(alpha[at + width]!, alpha[at + width + 1]!, sx - col), sy - line);
    });
    const peak = Math.max(...row);
    const left = row.findIndex(value => value > 0.25 * peak);
    const right = row.findLastIndex(value => value > 0.25 * peak);
    return { distance, cx, cy, nx, ny, peak, center: row[20]!,
      left: (left / 20 - 1) * radius, right: (right / 20 - 1) * radius };
  });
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
