/**
 * Rain and the animals (public #2009): when it rains deer and hares walk under a tree and birds go up into one, each in its own time, and come out when it
 * stops. First one animal on a drawn field, then every animal of the shipped map. It moves where an animal stands and nothing else.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type WildAnimal, type WildSense, type WildWorld, RAIN_SPREAD_MS, SHELTER_RAIN, newState, step, tagAt, walkableFor, wildKindOf, wildNoise, wildShown, wildStep, wildTreeSeats, wildWorld } from '../src';
import { settle, think } from '../src/wild/brain';
import { d2 } from '../src/wild/senses';
import { airWay } from '../src/wild/shelter';
import { type Creature, type Tile, type WildKind, type WildView, THINK_MS, WILD } from '../src/wild/types';
import { HARE, ROE, creature, field, grid, lcg, player, view } from './wild-fixtures';
import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
beforeAll(() => { b = loadBundle(); });

const HOME: Tile = [20, 20];
const DEER: WildKind = { ...ROE, shelters: 'under' };
const RABBIT: WildKind = { ...HARE, shelters: 'under' };
const CROW: WildKind = { ...ROE, id: 'core/crow', sight: 7, ear: 0, flight: 'fly', group: 'flock', alarm: 5, hours: [5, 20], small: true, shelters: 'up' };
const OPEN = grid(field(41));
const standing = (over: Partial<Creature> = {}) => creature({ at: [20, 20], anchor: 'core/x@20,20', ...over });
const trees = (...at: Tile[]) => (x: number, y: number) => at.some((t) => t[0] === x && t[1] === y);
/** One animal's thinks in a row, `n` of them from think `from`, the rain on and its trees given. */
function thinks(kind: WildKind, c: Creature, n: number, over: Partial<WildView>, from = 0, each?: (i: number) => void): void {
  for (let i = from; i < from + n; i++) {
    think(kind, c, view(OPEN, { anchorAt: HOME, tick: i * THINK_MS, ...over }));
    each?.(i);
  }
}

describe('one animal in the rain', () => {
  test.each([DEER, RABBIT])('$id walks to the nearest tree, stands and feeds there, and lives on when it is over', (kind) => {
    const c = standing();
    const shelter = trees([24, 20], [20, 27]);
    thinks(kind, c, 12, { rain: true, shelter });
    expect(c.at).toEqual([24, 20]);
    const did = new Set<string>();
    thinks(kind, c, 400, { rain: true, shelter }, 12, () => { did.add(c.state); expect(c.at).toEqual([24, 20]); });
    expect([...did].sort()).toEqual(['GRAZE', 'IDLE']);
    const been = new Set<string>();
    thinks(kind, c, 200, {}, 412, () => { been.add(c.at.join()); });
    expect(c.cover).toBeUndefined();
    expect(been.size).toBeGreaterThan(5);
  });

  test('one with no tree in its roam lives as on a dry day, draw for draw', () => {
    for (const kind of [DEER, RABBIT, CROW]) {
      const wet = standing();
      const dry = standing();
      for (let i = 0; i < 300; i++) {
        const v = view(OPEN, { anchorAt: HOME, tick: i * THINK_MS });
        think(kind, wet, { ...v, rain: true, shelter: trees([20 + kind.roam + 1, 20]) });
        think(kind, dry, v);
        const { coverAfter, ...rest } = wet;
        expect(coverAfter).toBeGreaterThan(0);
        expect(rest).toEqual(dry);
      }
    }
  });

  test('a bird flies up, is out of sight in the crown one think after it got there, and flies down to open ground after', () => {
    const c = standing();
    const shelter = trees([21, 20], [25, 22]);
    const v = { rain: true, shelter };
    let there = -1;
    thinks(CROW, c, 12, v, 0, (i) => {
      expect(c.state).toBe('ROOST');
      if (there < 0 && c.at[0] === 25 && c.at[1] === 22) {
        there = i;
        expect(c.under ?? false, 'its last tiles are seen').toBe(false);
      } else expect(c.under ?? false).toBe(there >= 0);
    });
    expect(there, 'the tree a flight away, not the one beside it').toBeGreaterThanOrEqual(0);
    thinks(CROW, c, 500, v, 12, () => expect(c.under && c.state === 'ROOST').toBe(true));
    const lands = (x: number, y: number) => OPEN.open(x, y) && x < 24;
    thinks(CROW, c, 1, { lands }, 512);
    expect(c.under).toBe(false);
    expect(c.trail?.length, 'it is seen on the wing at once').toBeGreaterThan(0);
    thinks(CROW, c, 12, { lands }, 513);
    expect(c.state).not.toBe('ROOST');
    expect(c.cover).toBeUndefined();
    expect(lands(c.at[0], c.at[1])).toBe(true);
  });

  test('its way through the air is one tile at a time, ends at the tree and turns once', () => {
    const rnd = lcg(2009);
    for (let i = 0; i < 300; i++) {
      const from: Tile = [rnd(30), rnd(30)];
      const to: Tile = [rnd(30), rnd(30)];
      const way = airWay(from, to, OPEN.open).reverse();
      if (from.join() === to.join()) {
        expect(way.length).toBe(2);
        expect(way[1]).toEqual(to);
        continue;
      }
      expect(way.length).toBe(Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]));
      expect(way.at(-1)).toEqual(to);
      let turns = 0;
      let was: string | undefined;
      let at = from;
      for (const t of way) {
        expect(d2(t, at)).toBe(1);
        const heading = `${t[0] - at[0]},${t[1] - at[1]}`;
        if (was && was !== heading) turns++;
        [was, at] = [heading, t];
      }
      expect(turns).toBeLessThanOrEqual(1);
    }
  });

  test('a deer goes round a long wall to the one tree behind it, and starts again after it raised its head on the way', () => {
    const rows = field(41).map((row, y) => (y === 22 ? `${row.slice(0, 14)}${'#'.repeat(20)}${row.slice(34)}` : row));
    const map = grid(rows);
    const c = standing();
    const shelter = trees([20, 24]);
    for (let i = 0; i < 40; i++) {
      think(DEER, c, view(map, { anchorAt: HOME, tick: i * THINK_MS, rain: true, shelter, noises: i === 3 ? [{ at: [18, 20], r: 5 }] : [] }));
      if (i === 3) expect(c.state).toBe('ALERT');
      expect(map.open(c.at[0], c.at[1])).toBe(true);
    }
    expect(c.at).toEqual([20, 24]);
    expect(c.cover).toEqual([20, 24]);
  });

  test('a bird on the only tree of its roam goes up into it, seen to fly', () => {
    const c = standing();
    const v = { rain: true, shelter: trees([20, 20]) };
    thinks(CROW, c, 1, v);
    expect(c.trail).toEqual([[20, 19], [20, 20]]);
    expect([c.state, c.under ?? false]).toEqual(['ROOST', false]);
    thinks(CROW, c, 1, v, 1);
    expect(c.under).toBe(true);
  });

  test('a bird on the wing to its tree or down from it still turns away from a crash and from her', () => {
    for (const cover of [[32, 20] as Tile, undefined]) {
      for (const why of ['her', 'trunk'] as const) {
        // it has had her in its eye for five thinks: one more and it goes, as from the ground
        const c = standing({ at: [22, 20], state: 'ROOST', count: 5, way: airWay([22, 20], [32, 20], OPEN.open), ...(cover ? { cover } : {}) });
        think(CROW, c, view(OPEN, { anchorAt: HOME, rain: !!cover, shelter: trees([32, 20]),
          ...(why === 'her' ? { player: player([26, 20], 5) } : { noises: [{ at: [26, 20] as Tile, r: WILD.loud }] }) }));
        expect(c.state, `${why}, ${cover ? 'up' : 'down'}`).toBe('FLEE');
        expect(c.way).toBeUndefined();
      }
    }
  });

  test('one left on the wing when nobody was near is at its own place again, not where it flew', () => {
    const c = standing({ at: [24, 20], state: 'ROOST', way: [[26, 20], [25, 20]], cover: [26, 20] });
    settle(CROW, c, view(OPEN, { anchorAt: HOME }));
    expect(c.at).toEqual(HOME);
    expect([c.state, c.way, c.cover]).toEqual(['IDLE', undefined, undefined]);
    // in a flight too, when it was over water or a wall; over open ground it stands where it was
    for (const [land, at] of [[() => true, [24, 20]], [(x: number) => x < 22, HOME]] as [(x: number, y: number) => boolean, Tile][]) {
      const f = standing({ at: [24, 20], state: 'FLEE' });
      settle(CROW, f, view(OPEN, { anchorAt: HOME, lands: land }));
      expect([f.state, f.at]).toEqual(['IDLE', at]);
    }
  });

  test('her walking up puts each of them off its tree, and a trunk coming down does', () => {
    const shelter = trees([24, 20]);
    for (const kind of [DEER, RABBIT, CROW]) {
      for (const why of ['her', 'trunk'] as const) {
        const c = standing({ at: [24, 20], cover: [24, 20], ...(kind.shelters === 'up' ? { state: 'ROOST' as const, under: true } : {}) });
        let fled = false;
        for (let i = 0; i < 12 && !fled; i++) {
          think(kind, c, view(OPEN, { anchorAt: HOME, tick: i * THINK_MS, rain: true, shelter,
            ...(why === 'her' ? { player: player([27, 20], 5) } : { noises: [{ at: [27, 20] as Tile, r: WILD.loud }] }) }));
          fled = c.state === 'FLEE';
        }
        expect(fled, `${kind.id}, ${why}`).toBe(true);
        expect(c.under ?? false).toBe(false);
        expect(c.cover).toBeUndefined();
        expect(c.trail?.length).toBeGreaterThan(0);
      }
    }
  });

  test('a bird sleeps the night in the crown and comes down in the morning', () => {
    const c = standing({ at: [24, 20], cover: [24, 20], state: 'ROOST', under: true });
    thinks(CROW, c, 50, { hour: 23 }, 0, () => expect([c.state, c.under]).toEqual(['ROOST', true]));
    thinks(CROW, c, 12, { hour: 6 }, 50);
    expect(c.under).toBe(false);
    expect(c.state).not.toBe('ROOST');
  });

  test('one met in the rain is at its tree already', () => {
    for (const kind of [DEER, RABBIT, CROW]) {
      const c = standing();
      settle(kind, c, view(OPEN, { anchorAt: HOME, rain: true, shelter: trees([24, 20]) }));
      expect(c.at).toEqual([24, 20]);
      expect([c.state, !!c.under]).toEqual(kind.shelters === 'up' ? ['ROOST', true] : ['IDLE', false]);
    }
  });
});

const T0 = 1_100_000;  // ten in the morning of the first day
/** The places she stands so that every animal of the map is stepped from one of them. */
const PLACES: Tile[] = [[20, 14], [4, 10], [31, 8]];
const sense = (rain?: boolean): WildSense => ({ face: [0, 1], gait: 'still', asleep: true, ...(rain === undefined ? {} : { rain: rain ? SHELTER_RAIN : 0 }) });
const tileOf = (t: readonly number[]) => t[1]! * b.map.width + t[0]!;

function at(place: Tile, crowns?: number[], shut?: number[], roofs?: number[]): { s: State; w: WildWorld } {
  const r = step(b, newState(b, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.at = [place[0], place[1]];
  return { s: r.state, w: wildWorld(b, shut, undefined, crowns, roofs) };
}
function go(w: WildWorld, s: State, from: number, to: number, how: WildSense, each?: (ms: number) => void): void {
  for (let ms = from; ms < to; ms += b.params.wild.tick_ms) {
    wildStep(b, w, s, how, ms);
    each?.(ms);
  }
}
const sheltersOf = (a: WildAnimal) => wildKindOf(b, a.kind)?.shelters;
const minding = (w: WildWorld) => w.animals.filter((a) => a.stepped && sheltersOf(a));
/** The trees inside an animal's roam: the drawn ones where they are given, else the tiles of the grove. */
function treesOf(a: WildAnimal, crowns?: number[]): number {
  const spot = b.map.creatures!.spots[a.spot]!;
  const roam = wildKindOf(b, a.kind)!.roam;
  let n = 0;
  for (let y = 0; y < b.map.height; y++) for (let x = 0; x < b.map.width; x++) {
    if ((crowns ? crowns.includes(y * b.map.width + x) : tagAt(b.map, x, y) === 'grove') && d2([x, y], [spot.x, spot.y]) <= roam * roam) n++;
  }
  return n;
}

describe('the valley in the rain', () => {
  test('a tree can shelter a ground animal before it can hold a bird, and a felled roost is vacated', () => {
    const w = wildWorld(b);
    const deer = w.animals.find((a) => sheltersOf(a) === 'under')!;
    const bird = w.animals.find((a) => sheltersOf(a) === 'up')!;
    const seat = 5 * b.map.width + 7;
    deer.c.cover = [7, 5];
    bird.c.cover = [7, 5];
    bird.c.state = 'ROOST';
    bird.c.under = true;
    bird.stepped = true;
    wildTreeSeats(b, w, [seat], [seat]);
    expect(wildShown(bird)).toBe(false);
    wildTreeSeats(b, w, [seat], []);
    expect(deer.c.cover).toEqual([7, 5]);
    expect(bird.c.cover).toBeUndefined();
    expect(wildShown(bird)).toBe(true);
    wildTreeSeats(b, w, [], []);
    expect(deer.c.cover).toBeUndefined();
  });
  test('deer, hares, crows and sparrows mind it; trout and wolves do not', () => {
    const by = Object.fromEntries(Object.keys(b.map.creatures!.kinds).map((k) => [k, wildKindOf(b, k)?.shelters]));
    expect(by).toMatchObject({ 'core/roe': 'under', 'core/hare': 'under', 'core/crow': 'up', 'core/sparrow': 'up' });
    expect([by['core/trout'], by['core/wolf']]).toEqual([undefined, undefined]);
  });

  test.each(PLACES)('from %i,%i: each sets off in its own time within half a minute, and has a tree of its own', (x, y) => {
    const { s, w } = at([x, y]);
    go(w, s, T0, T0 + 20_000, sense(false));
    const off = new Map<number, number>();
    const start = T0 + 20_000;
    go(w, s, start, start + 60_000, sense(true), (ms) => {
      for (const a of minding(w)) if (a.c.cover && !off.has(a.spot)) off.set(a.spot, ms - start);
    });
    const housed = minding(w).filter((a) => treesOf(a) > 0);
    expect(housed.length).toBeGreaterThan(3);
    for (const a of housed) {
      expect(off.get(a.spot), `${a.kind} at spot ${a.spot}`).toBeLessThanOrEqual(RAIN_SPREAD_MS + 2 * THINK_MS);
      expect(a.c.at).toEqual(a.c.cover);
      expect(tagAt(b.map, a.c.at[0], a.c.at[1])).toBe('grove');
      expect(wildShown(a), 'a bird is out of sight, a deer and a hare are seen').toBe(sheltersOf(a) === 'under');
    }
    const seconds = new Set([...off.values()].map((ms) => Math.floor(ms / 1000)));
    expect(seconds.size, 'they do not all move in one second').toBeGreaterThan(Math.min(3, housed.length - 1));
    for (const how of ['under', 'up']) {
      const had = housed.filter((a) => sheltersOf(a) === how).map((a) => a.c.at.join());
      expect(new Set(had).size).toBe(had.length);
    }
    for (const a of minding(w)) if (treesOf(a) === 0) expect(a.c.cover).toBeUndefined();

    const after = start + 60_000;
    go(w, s, after, after + RAIN_SPREAD_MS + 8_000, sense(false));
    for (const a of minding(w)) {
      expect(a.c.cover, `${a.kind} at spot ${a.spot}`).toBeUndefined();
      expect(wildShown(a)).toBe(true);
    }
  });

  test('a light rain moves none of them, however long it falls; one that swells and slackens moves them once, and they stay to the last drop', () => {
    const { s, w } = at([20, 14]);
    const falls = (rain: number): WildSense => ({ ...sense(), rain });
    go(w, s, T0, T0 + 120_000, falls(SHELTER_RAIN - 1));
    expect(minding(w).filter((a) => a.c.cover || a.c.state === 'ROOST')).toEqual([]);

    let [t, turns, was] = [T0 + 120_000, 0, false];
    const homes = new Map<number, string>();
    for (const [ms, rain] of [[40_000, SHELTER_RAIN], [20_000, 650], [60_000, SHELTER_RAIN - 1], [30_000, 900], [60_000, 1]] as const) {
      go(w, s, t, t + ms, falls(rain), () => {
        if (!!w.rain?.on !== was) turns++;
        was = !!w.rain?.on;
      });
      t += ms;
      for (const a of minding(w)) if (a.c.cover) {
        expect(a.c.at.join(), `${a.kind} at spot ${a.spot} in a rain of ${rain}`).toBe(homes.get(a.spot) ?? a.c.at.join());
        homes.set(a.spot, a.c.at.join());
      } else expect(homes.has(a.spot)).toBe(false);
    }
    expect([turns, homes.size > 5]).toEqual([1, true]);
    go(w, s, t, t + RAIN_SPREAD_MS + 8_000, falls(0));
    expect(minding(w).filter((a) => a.c.cover)).toEqual([]);
  });

  test('its time is fixed by the animal: the same rain moves the same animals at the same moment', () => {
    const runs = [0, 1].map(() => {
      const { s, w } = at([20, 14]);
      go(w, s, T0, T0 + 5_000, sense(false));
      go(w, s, T0 + 5_000, T0 + 45_000, sense(true));
      return JSON.stringify(w);
    });
    expect(runs[0]).toBe(runs[1]);
  });

  test('every tree the land draws counts, in the grove, the meadow or over the water, and no other; a sparrow never stands on a tree the land shuts', () => {
    const tag = (i: number) => tagAt(b.map, i % b.map.width, Math.floor(i / b.map.width));
    const tiles = Array.from({ length: b.map.width * b.map.height }, (_, i) => i);
    const rnd = lcg(74);
    const crowns = tiles.filter((i) => rnd(tag(i) === 'grove' ? 3 : 12) === 0);
    const shut = tiles.filter((i) => (crowns.includes(i) ? rnd(4) === 0 : tag(i) === 'grove'));
    const had = new Set<string | undefined>();
    for (const place of PLACES) {
      const { s, w } = at(place, crowns, shut);
      const stood = (ms: number) => {
        if (ms % THINK_MS) return;  // each animal thinks once in this time
        for (const a of minding(w)) {
          if (a.c.cover) {
            expect(crowns).toContain(tileOf(a.c.cover));
            had.add(tag(tileOf(a.c.cover)));
            if (sheltersOf(a) === 'under') expect(walkableFor(b)(a.c.at[0], a.c.at[1], s.player), `${a.kind} ${a.spot} at ${a.c.at.join()}`).toBe(true);
          }
          else if (a.kind === 'core/sparrow' && a.c.state !== 'FLEE' && a.c.state !== 'ROOST' && a.c.anchor !== `core/sparrow@${a.c.at.join()}`) {
            expect(shut.includes(tileOf(a.c.at)), `sparrow ${a.spot} at ${a.c.at.join()}, ${ms - T0} ms`).toBe(false);
            expect(walkableFor(b)(a.c.at[0], a.c.at[1], s.player)).toBe(true);
          }
        }
      };
      go(w, s, T0, T0 + 10_000, sense(false), stood);
      go(w, s, T0 + 10_000, T0 + 70_000, sense(true), stood);
      expect(minding(w).some((a) => a.c.cover)).toBe(true);
      for (const a of minding(w)) if (treesOf(a, crowns) === 0) expect(a.c.cover).toBeUndefined();
      go(w, s, T0 + 70_000, T0 + 130_000, sense(false), stood);
    }
    expect(had.has('grove') && had.has('meadow')).toBe(true);
  });

  test('on a land that draws no tree each stays as it is, the grove round it included', () => {
    const runs = [true, false].map((rain) => {
      const { s, w } = at([20, 14], []);
      go(w, s, T0, T0 + 10_000, sense(false));
      go(w, s, T0 + 10_000, T0 + 70_000, sense(rain));
      return minding(w).map(({ c: { coverAfter: _, ...c } }) => c);
    });
    expect(runs[0]!.length).toBeGreaterThan(5);
    expect(runs[0]).toEqual(runs[1]);
  });

  test('a trunk coming down in the rain puts the birds out of the crowns near it, and they go up again', () => {
    const { s, w } = at([20, 14]);
    go(w, s, T0, T0 + 60_000, sense(true));
    const bird = minding(w).find((a) => sheltersOf(a) === 'up' && a.c.cover)!;
    expect(wildShown(bird)).toBe(false);
    wildNoise(w, bird.c.at, T0 + 60_000);
    let fled = false;
    go(w, s, T0 + 60_000, T0 + 62_000, sense(true), () => { fled ||= bird.c.state === 'FLEE' && wildShown(bird); });
    expect(fled).toBe(true);
    let up = false;
    go(w, s, T0 + 62_000, T0 + 200_000, sense(true), () => { up ||= bird.c.state === 'ROOST' && !!bird.c.under; });
    expect(up).toBe(true);
  });

  test('she comes to the valley in the rain: they are at their trees from the first step', () => {
    const { s, w } = at([20, 14]);
    go(w, s, T0, T0 + THINK_MS + 100, sense(true));
    for (const a of minding(w)) if (treesOf(a) > 0) expect(a.c.at, `${a.kind} at spot ${a.spot}`).toEqual(a.c.cover);
  });

  test('with no rain nothing is different, whether the caller speaks of it or not', () => {
    const runs = [undefined, false].map((rain) => {
      const { s, w } = at([20, 14]);
      go(w, s, T0, T0 + 120_000, sense(rain));
      return JSON.stringify(w);
    });
    expect(runs[0]).toBe(runs[1]);
    expect(runs[0]).not.toMatch(/"(cover|coverAfter|way|rain)"/);
  });

  test('everything it keeps is a whole number, so the world is the same on every machine', () => {
    const { s, w } = at([4, 10]);
    const whole = (v: unknown): void => {
      if (typeof v === 'number') expect(Number.isInteger(v)).toBe(true);
      else if (v && typeof v === 'object') Object.values(v).forEach(whole);
    };
    go(w, s, T0, T0 + 60_000, sense(true), (ms) => ms % 5_000 === 0 && whole(w));
    go(w, s, T0 + 60_000, T0 + 100_000, sense(false), (ms) => ms % 5_000 === 0 && whole(w));
  });
});

describe('a bird on a roof', () => {
  const roof = trees([24, 20]);
  /** Thinks until the bird sits on the roof; the think after it. */
  const up = (c: Creature): number => {
    for (let i = 0; i < 4000; i++) {
      think(CROW, c, view(OPEN, { anchorAt: HOME, tick: i * THINK_MS, roof }));
      if (c.roof && !c.way?.length) return i + 1;
    }
    throw new Error('it never went up');
  };

  test('goes up now and then on a dry day, sits in sight for its stay, and flies down again', () => {
    const c = standing();
    const from = up(c);
    expect(c.at).toEqual([24, 20]);
    let sat = 0;
    let i = from;
    for (; c.roof; i++) {
      expect(c.under).toBeFalsy();
      think(CROW, c, view(OPEN, { anchorAt: HOME, tick: i * THINK_MS, roof }));
      sat++;
    }
    expect(sat).toBeGreaterThanOrEqual(WILD.roofStay);
    expect(sat).toBeLessThanOrEqual(WILD.roofStay + WILD.roofMore);
    thinks(CROW, c, 8, {}, i);
    expect(c.state).not.toBe('ROOST');
    expect(c.at).not.toEqual([24, 20]);
  });

  test('someone walking right under it does not put it up, a loud noise does', () => {
    const c = standing();
    const from = up(c);
    thinks(CROW, c, 10, { roof, player: player([24, 21], 5) }, from);
    expect([c.state, c.roof, c.at]).toEqual(['ROOST', true, [24, 20]]);
    thinks(CROW, c, 1, { roof, noises: [{ at: [24, 22], r: 12 }] }, from + 10);
    expect([c.state, c.roof]).toEqual(['FLEE', undefined]);
  });

  test('rain and its night bring it down, and in the rain none goes up', () => {
    for (const over of [{ rain: true }, { hour: 23 }]) {
      const c = standing();
      const from = up(c);
      thinks(CROW, c, 1, { roof, ...over }, from);
      expect(c.roof).toBeUndefined();
    }
    const c = standing();
    thinks(CROW, c, 2000, { roof, rain: true }, 0, () => expect(c.roof).toBeUndefined());
  });

  test('a land that names no roof changes no draw, and an animal that does not fly never goes up', () => {
    const [bare, far] = [standing(), standing()];
    thinks(CROW, bare, 500, {});
    thinks(CROW, far, 500, { roof: trees([20 + CROW.roam + 1, 20]) });
    expect(far).toEqual(bare);
    const deer = standing();
    thinks(DEER, deer, 1000, { roof }, 0, () => expect(deer.roof).toBeUndefined());
  });

  test('in the valley a roof holds one bird a seat, and some bird of the town goes up in a morning', () => {
    const seats = ([[14, 9], [13, 9]] as Tile[]).map(tileOf);
    const { s, w } = at([20, 14], undefined, undefined, seats);
    let went = 0;
    go(w, s, T0, T0 + 600_000, sense(), () => {
      const on = w.animals.filter((a) => a.stepped && a.c.roof).map((a) => tileOf(a.c.cover!));
      expect(new Set(on).size).toBe(on.length);
      for (const t of on) expect(seats).toContain(t);
      went = Math.max(went, on.length);
    });
    expect(went).toBeGreaterThan(0);
  });

  /** The valley with a roof, stepped until a bird has set off for it, or sits on it. */
  const withOneUp = () => {
    const { s, w } = at([20, 14], undefined, undefined, ([[14, 9], [13, 9]] as Tile[]).map(tileOf));
    let ms = T0;
    for (; !w.animals.some((a) => a.c.roof); ms += b.params.wild.tick_ms) {
      if (ms > T0 + 600_000) throw new Error('none went up');
      wildStep(b, w, s, sense(), ms);
    }
    return { s, w, ms, bird: w.animals.find((a) => a.c.roof)! };
  };

  test('from the first moment of a hard rain none sets off for a roof, before its own time to mind the rain too', () => {
    // the rain starts at many moments, so an idle beat that would have gone up ends inside the half minute
    let dry = 0;
    for (let n = 0; n < 20; n++) {
      const start = T0 + n * 30_000;
      for (const wet of [false, true]) {
        const { s, w } = at([20, 14], undefined, undefined, ([[14, 9], [13, 9]] as Tile[]).map(tileOf));
        go(w, s, start - 10_000, start, sense(false));
        const before = new Set(w.animals.filter((a) => a.c.roof));
        go(w, s, start, start + RAIN_SPREAD_MS, sense(wet), () => {
          for (const a of w.animals) if (a.c.roof && !before.has(a)) { before.add(a); if (wet) throw new Error(`${a.kind} at spot ${a.spot} went up in the rain`); dry++; }
        });
      }
    }
    expect(dry, 'the same moments send some up on a dry day').toBeGreaterThan(0);
  });

  test('a bird that is no longer stepped gives its seat back and stands at its anchor', () => {
    const { s, w, ms, bird } = withOneUp();
    const spot = b.map.creatures!.spots[bird.spot]!;
    s.player.preyReturns = { ...s.player.preyReturns, [bird.c.anchor]: ms + 60_000 };
    wildStep(b, w, s, sense(), ms);
    expect(bird.stepped).toBe(false);
    expect([bird.c.roof, bird.c.cover, bird.c.way, bird.c.state]).toEqual([undefined, undefined, undefined, 'IDLE']);
    expect(bird.c.at).toEqual([spot.x, spot.y]);
  });
});
