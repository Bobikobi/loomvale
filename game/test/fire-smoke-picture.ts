import { newAir } from '../src/air';
import { newFireSmoke, SMOKE_AGE, stepFireSmoke, type FireSmoke } from '../src/fire-smoke';
import { SHEET_HEIGHT, SHEET_WIDTH, SMOKE_LOOP, smokeTexels, WARP_SIZE } from '../src/fire-smoke-shader';
import { seeded } from '../src/flicker';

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

export function smokePicture(view = PICTURE, cell = 1) {
  const { width, height, x, y } = view;
  return { width, height, x, y, cell, alpha: new Float32Array(width * height), luma: new Float32Array(width * height) };
}

/** CPU rasterization of the indexed strip on heath grey, with the shader's two bilinear folds. */
export function paintSmoke(picture: ReturnType<typeof smokePicture>, smoke: FireSmoke, dark = smoke.air.dark) {
  const { width, height, x, y, cell, alpha, luma } = picture;
  alpha.fill(0);
  luma.fill(GROUND);
  const time = (smoke.last / 1000 + smoke.phase) % SMOKE_LOOP;
  const rain = smoke.wet;
  let area = 0;
  for (let n = 1; n < smoke.nodeCount; n++) {
    const a = smoke.nodes[n - 1]!, b = smoke.nodes[n]!;
    const ay = y + a.y * 4 / cell, by = y + b.y * 4 / cell;
    const ax = x + a.x * 4 / cell, bx = x + b.x * 4 / cell;
    const aw = a.width * 4 / cell, bw = b.width * 4 / cell;
    area += (aw + bw) * (ay - by) * cell * cell;
    for (let py = Math.max(0, Math.ceil(by - 0.5)); py < Math.min(height, Math.ceil(ay - 0.5)); py++) {
      const t = (ay - py - 0.5) / (ay - by);
      const left = mix(ax - aw, bx - bw, t), right = mix(ax + aw, bx + bw, t);
      const diagonal = mix(ax + aw, bx - bw, t);
      const age = mix(a.age, b.age, t), q = age / SMOKE_AGE;
      const shear = mix(a.shear, b.shear, t), cover = mix(a.cover, b.cover, t);
      const ink = mix(a.ink, b.ink, t), feed = mix(a.feed, b.feed, t);
      const v = (age - 0.78 * time) / 3.15, open = smooth(0, 0.68, q);
      const cut = 0.14 + 0.325 * smooth(0.46, 0.95, q) + 0.67 * smooth(0.91, 1, q);
      const volume = 1 + 0.34 * smooth(0, 0.16, q) - 0.47 * smooth(0.20, 0.83, q)
        + 0.18 * smooth(0, 0.08, q) * (1 - smooth(0.11, 0.23, q));
      const gain = 0.49 * ink * volume * mix(0.07, 1, smooth(0, 0.14, age));
      const foot = 1 - smooth(0, 0.19, age);
      for (let px = Math.max(0, Math.ceil(left - 0.5)); px < Math.min(width, right - 0.5); px++) {
        const pos = px + 0.5;
        const u = pos < diagonal ? -1 + (pos - left) / aw : 1 - (right - pos) / bw;
        const shiftX = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v + 0.12 * u * shear, 2) - 0.5;
        const shiftY = sample(warp, WARP_SIZE, WARP_SIZE, 0.5 + u * 0.29, v + 0.12 * u * shear, 2, 1) - 0.5;
        const w = u + open * 1.31 * shiftX, skew = u * shear * open;
        const big = sample(sheet, SHEET_WIDTH, SHEET_HEIGHT, 0.50 + 0.45 * w, v + 0.135 * open * shiftY + 0.084 * skew);
        const small = sample(sheet, SHEET_WIDTH, SHEET_HEIGHT, 0.52 - 0.66 * w, v * 1.63 + 0.39 - 0.19 * open * shiftX - 0.104 * skew);
        const broad = smooth(cut, cut + 0.20, big) * smooth(0, 0.77, 1 - Math.abs(w));
        const fine = smooth(cut + 0.06, cut + 0.22, small) * smooth(0, 0.49, 1 - Math.abs(w + 0.30 * shiftY));
        const body = (0.58 + 0.42 * big) * smooth(0, 0.72, 1 - Math.abs(u));
        const folds = Math.max(0.76 * broad + 0.34 * fine,
          0.67 * smooth(0, 1, Math.abs(shear)) * (1 - smooth(0.71, 0.92, q)) * smooth(0, 0.70, 1 - Math.abs(w)));
        const ribs = mix(body, folds, smooth(0, 0.19, q));
        const a = Math.min(mix(0.59 + 0.18 * feed, 0.345, rain), gain * smooth(0, 0.31, 1 - Math.abs(u)) * ribs) * cover;
        const tone = Math.max(0.26, Math.min(0.96, 0.67 + 0.39 * (big - 0.5) + 0.18 * (small - 0.5) - 0.23 * feed - 0.081 * u + smoke.pigment));
        const grey = 67 + (130 - 23 * dark) * mix(tone, 0.62, 0.8 * rain)
          - (1 - dark) * 54 * (1 - smooth(0.10, 0.52, age));
        const r = clamp(grey + 4 - 12 * foot + dark * (-8 + cover * foot * 64), 255);
        const g = clamp(grey + 1 + dark * (-1 + cover * foot * 21), 255);
        const b = clamp(grey - 5 + 13 * foot + dark * (10 - cover * foot * 24), 255);
        const at = py * width + px;
        alpha[at] = a;
        luma[at] = mix(GROUND, 0.2126 * r + 0.7152 * g + 0.0722 * b, a);
      }
    }
  }
  return { count: smoke.nodeCount ? 1 : 0, vertices: smoke.nodeCount * 2, area };
}

export function pictureAir(strength: number) {
  const air = newAir();
  air.dark = 0;
  air.wind.strength = strength;
  return air;
}

export const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

export function readPicture(picture: ReturnType<typeof smokePicture>, tipX: number, tipY: number, bandHeight = 8, firstHeight = FIRE_WIDTH) {
  const { width, height, x, y, alpha, luma, cell } = picture;
  let ink = 0, densest = 0, reach = 0, thick = 0, side = 0, left = Infinity, right = -Infinity, grey = 0;
  let near = 0, nearSide = 0, gap = Infinity, footPeak = 0, lean = 0, span = 0;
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
      if (a < 0.06) continue;
      mass += a;
      occupied++;
      side += a * across;
      lean += a * up;
      span += a;
      left = Math.min(left, across);
      right = Math.max(right, across);
      if (up <= firstHeight) {
        near += a;
        nearSide += a * across;
      }
    }
    if (mass) {
      reach = Math.max(reach, up + cell / 2);
      thick = Math.max(thick, occupied * cell);
      gap = Math.min(gap, up - cell / 2);
    }
  }
  return { ink: ink * cell * cell, densest, reach, thick, width: Math.max(0, right - left),
    right: Math.max(0, right), side: side / (span || 1), climb: lean / Math.max(1, Math.abs(side)),
    near: near * cell * cell, nearSide: nearSide / (near || 1), gap: Math.max(0, gap), bands, footPeak,
    grey: grey / (ink || 1) + GROUND };
}

/** Maximum diagonal-connected excursion from the live foot, at the same luma cut as the picture bars. */
function connectedReach(picture: ReturnType<typeof smokePicture>, direction: number, tipRise: number) {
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
    far = Math.max(far, direction * (col + 0.5 - x));
  };
  const tip = y - tipRise;
  for (let row = tip - 4; row < tip; row++) for (let col = x - 7; col <= x + 7; col++) visit(col, row);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!, col = at % width, row = Math.floor(at / width);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) visit(col + dx, row + dy);
  }
  return far;
}

export function plumePicture(strength: number, hz: number, cap: number) {
  const rows: ReturnType<typeof readPicture>[] = [], reaches: number[] = [], gaps: number[] = [], angles: number[] = [], widths: number[] = [];
  let count = 0, vertices = 0, area = 0, jump = 0;
  for (const seed of [5, 19, 38]) {
    const smoke = newFireSmoke(seeded(seed), true);
    smoke.air = pictureAir(strength);
    smoke.tipRise = 1;
    let time = 0;
    smoke.windAtHeight = (x, _y, height) => strength * (1 + 0.16 * Math.sin(time / 520 - height / 33 + x / 28));
    let pixels = smokePicture(), previous = smokePicture();
    const begin = 8 * hz;
    for (let frame = 0; frame < begin + 2.4 * hz; frame++) {
      time = frame * 1000 / hz;
      smoke.lean = smoke.windAtHeight(0, 0, 0);
      stepFireSmoke(smoke, time, cap);
      if (frame < begin) continue;
      const stats = paintSmoke(pixels, smoke, 0);
      count = Math.max(count, stats.count);
      vertices = Math.max(vertices, stats.vertices);
      area = Math.max(area, stats.area);
      if ((frame - begin) % (hz / 10) === 0) {
        rows.push(readPicture(pixels, 0, 4));
        reaches.push(connectedReach(pixels, Math.sign(strength) || 1, 4));
        const { width, x, y, luma } = pixels;
        let open = 0, inside = 0;
        for (let i = 1; i < smoke.nodeCount; i++) {
          const node = smoke.nodes[i]!;
          if (node.age < 1.6 || node.age > 2.2) continue;
          const row = Math.floor(y + 4 * node.y);
          if (row < 0) continue;
          for (let col = Math.ceil(x + 4 * (node.x - node.width)); col < Math.min(width, x + 4 * (node.x + node.width)); col++) {
            if (col < 0) continue;
            inside++;
            if (luma[row * width + col]! - GROUND < VISIBLE) open++;
          }
        }
        gaps.push(open / (inside || 1));
        const root = smoke.nodes[0]!, top = smoke.nodes[smoke.nodeCount - 1]!;
        widths.push(top.width / root.width);
        angles.push(Math.atan((top.width - root.width) / (root.y - top.y)) * 180 / Math.PI);
      }
      if (frame > begin) {
        let square = 0, n = 0;
        for (let i = 0; i < pixels.luma.length; i++) {
          const a = pixels.luma[i]!, b = previous.luma[i]!;
          if (a - GROUND < VISIBLE && b - GROUND < VISIBLE) continue;
          square += (a - b) ** 2;
          n++;
        }
        jump = Math.max(jump, Math.sqrt(square / (n || 1)));
      }
      [pixels, previous] = [previous, pixels];
    }
  }
  return { height: median(rows.map(r => r.reach)), footPeak: median(rows.map(r => r.footPeak)),
    downwind: median(reaches), gaps: median(gaps), topRoot: median(widths), halfAngle: median(angles),
    count, vertices, area, jump, frames: rows.length };
}
