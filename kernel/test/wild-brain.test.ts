/** The wild brain (HUNTING 2 and 3): the noticing count and the ten states, one think step at a time. */
import { describe, expect, test } from 'vitest';

import { settle, stepsToMove, think, threshold, tierState } from '../src/wild/brain';
import { d2 } from '../src/wild/senses';
import { type Creature, type Tile, type WildView, THINK_MS, WILD, awake } from '../src/wild/types';
import { BOAR, HARE, NOISE, NOON, ROE, WOLF, creature, field, grid, lcg, player, view } from './wild-fixtures';

const OPEN = grid(field(41));
/** A hare that runs on the ground, so a flight is not cut short by its burrow under its feet. */
const RUNNER = { ...HARE, flight: 'ground' as const };
const HOME: [number, number] = [20, 20];

function hare(over: Partial<Creature> = {}): Creature {
  return creature({ at: [20, 20], anchor: 'core/hare@20,20', ...over });
}

function at(over: Partial<WildView> = {}): WildView {
  return view(OPEN, { anchorAt: HOME, ...over });
}

describe('wander routes', () => {
  const oneTile = { walk: THINK_MS, run: 95, sneak: 380 };

  test('a roe takes the more direct of equal-length steps in every quadrant', () => {
    const cases: [Tile, Tile][] = [
      [[26, 18], [21, 20]], [[26, 22], [21, 20]],
      [[14, 18], [19, 20]], [[14, 22], [19, 20]],
      [[22, 14], [20, 19]], [[18, 14], [20, 19]],
      [[22, 26], [20, 21]], [[18, 26], [20, 21]],
    ];
    const firstSteps = cases.map(([target]) => {
      const c = hare({ state: 'WANDER', target: [...target] });
      think(ROE, c, at({ pace: oneTile }));
      return c.trail?.[0];
    });
    expect(firstSteps).toEqual(cases.map(([, expected]) => expected));
  });

  test('equal-length steps equally close to the target can take either axis', () => {
    const firstSteps = [0, 1].map((draw) => {
      const c = hare({ state: 'WANDER', target: [24, 16] });
      think(ROE, c, at({ pace: oneTile, rand: () => draw }));
      return c.trail?.[0];
    });
    expect(firstSteps).toEqual(expect.arrayContaining([[20, 19], [21, 20]]));
  });
});

describe('the noticing count', () => {
  test('threshold by distance', () => {
    expect(threshold(36, 6)).toBe(3);
    expect(threshold(10, 6)).toBe(3);
    expect(threshold(9, 6)).toBe(2);
    expect(threshold(5, 6)).toBe(2);
    expect(threshold(4, 6)).toBe(1);
    expect(threshold(0, 6)).toBe(1);
  });

  test('head-down mover is never noticed in the outer half', () => {
    // a hare that only grazes, a player at d2 29 in front (outer half of 6): sneaks while the head is
    // down, stands still while it is up. The head-up beat is 2 steps and the outer half needs 3.
    const grazer = { ...HARE, weights: { idle: 0, graze: 100, wander: 0 } };
    const run = (gaitDown: number) => {
      const c = hare({ state: 'GRAZE', up: 0, left: 5, beats: 3 });
      let spot = 0;
      const spots = [
        [25, 22],
        [25, 18],
      ] as const;
      for (let i = 0; i < 200; i++) {
        const down = c.state === 'GRAZE' && !c.up;
        if (down) spot = 1 - spot;
        const out = think(grazer, c, at({ tick: i * THINK_MS, player: player(spots[spot]!, down ? gaitDown : NOISE.still) }));
        if (out.events.some((e) => e.e === 'alert')) return i;
        expect(c.count).toBeLessThan(3);
      }
      return -1;
    };
    expect(run(NOISE.sneak)).toBe(-1);
    // the same dance at a walk is heard (5 + 2 = 7 tiles) and the count runs on
    expect(run(NOISE.walk)).toBeGreaterThanOrEqual(0);
  });

  test('a blank step resets the count', () => {
    const c = hare({ left: 100 });
    const seen = at({ player: player([25, 22], NOISE.still) });
    think(HARE, c, seen);
    think(HARE, c, seen);
    expect(c.count).toBe(2);
    think(HARE, c, at());
    expect(c.count).toBe(0);
    think(HARE, c, seen);
    expect(c.count).toBe(1);
    expect(c.state).toBe('IDLE');
  });

  test('alert then flee, alert then calm', () => {
    const near = at({ player: player([22, 20], NOISE.still) });
    const c = hare({ left: 100 });
    expect(think(RUNNER, c, near).events).toEqual([{ e: 'alert', id: 1 }]);
    expect(c.state).toBe('ALERT');
    expect(c.face).toEqual([1, 0]);
    think(RUNNER, c, near);
    think(RUNNER, c, near);
    expect(c.state).toBe('ALERT');
    expect(think(RUNNER, c, near).events).toEqual([{ e: 'flee', id: 1 }]);
    expect(c.state).toBe('FLEE');
    expect(c.from).toEqual([20, 20]);

    const d = hare({ left: 100 });
    think(HARE, d, near);
    for (let i = 0; i < 3; i++) think(HARE, d, at());
    expect(d.state).toBe('ALERT');
    expect(think(HARE, d, at()).events).toEqual([{ e: 'calm', id: 1 }]);
    expect(d.state).toBe('IDLE');
  });

  test('a run of 8 skips to the tier state', () => {
    // a hare away from its burrow (at its burrow it would go straight in)
    const c = hare({ left: 100, at: [24, 20] });
    // run noise 8 + ear 2 heard at 10 tiles, behind the hare
    const out = think(HARE, c, at({ anchorAt: [36, 36], player: player([15, 20], NOISE.run) }));
    expect(out.events.map((e) => e.e)).toEqual(['flee']);
    expect(c.from).toEqual([24, 20]);
    expect((c.at[0] - 15) ** 2 + (c.at[1] - 20) ** 2).toBeGreaterThanOrEqual(10 * 10);
    // so does a hit, and another kind's alarm of 8 or more
    const h = hare({ left: 100, at: [24, 20] });
    expect(think(HARE, h, at({ anchorAt: [36, 36], player: player([30, 30], NOISE.still), hit: true })).events).toEqual([{ e: 'flee', id: 1 }]);
    const a = hare({ left: 100, at: [24, 20] });
    expect(think(HARE, a, at({ anchorAt: [36, 36], noises: [{ at: [26, 20], r: 8 }] })).events).toEqual([{ e: 'flee', id: 1 }]);
    // a softer alarm within its ear only puts it on ALERT, facing the sound (question 5 default A)
    const s = hare({ left: 100 });
    const quietOut = think(HARE, s, at({ noises: [{ at: [20, 25], r: 5 }] }));
    expect(s.state).toBe('ALERT');
    expect(s.face).toEqual([0, 1]);
    expect(quietOut.alarm).toBeUndefined();
  });

  test('a defender only bluffs before the fight', () => {
    const boar = hare({ anchor: 'core/boar@20,20' });
    const close = at({ player: player([21, 20], NOISE.run) });
    for (let i = 0; i < 50; i++) {
      think(BOAR, boar, close);
      expect(boar.state).toBe('ALERT');
    }
    expect(tierState(BOAR)).toBe('ALERT');
    expect(tierState(BOAR, true)).toBe('DEFEND');
    expect(tierState(WOLF)).toBe('ALERT');
    expect(tierState(WOLF, true)).toBe('STALK');
    // the code path exists behind the fight
    const later = hare({ anchor: 'core/boar@20,20' });
    think(BOAR, later, { ...close, fight: true });
    expect(later.state).toBe('DEFEND');
  });

  test('an alert tell makes the kind\'s alarm noise', () => {
    const roe = hare({ anchor: 'core/roe@20,20' });
    const out = think(ROE, roe, at({ player: player([21, 20], NOISE.still) }));
    expect(out.alarm).toBe(4);
  });

  test('idle lasts 2 to 6, graze 4 to 12 head-down', () => {
    const idle = new Set<number>();
    const graze = new Set<number>();
    for (let id = 1; id <= 4; id++) {
      const c = hare({ id });
      for (let i = 0; i < 1000; i++) {
        const before = { state: c.state, up: c.up ?? 0 };
        think(HARE, c, at({ tick: i * THINK_MS }));
        if (c.state === 'IDLE' && before.state !== 'IDLE') idle.add(c.left);
        if (c.state === 'GRAZE' && !c.up && (before.state !== 'GRAZE' || before.up === 1)) graze.add(c.left);
        expect(Math.max(Math.abs(c.at[0] - 20), Math.abs(c.at[1] - 20))).toBeLessThanOrEqual(HARE.roam);
      }
    }
    expect([...idle].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6]);
    expect([...graze].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  test('pace is integer with carried credit', () => {
    const c = hare();
    expect([1, 2, 3, 4, 5].map(() => stepsToMove(c, 190))).toEqual([4, 4, 4, 4, 5]);
    expect(c.credit).toBe(10);
    const r = hare();
    // 95 ms a tile: 8 tiles and 40 ms carried each think, so every third think or so runs 9
    expect([1, 2, 3].map(() => stepsToMove(r, 95))).toEqual([8, 8, 9]);
    expect(r.credit).toBe(25);
    const s = hare();
    expect([1, 2].map(() => stepsToMove(s, 380))).toEqual([2, 2]);
    expect(s.credit).toBe(80);
  });

  test('the same inputs give the same creature', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = lcg(seed);
      const a = hare();
      const b = structuredClone(a);
      for (let i = 0; i < 400; i++) {
        const gait = [NOISE.still, NOISE.sneak, NOISE.walk, NOISE.run][r(4)]!;
        const v = at({ tick: i * THINK_MS, hour: 4 + r(20), player: r(3) ? player([10 + r(21), 10 + r(21)], gait) : undefined });
        const oa = think(HARE, a, v);
        const ob = think(HARE, b, v);
        expect(ob).toEqual(oa);
        expect(b).toEqual(a);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
      }
    }
  });
});

describe('the states', () => {
  test('the hours window wraps midnight', () => {
    expect(awake(WOLF, 4)).toBe(true);
    expect(awake(WOLF, 21)).toBe(true);
    expect(awake(WOLF, 5)).toBe(false);
    expect(awake(WOLF, 12)).toBe(false);
    expect(awake(HARE, 4)).toBe(false);
    expect(awake(HARE, 19)).toBe(true);
    expect(awake(HARE, 20)).toBe(false);
    expect(awake(HARE, 21)).toBe(false);
    expect(awake(BOAR, 3)).toBe(true);
  });

  test('out of hours a hare walks home and goes under; it comes out at its hour', () => {
    const c = hare({ at: [24, 20], state: 'WANDER', target: [26, 20] });
    think(HARE, c, at({ hour: 23 }));
    expect(c.state).toBe('RETURN');
    for (let i = 0; i < 5 && !c.under; i++) think(HARE, c, at({ hour: 23 }));
    expect(c.under).toBe(true);
    expect(c.at).toEqual(HOME);
    // under, it is not sensed and senses nothing but a walk's hearing of the mouth
    expect(think(HARE, c, at({ hour: 23, player: player([21, 20], NOISE.run) })).events).toEqual([]);
    const out = think(HARE, c, at({ hour: 6 }));
    expect(out.events).toEqual([{ e: 'out', id: 1 }]);
    expect(c.under).toBe(false);
  });

  test('a burrower in its den stays in while a player is within a walk of the mouth', () => {
    const c = hare({ under: true, state: 'SLEEP', left: 8 });
    const watched = at({ player: player([26, 20], NOISE.still) });
    for (let i = 0; i < 30; i++) expect(think(HARE, c, watched).events).toEqual([]);
    expect(c.left).toBe(8);
    for (let i = 0; i < 7; i++) expect(think(HARE, c, at({ player: player([28, 20], NOISE.still) })).events).toEqual([]);
    expect(think(HARE, c, at()).events).toEqual([{ e: 'out', id: 1 }]);
  });

  test('a flight ends at sight + 4; a kind that looks back stops and turns first', () => {
    const roe = creature({ id: 3, at: [20, 20], anchor: 'core/roe@20,20', left: 100 });
    const threat = player([18, 20], NOISE.run);
    think(ROE, roe, at({ player: threat }));
    expect(roe.state).toBe('FLEE');
    let steps = 0;
    while (steps < WILD.fleeMax && roe.state === 'FLEE') {
      steps += 1;
      think(ROE, roe, at({ tick: steps * THINK_MS, player: player([18, 20], NOISE.still) }));
    }
    expect(steps).toBeLessThan(WILD.fleeMax);
    expect(roe.state).toBe('ALERT');
    expect(roe.back).toBe(true);
    expect((roe.at[0] - 18) ** 2 + (roe.at[1] - 20) ** 2).toBeGreaterThanOrEqual(12 * 12);
    expect(roe.avoidUntil).toBeGreaterThan(0);
    think(ROE, roe, at({ tick: 20 * THINK_MS }));
    think(ROE, roe, at({ tick: 21 * THINK_MS }));
    expect(['WANDER', 'IDLE']).toContain(roe.state);
  });

  test('a cornered roe does not wait in place: with no way out it turns and looks at once', () => {
    const bank = '~~~~~~~~~~~~~~~~';
    const map = grid([...Array<string>(9).fill(bank), '~~.............~', bank]);
    const start = [2, 9] as const;
    const roe = creature({ at: [...start], anchor: 'core/roe@2,9' });
    const watched = (steps: number, threat: Tile = [5, 9]) =>
      view(map, { anchorAt: start, tick: steps * THINK_MS, player: player(threat, NOISE.still) });
    const fled = (out: { events: { e: string }[] }) => out.events.some((e) => e.e === 'flee');
    let tick = 0;
    while (tick < 6 && !fled(think(ROE, roe, watched(tick)))) tick++;
    expect(tick).toBeLessThan(6);
    expect(roe).toMatchObject({ at: start, state: 'ALERT', back: true, face: [1, 0], since: tick * THINK_MS });
    expect(roe.avoidUntil).toBe((tick + WILD.avoidSteps) * THINK_MS);

    const kin = [creature({ id: 2, at: [3, 9], state: 'FLEE', src: [5, 9] })];
    const next = watched(++tick);
    expect(think(ROE, roe, { ...next, kin }).events).toEqual([]);
    expect(roe.state).toBe('ALERT');
    const renewed = structuredClone(roe);
    expect(think(ROE, renewed, { ...next, hit: true }).events).toEqual([{ e: 'flee', id: roe.id }]);
    for (let i = 0; i < WILD.avoidSteps + WILD.alertMore; i++) expect(fled(think(ROE, roe, watched(++tick)))).toBe(false);
    expect(fled(think(ROE, roe, watched(tick + 1, [4, 9])))).toBe(true);
  });

  test('a roe caught in a dead end bolts out past the player in the same think, with two tiles of clearance', () => {
    const bank = '~~~~~~~~~~~~~~~~~~';
    const map = grid([bank, bank, '~~~~.~~~~~~~~~~~~~', bank, '~~...............~', bank]);
    const start = [2, 4] as const;
    const threat = [4, 2] as const;
    const roe = creature({ at: [...start], anchor: 'core/roe@2,4' });
    const watched = (steps: number, noise: number = NOISE.still) =>
      view(map, { anchorAt: start, tick: steps * THINK_MS, player: player(threat, noise) });
    think(ROE, roe, watched(0, NOISE.run));
    const trail = roe.trail ?? [];
    expect(roe.state).toBe('FLEE');
    expect(trail).toContainEqual([4, 4]);
    think(ROE, roe, watched(1));
    expect(roe).toMatchObject({ state: 'ALERT', back: true });
    expect(d2(roe.at, threat)).toBeGreaterThanOrEqual((ROE.sight + WILD.fleeExtra) ** 2);
    for (const t of [...trail, ...(roe.trail ?? [])]) {
      expect(map.open(...t)).toBe(true);
      expect(d2(t, threat)).toBeGreaterThanOrEqual(4);
    }
  });

  describe('a burrower startled at its den', () => {
    const threat: Tile = [18, 20];
    /** the shipped walk and run: 3 or 4 tiles a think */
    const PACE = { walk: 406, run: 203, sneak: 812 };
    /** Thinks one hare, startled at its den by a run two tiles off, until it is under; each think's tiles apart. */
    function startled(id = 1, map = OPEN, from: Tile = threat) {
      const c = hare({ id, left: 100 });
      const thinks: Tile[][] = [];
      for (let i = 0; i < 10 && !c.under; i++) {
        think(HARE, c, view(map, { anchorAt: HOME, tick: i * THINK_MS, pace: PACE, player: player(from, i ? NOISE.still : NOISE.run) }));
        thinks.push(c.trail ?? []);
      }
      return { c, thinks, tiles: thinks.flat() };
    }

    test('it dashes away before it goes to ground, and is hidden only in a think in which it has not moved', () => {
      const { c, thinks, tiles } = startled();
      expect(c).toMatchObject({ under: true, state: 'SLEEP', left: WILD.denStay });
      expect(thinks.length).toBeGreaterThanOrEqual(3);
      expect(thinks.at(-1)).toEqual([]);
      // every think it is seen in runs at the full pace, the last one too
      for (const t of thinks.slice(0, -1)) expect(t.length).toBeGreaterThanOrEqual(3);
      expect(tiles.length).toBeGreaterThanOrEqual(WILD.dash);
      expect(tiles.length).toBeLessThan(WILD.dash + WILD.dashMore + 4);
      let last = d2(HOME, threat);
      for (const t of tiles) {
        expect(d2(t, threat)).toBeGreaterThanOrEqual(last);
        last = d2(t, threat);
      }
    });

    test('its dash has a wide turn to either side, and not always the same length', () => {
      const runs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((id) => startled(id, OPEN, [20, 22]).tiles);
      // the threat is south, so a straight dash keeps to its column; the turn leaves it two tiles to the east or the west
      const sides = new Set(runs.map((tiles) => tiles.at(-1)![0] - HOME[0]));
      expect(sides).toEqual(new Set([-WILD.turnTiles, WILD.turnTiles]));
      expect(new Set(runs.map((tiles) => tiles.length)).size).toBeGreaterThan(1);
    });

    test('with no way out it drops flat where it is', () => {
      const rows = field(41).map((row, y) => (y === 20 ? `${'~'.repeat(20)}.${'~'.repeat(20)}` : y === 19 || y === 21 ? `${row.slice(0, 20)}~${row.slice(21)}` : row));
      const { c, thinks } = startled(1, grid(rows));
      expect(thinks).toEqual([[]]);
      expect(c).toMatchObject({ at: HOME, under: true });
    });

    test('one flushed out of its den runs on in the open', () => {
      const c = hare({ under: true, state: 'SLEEP', flushed: [23, 20] });
      think(HARE, c, at({ player: player(threat, NOISE.still) }));
      expect(c.state).toBe('FLEE');
      expect(c.under).toBe(false);
      expect(c.dash).toBeUndefined();
    });
  });

  test('behind the fight: a hunter stalks, chases at the walk and goes home past its leash', () => {
    const wolf = creature({ id: 7, at: [20, 20], anchor: 'core/wolf@20,20', left: 100 });
    let px = 27;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const before = wolf.at;
      think(WOLF, wolf, at({ hour: 22, fight: true, tick: i * THINK_MS, player: player([px, 20], NOISE.walk, [1, 0]) }));
      seen.add(wolf.state);
      if (wolf.state === 'CHASE') {
        expect(Math.abs(wolf.at[0] - before[0]) + Math.abs(wolf.at[1] - before[1])).toBeLessThanOrEqual(5);
        px += 5;
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['ALERT', 'STALK', 'CHASE', 'RETURN']));
    expect((wolf.at[0] - 20) ** 2 + (wolf.at[1] - 20) ** 2).toBeLessThanOrEqual((7 + 5) ** 2);
  });

  test('a stray past its roam walks home by day', () => {
    // 17 tiles out at noon: no WANDER tile lies inside the roam, so it returns to the anchor
    const c = hare({ at: [37, 20], left: 2 });
    const states = new Set<string>();
    let i = 0;
    for (; i < 300 && (c.at[0] - 20) ** 2 + (c.at[1] - 20) ** 2 > RUNNER.roam ** 2; i++) {
      think(RUNNER, c, at({ tick: i * THINK_MS }));
      states.add(c.state);
    }
    expect((c.at[0] - 20) ** 2 + (c.at[1] - 20) ** 2).toBeLessThanOrEqual(RUNNER.roam ** 2);
    expect(states.has('RETURN')).toBe(true);
    expect(i).toBeLessThan(300);
  });

  test('after a flight from the roam edge it is back inside its roam before nightfall', () => {
    const big = grid(field(81));
    const home: [number, number] = [40, 40];
    const look = (over: Partial<WildView> = {}) => view(big, { anchorAt: home, ...over });
    const roe = creature({ id: 3, at: [52, 40], anchor: 'core/roe@40,40', left: 100 });
    think(ROE, roe, look({ player: player([48, 40], NOISE.run) }));
    expect(roe.state).toBe('FLEE');
    let far = 0;
    // noon to 22 is far longer than 400 thinks; the walk home takes a few dozen
    for (let i = 1; i <= 400; i++) {
      think(ROE, roe, look({ tick: i * THINK_MS }));
      far = Math.max(far, (roe.at[0] - 40) ** 2 + (roe.at[1] - 40) ** 2);
    }
    expect(far).toBeGreaterThan(ROE.roam ** 2);
    expect((roe.at[0] - 40) ** 2 + (roe.at[1] - 40) ** 2).toBeLessThanOrEqual(ROE.roam ** 2);
  });

  test('out of hours a far anchor is reached by straight steps; a walled-off one is never gone under short of', () => {
    // 35 tiles out, past the path box: straight steps take it home and it goes under on the anchor
    const big = grid(field(81));
    const far = creature({ at: [45, 40], anchor: 'core/hare@10,40' });
    const night = view(big, { anchorAt: [10, 40], hour: 23 });
    for (let i = 0; i < 30 && !far.under; i++) think(HARE, far, night);
    expect(far.under).toBe(true);
    expect(far.at).toEqual([10, 40]);
    // a den inside a ring of wall: it walks up to the wall and keeps trying, it does not go under there
    const ring = grid(field(41).map((row, y) => [...row].map((ch, x) => (Math.max(Math.abs(x - 20), Math.abs(y - 20)) === 2 ? '#' : ch)).join('')));
    const shut = creature({ at: [25, 20], anchor: 'core/hare@20,20' });
    const late = view(ring, { anchorAt: HOME, hour: 23 });
    for (let i = 0; i < 20; i++) think(HARE, shut, late);
    expect(shut).toMatchObject({ state: 'RETURN', at: [23, 20] });
    expect(shut.under).toBeFalsy();
    // awake, a walled-off walk home stands at IDLE instead
    think(HARE, shut, view(ring, { anchorAt: HOME, hour: NOON }));
    expect(shut.state).toBe('IDLE');
  });

  test('a long gap settles to the rest pose', () => {
    const c = hare({ at: [40, 40], state: 'FLEE', src: [30, 30] });
    settle(HARE, c, at({ hour: 12 }));
    expect(c).toMatchObject({ state: 'IDLE', at: HOME, under: false, count: 0 });
    settle(HARE, c, at({ hour: 23 }));
    expect(c).toMatchObject({ state: 'SLEEP', at: HOME, under: true });
  });
});
