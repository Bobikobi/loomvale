/** Sound by position: the falloff never rises with distance, a voice keeps its pitch, the places sound where they stand. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, campTile, newState, OWN_FIRE, walkableFor } from '@game/kernel';
import { falloff, panFor, voicePitch } from '../src/audio/spatial';
import { CRACKLE_RANGE, DREAD_RANGE, FIRE_RANGE, STREAM_RANGE, soundscape } from '../src/soundscape';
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

  test('pan follows the side of the source and stays in one ear at most 0.7', () => {
    expect(panFor(-20, 10)).toBeCloseTo(-0.7);
    expect(panFor(20, 10)).toBeCloseTo(0.7);
    expect(panFor(0, 10)).toBe(0);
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
    for (let d = 0; d <= FIRE_RANGE[1] + 2; d += 0.5) {
      const level = soundscape(b, built, 0, fx + d, fy).fire.level;
      expect(level).toBeLessThanOrEqual(last);
      last = level;
    }
    expect(soundscape(b, built, 0, fx, fy).fire.level).toBe(1);
    expect(soundscape(b, built, 0, fx + FIRE_RANGE[1], fy).fire.level).toBe(0);
  });

  test('the stream is loudest at the water and gone far from it', () => {
    let wet: [number, number] | undefined;
    for (let y = 0; y < b.map.height && !wet; y += 1) {
      for (let x = 0; x < b.map.width; x += 1) {
        if (b.map.legend[b.map.ground[y]![x]!]?.tag === 'water') {
          wet = [x, y];
          break;
        }
      }
    }
    const state = newState(b, 1);
    expect(soundscape(b, state, 0, wet![0] + 0.5, wet![1] + 0.5).stream.level).toBe(1);
    const far = soundscape(b, state, 0, 44, 33);
    expect(far.stream.level).toBeLessThan(0.01);
    expect(STREAM_RANGE[0]).toBeLessThan(STREAM_RANGE[1]);
  });

  test('the stream belongs to the water\'s side: much of the valley\'s walkable ground does not hear it', () => {
    const walk = walkableFor(b, true);
    const state = newState(b, 1);
    let ground = 0;
    let heard = 0;
    for (let y = 0; y < b.map.height; y += 1) {
      for (let x = 0; x < b.map.width; x += 1) {
        if (!walk(x, y, state.player)) continue;
        ground += 1;
        if (soundscape(b, state, 0, x + 0.5, y + 0.5).stream.level > 0) heard += 1;
      }
    }
    // about half at 6 tiles (at 12 tiles nine tiles in ten heard it)
    expect(heard / ground).toBeGreaterThan(0.3);
    expect(heard / ground).toBeLessThan(0.6);
  });

  test('dread gathers on unsafe ruin ground, more by night, and never on safe ground', () => {
    const state = newState(b, 1);
    const deep = b.map.slots.find((s) => s.id === 'core/ruins-deep')!;
    const [x, y] = [deep.x + deep.w / 2, deep.y + deep.h / 2];
    const night = b.params.day_length_ms / 2;
    const day = 0;
    const byDay = soundscape(b, state, day, x, y).dread.level;
    const byNight = soundscape(b, state, night, x, y).dread.level;
    expect(byNight).toBeGreaterThan(byDay);
    expect(byDay).toBeGreaterThan(0);
    const square = b.map.slots.find((s) => s.id === 'core/town-square')!;
    expect(soundscape(b, state, night, square.x + 1, square.y + 1).dread.level).toBe(0);
    expect(DREAD_RANGE[1]).toBeGreaterThan(DREAD_RANGE[0]);
  });

  test('no dread comes into a house, whatever is around its door, and the stream still does', () => {
    const state = newState(b, 1);
    const deep = b.map.slots.find((s) => s.id === 'core/ruins-deep')!;
    const at = [b.params.day_length_ms / 2, deep.x + deep.w / 2, deep.y + deep.h / 2] as const;
    const outside = soundscape(b, state, ...at);
    const inside = soundscape(b, state, ...at, true);
    expect(outside.dread.level).toBeGreaterThan(0);
    expect(inside.dread.level).toBe(0);
    expect({ ...inside, dread: outside.dread }).toEqual(outside);
  });

  test('a burning fire crackles within six tiles of it, louder nearer, and is silent once out (6b)', () => {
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
    for (let d = 0; d <= CRACKLE_RANGE[1] + 2; d += 0.5) {
      const level = soundscape(withFire, state, 50_000, cx + d, cy).crackle.level;
      expect(level).toBeLessThanOrEqual(last);
      last = level;
    }
    const mid = soundscape(withFire, state, 0, cx + 3, cy).crackle;
    expect(mid.level).toBeGreaterThan(0);
    expect(mid.level).toBeLessThan(1);
    // the fire on the left is heard on the left
    expect(mid.pan).toBeLessThan(0);
    expect(soundscape(withFire, state, 0, cx, cy + 6).crackle.level).toBe(0);
    expect(soundscape(withFire, state, 0, cx - 7, cy).crackle.level).toBe(0);
    // out at its until: silent beside it
    expect(soundscape(withFire, state, 99_999, cx, cy).crackle.level).toBe(1);
    expect(soundscape(withFire, state, 100_000, cx, cy).crackle.level).toBe(0);
    expect(CRACKLE_RANGE).toEqual([1.5, 6]);
  });

  test('a stone fire bowl crackles by the same distances, under the camp fire, and hisses in a heavy rain as loud as it does (24.12)', () => {
    const state = newState(b, 1);
    const bowl = b.map.props.find((p) => p.sprite in BOWL_FLAMES)!;
    const alone = { ...b, map: { ...b.map, props: [bowl] } };
    const [cx, cy] = [bowl.x + bowl.w / 2, bowl.y + bowl.h / 2];
    const at = (d: number) => soundscape(alone, state, 0, cx + d, cy).crackle;
    expect(at(1)).toMatchObject({ level: 1, bowl: true });
    expect(at(4).level).toBeCloseTo(falloff(4, ...CRACKLE_RANGE), 9);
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

  test('of a camp fire and a bowl only the nearest is heard, so the two never add up', () => {
    const bowl = b.map.props.find((p) => p.sprite in BOWL_FLAMES)!;
    const fire = { ...bowl, id: 'core/test-fire', x: bowl.x + 6, fire: true as const, sprite: 'core/base-kit:props/campfire_lit' };
    const state = newState(b, 1);
    state.player.fires['core/test-fire'] = { lit: 0, until: 100_000 };
    for (const props of [[bowl, fire], [fire, bowl]]) {
      const both = { ...b, map: { ...b.map, props } };
      const y = bowl.y + bowl.h / 2;
      expect(soundscape(both, state, 0, bowl.x + bowl.w / 2 + 2, y).crackle).toMatchObject({ bowl: true });
      const near = soundscape(both, state, 0, fire.x + fire.w / 2 - 2, y).crackle;
      expect(near).toMatchObject({ id: 'core/test-fire', level: falloff(2, ...CRACKLE_RANGE) });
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
