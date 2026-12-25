/** The night by a fire (#2009, item 13): what a burning fire holds off a player on safe ground, and that one step away nothing is held off. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, campTile, hazardsOf, isSafe, newState, nightFalls } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { NightHush, SUNRISE, WOLF_GONE_MS, WOLF_NEAR } from '../src/audio/nature-schedule';
import { HOLD_MS, MusicHold, type MusicState } from '../src/audio/state';
import { FIRE_MUSIC, FIRE_REACH, firesideAt, inReach, musicLevel, wolvesAtRest } from '../src/fireside';
import { natureAt } from '../src/soundscape';
import { type Threat, Telegraph, nearestHunter, tilesBetween } from '../src/telegraph';

const CAMP_WOLF = 'core/camp-wolf';
let b: Bundle;
let night: number;
let hearth: [number, number];

beforeAll(() => {
  b = loadBundle();
  night = nightFalls(b, 0) + 60_000;
  hearth = campTile(b, 'fire')!;
});

/** A save whose camp has its fire, or none. */
function camped(fire = true): State {
  const state = newState(b, 1);
  if (fire) state.player.camp = [Object.entries(b.camps).find(([, c]) => c.slot === 'fire')![0]];
  return state;
}

const middle = (at: readonly [number, number]): [number, number] => [at[0] + 0.5, at[1] + 0.5];

/** What is heard on a tile, wired as the scene wires it. */
function heard(state: State, at: [number, number], tick = night, fighting = false) {
  const fireside = firesideAt(b, state, tick, at);
  const atRest = wolvesAtRest(fireside, state, fighting);
  const threats: Threat[] = hazardsOf(b).filter((h) => h.kind === 'predator')
    .map((h) => ({ id: h.id, kind: 'predator', at: middle([h.rect.x, h.rect.y]), out: true, atRest }));
  const near = new Telegraph(b, () => 0).hear(0, night, middle(at), threats, null).near.prowl!;
  return { fireside, hunter: nearestHunter(middle(at), threats), prowl: near.level };
}

/** The tile beside the camp's east edge: one step off its safe ground. */
function outside(state: State): [number, number] {
  let at: [number, number] = [...hearth];
  while (isSafe(b, state, at, night)) at = [at[0] + 1, at[1]];
  return at;
}

describe('a wolf at its post', () => {
  test('is not heard by the burning camp fire, though it stands beside the camp', () => {
    const wolf = hazardsOf(b).find((h) => h.id === CAMP_WOLF)!;
    expect(tilesBetween(middle(hearth), middle([wolf.rect.x, wolf.rect.y]))).toBeLessThan(WOLF_NEAR);
    const by = heard(camped(), hearth);
    expect(by.fireside).toEqual(middle(hearth));
    expect(by.hunter).toBe(Infinity);
    expect(by.prowl).toBe(0);
  });

  test('is heard at once when it hunts her or she strikes at it, fire or not', () => {
    const state = camped();
    expect(heard(state, hearth, night, true).hunter).toBeLessThan(WOLF_NEAR);
    state.player.chase = { hazard: CAMP_WOLF, since: night, bites: 0 };
    const hunted = heard(state, hearth);
    expect(hunted.hunter).toBeLessThan(WOLF_NEAR);
    expect(hunted.prowl).toBeGreaterThan(0);
  });

  test('is heard again one step off the safe ground, and the crickets stop on the next look', () => {
    const state = camped();
    const step = outside(state);
    const off = heard(state, step);
    expect(off.fireside).toBeUndefined();
    expect(off.hunter).toBeLessThan(WOLF_NEAR);
    expect(off.prowl).toBeGreaterThan(0);
    const hush = new NightHush();
    const look = (at: [number, number], tick: number) => hush.look(natureAt(b, tick, ...middle(at), 0, SUNRISE, heard(state, at).hunter)).wolf;
    expect(look(hearth, night)).toBe(false);
    expect(look(step, night + 250)).toBe(true);
    expect(look(hearth, night + 500)).toBe(true);
    expect(look(hearth, night + 250 + WOLF_GONE_MS)).toBe(false);
  });

  test('a far howl still reaches the fire', () => {
    const state = camped();
    const threat = (atRest: boolean): Threat => ({ id: 'far', kind: 'predator', at: [hearth[0] + 14, hearth[1]], out: true, atRest });
    const telegraph = new Telegraph(b, () => 0);
    telegraph.hear(0, night, middle(hearth), [threat(true)], null);
    expect(telegraph.hear(600_000, night, middle(hearth), [threat(true)], null).far?.id).toBe('far');
    expect(wolvesAtRest(firesideAt(b, state, night, hearth), state)).toBe(true);
  });
});

describe('the fire', () => {
  test('holds the night off only once it is built, and only from safe ground', () => {
    expect(firesideAt(b, camped(false), night, hearth)).toBeUndefined();
    const state = camped();
    expect(firesideAt(b, state, night, outside(state))).toBeUndefined();
  });

  test('of her own holds it off while it burns, and the night closes in when it dies', () => {
    const state = camped(false);
    const at = outside(camped());
    state.player.own = { at: [...at], lit: night, until: night + 100_000, log: 100_000 };
    expect(firesideAt(b, state, night, [at[0] + 1, at[1]])).toEqual(middle(at));
    expect(firesideAt(b, state, night, [at[0] + 2, at[1]])).toBeUndefined();
    expect(heard(state, at).hunter).toBe(Infinity);
    expect(firesideAt(b, state, night + 100_000, at)).toBeUndefined();
    expect(heard(state, at, night + 100_000).hunter).toBeLessThan(WOLF_NEAR);
  });

  test('sinks the music that plays, not the state asked for: a hunt that ends by the fire keeps its level until the night piece starts', () => {
    const hold = new MusicHold();
    hold.take('hunting', 0);
    hold.take('night', 5_000);
    expect(musicLevel(hold.playing, middle(hearth))).toBe(1);
    hold.take('night', 5_000 + HOLD_MS);
    expect(musicLevel(hold.playing, middle(hearth))).toBe(FIRE_MUSIC);
  });

  test('sinks the night music alone, and lets no eyes open inside its reach', () => {
    const fire = middle(hearth);
    expect(musicLevel('night', fire)).toBe(FIRE_MUSIC);
    expect(musicLevel('night', undefined)).toBe(1);
    for (const state of ['routine', 'hunting', 'combat', 'near-death'] satisfies MusicState[]) expect(musicLevel(state, fire)).toBe(1);
    expect(inReach(fire, hearth[0] + FIRE_REACH, hearth[1])).toBe(true);
    expect(inReach(fire, hearth[0] + FIRE_REACH + 1, hearth[1])).toBe(false);
  });
});
