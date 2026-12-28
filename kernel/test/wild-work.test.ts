/**
 * The noise of work reaches the animals (public #2009): a blow of an axe or a pick lifts a head once, the trunk or the rock coming
 * down sends them off as a thrown stone does. First one animal on an open field, then every tree and rock of the shipped map.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type WildAnimal, type WildSense, type WildWorld, newState, resourceKind, resourceOf, step, tagAt, walkableFor, wildBlow, wildKindOf, wildNoise, wildShown, wildStep, wildWorld } from '../src';
import { think } from '../src/wild/brain';
import { d2 } from '../src/wild/senses';
import { type Creature, type Noise, type Tile, type WildKind, type WildView, THINK_MS, WILD } from '../src/wild/types';
import { HARE, ROE, WOLF, creature, field, grid, lcg, player, view } from './wild-fixtures';
import params from '../../content/core/params.json';
import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
beforeAll(() => { b = loadBundle(); });

const OPEN = grid(field(41));
const HOME: Tile = [20, 20];
/** A crow's senses: hears a noise as far as it carries, flies, calls and looks back. */
const CROW: WildKind = { ...ROE, id: 'core/crow', sight: 7, ear: 0, flight: 'fly', group: 'flock', alarm: 5, hours: [5, 20], small: true };
const KINDS = [ROE, HARE, CROW];
/** What a blow can be set to (content/core/params.json `wild.work_noise`). */
const { value: BLOW, max: LOUDEST_BLOW } = params.params.wild.work_noise;

const blow = (at: Tile, r = BLOW): Noise => ({ at, r, work: true });
/** An animal that stands still between its reactions, so what moves it is the noise. */
const calm = (over: Partial<Creature> = {}) => creature({ at: [20, 20], anchor: 'core/x@20,20', left: 10_000, ...over });
/** No tile to wander to, so it never leaves the earshot of the work and hears every blow. */
const pen: Partial<WildView> = { open: (x, y) => x === 20 && y === 20 };
const seen = (tick: number, noises: Noise[], over: Partial<WildView> = {}) => view(OPEN, { anchorAt: HOME, tick, noises, ...over });

describe('one animal and a blow', () => {
  test.each(KINDS)('$id lifts its head at a blow as far as its ear reaches and no farther, toward the tree', (kind) => {
    for (let dx = 1; dx <= 10; dx++) {
      const c = calm({ face: [0, 1] });
      const out = think(kind, c, seen(0, [blow([20 + dx, 20])]));
      const hears = dx <= BLOW + kind.ear;
      expect(c.state, `${dx} tiles`).toBe(hears ? 'ALERT' : 'IDLE');
      expect(out.events.map((e) => e.e)).toEqual(hears ? ['alert'] : []);
      if (hears) expect(c.face).toEqual([1, 0]);
      expect(c.at).toEqual([20, 20]);
    }
  });

  test('the loudest blow the numbers allow starts no flight; a trunk coming down does', () => {
    expect(LOUDEST_BLOW).toBeLessThan(WILD.loud);
    for (const kind of KINDS) {
      const c = calm();
      for (let i = 0; i < 40; i++) {
        think(kind, c, seen(i * THINK_MS, [blow([21, 20], LOUDEST_BLOW)]));
        expect(c.state).not.toBe('FLEE');
      }
      think(kind, c, seen(40 * THINK_MS, [{ at: [c.at[0] + 1, c.at[1]], r: WILD.loud }]));
      expect(c.state).toBe('FLEE');
    }
  });

  test('while the work goes on it lifts its head once, and is back at its own life before the trunk lands', () => {
    for (const kind of KINDS) {
      const c = calm();
      const alert: number[] = [];
      let lifts = 0;
      for (let i = 0; i < 200; i++) {
        lifts += think(kind, c, seen(i * THINK_MS, [blow([21, 20])], pen)).events.filter((e) => e.e === 'alert').length;
        if (c.state === 'ALERT') alert.push(i);
      }
      expect(lifts).toBe(1);
      expect(alert).toEqual([0, 1, 2, 3]);
    }
  });

  test('ten blows in a row give one lifting of heads and the fall the second stir; the first blow at the next tree lifts them again', () => {
    for (const kind of KINDS) {
      const c = calm();
      const heard = (tick: number, n: Noise) => think(kind, c, seen(tick * THINK_MS, [n])).events.map((e) => e.e).filter((e) => e !== 'calm');
      const stirs = Array.from({ length: 10 }, (_, i) => heard(i, blow([22, 20]))).flat();
      expect(stirs, kind.id).toEqual(['alert']);
      expect(heard(10, { at: [22, 20], r: WILD.loud })).toEqual(['flee']);
      // one that did not run (it stood out of the trunk's reach, say) and hears the next tree at once
      const stayed = calm();
      const next = (tick: number, at: Tile) => think(kind, stayed, seen(tick * THINK_MS, [blow(at)])).events.map((e) => e.e).filter((e) => e !== 'calm');
      for (let i = 0; i < 10; i++) next(i, [22, 20]);
      expect(Array.from({ length: 10 }, (_, i) => next(10 + i, [18, 20])).flat(), kind.id).toEqual(['alert']);
    }
  });

  test('two trees worked in turn, blow by blow, lift a head for each and leave it at peace after that', () => {
    const c = calm();
    let lifts = 0;
    for (let i = 0; i < 100; i++) {
      lifts += think(ROE, c, seen(i * THINK_MS, [blow(i % 16 < 8 ? [22, 20] : [18, 20])], pen)).events.filter((e) => e.e === 'alert').length;
      if (i >= 12) expect(c.state, `step ${i}`).not.toBe('ALERT');
    }
    expect(lifts).toBe(2);
  });

  test('after 20 think steps of silence the next blow is new to it, one step sooner is not', () => {
    for (const [pause, again] of [[WILD.workKnown - 1, 0], [WILD.workKnown, 1]] as const) {
      const c = calm();
      think(ROE, c, seen(0, [blow([22, 20])]));
      for (let i = 1; i < pause; i++) think(ROE, c, seen(i * THINK_MS, []));
      const out = think(ROE, c, seen(pause * THINK_MS, [blow([22, 20])]));
      expect(out.events.filter((e) => e.e === 'alert').length, `${pause} steps`).toBe(again);
    }
  });

  test('known work hides no other sound: a call among the blows still lifts its head', () => {
    const c = calm();
    for (let i = 0; i < 5; i++) think(ROE, c, seen(i * THINK_MS, [blow([22, 20])]));
    expect(c.state).toBe('IDLE');
    think(ROE, c, seen(5 * THINK_MS, [blow([22, 20]), { at: [16, 20], r: 4 }]));
    expect(c).toMatchObject({ state: 'ALERT', src: [16, 20] });
  });

  test('a head lifted at a blow makes no call and its herd does not copy it, until it sees the player', () => {
    const c = calm({ id: 1, face: [0, 1] });
    const other = calm({ id: 2, at: [20, 26] });
    expect(think(ROE, c, seen(0, [blow([24, 20])])).alarm).toBeUndefined();
    think(ROE, other, seen(0, [], { kin: [c] }));
    expect(other.state).toBe('IDLE');
    const sees = { player: player([24, 20], 2) };
    expect(think(ROE, c, seen(THINK_MS, [], sees)).alarm).toBe(ROE.alarm);
    think(ROE, other, seen(THINK_MS, [], { kin: [c] }));
    expect(other.state).toBe('ALERT');
    // the call it held back is made once
    expect(think(ROE, c, seen(2 * THINK_MS, [], sees)).alarm).toBeUndefined();
  });

  test('a wolf that lifted its head at a blow makes its call when the trunk lands', () => {
    const c = calm();
    expect(think(WOLF, c, seen(0, [blow([22, 20])], { hour: 22 })).alarm).toBeUndefined();
    expect(c.state).toBe('ALERT');
    expect(think(WOLF, c, seen(THINK_MS, [{ at: [22, 20], r: WILD.loud }], { hour: 22 })).alarm).toBe(WOLF.alarm);
    expect(c.glance).toBeUndefined();
  });

  test('any run of blows at five trees anywhere: whole tiles, never a flight, and a head lifted at most once for each tree and silence', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const kind = KINDS[seed % KINDS.length]!;
      const play = () => {
        const next = lcg(seed * 7919);
        const c = creature({ id: seed, at: [20, 20], anchor: 'core/x@20,20', left: 3 });
        const trees = Array.from({ length: 5 }, (): Tile => [12 + next(17), 12 + next(17)]);
        const last = new Map<string, number>();
        let lifts = 0;
        let works = 0;
        let alert = 0;
        for (let i = 0; i < 400; i++) {
          const noises = next(3) > 0 ? [blow(trees[next(5)]!, 2 + next(LOUDEST_BLOW - 1))] : [];
          for (const n of noises.filter((o) => d2(c.at, o.at) <= (o.r + kind.ear) ** 2)) {
            if (i - (last.get(String(n.at)) ?? -Infinity) >= WILD.workKnown) works += 1;
            last.set(String(n.at), i);
          }
          lifts += think(kind, c, seen(i * THINK_MS, noises)).events.filter((e) => e.e === 'alert').length;
          if (c.state === 'ALERT') alert += 1;
          expect(c.state).not.toBe('FLEE');
          expect(c.at.every(Number.isSafeInteger) && OPEN.open(c.at[0], c.at[1])).toBe(true);
        }
        expect(lifts).toBeLessThanOrEqual(works);
        expect(alert).toBeLessThanOrEqual(works * WILD.alertQuiet);
        return c;
      };
      expect(play()).toEqual(play());
    }
  });
});

describe('one alarm ends by itself', () => {
  test('three deer in a row, each within a call of the next: all are calm again within ten think steps', () => {
    const herd = [0, 1, 2].map((i) => calm({ id: i + 1, at: [13 + 7 * i, 20] }));
    let calls: Noise[] = [];
    let lifted = 0;
    for (let i = 0; i < 60; i++) {
      const next: Noise[] = [];
      for (const c of herd) {
        // the player is seen once, by the first of them, and is gone
        const sees = i === 0 && c.id === 1;
        const out = think(ROE, c, seen(i * THINK_MS, calls, { kin: herd.filter((o) => o !== c), ...(sees ? { player: player([14, 21], 2) } : {}) }));
        if (out.alarm) next.push({ at: [c.at[0], c.at[1]], r: out.alarm });
        lifted += out.events.filter((e) => e.e === 'alert').length;
        if (i >= 10) expect(c.state, `deer ${c.id}, step ${i}`).not.toBe('ALERT');
      }
      calls = next;
    }
    expect(lifted).toBeGreaterThanOrEqual(2);
  });
});

describe('a flier comes down where it can stand', () => {
  const sky = (x: number, y: number) => x >= 0 && y >= 0 && x < 60 && y < 41;
  const flown = (lands: (x: number, y: number) => boolean) => {
    const c = calm({ at: [28, 20] });
    think(CROW, c, seen(0, [{ at: [24, 20], r: WILD.loud }], { open: sky, lands }));
    let i = 1;
    for (; c.state === 'FLEE' && i < 60; i++) think(CROW, c, seen(i * THINK_MS, [], { open: sky, lands }));
    return { c, at: c.at, steps: i };
  };

  test('a flight that would end over a wall goes on to the ground beside it', () => {
    const over = flown(() => true);
    const lands = (x: number, y: number) => Math.max(Math.abs(x - over.at[0]), Math.abs(y - over.at[1])) > 3;
    const { c, at, steps } = flown(lands);
    expect(lands(at[0], at[1])).toBe(true);
    expect(d2(at, over.at)).toBeLessThanOrEqual(2 * 4 * 4);
    expect(steps).toBeLessThanOrEqual(over.steps + 4);
    // the way down does not change how the flight ended: it had got away, it was not cut short
    expect([over.c.fleeEnd, c.fleeEnd]).toEqual([undefined, undefined]);
  });

  test('a bird chased into a corner over water, the player beside it at the end, still comes down on ground', () => {
    const lands = (x: number, y: number) => x > 2 || y > 2;
    for (const at of [[2, 4], [3, 3], [4, 1]] as const) {
      const c = calm({ at: [...at], state: 'FLEE', src: [at[0] + 1, at[1] + 1], left: WILD.fleeLost, runLeft: WILD.fleeMax });
      let p: Tile = [at[0] + 1, at[1] + 1];
      for (let i = 0; c.state === 'FLEE' && i < 60; i++) {
        think(CROW, c, seen(i * THINK_MS, [], { open: sky, lands, player: player(p, WILD.loud) }));
        // the player runs to the tile beside it
        p = [c.at[0] + 1, c.at[1]];
      }
      expect(c.state).not.toBe('FLEE');
      expect(lands(c.at[0], c.at[1]), `from ${at} to ${c.at}`).toBe(true);
    }
  });

  test('with no ground anywhere the flight still ends', () => {
    expect(flown(() => false).steps).toBeLessThan(20);
  });
});

describe('at every tree and rock of the valley', () => {
  const NOON_DAY = 100_000;
  const ASLEEP: WildSense = { face: [0, 1], gait: 'still', asleep: true };

  function started(): State {
    const r = step(b, newState(b, 916), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  }
  function works(): { id: string; at: [number, number] }[] {
    return Object.entries(b.instances)
      .filter(([id, i]) => i.kind === 'resource' && ['fell', 'mine'].includes(resourceKind(resourceOf(b, id)!)))
      .map(([id, i]) => ({ id, at: [i.x, i.y] }));
  }
  const ear = (a: WildAnimal) => wildKindOf(b, a.kind)!.ear;
  const within = (a: WildAnimal, at: Tile, r: number) => d2(a.c.at, at) <= (r + ear(a)) ** 2;

  /** The player lies asleep by the tree, so nothing but the noise is noticed. */
  function play(world: WildWorld, s: State, from: number, to: number): void {
    for (let ms = from; ms < to; ms += 100) wildStep(b, world, s, ASLEEP, ms);
  }

  test('the sparrows settle after the oak falls and stay quiet', () => {
    const ground = [...b.map.ground];
    const row = ground[7]!;
    ground[7] = row.slice(0, 20) + '.' + row.slice(21);
    const bundle = { ...b, map: { ...b.map, ground } };
    const { x, y } = bundle.instances['core/oak-trees#8']!;
    const at: Tile = [x, y];
    expect(at).toEqual([29, 11]);
    const s = started();
    s.player.at = [x, y];
    const world = wildWorld(bundle);
    const flock = world.animals.filter((a) => a.spot === 3 || a.spot === 27);
    expect(flock.map((a) => a.kind)).toEqual(['core/sparrow', 'core/sparrow']);
    const crash = NOON_DAY + 12_000;
    for (let ms = NOON_DAY; ms < crash; ms += 100) {
      if (ms >= NOON_DAY + 3_000 && ms % 500 === 0) wildBlow(bundle, world, at, ms);
      wildStep(bundle, world, s, ASLEEP, ms);
    }
    wildNoise(world, at, crash);
    const tookFlight = new Set<number>();
    const lateFlights = new Set<number>();
    for (let ms = crash; ms <= crash + 120_000; ms += 100) {
      for (const e of wildStep(bundle, world, s, ASLEEP, ms)) {
        if (e.e === 'flee') tookFlight.add(e.id);
      }
      if (ms < crash + 12_000) continue;
      for (const a of flock) if (a.c.state === 'FLEE' || a.c.state === 'ALERT') lateFlights.add(a.spot);
    }
    expect(flock.filter((a) => tookFlight.has(a.c.id))).toHaveLength(2);
    expect([...lateFlights]).toEqual([]);
  });

  test('blows lift a head once within earshot and change nothing beyond it; the crash sends off every animal that hears it; all come down on ground they can stand on, come home and are calm', () => {
    const s = started();
    const walk = walkableFor(b);
    const carries = b.params.wild.work_noise;
    const seenAt = { lifted: 0, far: 0, ran: 0, flew: 0, landed: 0 };
    const jobs = works();
    expect(jobs.length).toBeGreaterThan(20);
    for (const { id, at } of jobs) {
      s.player.at = [at[0], at[1]];
      const w = wildWorld(b);
      const silent = wildWorld(b);
      play(w, s, NOON_DAY, NOON_DAY + 3_000);
      play(silent, s, NOON_DAY, NOON_DAY + 3_000);

      // nine seconds of work, a blow every half second
      const near = new Set(w.animals.filter((a) => wildShown(a) && within(a, at, carries)).map((a) => a.spot));
      const heard = new Set(near);
      const lifts = new Map<number, number>();
      for (let ms = NOON_DAY + 3_000; ms < NOON_DAY + 12_000; ms += 100) {
        if (ms % 500 === 0) wildBlow(b, w, at, ms);
        for (const e of wildStep(b, w, s, ASLEEP, ms)) {
          expect(e.e, `${id}: ${e.id}`).not.toBe('flee');
          if (e.e === 'alert') lifts.set(e.id - 1, (lifts.get(e.id - 1) ?? 0) + 1);
        }
        wildStep(b, silent, s, ASLEEP, ms);
        for (const a of w.animals) if (within(a, at, carries)) heard.add(a.spot);
      }
      for (const a of w.animals) {
        if (near.has(a.spot)) expect(lifts.get(a.spot), `${id}: ${a.kind} ${a.spot}`).toBe(1);
        if (heard.has(a.spot)) continue;
        expect(a, `${id}: ${a.kind} ${a.spot}`).toEqual(silent.animals.find((o) => o.spot === a.spot));
        seenAt.far += 1;
      }
      for (const n of lifts.values()) expect(n).toBe(1);
      seenAt.lifted += lifts.size;

      // the trunk lands
      const crash = NOON_DAY + 12_000;
      const reached = w.animals.filter((a) => wildShown(a) && within(a, at, WILD.loud - 1));
      const fled = new Set<number>();
      const was = new Map(w.animals.map((a) => [a.spot, a.c.state]));
      const away = new Set(reached);
      wildNoise(w, at, crash);
      for (let ms = crash; ms < crash + 30_000 || (away.size && ms < crash + 240_000); ms += 100) {
        for (const e of wildStep(b, w, s, ASLEEP, ms)) if (e.e === 'flee' && ms < crash + THINK_MS) fled.add(e.id - 1);
        for (const a of w.animals) {
          if (was.get(a.spot) === 'FLEE' && a.c.state !== 'FLEE') {
            const [x, y] = a.c.at;
            const kind = wildKindOf(b, a.kind)!;
            const spot = b.map.creatures!.spots[a.spot]!;
            const perch = b.map.creatures!.kinds[a.kind]!.perch === 'tree' && tagAt(b.map, x, y) === 'grove';
            const stands = kind.flight === 'swim' ? tagAt(b.map, x, y) === 'water' : (x === spot.x && y === spot.y) || perch || walk(x, y, s.player);
            expect(stands, `${id}: ${a.kind} ${a.spot} at ${x},${y}`).toBe(true);
            seenAt.landed += 1;
          }
          was.set(a.spot, a.c.state);
          const home = b.map.creatures!.spots[a.spot]!;
          if (ms > crash + 10_000 && wildShown(a) && d2(a.c.at, [home.x, home.y]) <= wildKindOf(b, a.kind)!.roam ** 2) away.delete(a);
        }
      }
      for (const a of reached) {
        expect(fled.has(a.spot), `${id}: ${a.kind} ${a.spot} at ${a.c.at}`).toBe(true);
        seenAt.ran += 1;
        if (wildKindOf(b, a.kind)!.flight === 'fly') seenAt.flew += 1;
      }
      // every one of them is seen on its own ground again, and nobody is still startled
      expect([...away].map((a) => `${id}: ${a.kind} ${a.spot} at ${a.c.at}`)).toEqual([]);
      for (const a of w.animals.filter((x) => x.stepped)) expect(['ALERT', 'FLEE'], `${id}: ${a.kind} ${a.spot}`).not.toContain(a.c.state);
    }
    for (const n of Object.values(seenAt)) expect(n).toBeGreaterThan(20);
  });

  test('five minutes of blows at one tree: nobody runs, and an animal that hears them keeps its head up for under a tenth of the time', () => {
    const s = started();
    const { at } = works().find(({ id }) => id === 'core/oak-trees#0')!;
    s.player.at = [at[0], at[1]];
    const w = wildWorld(b);
    play(w, s, NOON_DAY, NOON_DAY + 3_000);
    const up = new Map<number, number>();
    let pulses = 0;
    for (let ms = NOON_DAY + 3_000; ms < NOON_DAY + 303_000; ms += 100, pulses++) {
      if (ms % 500 === 0) wildBlow(b, w, at, ms);
      for (const e of wildStep(b, w, s, ASLEEP, ms)) expect(e.e).not.toBe('flee');
      for (const a of w.animals) if (a.c.state === 'ALERT') up.set(a.spot, (up.get(a.spot) ?? 0) + 1);
    }
    expect(up.size).toBeGreaterThan(0);
    for (const [spot, n] of up) expect(n / pulses, `spot ${spot}`).toBeLessThan(0.1);
  });
});
