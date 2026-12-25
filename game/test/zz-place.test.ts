import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';
import { heldLight } from '../src/light';
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
const G = JSON.parse(readFileSync(new URL('./grove-s.json', import.meta.url), 'utf8')) as any[];
const P = G.map((o) => ({ ...o, rgba: Buffer.from(o.rgba, 'base64'), n: new Uint8ClampedArray(Buffer.from(o.n, 'base64')) }));
const BASE = [0.172, 0.195, 0.396], NOON = [1, 1, 1];
function mk() {
  const map: any = new Proxy({}, { get: () => () => map });
  const textures = { exists: () => false, remove: () => undefined, createCanvas: () => ({ setFilter: () => undefined, refresh: () => undefined, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }) }) };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1) as any;
  pool.map = map; pool.images = [map]; pool.blends = { gain: 1, max: 2 };
  return pool;
}
const casters = P.filter((o) => o.kind === 'oak' || o.kind === 'rock' || o.kind === 'ruin' || (process.env.BUSH && o.kind === 'bush')).map((o) => ({
  id: o.i, o, key: `painted#${o.i}`,
  maps: { aw: o.w, ah: o.h, nw: o.w, nh: o.h, full: true, alpha: Uint8Array.from({ length: o.w * o.h }, (_, i) => o.rgba[i * 4 + 3]), normal: o.n },
  view: { bx: o.x / 4, by: o.y / 4, bw: o.w / 4, bh: o.h / 4, cutX: 0, cutY: 0, cutW: o.w, cutH: o.h, flipX: false, footY: (o.fy + 1) / 4 },
  steady: true, rest: 'standing', ...(o.kind === 'oak' ? { roots: true } : o.kind === 'bush' ? {} : { built: true }),
}));

const at = (pool: any, c: any): any => pool.casterTex.find((q: any) => q?.raster && [',', '@', ';'].some((s) => String(q.place).startsWith(c.key + s)));
const oaks = casters.filter((c) => c.o.kind === 'oak');
const solid = (o: any, x: number, y: number): boolean => x >= o.x && y >= o.y && x < o.x + o.w && y < o.y + o.h && o.rgba[((y - o.y) * o.w + x - o.x) * 4 + 3] >= 128;
/** a tree's texel at the land's (x, y): undefined off its mask or with no light texture; 0 = the ground's light shows */
const texel = (ct: any, x: number, y: number): number | undefined => { const r = ct?.raster; if (!r) return undefined; const i = x - r.x, j = y - r.y; return i < 0 || j < 0 || i >= r.w || j >= r.h || !r.mask[j * r.w + i] ? undefined : ct.u32[j * ct.w + i]; };
const lum = (v: number | undefined): number => v === undefined ? -1 : ((v & 255) + ((v >> 8) & 255) + ((v >> 16) & 255)) / 3;

it('the torch place', () => {
  const out: string[] = [];
  for (const Y of [928, 944, 960, 976]) for (const X of [1590, 1557, 1541, 1523, 1470]) {
    const pool = mk();
    const l = { kind: 'torch', ...heldLight(true, 'left' as any, X / 4, Y / 4, 4, 'elf') } as any;
    const world = { base: BASE, noon: NOON, night: 1, clock: 0, shadowBlur: 1.8, casters };
    const view = { x: X / 4 - 80, y: 187, width: 160, height: 90 };
    for (let k = 0; k < 60; k++) pool.update(view, [l], world);
    const m = (id: number, x0: number, x1: number, y0: number, y1: number): string => { const c = oaks.find((q) => q.id === id)!; const ct = at(pool, c); let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (!solid(c.o, x, y)) continue; const v = texel(ct, x, y); if (!v) continue; s += lum(v); n++; } return n ? (s / n).toFixed(0) : '-'; };
    out.push(`X${X} Y${Y} light ${JSON.stringify({ x: l.x, y: l.y, hand: l.hand })} 340 ${m(340, 1559, 1569, 908, 945)} 385 cut ${m(385, 1543, 1553, 908, 945)} mid ${m(385, 1440, 1540, 940, 1000)} low ${m(385, 1440, 1540, 1000, 1060)} 372 ${m(372, 1300, 1420, 900, 1010)} 366 ${m(366, 1630, 1760, 910, 1000)} 380 ${m(380, 1590, 1690, 945, 1040)} 409 ${m(409, 1500, 1600, 960, 1060)}`);
  }
  console.log('PLACE\n' + out.join('\nPLACE '));
  expect(oaks.length).toBeGreaterThan(5);
}, 1e6);
