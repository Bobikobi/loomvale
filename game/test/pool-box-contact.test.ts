/**
 * The night's rest, part one (track #1204): a light's box filled by copying its open-ground texels (pool-box.ts fillBoxQuick) and a contact shade that asks only the feet within its
 * reach (pool-casters.ts contactGrid) give the very bytes of the ways before (fillBoxAll, contactGridAll), on random scenes: the box's texels and its `clean` texels, the contact's grid.
 */
import { describe, expect, it } from 'vitest';
import { type BoxInputs, type BoxTexels, fillBoxAll, fillBoxQuick, layShare } from '../src/pool-box';
import { type CasterRaster, type ContactFeet, contactGrid, contactGridAll, shadeLut } from '../src/pool-casters';
import { FACE_SHARE, type Standing } from '../src/standing';

/** a small seeded generator (mulberry32), so a failure can be run again */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHADE = shadeLut(2);
const STEPS = SHADE.length / 256 - 1;
const LUT_N = Math.ceil(255 * FACE_SHARE[2]) + 2;

function stampOf(size: number, R: number): Uint8Array {
  const s = new Uint8Array(size * size);
  const c = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x + 0.5 - c, (y + 0.5 - c) * 1.6);
    s[y * size + x] = d >= R ? 0 : Math.max(1, Math.round(255 * (1 - d / R) ** 1.5));
  }
  return s;
}

function towardOf(size: number): [Int8Array, Int8Array] {
  const ux = new Int8Array(size * size);
  const uy = new Int8Array(size * size);
  const c = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = c - (x + 0.5);
    const dy = c - (y + 0.5);
    const d = Math.hypot(dx, dy) || 1;
    ux[y * size + x] = Math.round((dx / d) * 127);
    uy[y * size + x] = Math.round((dy / d) * 127);
  }
  return [ux, uy];
}

function landOf(r: () => number, w: number, h: number): Standing {
  const mask = new Uint8Array(w * h);
  const nx = new Int8Array(w * h);
  const ny = new Int8Array(w * h);
  // a few standing pieces as rectangles, one of them glass
  for (let k = 0; k < 12; k++) {
    const x0 = Math.floor(r() * w);
    const y0 = Math.floor(r() * h);
    const pw = 1 + Math.floor(r() * 20);
    const ph = 1 + Math.floor(r() * 30);
    const v = r() < 0.15 ? 2 : 1;
    for (let y = y0; y < Math.min(h, y0 + ph); y++) for (let x = x0; x < Math.min(w, x0 + pw); x++) {
      mask[y * w + x] = v;
      nx[y * w + x] = Math.round(r() * 254 - 127);
      ny[y * w + x] = Math.round(r() * 254 - 127);
    }
  }
  return { w, h, mask, nx, ny };
}

function lutOf(r: () => number): Uint8Array {
  const lut = new Uint8Array(LUT_N * 3);
  for (let i = 0; i < lut.length; i++) lut[i] = Math.floor(r() * 256);
  return lut;
}

describe('pool-box: the quick fill is the whole loop', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`gives the same texels and clean texels over refills of one box (seed ${seed})`, () => {
      const r = rng(seed);
      const size = 2 * (8 + Math.floor(r() * 30));
      const [ux, uy] = towardOf(size);
      const st = landOf(r, 40 + Math.floor(r() * 60), 40 + Math.floor(r() * 60));
      const stamps = [stampOf(size, size / 2 - 1), stampOf(size, size / 2 - 5)];
      const luts = [lutOf(r), lutOf(r)];
      const quick: BoxTexels = { u32: new Uint32Array(size * size) };
      const all: BoxTexels = { u32: new Uint32Array(size * size) };
      for (let round = 0; round < 25; round++) {
        // the light moves (also off the land's edge), its radius or gain steps, a shadow comes, moves or goes
        const p: BoxInputs = {
          size,
          stamp: stamps[Math.floor(r() * 2)]!,
          off: r() < 0.5 ? 0 : Math.floor(r() * 17) - 8,
          lut: luts[Math.floor(r() * 2)]!,
          ux,
          uy,
          st: r() < 0.9 ? st : undefined,
          x0: Math.floor(r() * (st.w + size)) - size,
          y0: Math.floor(r() * (st.h + size)) - size,
          shade: SHADE,
        };
        const what = r();
        if (what < 0.5) {
          const share = new Uint8Array(size * size);
          const sb = { x0: Math.floor(r() * size), y0: Math.floor(r() * size), x1: 0, y1: 0 };
          sb.x1 = Math.min(size, sb.x0 + 1 + Math.floor(r() * size));
          sb.y1 = Math.min(size, sb.y0 + 1 + Math.floor(r() * size));
          for (let y = sb.y0; y < sb.y1; y++) for (let x = sb.x0; x < sb.x1; x++) if (r() < 0.6) share[y * size + x] = Math.floor(r() * (STEPS + 1));
          quick.share = share;
          all.share = share;
          quick.shareBox = r() < 0.8 ? sb : undefined;
          // `clean` is made with the first share and only written in places after: both start from the same leftovers
          if (!quick.clean) {
            quick.clean = new Uint32Array(size * size).map(() => Math.floor(r() * 4294967296));
            all.clean = quick.clean.slice();
          }
        } else if (what < 0.75) {
          quick.share = undefined;
          all.share = undefined;
          quick.shareBox = undefined;
        }
        fillBoxQuick(quick, p);
        fillBoxAll(all, p);
        expect(quick.u32).toEqual(all.u32);
        expect(quick.clean).toEqual(all.clean);
      }
    });
  }
});

describe('layShare: the bounds hold every texel laid', () => {
  it('on random shadows, some off the box', () => {
    const r = rng(9);
    for (let n = 0; n < 200; n++) {
      const size = 2 * (8 + Math.floor(r() * 40));
      const bx0 = Math.floor(r() * 200) - 100;
      const by0 = Math.floor(r() * 200) - 100;
      const own = Array.from({ length: 1 + Math.floor(r() * 4) }, () => {
        const w = 1 + Math.floor(r() * size);
        const h = 1 + Math.floor(r() * size);
        return { x: bx0 + Math.floor(r() * size * 1.6) - Math.floor(size / 3), y: by0 + Math.floor(r() * size * 1.6) - Math.floor(size / 3), w, h, s: Uint8Array.from({ length: w * h }, () => (r() < 0.5 ? 0 : 1 + Math.floor(r() * STEPS))) };
      });
      const sh = new Uint8Array(size * size).fill(7);
      const sb = layShare(sh, size, bx0, by0, own);
      for (let i = 0; i < sh.length; i++) {
        if (!sh[i]) continue;
        const x = i % size;
        const y = (i - x) / size;
        expect(x >= sb.x0 && x < sb.x1 && y >= sb.y0 && y < sb.y1).toBe(true);
      }
    }
  });
});

describe('contactGrid: the feet within reach give the grid of every foot', () => {
  it('on random bodies, leans and feet', () => {
    const r = rng(7);
    for (let n = 0; n < 400; n++) {
      const w = 1 + Math.floor(r() * 70);
      const h = 5 + Math.floor(r() * 80);
      const foot = new Int16Array(w);
      let low = -1;
      for (let i = 0; i < w; i++) {
        foot[i] = r() < 0.2 ? -1 : Math.floor(h - 1 - r() * (r() < 0.5 ? 4 : h));
        low = Math.max(low, foot[i]!);
      }
      const ras = { x: Math.floor(r() * 200) - 100, y: Math.floor(r() * 200) - 100, w, h } as CasterRaster;
      const f: ContactFeet = { foot, low, turn: Math.floor(r() * 9) - 1 };
      const a = contactGrid(ras, f);
      const b = contactGridAll(ras, f);
      expect([a.x, a.y, a.w, a.h, a.turn]).toEqual([b.x, b.y, b.w, b.h, b.turn]);
      expect(a.keep).toEqual(b.keep);
    }
  });
});
