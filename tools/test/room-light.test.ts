import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { type RoomSheet } from '../../game/src/house-room';
import { HOUSES } from '../../game/src/room-house';
import { Field, cutsOf, flameNames, floorTopOf, laid, place } from '../src/room-light/bake';
import { type Flame, facing, shapes, standing } from '../src/room-light/form';
import { sheetMark } from '../src/room-light/pack';
import { tileAt } from '../src/room-light/tile';
import { AIR_TILE } from '../../game/src/room-lit-shaders';

const root = join(__dirname, '..', '..');
const lit = Object.values(HOUSES).filter((h) => h.lit).map((h) => h.sheet);
const sheet = (id: string): RoomSheet => JSON.parse(readFileSync(join(root, 'game/painted/rooms', `${id}.json`), 'utf8')) as RoomSheet;

describe.each(lit)('the light of %s', (id) => {
  const d = sheet(id);
  const masks = PNG.sync.read(readFileSync(join(root, 'docs/art/reuse/rooms', `${id}.masks.png`)));
  const cuts = cutsOf(d.objects, (x, y) => masks.data[(y * masks.width + x) * 4]! > 128);

  test('was worked out from the sheet as it is now: pnpm exec tsx tools/src/room-light/cli.ts <sheet>', () => {
    expect(d.light?.of).toBe(sheetMark(d as unknown as Record<string, unknown>));
  });

  test('has a glow for every flame, a shade for every one that throws it, and each picture lies in the file', () => {
    const file = PNG.sync.read(readFileSync(join(root, 'game/painted/rooms', `${id}.light.png`)));
    const names = Object.keys(d.light!.frames);
    for (const f of flameNames(d)) expect(names).toContain(`glow:${f}`);
    for (const want of ['dark', 'back', 'noise', 'speck', 'shade:touch', 'shade:fire:left', 'shade:fire:right', 'shade:fire:low', ...d.candles.map((_, i) => `shade:candle${i}`)]) expect(names).toContain(want);
    for (const [x, y, w, h] of Object.values(d.light!.frames)) expect(x > 0 && y > 0 && x + w < file.width && y + h < file.height).toBe(true);
  });

  test('what hangs over an open fire is laid before its flame to the pixel, and nothing else is', () => {
    const open = d.fire.open;
    if (!open) return;
    const file = PNG.sync.read(readFileSync(join(root, 'game/painted/rooms', `${id}.light.png`)));
    const [x, y, w, h, atX, atY] = d.light!.frames.before!;
    expect([atX, atY, w, h]).toEqual(open.box);
    const over = place(cuts, floorTopOf(d)).filter((p) => p.host?.o.id === d.fire.on);
    expect(over.map((p) => p.o.id)).toContain(d.pot!.on === d.fire.on ? 'hearth_pot' : d.pot!.on);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const [ax, ay] = [atX + u, atY + v];
      const held = over.some((p) => { const [i, j] = [ax - p.o.at[0], ay - p.o.at[1]]; return i >= 0 && j >= 0 && i < p.w && j < p.h && p.mask[j * p.w + i]! > 0; });
      expect(file.data[((y + v) * file.width + x + u) * 4 + 3]! > 191, `${ax}, ${ay}`).toBe(held);
    }
  });

  test('the sheet it is drawn from is the painted one, its rings alone let go, with its things by their form under it', () => {
    const painted = readFileSync(join(root, 'game/painted/rooms', `${id}.png`));
    expect(d.formed?.of).toBe(sheetMark(d as unknown as Record<string, unknown>, painted));
    const was = PNG.sync.read(painted);
    const now = PNG.sync.read(readFileSync(join(root, 'game/painted/rooms', `${id}.formed.png`)));
    expect(now.width).toBe(was.width);
    for (const [x, y, w, h] of Object.values(d.formed!.frames)) expect(x >= 0 && y >= was.height && x + w <= now.width && y + h <= now.height).toBe(true);
    let changed = 0;
    for (let i = 0; i < was.width * was.height; i++) {
      if (was.data[i * 4 + 3] !== now.data[i * 4 + 3]) throw new Error(`the shape of the sheet changed at ${i}`);
      if (was.data[i * 4 + 3] && [0, 1, 2].some((c) => was.data[i * 4 + c] !== now.data[i * 4 + c])) changed++;
    }
    if (d.outline === 'soft') { expect(changed).toBeGreaterThan(0); expect(changed / (d.size[0] * d.size[1])).toBeLessThan(0.08); } else expect(changed).toBe(0);
  });

  test('a thing keeps its own colour where the flames find it by its form', () => {
    const now = PNG.sync.read(readFileSync(join(root, 'game/painted/rooms', `${id}.formed.png`)));
    const at = (x: number, y: number): number[] => [...now.data.subarray((y * now.width + x) * 4, (y * now.width + x) * 4 + 4)];
    for (const [name, [x, y, w, h, atX, atY]] of Object.entries(d.formed!.frames)) {
      if (name.includes('@')) continue;
      const sums = [0, 0, 0, 0, 0, 0];
      for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
        const lit = at(x + u, y + v);
        if (!lit[3]) continue;
        const flat = at(1 + atX + u, 1 + atY + v);
        for (let c = 0; c < 3; c++) { sums[c]! += flat[c]!; sums[c + 3]! += lit[c]!; }
      }
      for (const c of [1, 2]) expect(Math.abs(sums[c + 3]! / sums[3]! / (sums[c]! / sums[0]!) - 1), name).toBeLessThan(0.12);
    }
  });

  test('things that stand close have a light side and a dark side a stop apart, a board or a table half a stop', () => {
    const now = PNG.sync.read(readFileSync(join(root, 'game/painted/rooms', `${id}.formed.png`)));
    const light = (x: number, y: number): number => [0.2126, 0.7152, 0.0722].reduce((v, k, c) => v + k * now.data[(y * now.width + x) * 4 + c]!, 3);
    const lit = new Float32Array(d.size[0] * d.size[1]);
    for (const [x, y, w, h, atX, atY] of Object.values(d.formed!.frames)) for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      if (now.data[((y + v) * now.width + x + u) * 4 + 3]) lit[(atY + v) * d.size[0] + atX + u] = light(x + u, y + v) / light(1 + atX + u, 1 + atY + v);
    }
    const seen = place(cuts, floorTopOf(d));
    for (const p of seen.filter((q) => (q.o.strength?.[1] ?? 1) !== 1)) {
      const takes: number[] = [];
      p.mask.forEach((on, i) => { const k = lit[(p.o.at[1] + Math.floor(i / p.w)) * d.size[0] + p.o.at[0] + (i % p.w)]; if (on && k) takes.push(k); });
      takes.sort((a, b) => a - b);
      expect(Math.log2(takes[Math.floor(takes.length * 0.9)]! / takes[Math.floor(takes.length * 0.1)]!), p.o.id).toBeGreaterThan(p.o.form === 'box' ? 0.5 : 1);
    }
  });

  test('every object has its own shape, and one rule says how each is held', () => {
    for (const c of cuts) expect(c.mask.some((v) => v > 0), c.o.id).toBe(true);
    const held = new Map(place(cuts, floorTopOf(d)).map((p) => [p.o.id, p.stance]));
    expect(['stool', 'egg_basket', 'maru_desk', 'hand_lantern', 'woven_floor_mat'].map((k) => held.get(k))).toEqual(['floor', 'floor', 'floor', 'wall', 'flat']);
    expect(['candle', 'open_pages', 'cutting_board'].map((k) => held.get(k))).toEqual(['on', 'on', 'on']);
  });
});

test('the air’s noise meets itself at every edge', () => {
  for (let c = 0; c < 3; c++) for (let i = 0; i < AIR_TILE; i += 5) {
    expect(tileAt(c, 0, i)).toBe(tileAt(c, AIR_TILE, i));
    expect(tileAt(c, i, 0)).toBe(tileAt(c, i, AIR_TILE));
  }
});

test('a round thing turns from its flame by degrees: no line stands down its middle', () => {
  const [W, H] = [60, 60];
  const o = { id: 'jar', name: 'jar', at: [20, 20] as const, frame: [0, 0, 20, 24] as const, foot: [10, 24] as const, fixed: true, form: 'round' as const, from: 'approved' };
  const d = { size: [W, H], stones: [] } as unknown as RoomSheet;
  const room = laid(d, [{ o, mask: new Uint8Array(20 * 24).fill(1), w: 20, h: 24 }], 10, () => [120, 80, 50]);
  const turn = shapes(room.shaped, room.shown, new Field(W, H, new Float32Array(W * H).fill(0.3)));
  const flame: Flame = { at: [58, 30], ground: 46, lift: 0 };
  const takes = facing(flame, room.shaped, room.shown, turn, standing(room.shaped, room.shown, W, H, 10), W, () => false);
  const row = Array.from({ length: 20 }, (_, u) => takes[32 * W + 20 + u]!);
  expect(row[17]! / row[2]!).toBeGreaterThan(2);
  const steps = row.slice(1).map((v, i) => v - row[i]!);
  expect(Math.max(...steps)).toBeLessThan((Math.max(...row) - Math.min(...row)) * 0.25);
});
