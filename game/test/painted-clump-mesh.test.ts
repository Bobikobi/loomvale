import { describe, expect, test, vi } from 'vitest';

import { BushMesh, layoutMesh, meshGeometry, paintMesh, stripWidth, leanMesh, type MeshGeometry } from '../src/painted-clump-mesh.js';
import { CLUMP_BLEED, CLUMP_LEAN, CLUMP_RIPPLE, clumpMasks, cutClumps, rippleWeight, shiftWeight, type ClumpBush } from '../src/painted-clumps.js';
import { PaintedMount, type Lit } from '../src/painted';
import { leafShadeTint } from '../src/painted-table.js';

// painted.ts is driven below with plain objects in place of a scene: Phaser itself is not loaded
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

/** Issue #1310, the mesh: a bush drawn as clumps of rows is the drawn bush at rest, and what the sprite shows (tint, alpha, visibility, depth) the mesh shows too. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** a bush of two lobes joined by a neck, a different shade per pixel so a wrongly placed pixel shows; a few blended edge pixels (alpha 140) */
function bushOf(w: number, h: number, n: number, i = 9): ClumpBush {
  const rnd = lcg(7);
  const colour = new Uint8ClampedArray(w * h * 4);
  const normal = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const lobeA = ((x - w * 0.27) / (w * 0.25)) ** 2 + ((y - h / 2) / (h * 0.4)) ** 2 < 1;
      const lobeB = ((x - w * 0.7) / (w * 0.27)) ** 2 + ((y - h * 0.53) / (h * 0.4)) ** 2 < 1;
      const neck = x > w * 0.41 && x < w * 0.57 && y > h * 0.4 && y < h * 0.66;
      if (!(lobeA || lobeB || neck) || rnd() < 0.08) continue;
      const p = (y * w + x) * 4;
      colour.set([20 + ((x * 7 + y * 3) % 60), 120 + ((x * 5 + y * 11) % 90), 30 + ((x + y) % 40), rnd() < 0.03 ? 140 : 255], p);
      normal.set([100 + ((x * 3) % 50), 100 + ((y * 5) % 50), 255 - ((x + y) % 7), 255], p);
    }
  return { i, w, h, colour, normal, masks: clumpMasks(cutClumps(colour, w, h, n), w, h, CLUMP_BLEED) };
}

interface Sheet {
  wide: number;
  high: number;
  at: { x: number; y: number }[];
  c: Uint8ClampedArray;
  n: Uint8ClampedArray;
}
function sheetOf(bushes: ClumpBush[], wide = 512): Sheet {
  const { at, high } = layoutMesh(bushes, wide);
  const c = new Uint8ClampedArray(wide * high * 4);
  const n = new Uint8ClampedArray(wide * high * 4);
  bushes.forEach((b, k) => paintMesh(b, at[k]!, c, n, wide));
  return { wide, high, at, c, n };
}

/** room beside the bush for its widest lean, whole px */
const PAD = Math.ceil(CLUMP_LEAN + CLUMP_RIPPLE);

/** What the GPU draws for the mesh, by the texel under each pixel's middle, the clumps in order (a later one over an earlier). `round`: each row's shift rounded to a whole pixel, as the baked frames had it. */
function raster(g: MeshGeometry, sheet: Sheet, w: number, h: number, ks: readonly number[], round: boolean, qs?: readonly number[]): { c: Uint8ClampedArray; n: Uint8ClampedArray; outW: number } {
  const pad = PAD;
  const outW = w + 2 * pad;
  const oc = new Uint8ClampedArray(outW * h * 4);
  const on = new Uint8ClampedArray(outW * h * 4);
  leanMesh(g, w, h, ks, qs);
  for (let j = 0; j < ks.length; j++)
    for (let r = 0; r < h; r++) {
      const a = (j * (h + 1) + r) * 8;
      const b = a + 8;
      const x0 = g.vertices[a]!;
      const by = round ? Math.round(x0 + w / 2) : 0;
      const uL = g.vertices[a + 2]!;
      const uR = g.vertices[a + 6]!;
      const v = (g.vertices[a + 3]! + g.vertices[b + 3]!) / 2;
      const ty = Math.floor((1 - v) * sheet.high);
      for (let c = 0; c < w; c++) {
        const tx = Math.floor((uL + ((uR - uL) * (c + 0.5)) / w) * sheet.wide);
        const from = (ty * sheet.wide + tx) * 4;
        if (!sheet.c[from + 3]) continue;
        const to = (r * outW + pad + by + c) * 4;
        for (let k = 0; k < 4; k++) {
          oc[to + k] = sheet.c[from + k]!;
          on[to + k] = sheet.n[from + k]!;
        }
      }
    }
  return { c: oc, n: on, outW };
}

describe('the sheet', () => {
  const bushes = [bushOf(44, 30, 2, 1), bushOf(60, 34, 3, 2), bushOf(30, 20, 2, 3), bushOf(52, 40, 3, 4)];
  test('every strip lies inside the sheet and none touches another, a px of nothing between', () => {
    const { at, high } = layoutMesh(bushes, 200);
    const boxes = bushes.map((b, k) => ({ x: at[k]!.x, y: at[k]!.y, w: stripWidth(b) - 1, h: b.h }));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(200);
      expect(b.y + b.h).toBeLessThanOrEqual(high);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const p = boxes[i]!;
        const q = boxes[j]!;
        expect(p.x + p.w + 1 <= q.x || q.x + q.w + 1 <= p.x || p.y + p.h + 1 <= q.y || q.y + q.h + 1 <= p.y, `strips ${i} and ${j}`).toBe(true);
      }
  });
  test('one sheet holds a unit: the height of many bushes is the rows of their strips, not a sheet each', () => {
    const many = Array.from({ length: 24 }, (_, k) => bushOf(44, 30, 2, k));
    const { high } = layoutMesh(many, 2048);
    expect(high).toBeLessThan(200);
  });
});

describe('at rest the mesh is the drawn bush, pixel for pixel', () => {
  for (const [w, h, n] of [[44, 30, 2], [60, 34, 3], [27, 20, 2]] as const) {
    test(`${w} x ${h} px in ${n} clumps: colour and relief, blended edge pixels as they are`, () => {
      const b = bushOf(w, h, n);
      const other = bushOf(52, 40, 3, 4);
      // the bush is not the first in the sheet: its strip starts where the layout puts it
      const sheet = sheetOf([other, b]);
      const g = meshGeometry(b, sheet.at[1]!, sheet.wide, sheet.high);
      const out = raster(g, sheet, w, h, new Array<number>(n).fill(0), false);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
          expect(out.c[(y * out.outW + x + PAD) * 4 + k], `colour ${x},${y}`).toBe(b.colour[(y * w + x) * 4 + k]);
          expect(out.n[(y * out.outW + x + PAD) * 4 + k], `relief ${x},${y}`).toBe(b.normal[(y * w + x) * 4 + k]);
        }
    });
  }
});

describe('a lean', () => {
  const w = 44;
  const h = 30;
  const b = bushOf(w, h, 3);
  const sheet = sheetOf([b]);
  const g = meshGeometry(b, sheet.at[0]!, sheet.wide, sheet.high);
  test('equal leans are the drawn bush with each row moved by its own share, pixel for pixel', () => {
    for (const k of [-CLUMP_LEAN, CLUMP_LEAN]) {
      const out = raster(g, sheet, w, h, [k, k, k], true);
      for (let y = 0; y < h; y++) {
        const by = Math.round(k * shiftWeight(y, g.top, g.foot));
        for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
          expect(out.c[(y * out.outW + x + PAD + by) * 4 + c], `colour ${x},${y}`).toBe(b.colour[(y * w + x) * 4 + c]);
          expect(out.n[(y * out.outW + x + PAD + by) * 4 + c], `relief ${x},${y}`).toBe(b.normal[(y * w + x) * 4 + c]);
        }
      }
    }
  });
  test('the foot and the held rows do not move, the top moves by the whole lean, in between by the weight', () => {
    leanMesh(g, w, h, [1, -1, 0.5]);
    const x = (j: number, r: number): number => g.vertices[(j * (h + 1) + r) * 8]! + w / 2;
    expect(x(0, g.foot)).toBe(0);
    expect(x(0, g.top)).toBeCloseTo(1, 6);
    expect(x(1, g.top)).toBeCloseTo(-1, 6);
    expect(x(2, g.top)).toBeCloseTo(0.5, 6);
    for (let r = g.top; r <= g.foot; r++) expect(x(0, r)).toBeCloseTo(shiftWeight(r, g.top, g.foot), 6);
    leanMesh(g, w, h, [0, 0, 0], [1, 0, 0]);
    for (let r = g.top; r <= g.foot; r++) expect(x(0, r)).toBeCloseTo(rippleWeight(r, g.top, g.foot), 6);
    expect(x(1, g.top + 3)).toBe(0);
    leanMesh(g, w, h, [0, 0, 0]);
  });
  test('whatever the leans, no pixel between two clumps is left open', () => {
    let worst = 0;
    const cut = cutClumps(b.colour, w, h, 3);
    const by = (j: number, y: number, ks: readonly number[], qs: readonly number[]): number => Math.round(ks[j]! * shiftWeight(y, g.top, g.foot) + qs[j]! * rippleWeight(y, g.top, g.foot));
    for (const signs of [[1, -1, 1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, 0, -1], [0, 1, -1], [-1, 0, 1]]) for (const turn of [1, -1]) {
      const ks = signs.map((v) => v * CLUMP_LEAN);
      const qs = signs.map((v) => v * turn * CLUMP_RIPPLE);
      const out = raster(g, sheet, w, h, ks, true, qs);
      let open = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w - 1; x++) {
          const a = cut.own[y * w + x]!;
          const c = cut.own[y * w + x + 1]!;
          if (a < 0 || c < 0 || a === c) continue;
          const lo = x + by(a, y, ks, qs);
          const hi = x + 1 + by(c, y, ks, qs);
          for (let xx = lo + 1; xx < hi; xx++) if ((out.c[(y * out.outW + xx + PAD) * 4 + 3] ?? 0) < 128) open++;
        }
      worst = Math.max(worst, open);
    }
    expect(worst).toBe(0);
  });
});

/** A fake mesh and sprite: what the glue sets on them is what is read back. */
function fakes() {
  const mesh = { tint: 0xffffff, alpha: 1, depth: 0, visible: true, destroyed: false, setVisible: vi.fn((on: boolean) => (mesh.visible = on)), setAlpha: vi.fn((a: number) => (mesh.alpha = a)), setDepth: vi.fn((d: number) => (mesh.depth = d)), destroy: vi.fn(() => (mesh.destroyed = true)) };
  const spr = { cameraFilter: 0, visible: true, alpha: 1, depth: 5, tintTopLeft: 0xffffff, setTint: vi.fn((t: number) => (spr.tintTopLeft = t)), setAlpha: vi.fn((a: number) => (spr.alpha = a)), setDepth: vi.fn((d: number) => (spr.depth = d)), setVisible: vi.fn((v: boolean) => (spr.visible = v)) };
  const b = bushOf(44, 30, 2);
  const sheet = sheetOf([b]);
  const g = meshGeometry(b, sheet.at[0]!, sheet.wide, sheet.high);
  return { mesh, spr, g, make: (seeing = false) => new BushMesh(mesh, spr, 4, g, 44, 30, seeing) };
}

describe('the mesh follows the sprite', () => {
  test('the sprite stays visible (the shadow, the pool and the grass read it); the mesh shows near the view and the sprite is kept off camera 4 only then, so a bush out of reach is never blank', () => {
    const { mesh, spr, make } = fakes();
    const m = make();
    expect(spr.visible).toBe(true);
    expect(mesh.visible).toBe(false);
    expect(spr.cameraFilter & 4).toBe(0);
    m.setReach(true);
    expect(mesh.visible).toBe(true);
    expect(spr.cameraFilter & 4).toBe(4);
    m.setReach(false);
    expect(mesh.visible).toBe(false);
    expect(spr.cameraFilter & 4).toBe(0);
  });
  test('a hidden piece (the streaming, a rig) hides the mesh too, and showing it brings the mesh back', () => {
    const { mesh, make } = fakes();
    const m = make();
    m.setReach(true);
    m.setVisible(false);
    expect(mesh.visible).toBe(false);
    m.setVisible(true);
    expect(mesh.visible).toBe(true);
  });
  test('while the see-through mask is on the sprite the sprite is drawn and the mesh is not; after it, the other way round', () => {
    const { mesh, spr, make } = fakes();
    const m = make();
    m.setReach(true);
    m.setSee(true);
    expect(mesh.visible).toBe(false);
    expect(spr.cameraFilter & 4).toBe(0);
    expect(m.drawn).toBe(false);
    m.setSee(false);
    expect(mesh.visible).toBe(true);
    expect(spr.cameraFilter & 4).toBe(4);
    expect(m.drawn).toBe(true);
  });
  test('a mesh that comes in while the mask is already on the sprite stays hidden until the mask goes: she stood behind the bush before its wind came', () => {
    const { mesh, spr, make } = fakes();
    const m = make(true);
    m.setReach(true);
    expect(mesh.visible).toBe(false);
    expect(spr.cameraFilter & 4).toBe(0);
    m.setSee(false);
    expect(mesh.visible).toBe(true);
    expect(spr.cameraFilter & 4).toBe(4);
  });
  test("tint, alpha and depth are the sprite's", () => {
    const { mesh, make } = fakes();
    const m = make();
    m.setTint(0xe0d0c0);
    m.setAlpha(0.4);
    m.setDepth(12.5);
    expect([mesh.tint, mesh.alpha, mesh.depth]).toEqual([0xe0d0c0, 0.4, 12.5]);
  });
  test('destroying it gives the sprite back to the camera, and leaves a bit another part set', () => {
    const a = fakes();
    const m = a.make();
    m.destroy();
    expect(a.spr.cameraFilter).toBe(0);
    expect(a.mesh.destroyed).toBe(true);
    const b = fakes();
    b.spr.cameraFilter = 4 | 2;
    const n = b.make();
    n.destroy();
    expect(b.spr.cameraFilter).toBe(6);
  });
});

test('a bush joined to a fellable tree keeps the sprite that grows with the trunk', () => {
  const o = { i: 5, kind: 'bush', w: 120 };
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    world: { renderer: { gl: {} }, textures: { exists: () => true } },
    scene: { objects: [o] }, tiles: { pieces: [[0, 0, 0]] },
    treeByPiece: new Map([[o.i, { parts: [o] }]]), leaners: [{ o }],
  }) as { bakeUnitClumps(unit: { ux: number; uy: number }, i: number, colour: string, normal: string): Generator };
  expect(mount.bakeUnitClumps({ ux: 0, uy: 0 }, 0, 'colour', 'normal').next().done).toBe(true);
});

/** the glue in painted.ts, on a plain object in place of the scene */
describe('painted.ts hands the sprite\'s settings to the mesh', () => {
  const lit = (elev: number): Lit => ({ elev, amb: [0.3, 0.3, 0.35], sun: [1, 0.95, 0.8], warm: [1, 0.9, 0.8] }) as unknown as Lit;
  function mount() {
    const { mesh, spr, make } = fakes();
    const m = make();
    const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
      scene: { objects: [{ i: 0, kind: 'bush', w: 44, h: 60, fx: 10, fy: 10 }] },
      sprites: [spr],
      hold: new Set<string>(),
      sunWeather: 1,
      pieceAlpha: new Map([[0, new Uint8Array(1)]]),
      tiles: {},
      shadeShare: { set: () => undefined, shown: [1] },
      alteredTrees: new Map(),
      massOf: () => false,
      alphaAt: () => 255,
      meshes: new Map([[spr, m]]),
    });
    return { mesh, spr, m, self: self as unknown as { shadeObjects(l: Lit): void; setPieceDepth(s: unknown, d: number): void; hearthBuilt(b: boolean): void; meshes: Map<unknown, BushMesh> } };
  }
  test('a bush in another piece\'s shade: the mesh has the sprite\'s tint', () => {
    const { mesh, spr, self } = mount();
    const l = { ...lit(0.6), al: 0.8 } as unknown as Lit;
    self.shadeObjects(l);
    expect(spr.tintTopLeft).not.toBe(0xffffff);
    expect(mesh.tint).toBe(spr.tintTopLeft);
    // the sprite's own rule: one share of the shadow, times the sun's weight, times 0.85, as a packed colour
    const want = leafShadeTint(l, 1 - 0.8 * 0.85).map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255));
    expect(mesh.tint).toBe((want[0]! << 16) | (want[1]! << 8) | want[2]!);
  });
  test('the tint changes after the mesh is on (the hour moves): the mesh follows the sprite', () => {
    const { mesh, spr, self } = mount();
    self.shadeObjects({ ...lit(0.6), al: 0.8 } as unknown as Lit);
    const first = mesh.tint;
    self.shadeObjects({ ...lit(0.2), al: 0.5 } as unknown as Lit);
    expect(mesh.tint).not.toBe(first);
    expect(mesh.tint).toBe(spr.tintTopLeft);
  });
  test('depth: the bush sinks under her and comes back, the mesh with it', () => {
    const { mesh, spr, self } = mount();
    self.setPieceDepth(spr, 3.5);
    expect([spr.depth, mesh.depth]).toEqual([3.5, 3.5]);
  });
  test('the hearth\'s alpha reaches the mesh', () => {
    const { mesh, spr, self } = mount();
    Object.assign(self, { baseMode: true, cleared: new Set<string>(), felled: new Set<number>(), rests: { hearth: { pieces: ['fire'] } }, pictureIds: { pieces: { '0': 'fire' } }, spriteObj: [{ i: 0 }] });
    self.hearthBuilt(true);
    expect([spr.alpha, mesh.alpha]).toEqual([0, 0]);
    self.hearthBuilt(false);
    expect([spr.alpha, mesh.alpha]).toEqual([1, 1]);
  });
});

/** the counter gate and the pixel compare hold the wind: what they count is then a player's frame only if a bush out of view is not drawn */
describe('with the wind held a bush mesh is drawn only near the view, as in play', () => {
  function held() {
    const near = fakes();
    const far = fakes();
    const a = near.make();
    const b = far.make();
    const view = { x: 0, y: 0, right: 240, bottom: 135 };
    const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
      hold: new Set(['wind']),
      world: { cameras: { main: { worldView: view } } },
      leaners: [{ box: [100, 50, 110, 60], mesh: a }, { box: [600, 50, 610, 60], mesh: b }, { box: [100, 50, 110, 60] }],
    });
    return { near, far, view, self: self as unknown as { stepWind(time: number): void } };
  }
  test('the bush in view is its mesh, the one far off is not submitted and its sprite keeps the camera', () => {
    const { near, far, self } = held();
    self.stepWind(0);
    expect(near.mesh.visible).toBe(true);
    expect(far.mesh.visible).toBe(false);
    expect(far.spr.cameraFilter & 4).toBe(0);
  });
  test('the camera moves: the two change places', () => {
    const { near, far, view, self } = held();
    self.stepWind(0);
    Object.assign(view, { x: 500, right: 740 });
    self.stepWind(16);
    expect(near.mesh.visible).toBe(false);
    expect(far.mesh.visible).toBe(true);
  });
});
