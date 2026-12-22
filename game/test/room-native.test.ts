import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { SpriteInfo } from '@game/kernel';

import bundle from '../src/generated/bundle.json';
import { uiOriginals } from '../src/cast-scale-ui';
import { castScaled } from '../src/painted-scale';
import { FOOD_PROPS, HOME_PROPS, KEEPER_ROWS, KEEPER_SCALE, NATIVE, PLAYER_ROOM_ART_H, nativeEntries } from '../src/room-native';
import { readPng } from '../../tools/src/pngcache';

const T = 16;
/** the room's columns and the counter's span in tiles (scenes/room.ts COLS, and the five counter tiles of furnishFood; the scene itself needs Phaser, which no unit test loads) */
const COLS = 7;
const COUNTER_TILES = 5;
const sprites = bundle.sprites as unknown as Record<string, SpriteInfo>;
const prop = (n: string) => `core/base-kit:props/${n}`;
const units = (s: SpriteInfo) => ({ w: s.w / s.density, h: s.h / s.density });

describe('the shop room is laid out for the sheets as drawn', () => {
  const painted = castScaled({ ...sprites });
  const natives = nativeEntries(FOOD_PROPS.map((n) => prop(n)), uiOriginals);

  test('the painted land draws the room\'s furniture one to one since 07.12, so its sheets fit the room too (at 3/4 they did not)', () => {
    const counter = units(painted[prop('counter')]!);
    const walls = units(painted[prop('room_wall_left')]!).w + units(painted[prop('room_wall_right')]!).w;
    expect(counter.w).toBe(COUNTER_TILES * T);
    expect(walls).toBe(COLS * T);
  });

  test('every piece the room draws has its native entry, the sheet the bundle first had', () => {
    for (const n of FOOD_PROPS) {
      const key = NATIVE + prop(n);
      expect(natives.has(key), n).toBe(true);
      expect(natives.get(key)).toBe(sprites[prop(n)]);
    }
  });

  test('the native counter spans its five tiles and the two wall runs span the room', () => {
    expect(units(natives.get(NATIVE + prop('counter'))!).w).toBe(COUNTER_TILES * T);
    const walls = units(natives.get(NATIVE + prop('room_wall_left'))!).w + units(natives.get(NATIVE + prop('room_wall_right'))!).w;
    expect(walls).toBe(COLS * T);
  });

  test('the runner and the mat keep the width the layout gives them: a runner a column and a half wide, a mat one tile', () => {
    expect(units(natives.get(NATIVE + prop('runner'))!).w).toBe(24);
    expect(units(natives.get(NATIVE + prop('door_mat'))!).w).toBe(T);
  });

  test('the keeper stands as tall as the player across the counter: the scale is read from the rows the sheet really covers', () => {
    for (const sheet of ['trader', 'trader_blink']) {
      const png = readPng(fileURLToPath(new URL(`../../content/kit/core/chars/${sheet}.png`, import.meta.url)));
      const solid = (y: number) => Array.from({ length: 128 }, (_, x) => png.data[(y * png.width + x) * 4 + 3]!).some((a) => a > 0);
      const rows = Array.from({ length: png.height }, (_, y) => y).filter(solid);
      expect(rows.at(-1)! - rows[0]! + 1, sheet).toBe(KEEPER_ROWS);
      expect(rows.at(-1), `${sheet}: the soles on the last row`).toBe(png.height - 1);
    }
    expect(KEEPER_ROWS * KEEPER_SCALE * 4).toBeCloseTo(PLAYER_ROOM_ART_H, 6);
  });

  test('on the pixel ground nothing was reduced and nothing is loaded', () => {
    expect(nativeEntries(FOOD_PROPS.map((n) => prop(n)), new Map()).size).toBe(0);
  });

  test("every prop the room draws is in FOOD_PROPS or HOME_PROPS, so none is left on the reduced sheet", () => {
    const src = readFileSync(new URL('../src/scenes/room.ts', import.meta.url), 'utf8');
    const used = new Set([...src.matchAll(/'props\/([a-z_]+)'/g)].map((m) => m[1]!));
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((n) => !FOOD_PROPS.includes(n) && !HOME_PROPS.includes(n))).toEqual([]);
  });

  test('the room asks for the native sheets through the one queue, written every time, and reads every sheet it draws through it', () => {
    const src = readFileSync(new URL('../src/scenes/room.ts', import.meta.url), 'utf8');
    expect(src).toContain('queueRoomSheets');
    // the player's walk frame and the furniture all go through sheet()
    expect(src.match(/this\.sheet\(/g)!.length).toBeGreaterThanOrEqual(4);
    const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
    expect(world).toContain('queueRoomSheets(this, this.b');
  });
});
