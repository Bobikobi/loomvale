/**
 * Maru at home by night (public #1521): who decides it (one condition, the night and his key), how he changes place, and that nobody is ever shut out from him.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, hourOf, isNight, newState, npcTile, pickRemark, step } from '@game/kernel';
import * as homes from '../src/home-hours';
import { LAMP_MS, LEFT_OUTSIDE, homeLamp, homeMove, homeNow, homePace, onWay, wayAt, wayIn } from '../src/home-hours';
import { houseShare } from '../src/light';
import { questTargets } from '../src/targets';
import { doorOpensFor } from '../src/room-doors';
import { type Sheets, besideOf } from '../src/townsfolk';
import * as steps from '../src/audio/steps';
import { WALK_PACE } from '../src/townwalk';
import { loadBundle } from '../../tools/test/helpers/world';

const MARU = 'core/elder';
const KEY = 'core/maru-house-key';
let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

/** The first tick whose clock shows `hour` (tick 0 is noon). */
function at(hour: number, day = 0): number {
  const len = b.params.day_length_ms;
  return day * len + Math.ceil(((hour + 12) % 24) * (len / 24));
}

function player(key: boolean): State {
  const r = step(b, newState(b, 1), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  if (key) r.state.player.bag[KEY] = 1;
  return r.state;
}

describe('where Maru is now', () => {
  test('with his key: home from 20:00 to 05:00 and at his place the rest of the day', () => {
    const s = player(true);
    const home = Array.from({ length: 24 }, (_, h) => h).filter((h) => homeNow(b, s, MARU, at(h)));
    expect(home).toEqual([0, 1, 2, 3, 4, 20, 21, 22, 23]);
    expect(homeNow(b, s, MARU, at(20) - 1)).toBe(false);
    expect(hourOf(b, at(5))).toBe(5);
    expect(homeNow(b, s, MARU, at(5) - 1)).toBe(true);
  });

  test('before the key is found, and once it is dropped, he is outside all night', () => {
    const s = player(false);
    for (let h = 0; h < 24; h++) expect(homeNow(b, s, MARU, at(h)), `${h}:00`).toBe(false);
    s.player.bag[KEY] = 1;
    expect(homeNow(b, s, MARU, at(23))).toBe(true);
    delete s.player.bag[KEY];
    expect(homeNow(b, s, MARU, at(23))).toBe(false);
  });

  test('nobody is shut out: at every hour he is at his place, or his door opens to this player', () => {
    for (const key of [true, false]) {
      const s = player(key);
      for (let h = 0; h < 24; h++) if (homeNow(b, s, MARU, at(h))) expect(doorOpensFor(b, s, MARU)).toBe(true);
    }
  });

  test('a door that keeps hours is read at the clock, not at the last action', () => {
    const s = player(true);
    const own: Bundle = { ...b, npcs: { ...b.npcs, [MARU]: { ...b.npcs[MARU]!, home: { ...b.npcs[MARU]!.home!, when: { time: 'night' } } } } };
    expect(s.tick).toBeLessThan(at(20));
    expect(homeNow(own, s, MARU, at(20))).toBe(true);
    expect(doorOpensFor(own, s, MARU, at(20))).toBe(true);
    expect(doorOpensFor(own, s, MARU)).toBe(false);
  });

  test("a home's own hours are the hours: over midnight or within a day, and 20 to 5 when it names none", () => {
    const s = player(true);
    const home = b.npcs[MARU]!.home!;
    const hoursOf = (hours?: [number, number]) => {
      const own: Bundle = { ...b, npcs: { ...b.npcs, [MARU]: { ...b.npcs[MARU]!, home: { ...home, ...(hours ? { hours } : {}) } } } };
      return Array.from({ length: 24 }, (_, h) => h).filter((h) => homeNow(own, s, MARU, at(h)));
    };
    expect(home.hours).toBeUndefined();
    expect(hoursOf()).toEqual(Array.from({ length: 24 }, (_, h) => h).filter((h) => isNight(b, at(h))));
    expect(hoursOf([22, 6])).toEqual([0, 1, 2, 3, 4, 5, 22, 23]);
    expect(hoursOf([12, 14])).toEqual([12, 13]);
  });

  test('a character with no house is never at home', () => {
    expect(homeNow(b, player(true), 'core/trader', at(23))).toBe(false);
    expect(homeNow(b, player(true), 'nobody/here', at(23))).toBe(false);
  });

  test('the downpour sends him in only if she holds his key', () => {
    const downpour = at(13, 2);
    expect(homeNow(b, player(true), MARU, downpour)).toBe(true);
    expect(homeNow(b, player(false), MARU, downpour)).toBe(false);
    expect(homeNow(b, player(true), MARU, at(14, 14))).toBe(false);
  });

  test('at his doorstep during a downpour he offers work and takes the hand-in', () => {
    const s = player(true);
    const quest = 'core/something-warm';
    const tick = at(13, 2);
    for (const id of Object.keys(b.quests)) if (id !== quest) s.player.quests[id] = 'done';
    delete s.player.quests[quest];
    expect(b.quests[quest]!.giver).toBe(MARU);
    expect(homeNow(b, s, MARU, tick)).toBe(true);
    const [dx, dy] = b.npcs[MARU]!.home!.door;
    const accepted = step(b, s, { t: 'accept', quest, at: [dx, dy + 1] }, tick);
    if (!accepted.ok) throw new Error(accepted.error);
    expect(accepted.state.player.quests[quest]).toBe('active');
    accepted.state.player.made['core/herb-stew'] = 1;
    expect(questTargets(b, accepted.state, tick, true)).toEqual([{ x: dx, y: dy, h: expect.any(Number) }]);
    const turnedIn = step(b, accepted.state, { t: 'turnin', quest, at: [dx, dy + 1] }, tick);
    expect(turnedIn.ok ? turnedIn.state.player.quests[quest] : turnedIn.error).toBe('done');
  });

  test('he says the door is on the latch once she holds the key, and not before', () => {
    const line = 'Keep my key. When I am home, the door is on the latch.';
    const heard = new Set<string>();
    expect(pickRemark(b, player(false), MARU, heard, at(13))?.say).not.toEqual([line]);
    expect(pickRemark(b, player(true), MARU, heard, at(13))?.say).toEqual([line]);
  });

  test('the pot that stands on his tile is in the kit', () => {
    expect(b.sprites[LEFT_OUTSIDE]).toBeDefined();
  });
});

describe('how he changes place', () => {
  const ask = { want: true, inside: false, jumped: false, seen: true, walks: true, clear: true };
  test('he walks when she can see it, and is put in his place at a load, after a slept night or out of view, but never in view with no walk drawn', () => {
    expect(homeMove(ask)).toBe('walk');
    expect(homeMove({ ...ask, want: false, inside: true })).toBe('walk');
    expect(homeMove({ ...ask, jumped: true })).toBe('place');
    expect(homeMove({ ...ask, seen: false })).toBe('place');
    for (const at of [{ want: true, inside: false }, { want: false, inside: true }]) {
      expect(homeMove({ ...ask, ...at, walks: false })).toBe('stay');
      expect(homeMove({ ...ask, ...at, walks: false, seen: false })).toBe('place');
      expect(homeMove({ ...ask, ...at, walks: false, jumped: true })).toBe('place');
    }
  });
  test('he waits while she stands in his way, and does nothing where he already is', () => {
    expect(homeMove({ ...ask, clear: false })).toBe('stay');
    expect(homeMove({ ...ask, inside: true, jumped: true })).toBe('stay');
  });

  test('a walk needs his pace and all three views of it', () => {
    const sheets = (views: readonly string[]): Sheets => ({ has: (m, v) => m === 'walk' && views.includes(v), frames: () => 6 });
    expect(homePace('pell', sheets(['left', 'back', 'front']))).toBe(WALK_PACE.pell);
    expect(homePace('pell', sheets(['left', 'back']))).toBeUndefined();
    expect(homePace('nobody', sheets(['left', 'back', 'front']))).toBeUndefined();
    expect(homePace(undefined, undefined)).toBeUndefined();
  });
});

describe("the lamp in his window", () => {
  const minute = () => Math.ceil(b.params.day_length_ms / 1440);
  const lamp = (tick: number, inside: boolean, cameIn = -Infinity, key = true) => homeLamp(b, player(key), MARU, tick, inside, cameIn);

  test('without his key his windows keep the hours every house has, by day and by night', () => {
    for (const h of [3, 12, 18, 21]) expect(lamp(at(h), false, -Infinity, false)).toBeUndefined();
  });

  test('with it they are dark while he is out, the dusk included', () => {
    for (const h of [12, 18, 19]) expect(lamp(at(h), false)).toBe(0);
    expect(lamp(at(20) + 3000, false)).toBe(0);
  });

  test('light up a moment after he came in, in the steps of every house, and stay', () => {
    const cameIn = at(20) + 2000;
    expect(lamp(cameIn, true, cameIn)).toBe(0);
    expect(lamp(cameIn + LAMP_MS - 1, true, cameIn)).toBe(0);
    expect(lamp(cameIn + LAMP_MS, true, cameIn)).toBeCloseTo(1 / 3);
    expect(lamp(cameIn + LAMP_MS + 2 * minute(), true, cameIn)).toBe(1);
    expect(lamp(at(2, 1), true, cameIn)).toBe(1);
  });

  test('are lit at once where the clock jumped over his coming in', () => {
    expect(lamp(at(22), true)).toBe(1);
  });

  test('a daytime downpour uses the same lamp steps, visible only in storm gloom', () => {
    const cameIn = at(13, 2);
    const share = (storm: number, tick: number, inside = true) =>
      houseShare('maru-house', 13 * 60, 0, undefined, undefined, storm, lamp(tick, inside, cameIn));
    expect(share(0.9, cameIn)).toBe(0);
    expect(share(0.9, cameIn + LAMP_MS)).toBeCloseTo(0.3);
    expect(share(0.9, cameIn + LAMP_MS + 2 * minute())).toBeCloseTo(0.9);
    expect(share(0, cameIn + LAMP_MS + 2 * minute())).toBe(0);
    expect(share(0.9, cameIn + LAMP_MS + 2 * minute(), false)).toBe(0);
  });

  test('go dark in the last minutes before 05:00, and stay dark if he is held at his door', () => {
    const five = at(5, 1);
    expect(lamp(five - 3 * minute(), true)).toBe(1);
    expect(lamp(five - 1, true)).toBeCloseTo(1 / 3);
    expect(lamp(five, true)).toBe(0);
    expect(lamp(five + 5000, true)).toBe(0);
  });
});

describe('the way to his door', () => {
  const T = 16;
  const reach = T * 0.6;
  /** a place a tile to the side of the door's step */
  const aside = wayIn([200, 128], 216, 112);

  test('from a place to the side: east along the step, then north to the sill; the way out is the same from the other end', () => {
    const w = aside;
    expect(wayAt(w, 0)).toMatchObject({ x: 200, y: 128, view: 'left', flip: true, done: false });
    expect(wayAt(w, T + 4)).toMatchObject({ x: 216, y: 124, view: 'back', flip: false, done: false });
    expect(wayAt(w, 2 * T)).toMatchObject({ x: 216, y: 112, view: 'back', done: true });
    const out = [...w].reverse();
    expect(wayAt(out, 4)).toMatchObject({ view: 'front', flip: false });
    expect(wayAt(out, T + 4)).toMatchObject({ view: 'left', flip: false });
    expect(wayAt(out, 999)).toMatchObject({ x: 200, y: 128, done: true });
  });

  test('a body on the step is in the way, one a tile south or behind him is not', () => {
    const w = aside;
    expect(onWay(w, [216, 128], reach)).toBe(true);
    expect(onWay(w, [216, 128 + T], reach)).toBe(false);
    expect(onWay(w, [200 - T, 128], reach)).toBe(false);
    // once he is past the step, she stands behind him
    expect(onWay(w, [200, 128], reach, T + 4)).toBe(false);
  });

  test('from Maru\'s place below his door he walks up in one leg, seen from behind, with no turn to the side', () => {
    const [x, y] = npcTile(b, MARU)!;
    const [dx, dy] = b.npcs[MARU]!.home!.door;
    expect([x, y]).toEqual([dx, dy + 2]);
    const place = [(x + 0.5) * T + (besideOf(b, MARU) * T) / 64, (y + 1) * T] as const;
    // the drawn door's middle lies a few px beside the tile's
    for (const off of [-2, 0, 2]) {
      const w = wayIn(place, (dx + 0.5) * T + off, (dy + 1) * T);
      expect(w).toHaveLength(2);
      for (let walked = 0; walked < 2 * T; walked += 2) expect(wayAt(w, walked)).toMatchObject({ view: 'back', flip: false });
      expect(wayAt(w, 99)).toMatchObject({ x: (dx + 0.5) * T + off, y: (dy + 1) * T, view: 'back', done: true });
      for (let walked = 0; walked < 2 * T; walked += 2) expect(wayAt([...w].reverse(), walked)).toMatchObject({ view: 'front', flip: false });
      // she stands on the step: he waits; she stands before the notice board, beside it: he goes
      expect(onWay(w, [place[0], (dy + 1.5) * T], reach)).toBe(true);
      expect(onWay(w, [place[0] + T, (dy + 1.5) * T], reach)).toBe(false);
    }
  });
});

describe('hearing the way home', () => {
  const way: readonly (readonly [number, number])[] = [[8, 16], [32, 16], [32, 0]];
  test('both feet start once over a tile, and waiting starts neither', () => {
    const footfalls = Reflect.get(homes, 'homeFootfalls');
    expect(footfalls).toBeTypeOf('function');
    const pace = { ...WALK_PACE.pell!, stepArtPx: 10 };
    const calls: number[][] = [];
    const visit = (at: { x: number; y: number }, foot: number) => calls.push([at.x, at.y, foot]);
    footfalls(way, pace, 0, 8, 16, visit);
    footfalls(way, pace, 8, 8, 16, visit);
    footfalls(way, pace, 8, 16, 16, visit);
    expect(calls).toEqual([[15.5, 16, 1], [23, 16, 2]]);
  });

  test('someone out of body range starts no sound', () => {
    const level = Reflect.get(steps, 'townStepLevel');
    expect(level).toBeTypeOf('function');
    expect(level({ tiles: 1, dx: 1 })).toMatchObject({ level: 0.5, pan: expect.any(Number) });
    expect(level({ tiles: 5, dx: 5 })).toBeUndefined();
  });

  test('a clock jump places an in-progress walker before the walk can advance', () => {
    const jump = Reflect.get(homes, 'homeClockJumped');
    expect(jump).toBeTypeOf('function');
    expect(jump(1000, 1016)).toBe(false);
    expect(jump(1000, 4001)).toBe(true);
    expect(jump(4001, 1000)).toBe(true);
    expect(jump(undefined, 1000)).toBe(true);
  });
});
