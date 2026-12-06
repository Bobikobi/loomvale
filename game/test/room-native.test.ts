import { describe, expect, test } from 'vitest';
import type { SpriteInfo } from '@game/kernel';

import bundle from '../src/generated/bundle.json';
import { uiOriginals } from '../src/cast-scale-ui';
import { castScaled } from '../src/painted-scale';
import { FOOD_PROPS, NATIVE, nativeEntries } from '../src/room-native';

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

  test('the painted land reduces the room\'s furniture, so the reduced sheets do not fit the room (the defect)', () => {
    const counter = units(painted[prop('counter')]!);
    const walls = units(painted[prop('room_wall_left')]!).w + units(painted[prop('room_wall_right')]!).w;
    expect(counter.w).toBeLessThan(COUNTER_TILES * T);
    expect(walls).toBeLessThan(COLS * T);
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

  test('on the pixel ground nothing was reduced and nothing is loaded', () => {
    expect(nativeEntries(FOOD_PROPS.map((n) => prop(n)), new Map()).size).toBe(0);
  });
});
