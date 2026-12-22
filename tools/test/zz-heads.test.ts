/** scratch measurement: nearest head of the race's other sheets, by view */
import { join } from 'node:path';
import { test } from 'vitest';
import { assemble } from '../src/assemble';
import { loadAll } from '../src/load';
import { readPng } from '../src/pngcache';
const N = 24, EMPTY = -2;
type H = { v: Float64Array };
function head(png: any, w: number, h: number, f: number, rowsOf: (bh: number) => number, crown: number): H | undefined {
  const cols0 = Math.floor(png.width / w), ox = (f % cols0) * w, oy = Math.floor(f / cols0) * h;
  const solid = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && png.data[((oy + y) * png.width + ox + x) * 4 + 3] > 127;
  let top = h, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { if (y < top) top = y; bottom = y; }
  if (bottom < 0) return undefined;
  const rows = Math.max(4, rowsOf(bottom - top + 1));
  let left = w, right = -1;
  const wide = crown ? Math.round(rows * 0.5) : rows;
  for (let y = top; y < top + wide; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
  if (crown) { const c = (left + right) / 2, half = rows * crown; left = Math.round(c - half); right = Math.round(c + half); }
  const cols = right - left + 1, out = new Float64Array(N * N).fill(EMPTY), light = new Float64Array(N * N).fill(NaN), seen: number[] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = left + Math.floor(((i + 0.5) * cols) / N), y = top + Math.floor(((j + 0.5) * rows) / N);
    if (!solid(x, y)) continue;
    const at = ((oy + y) * png.width + ox + x) * 4, v = 0.3 * png.data[at] + 0.59 * png.data[at + 1] + 0.11 * png.data[at + 2];
    light[j * N + i] = v; seen.push(v);
  }
  const mean = seen.reduce((a, b) => a + b, 0) / seen.length, sd = Math.sqrt(seen.reduce((a, b) => a + (b - mean) ** 2, 0) / seen.length) || 1;
  for (let k = 0; k < N * N; k++) if (!Number.isNaN(light[k]!)) out[k] = (light[k]! - mean) / sd;
  return { v: out };
}
function dist(a: Float64Array, b: Float64Array): number {
  let best = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
    let s = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x + dx, v = y + dy; s += Math.abs((u < 0 || v < 0 || u >= N || v >= N ? EMPTY : a[v * N + u]!) - b[y * N + x]!); }
    best = Math.min(best, s / (N * N));
  }
  return best;
}
test('heads', () => {
  const a = assemble(loadAll().files);
  const all = Object.entries(a.kits).flatMap(([k, kit]) => Object.entries(kit.sprites).filter(([, s]) => s.clip && s.clip.view !== 'left' && s.clip.verb !== 'carry').map(([n, s]) => ({ k, n, s, png: readPng(join(kit.dir, s.file)) })));
  for (const share of [0.22, 0.24, 0.26, 0.28]) for (const fixed of [false, true]) for (const crown of [0.5, 0.55, 0.65]) {
    const tall = new Map<string, number>();
    for (const race of new Set(all.map((q) => q.s.clip!.race))) { const r = all.find((q) => q.s.clip!.race === race && q.s.clip!.verb === 'hit' && q.k.startsWith('core/')); if (!r) continue; let t = 999, b = 0; for (let y = 0; y < r.s.h; y++) for (let x = 0; x < r.s.w; x++) if (r.png.data[(y * r.png.width + x) * 4 + 3]! > 127) { t = Math.min(t, y); b = y; } tall.set(race, b - t + 1); }
    const hs = all.map((q) => ({ n: q.n.replace('chars/', ''), race: q.s.clip!.race, view: q.s.clip!.view, verb: q.s.clip!.verb, h: head(q.png, q.s.w, q.s.h, 0, (bh) => Math.round((fixed ? tall.get(q.s.clip!.race) ?? bh : bh) * share), crown)?.v })).filter((q) => q.h);
    const stand: [number, string][] = [], near: [number, string][] = [], k3: [number, string][] = [], k5: [number, string][] = [], three: [number, string][] = [];
    for (const q of hs) {
      const d = hs.filter((o) => o !== q && o.race === q.race).map((o) => ({ o, d: dist(q.h!, o.h!) })).sort((x, y) => x.d - y.d);
      // @ts-ignore
      const _of = (same: boolean) => d.filter((x) => (x.o.view === q.view) === same);
      const s = d.filter((x) => x.o.verb === 'hit' || x.o.verb === 'jog' || x.o.verb === 'idle'), sOwn = s.find((x) => x.o.view === q.view)?.d ?? 9, sOth = s.find((x) => x.o.view !== q.view)?.d ?? 9;
      const h = d.filter((x) => x.o.verb === 'hit'), hOwn = q.verb === 'hit' ? 0 : h.find((x) => x.o.view === q.view)?.d ?? 9; stand.push([hOwn / (h.find((x) => x.o.view !== q.view)?.d ?? 9), q.n]);
      const j = d.filter((x) => x.o.verb === 'hit' || x.o.verb === 'jog'); three.push([q.verb === 'hit' ? 0 : q.verb === 'jog' ? hOwn / (h.find((x) => x.o.view !== q.view)?.d ?? 9) : j.find((x) => x.o.view === q.view)!.d / j.find((x) => x.o.view !== q.view)!.d, q.n]);
      near.push([sOwn / sOth, q.n]);
      const mk = (k: number, same: boolean) => _of(same).slice(0, k).reduce((u, x) => u + x.d, 0) / k;
      k3.push([mk(3, true) / mk(3, false), q.n]); k5.push([mk(5, true) / mk(5, false), q.n]);
    }
    const top = (l: [number, string][]) => l.sort((x, y) => y[0] - x[0]).slice(0, 8).map(([r, n]) => `${n} ${r.toFixed(2)}`).join(' | ');
    console.log(`HEADS share ${share} fixed ${fixed} crown ${crown}\nHEADS   hit ${top(stand)}\nHEADS   hit+jog+idle ${top(near)}\nHEADS   hit+jog ${top(three)}\nHEADS   k3 ${top(k3)}\nHEADS   k5 ${top(k5)}\nHEADS   k3 swapped caught over 1.0/1.1/1.2: ${[1, 1.1, 1.2].map((b) => k3.filter(([r]) => 1 / Math.max(1e-6, r) >= b).length).join('/')} of ${k3.length}`);
  }
}, 600_000);
