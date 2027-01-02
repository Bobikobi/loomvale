import { describe, expect, test, vi } from 'vitest';

import { BANDS, BushMesh, layoutMesh, meshGeometry, paintMesh, stripWidth, leanMesh, type MeshGeometry } from '../src/painted-clump-mesh.js';
import { CLUMP_BLEED, CLUMP_LEAN, CLUMP_RIPPLE, clumpCells, clumpMasks, cutClumps, shiftWeight, type ClumpBush } from '../src/painted-clumps.js';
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
  const masks = clumpMasks(cutClumps(colour, w, h, n), w, h, CLUMP_BLEED);
  return { i, w, h, colour, normal, masks, cells: clumpCells(masks, w, h) };
}

interface Sheet {
  wide: number;
  high: number;
  at: { x: number; y: number }[];
  c: Uint8ClampedArray;
  n: Uint8ClampedArray;
}
function sheetOf(bushes: ClumpBush[]): Sheet {
  const { at, wide, high } = layoutMesh(bushes);
  const c = new Uint8ClampedArray(wide * high * 4);
  const n = new Uint8ClampedArray(wide * high * 4);
  bushes.forEach((b, k) => paintMesh(b, at[k]!, c, n, wide));
  return { wide, high, at, c, n };
}

/** room beside the bush for its widest lean, whole px */
const PAD = Math.ceil(CLUMP_LEAN + CLUMP_RIPPLE);

/** how far row r of a clump stands from its rest: what lies between the edges of its band, at the row's middle */
function rowBy(g: MeshGeometry, j: number, r: number, ks: readonly number[], qs: readonly number[] = ks.map(() => 0)): number {
  const e = Math.max(0, g.edges.findIndex((row, i) => r >= row && r < g.edges[i + 1]!));
  const t = (r + 0.5 - g.edges[e]!) / (g.edges[e + 1]! - g.edges[e]!);
  const at = (i: number): number => ks[j]! * g.lean[i]! + qs[j]! * g.ripple[i]!;
  return at(e) + (at(e + 1) - at(e)) * t;
}

/** What the GPU draws for the mesh, by the texel under each pixel's middle, the clumps in order (a later one over an earlier); each row's shift rounded to a whole pixel. */
function raster(g: MeshGeometry, sheet: Sheet, w: number, h: number, ks: readonly number[], qs?: readonly number[]): { c: Uint8ClampedArray; n: Uint8ClampedArray; outW: number } {
  const outW = w + 2 * PAD;
  const oc = new Uint8ClampedArray(outW * h * 4);
  const on = new Uint8ClampedArray(outW * h * 4);
  leanMesh(g, ks, qs);
  for (let i = 0; i < g.quads.length; i++) {
    const v = (corner: number, k: number): number => g.vertices[i * 16 + corner * 4 + k]!;
    const y0 = v(0, 1) + h;
    const y1 = v(2, 1) + h;
    const wide = v(1, 0) - v(0, 0);
    for (let r = y0; r < y1; r++) {
      const t = (r + 0.5 - y0) / (y1 - y0);
      // counted from the quad's own rest, as rowBy is, so a half px rounds the same way
      const rest = g.quads[i]!.left;
      const left = rest + w / 2 + Math.round(v(0, 0) - rest + (v(2, 0) - v(0, 0)) * t);
      const ty = Math.floor((1 - (v(0, 3) + (v(2, 3) - v(0, 3)) * t)) * sheet.high);
      for (let c = 0; c + 0.5 < wide; c++) {
        const tx = Math.floor((v(0, 2) + ((v(1, 2) - v(0, 2)) * (c + 0.5)) / wide) * sheet.wide);
        const from = (ty * sheet.wide + tx) * 4;
        if (!sheet.c[from + 3]) continue;
        const to = (r * outW + PAD + left + c) * 4;
        for (let k = 0; k < 4; k++) {
          oc[to + k] = sheet.c[from + k]!;
          on[to + k] = sheet.n[from + k]!;
        }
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
  test('a cell is as wide as its clump, bleed included, and the sheet as wide as its longest row', () => {
    for (const b of bushes) for (const [j, m] of b.masks.entries()) {
      const cols = [...m.keys()].filter((p) => m[p]).map((p) => p % b.w);
      expect([b.cells[j]!.from, b.cells[j]!.w]).toEqual([Math.min(...cols), Math.max(...cols) - Math.min(...cols) + 1]);
    }
    // before: every clump had the whole bush's width
    for (const b of bushes) expect(stripWidth(b)).toBeLessThan(0.8 * b.masks.length * (b.w + 1));
    const one = layoutMesh(bushes);
    expect([one.wide, one.high]).toEqual([bushes.reduce((a, b) => a + stripWidth(b), 0), 41]);
    const rows = layoutMesh(bushes, 200);
    expect(rows.wide).toBeLessThanOrEqual(200);
    expect(rows.wide).toBe(Math.max(...bushes.map((b, k) => rows.at[k]!.x + stripWidth(b))));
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
      const out = raster(g, sheet, w, h, new Array<number>(n).fill(0));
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
      const ks = [k, k, k];
      const out = raster(g, sheet, w, h, ks);
      for (let y = g.top; y <= g.foot; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
        const to = (y * out.outW + x + PAD + Math.round(rowBy(g, 0, y, ks))) * 4 + c;
        expect(out.c[to], `colour ${x},${y}`).toBe(b.colour[(y * w + x) * 4 + c]);
        expect(out.n[to], `relief ${x},${y}`).toBe(b.normal[(y * w + x) * 4 + c]);
      }
    }
  });
  test('the foot does not move, the top moves by the whole lean, and a row between two edges stands where its own share would put it', () => {
    leanMesh(g, [1, -1, 0.5], [0, 0, 0]);
    for (const [j, k] of [[0, 1], [1, -1], [2, 0.5]] as const) {
      const i = g.quads.findIndex((q) => q.clump === j);
      const q = g.quads[i]!;
      expect(g.vertices[i * 16]! - q.left).toBeCloseTo(k * g.lean[q.edge]!, 6);
      expect(g.vertices[i * 16 + 4]! - q.right).toBeCloseTo(k * g.lean[q.edge]!, 6);
    }
    expect([g.lean[0], g.lean.at(-1)]).toEqual([1, 0]);
    // off the curve by less than a tenth of a screen px (3 to an art px), at the widest lean
    for (let r = g.top; r <= g.foot; r++) expect(Math.abs(rowBy(g, 0, r, [CLUMP_LEAN]) - CLUMP_LEAN * shiftWeight(r + 0.5, g.top, g.foot)) * 3).toBeLessThan(0.1);
  });
  test('a clump is at most a held foot and its bands, and no quad is wider than its clump is there', () => {
    expect(g.quads.length).toBeLessThanOrEqual(3 * (BANDS + 1));
    const area = g.quads.reduce((a, q) => a + (q.right - q.left) * (g.edges[q.edge + 1]! - g.edges[q.edge]!), 0);
    expect(area).toBeLessThan(1.3 * w * h);
  });
  test('a push uses the develop share at 40% and is zero at edges below 32%', () => {
    const colour = new Uint8ClampedArray(26 * 26 * 4).fill(255);
    const masks = [new Uint8Array(26 * 26).fill(1)];
    const piece = { w: 26, h: 26, colour, masks, cells: clumpCells(masks, 26, 26) };
    const g = meshGeometry(piece, { x: 0, y: 0 }, 27, 27);
    leanMesh(g, [0], [0], [2]);
    const edge = g.edges.indexOf(15);
    const quad = g.quads.findIndex((q) => q.edge === edge);
    expect(g.vertices[quad * 16]! - g.quads[quad]!.left).toBeCloseTo(2 * ((0.4 - 0.32) / (1 - 0.32)) ** 1.3, 10);
    for (const [i, q] of g.quads.entries()) {
      if (g.edges[q.edge]! >= 17) expect(g.vertices[i * 16]).toBe(q.left);
    }
  });
  test('whatever the leans, no pixel between two clumps is left open', () => {
    let worst = 0;
    const cut = cutClumps(b.colour, w, h, 3);
    for (const signs of [[1, -1, 1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, 0, -1], [0, 1, -1], [-1, 0, 1]]) for (const turn of [1, -1]) {
      const ks = signs.map((v) => v * CLUMP_LEAN);
      const qs = signs.map((v) => v * turn * CLUMP_RIPPLE);
      const out = raster(g, sheet, w, h, ks, qs);
      let open = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w - 1; x++) {
          const a = cut.own[y * w + x]!;
          const c = cut.own[y * w + x + 1]!;
          if (a < 0 || c < 0 || a === c) continue;
          const lo = x + Math.round(rowBy(g, a, y, ks, qs));
          const hi = x + 1 + Math.round(rowBy(g, c, y, ks, qs));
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
  return { mesh, spr, g, make: (seeing = false) => new BushMesh(mesh, spr, 4, g, seeing) };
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

test('an oak too large for a crown is turned away before its pixels are read', () => {
  const o = { i: 6, kind: 'oak', w: 130, h: 140 };
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    world: { renderer: { gl: {} }, textures: { exists: () => true } },
    scene: { objects: [o] }, tiles: { pieces: [[0, 0, 0]] }, treeByPiece: new Map(), leaners: [{ o }],
  }) as { bakeUnitClumps(unit: { ux: number; uy: number }, i: number, colour: string, normal: string): Generator };
  expect(mount.bakeUnitClumps({ ux: 0, uy: 0 }, 0, 'colour', 'normal').next().done).toBe(true);
  Object.assign(o, { w: 80, h: 96 });
  expect(mount.bakeUnitClumps({ ux: 0, uy: 0 }, 0, 'colour', 'normal').next().done).toBe(false);
});

test('a resting bush hands the mesh only wind, and a walking push is passed separately', () => {
  const { make, g } = fakes();
  const mesh = make();
  const lean = vi.spyOn(mesh, 'lean');
  const player = { x: 18, y: 30, visible: true };
  const part = { clumps: [{ cx: 20, half: 3 }, { cx: 22, half: 3 }], push: [0, 0] };
  const l = { o: { i: 9, fx: 0, fy: 0 }, spr: { y: 20 }, clump: { n: 2, lean: CLUMP_LEAN }, part, mesh };
  const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world: { player }, clumpLeans: [], clumpRipples: [], windTime: 0,
    wind: { at: (_x: number, _y: number, out: object) => Object.assign(out, { x: 0, y: 0, strength: 0 }) },
  }) as unknown as { stepClumps(l: unknown, t: number, dt: number): void };
  const rest = g.vertices.slice();
  self.stepClumps(l, 0, 16);
  expect(part.push).toEqual([0, 0]);
  expect(lean.mock.calls[0]?.[2]).toBeUndefined();
  expect(g.vertices).toEqual(rest);

  player.y = l.spr.y;
  self.stepClumps(l, 0, 16);
  expect(lean.mock.calls[1]?.[0].every((k) => k === 0)).toBe(true);
  expect(lean.mock.calls[1]?.[2]?.[0]).toBeGreaterThan(0);
  expect(g.vertices).not.toEqual(rest);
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
      seatsOfPiece: new Map(),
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
