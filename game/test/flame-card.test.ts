import { describe, expect, it } from 'vitest';
import { FlameCardField, sampleFlameCard } from '../src/flame-card-field';
import { fireNoise, FLAME_COLOURS, FLAME_NOISE_SIDE, FlameOutline, LIVE_FLAME, type FlameFieldStep } from '../src/flame-outline';
import { sheetWood } from './helpers/flame-sheet';

const seed = 329;
const air = { heat: 0.5, wind: 0, rain: 0, flare: 0, strength: 1, wild: 1, burnt: 0 };
const { width, height, woodRow, centre, left } = LIVE_FLAME;
const scale = 6;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const palette = FLAME_COLOURS.map(c => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0);

/** `y` is the coordinate that time moves, and it comes round on the card's table. */
function grain(s: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  const at = (dx: number, dy: number) => fireNoise(s, i + dx, (j + dy) & (FLAME_NOISE_SIDE - 1));
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
}

/** The approved draft's fine block, sampled directly on its 6 × 6 grid with the small picture's own noise and unrounded rows. */
function draft(field: FlameFieldStep, X: number, U: number): number {
  const { middle, half, t, climb, top, tall, low, cool, wind, eaten, windblown, coreTaper } = field;
  const x = (X + 0.5) / scale - 0.5;
  const aside = Math.max(0, left + sheetWood.from - x, x - left - sheetWood.to);
  if (U < Math.ceil(aside * 1.7 * scale) || U >= top * scale) return 0;
  const up = Math.max(0, (U + 0.5) / scale - 0.5);
  const at = (a: Float32Array, u: number) => {
    const i = Math.max(0, Math.min(top, Math.floor(u)));
    return mix(a[i]!, a[Math.min(top, i + 1)]!, u - i);
  };
  const mid = at(middle, up), halfWidth = at(half, up);
  const off = x - mid;
  const r = Math.abs(off) / halfWidth;
  if (r > 2) return 0;
  const gate = low > 0 ? low * 2.2 * smooth(clamp(2.4 * grain(seed + 7, (x - centre) / 2.7, t * 0.6) - 0.6)) : 0;
  const thick = 2.9 * (1 + 0.45 * wind), tongue = 3.7 * (1 + 0.45 * wind);
  const reach = 0.62 + 0.42 * clamp(0.5 + 1.3 * (grain(seed + 2, off / tongue + 40, t * 0.55) - 0.5));
  const v = up / tall / reach;
  const rough = Math.min(1.9, 0.2 + 1.55 * v + 0.6 * v * r) * eaten;
  const body = 0.98 * (1 - r * Math.sqrt(r)) + 0.55 * (1 - v) - 0.22 - 3.2 * Math.max(0, v - 1) - gate * (0.35 + 0.65 * Math.min(1, v * 2));
  let core = 0;
  if (windblown) {
    const below = at(middle, Math.max(0, up - 1));
    const edge = Math.max(0, x - Math.max(mid, below), Math.min(mid, below) - x);
    core = 0.66 - coreTaper * edge / halfWidth - 2.4 * Math.max(0, up / tall - 0.73);
  }
  if (body + rough * 0.171 <= 0 && core <= 0) return 0;
  const warp = 0.5 * grain(seed + 6, off / 6, up / 9 - t * 1.5);
  const broad = grain(seed, off / thick + 11 + warp, (up - climb) / 15);
  const fine = grain(seed + 1, off / 1.9 + 3, (up - climb) / 6.5);
  const heat = Math.max(core, body - rough * (0.82 * clamp(0.5 + 1.15 * (broad - 0.5)) + 0.18 * fine - 0.12) * 1.42);
  if (heat <= 0) return 0;
  const high = up / 27;
  return palette[heat > 0.97 + 0.45 * high + cool ? 4 : heat > 0.62 + 0.22 * high + cool ? 3
    : heat > 0.21 + 0.5 * cool ? 2 : heat > 0.06 || windblown ? 1 : 0]!;
}

function difference(a: number, b: number): number {
  let sum = 0;
  for (let channel = 0; channel < 32; channel += 8) sum += Math.abs(((a >>> channel) & 255) - ((b >>> channel) & 255));
  return sum;
}

describe('the open flame card', () => {
  it.each([['calm', 0, 0], ['storm', 2.5, 1]] as const)('matches the 6× draft over twenty %s steps', (name, wind, rain) => {
    const outline = new FlameOutline(seed);
    const card = new FlameCardField(seed, sheetWood);
    let total = 0, active = 0, n = 0;
    for (let t = 2000; n < 20 && t < 8000; t += 1000 / 60) {
      const weather = { ...air, wind, rain, burnt: n / 50, strength: 1 - n / 95 };
      if (!outline.step(t, weather, sheetWood, n, () => {})) continue;
      card.step(outline.field);
      n++;
      for (let U = 0; U < (woodRow + 1) * scale; U++) for (let X = 0; X < width * scale; X++) {
        const x = (X + 0.5) / scale - 0.5, y = woodRow + 0.5 - (U + 0.5) / scale;
        const a = draft(outline.field, X, U);
        const b = sampleFlameCard(card, outline.bytes, x, y, true);
        if (a || b) active++;
        total += difference(a, b);
      }
    }
    const full = total / (20 * width * height * scale * scale * 4);
    const lit = total / (active * 4);
    console.info(`${name}: ${full.toFixed(3)} / 255 over the card, ${lit.toFixed(3)} / 255 over the union of lit samples`);
    expect(n).toBe(20);
    expect(active).toBeGreaterThan(0);
    expect(full).toBeLessThanOrEqual(6);
  }, 15_000);

  it('draws the small picture\'s flame as truly after an hour as in its first seconds', () => {
    const outline = new FlameOutline(seed);
    const card = new FlameCardField(seed, sheetWood);
    for (const from of [2_000, 60_000, 130_000, 600_000, 3_600_000]) {
      let small = 0, apart = 0, n = 0;
      for (let t = from; n < 10; t += 50) {
        if (!outline.step(t, air, sheetWood, n, () => {})) continue;
        card.step(outline.field);
        n++;
        for (let y = 0; y <= woodRow; y++) for (let x = 0; x < width; x++) {
          const lit = !!outline.bytes[(y * width + x) * 4 + 3];
          if (lit) small++;
          if (lit !== !!sampleFlameCard(card, outline.bytes, x, y)) apart++;
        }
      }
      console.info(`${from / 1000} s: ${(small / n).toFixed(0)} px lit, ${(100 * apart / small).toFixed(1)}% apart`);
      expect(small).toBeGreaterThan(0);
      expect(apart / small).toBeLessThan(0.15);
    }
  }, 30_000);

  it('continues its climb between coarse beats and resets onto the new beat', () => {
    const coarse = new FlameOutline(seed);
    const card = new FlameCardField(seed, sheetWood);
    coarse.step(2000, air, sheetWood, 0, () => {});
    card.step(coarse.field);
    const initial = card.phase.slice();
    const rows = card.rows.slice();
    card.advance(coarse.field.time + 16);
    expect(card.phase[0]).toBeLessThan(initial[0]!);
    expect(card.rows).toEqual(rows);
    expect(coarse.revision).toBe(1);
    card.advance(coarse.field.time);
    expect(card.phase).toEqual(initial);
    for (let time = 2016; time < 2500; time += 16) {
      if (coarse.step(time, air, sheetWood, 0, () => {})) break;
    }
    expect(coarse.revision).toBe(2);
    card.advance(coarse.field.time);
    const predicted = card.phase.slice();
    card.step(coarse.field);
    card.phase.forEach((phase, i) => expect(phase).toBeCloseTo(predicted[i]!, 5));
  });

  it('extends the fine field within one art pixel of the small picture', () => {
    const outline = new FlameOutline(seed);
    const card = new FlameCardField(seed, sheetWood);
    outline.draw(2000, air, sheetWood, 0);
    card.step(outline.field);
    const coarse = new Uint8ClampedArray(outline.bytes.length);
    const x = 56, y = 75;
    expect(sampleFlameCard(card, coarse, x, y)).toBe(0);
    coarse[((y + 1) * width + x + 1) * 4 + 3] = 255;
    expect(sampleFlameCard(card, coarse, x, y)).toBeGreaterThan(0);
    expect(sampleFlameCard(card, coarse, x - 1, y)).toBe(0);
  });

  it('keeps wood and glowing coals at the foot in the coarse picture’s colours', () => {
    const outline = new FlameOutline(seed);
    const card = new FlameCardField(seed, sheetWood);
    outline.draw(2000, { ...air, burnt: 0.71 }, sheetWood, 0);
    card.step(outline.field);
    let count = 0;
    for (let x = 0; x < width; x++) for (let y = card.crest[x]!; y < height; y++) {
      const i = (y * width + x) * 4;
      const [r, g, b, a] = outline.bytes.subarray(i, i + 4);
      if (!a) continue;
      const coarse = (r! | (g! << 8) | (b! << 16) | (a << 24)) >>> 0;
      expect(sampleFlameCard(card, outline.bytes, x, y)).toBe(coarse);
      count++;
    }
    expect(count).toBeGreaterThan(0);
  });
});
