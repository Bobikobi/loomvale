/** Sound by position: the falloff never rises with distance, a voice keeps its pitch, the places sound where they stand. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, campTile, newState, OWN_FIRE } from '@game/kernel';
import { falloff, voicePitch } from '../src/audio/spatial';
import { DISTANCES, carried } from '../src/audio/distance';
import { brooks, soundscape } from '../src/soundscape';
import { BOWL_CRACKLE, BOWL_FLAMES, bowlHiss } from '../src/bowl-flames';
import { FIRE_ANSWER_LOOK } from '../src/fire-answer';
import { loadBundle } from '../../tools/test/helpers/world';

describe('falloff', () => {
  test('is 1 inside the near ring and 0 beyond the far one', () => {
    expect(falloff(0, 2, 10)).toBe(1);
    expect(falloff(2, 2, 10)).toBe(1);
    expect(falloff(10, 2, 10)).toBe(0);
    expect(falloff(50, 2, 10)).toBe(0);
  });

  test('never rises as the distance grows', () => {
    let last = 1;
    for (let d = 0; d <= 14; d += 0.25) {
      const level = falloff(d, 2, 10);
      expect(level).toBeLessThanOrEqual(last);
      expect(level).toBeGreaterThanOrEqual(0);
      last = level;
    }
  });
});

describe('voicePitch', () => {
  test('is the same every time and is not the same for everyone', () => {
    expect(voicePitch('Marta')).toBe(voicePitch('Marta'));
    const pitches = new Set(['Marta', 'Odo', 'Pell', 'Wren', 'Tobin', 'Iska', 'Joss', 'Hale'].map(voicePitch));
    expect(pitches.size).toBeGreaterThan(2);
  });
});

describe('soundscape', () => {
  let b: Bundle;
  beforeAll(() => {
    b = loadBundle();
  });

  const withFire = () => {
    const state = newState(b, 1);
    const id = Object.entries(b.camps).find(([, c]) => c.slot === 'fire')![0];
    state.player.camp = [id];
    return state;
  };

  test('the campfire is silent until built, then falls off with distance', () => {
    const fire = campTile(b, 'fire')!;
    const [fx, fy] = [fire[0] + 0.5, fire[1] + 0.5];
    expect(soundscape(b, newState(b, 1), 0, fx, fy).fire.level).toBe(0);
    const built = withFire();
    let last = 2;
    for (let d = 0; d <= DISTANCES.bigFire.gone + 2; d += 0.5) {
      const level = soundscape(b, built, 0, fx + d, fy).fire.level;
      expect(level).toBeLessThanOrEqual(last);
      last = level;
    }
    expect(soundscape(b, built, 0, fx, fy).fire.level).toBe(1);
    expect(soundscape(b, built, 0, fx + DISTANCES.bigFire.gone, fy).fire.level).toBe(0);
  });

  test('a brook is water no wider than two tiles, and a river\'s bank is the river', () => {
    const block = (x0: number, y0: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => ({ x: x0 + (i % w), y: y0 + Math.floor(i / w) }));
    expect(brooks(block(0, 0, 10, 2))).toHaveLength(20);
    expect(brooks(block(0, 0, 10, 3))).toHaveLength(0);
    // a river with one more tile at its bank
    expect(brooks([...block(0, 0, 4, 6), { x: 4, y: 3 }])).toHaveLength(0);
    // its narrows, however long, and a pool one tile off its bank; a brook farther off stands
    expect(brooks([...block(0, 0, 4, 6), ...block(1, 6, 1, 8), { x: 5, y: 3 }])).toHaveLength(0);
    expect(brooks([...block(0, 0, 4, 6), ...block(9, 0, 1, 6)])).toHaveLength(6);
  });

  test('the wide river is silent beside it, and a brook is heard by its row', () => {
    const state = newState(b, 1);
    const wet = [...b.map.ground].flatMap((row, y) => [...row].flatMap((c, x) => (b.map.legend[c]?.tag === 'water' ? [{ x, y }] : [])));
    const thin = brooks(wet);
    // on the map only the small pond in the east is no river: neither the water at the bridge nor what lies by the lake
    expect(thin.every((t) => t.x >= 29)).toBe(true);
    const river = wet.find((w) => thin.every((t) => Math.hypot(t.x - w.x, t.y - w.y) > DISTANCES.brook.gone))!;
    expect(river).toBeDefined();
    expect(soundscape(b, state, 0, river.x + 0.5, river.y + 0.5).stream.level).toBe(0);
    const one = structuredClone(b);
    const dry = Object.entries(b.map.legend).find(([, l]) => l.tag !== 'water')![0];
    const water = Object.entries(b.map.legend).find(([, l]) => l.tag === 'water')![0];
    one.map.ground = b.map.ground.map((row, y) => [...row].map((_, x) => (x === 5 && y < 4 ? water : dry)).join(''));
    expect(soundscape(one, state, 0, 5.5, 2.5).stream.level).toBe(1);
    const at = soundscape(one, state, 0, 9.5, 2.5).stream;
    expect(at).toMatchObject(carried(DISTANCES.brook, 4));
    expect(at.pan).toBeLessThan(0);
    expect(soundscape(one, state, 0, 5.5 + DISTANCES.brook.gone, 2.5).stream.level).toBe(0);
  });

  test('a burning fire crackles as far as a big fire carries, louder nearer, and is silent once out (6b)', () => {
    // no campfire stands in the town any more: the engine rule is held on a copy of the map with one fire prop put on it (the ring `core/elder-hearth`, tile 13,3, that stood there until 20.12.2026)
    const withFire = structuredClone(b);
    withFire.map.props.push({ id: 'core/elder-hearth', sprite: 'core/base-kit:props/campfire_unlit', w: 1, h: 1, solid: true, fire: true, x: 13, y: 3 });
    const hearth = withFire.map.props.find((p) => p.id === 'core/elder-hearth')!;
    const [cx, cy] = [hearth.x + hearth.w / 2, hearth.y + hearth.h / 2];
    const state = newState(withFire, 1);
    // never lit: silent beside it
    expect(soundscape(withFire, state, 0, cx, cy).crackle.level).toBe(0);
    state.player.fires['core/elder-hearth'] = { lit: 0, until: 100_000 };
    expect(soundscape(withFire, state, 0, cx, cy).crackle.level).toBe(1);
    expect(soundscape(withFire, state, 0, cx + 1, cy).crackle.level).toBe(1);
    let last = 2;
    for (let d = 0; d <= DISTANCES.bigFire.gone + 2; d += 0.5) {
      const level = soundscape(withFire, state, 50_000, cx + d, cy).crackle.level;
      expect(level).toBeLessThanOrEqual(last);
      last = level;
    }
    const mid = soundscape(withFire, state, 0, cx + 3, cy).crackle;
    expect(mid.level).toBeGreaterThan(0);
    expect(mid.level).toBeLessThan(1);
    // the fire on the left is heard on the left
    expect(mid.pan).toBeLessThan(0);
    expect(soundscape(withFire, state, 0, cx, cy + DISTANCES.bigFire.gone).crackle.level).toBe(0);
    expect(soundscape(withFire, state, 0, cx - DISTANCES.bigFire.gone - 1, cy).crackle.level).toBe(0);
    // out at its until: silent beside it
    expect(soundscape(withFire, state, 99_999, cx, cy).crackle.level).toBe(1);
    expect(soundscape(withFire, state, 100_000, cx, cy).crackle.level).toBe(0);
  });

  test('a stone fire bowl crackles by its own row, under the camp fire, and hisses in a heavy rain as loud as it does (24.12)', () => {
    const state = newState(b, 1);
    const bowl = b.map.props.find((p) => p.sprite in BOWL_FLAMES)!;
    const alone = { ...b, map: { ...b.map, props: [bowl] } };
    const [cx, cy] = [bowl.x + bowl.w / 2, bowl.y + bowl.h / 2];
    const at = (d: number) => soundscape(alone, state, 0, cx + d, cy).crackle;
    expect(at(1)).toMatchObject({ level: 1, bowl: true });
    expect(at(4).level).toBeCloseTo(carried(DISTANCES.bowl, 4).level, 9);
    expect(at(4).level).toBeGreaterThan(0);
    expect(at(4).level).toBeLessThan(1);
    expect(at(4).pan).toBeLessThan(0);
    expect(at(7).level).toBe(0);
    expect(BOWL_CRACKLE).toBeLessThan(1);
    // the hiss, as a gain on that level: a dry day, a room and motion off are a rain of 0 (rainOnFires), and a light rain does not reach it
    const hiss = (d: number, rain: number) => at(d).level * bowlHiss(rain);
    for (const d of [1, 4, 7]) for (const rain of [0, FIRE_ANSWER_LOOK.rainHissFrom]) expect(hiss(d, rain)).toBe(0);
    expect(hiss(1, 1)).toBeCloseTo(FIRE_ANSWER_LOOK.rainHiss, 9);
    expect(hiss(4, 1)).toBeCloseTo(FIRE_ANSWER_LOOK.rainHiss * at(4).level, 9);
    expect(hiss(7, 1)).toBe(0);
  });

  test('of a camp fire and a bowl only the louder is heard, and of two as loud the nearer, so the two never add up', () => {
    const bowl = b.map.props.find((p) => p.sprite in BOWL_FLAMES)!;
    const fire = { ...bowl, id: 'core/test-fire', x: bowl.x + 6, fire: true as const, sprite: 'core/base-kit:props/campfire_lit' };
    const state = newState(b, 1);
    state.player.fires['core/test-fire'] = { lit: 0, until: 100_000 };
    for (const props of [[bowl, fire], [fire, bowl]]) {
      const both = { ...b, map: { ...b.map, props } };
      const y = bowl.y + bowl.h / 2;
      expect(soundscape(both, state, 0, bowl.x + bowl.w / 2 + 0.5, y).crackle).toMatchObject({ bowl: true });
      const near = soundscape(both, state, 0, fire.x + fire.w / 2 - 2, y).crackle;
      expect(near).toMatchObject({ id: 'core/test-fire', level: carried(DISTANCES.bigFire, 2).level });
      expect(near.bowl).toBeUndefined();
    }
    // two inside the near ring, where both levels are 1: a fire of her own under her feet is heard, not the bowl a step away
    const alone = { ...b, map: { ...b.map, props: [bowl] } };
    state.player.own = { at: [bowl.x - 1, bowl.y], lit: 0, until: 100_000, log: 66_666 };
    const onOwn = soundscape(alone, state, 0, bowl.x - 0.5, bowl.y + 0.5).crackle;
    expect(onOwn.level).toBe(1);
    expect(onOwn.id).toBe(OWN_FIRE);
    expect(onOwn.bowl).toBeUndefined();
    expect(soundscape(alone, state, 0, bowl.x + 0.5, bowl.y + 1).crackle).toMatchObject({ level: 1, bowl: true });
  });

  test("a fire of the player's own crackles on its tile while it burns, and not once out (NEXT 21b)", () => {
    const state = newState(b, 1);
    // the stone bowl at 29,14 is near and always burns: held off the map
    const bare = { ...b, map: { ...b.map, props: b.map.props.filter((p) => !(p.sprite in BOWL_FLAMES)) } };
    const [cx, cy] = [27.5, 16.5];
    expect(soundscape(bare, state, 0, cx, cy).crackle.level).toBe(0);
    state.player.own = { at: [27, 16], lit: 0, until: 100_000, log: 66_666 };
    expect(soundscape(bare, state, 0, cx, cy).crackle.level).toBe(1);
    expect(soundscape(bare, state, 0, cx + 3, cy).crackle.level).toBeGreaterThan(0);
    expect(soundscape(bare, state, 100_000, cx, cy).crackle.level).toBe(0);
  });
});
