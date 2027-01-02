import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { type RoomSheet } from '../../game/src/house-room';
import { HOUSES } from '../../game/src/room-house';
import { cutsOf, floorTopOf, flameNames, place } from '../src/room-light/bake';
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
