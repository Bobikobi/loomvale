/**
 * The map's animals stepped (kernel/src/wild/valley.ts): they stand at their spots, the nearest few are stepped, they move by
 * their weights, flee a player who walks at them, keep their hours and their reach, and a take names where one stands now.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Action,
  type State,
  type WildSense,
  type WildWorld,
  THINK_MS,
  hourOf,
  newState,
  step,
  stonePrey,
  tagAt,
  walkableFor,
  wildKindOf,
  wildNoise,
  wildReach,
  wildShown,
  wildStep,
  wildWorld,
} from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let bundle: ReturnType<typeof loadBundle>;
beforeAll(() => { bundle = loadBundle(); });

const STILL: WildSense = { face: [0, 1], gait: 'still', asleep: false };
const HOUR = 50_000;

function started(b = bundle): State {
  const r = step(b, newState(b, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** Steps the world from `from` to `to` game ms in frames of `frame` ms, the player held where the state puts it. */
function run(world: WildWorld, s: State, from: number, to: number, sense = STILL, frame = 50): void {
  for (let ms = from; ms <= to; ms += frame) wildStep(bundle, world, s, sense, ms);
}

const spotOf = (i: number) => bundle.map.creatures!.spots[i]!;
const d2 = (a: readonly number[], b: readonly number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2;

function drinkingRoe(start: number) {
  const s = started();
  s.player.at = [4, 12];
  const w = wildWorld(bundle);
  const roe = w.animals.find((a) => a.spot === 15)!;
  const path: number[][] = [];
  const asleep = { ...STILL, asleep: true };
  for (let ms = start; ms < start + 16_000; ms += bundle.params.wild.tick_ms) {
    wildStep(bundle, w, s, asleep, ms);
    if (roe.last !== ms || roe.c.state !== 'DRINK') continue;
    path.push(...roe.path);
    if (!roe.path.length && tagAt(bundle.map, roe.c.at[0] + roe.c.face[0], roe.c.at[1] + roe.c.face[1]) === 'water') {
      return { s, w, roe, ms, path, asleep };
    }
  }
  throw new Error('the roe did not stop at the water');
}

describe('the valley animals', () => {
  test('one animal stands at each spot whose kind has a behaviour, none is stepped before a pulse', () => {
    const w = wildWorld(bundle);
    const spots = bundle.map.creatures!.spots;
    expect(w.animals.length).toBe(spots.filter((s) => wildKindOf(bundle, s.kind)).length);
    expect(w.animals.length).toBeGreaterThan(30);
    for (const a of w.animals) {
      expect(a.c.at).toEqual([spotOf(a.spot).x, spotOf(a.spot).y]);
      expect(a.c.id).toBe(a.spot + 1);
      expect(a.stepped).toBe(false);
    }
  });

  test('the kinds read from the map: the hare burrows, the trout swims, the crow flies, every one flees', () => {
    expect(wildKindOf(bundle, 'core/hare')).toMatchObject({ tier: 'flee', sight: 6, ear: 2, roam: 8, flight: 'burrow', group: 'solitary', hours: [5, 20], small: true });
    expect(wildKindOf(bundle, 'core/trout')).toMatchObject({ flight: 'swim', hours: [5, 22] });
    expect(wildKindOf(bundle, 'core/crow')).toMatchObject({ flight: 'fly', looksBack: true });
    expect(wildKindOf(bundle, 'core/roe')).toMatchObject({ tier: 'flee', small: false, alarm: 4 });
  });

  test.each([5, 17])('at %i:00 the roe walks to the bank, faces water and returns once in the window', (hour) => {
    const start = ((hour + 12) % 24) * HOUR;
    const { s, w, roe, ms, path, asleep } = drinkingRoe(start);
    expect(hourOf(bundle, ms)).toBe(hour);
    // the west abutment of the old bridge (tile 7, rows 11 and 12) is stone and shut: the roe drinks from the next bank tile south of it
    expect(path).toEqual([[5, 12], [6, 12], [6, 13]]);
    expect(roe.c).toMatchObject({ at: [6, 13], face: [1, 0] });
    const bank = [...roe.c.at];
    run(w, s, ms + 100, ms + 1_600, asleep, 100);
    expect(roe.c).toMatchObject({ at: bank, state: 'DRINK' });
    let returned = false;
    for (let tick = ms + 1_700; tick <= ms + 24_000; tick += 100) {
      wildStep(bundle, w, s, asleep, tick);
      if (returned) expect(roe.c.state).not.toBe('DRINK');
      const spot = spotOf(roe.spot);
      if (roe.c.state === 'IDLE' && roe.c.at[0] === spot.x && roe.c.at[1] === spot.y) returned = true;
    }
    expect(returned).toBe(true);
  });

  test('a noticed player interrupts DRINK with ALERT and the animal holds its tile facing the player', () => {
    const { s, w, roe, ms } = drinkingRoe(5 * HOUR);
    s.player.at = [6, 12];
    run(w, s, ms + 100, ms + 800, STILL, 100);
    expect(roe.c).toMatchObject({ state: 'ALERT', at: [6, 13], src: [6, 12], face: [0, -1] });
    expect(roe.path).toEqual([]);
  });

  test('a loud landing stone interrupts DRINK with FLEE from the landing tile', () => {
    const { s, w, roe, ms, asleep } = drinkingRoe(5 * HOUR);
    wildNoise(w, [6, 12], ms + 100);
    run(w, s, ms + 100, ms + 800, asleep, 100);
    expect(roe.c).toMatchObject({ state: 'FLEE', src: [6, 12], from: [6, 13] });
  });

  test('a stone that lands at any moment between two thinks is heard at the next, one landing as the animal thinks too', () => {
    const s = started();
    const asleep: WildSense = { ...STILL, asleep: true };
    const deaf: number[] = [];
    for (let late = 0; late < THINK_MS; late += 100) {
      const w = wildWorld(bundle);
      const lands = 60_000 + late;
      run(w, s, 0, lands, asleep, 100);
      const animal = w.animals.find((a) => a.stepped)!;
      expect(animal.c.state).not.toBe('FLEE');
      wildNoise(w, [animal.c.at[0], animal.c.at[1]], lands);
      run(w, s, lands + 100, animal.last + THINK_MS, asleep, 100);
      if (animal.c.state !== 'FLEE') deaf.push(late);
    }
    expect(deaf).toEqual([]);
  });

  test('two runs with the same seed give the same drinking path', () => {
    const a = drinkingRoe(5 * HOUR);
    const b = drinkingRoe(5 * HOUR);
    expect(a.path.length).toBeGreaterThan(0);
    expect(a.path).toEqual(b.path);
    expect(a.roe).toEqual(b.roe);
  });

  test('only the nearest awake_max within wake_tiles are stepped, nearest first', () => {
    const s = started();
    s.player.at = [32, 32];
    const w = wildWorld(bundle);
    wildStep(bundle, w, s, STILL, 1_000);
    const { wake_tiles, awake_max } = bundle.params.wild;
    const stepped = w.animals.filter((a) => a.stepped);
    expect(stepped.length).toBeLessThanOrEqual(awake_max);
    const near = w.animals.filter((a) => d2([spotOf(a.spot).x, spotOf(a.spot).y], s.player.at) <= wake_tiles * wake_tiles);
    expect(stepped.length).toBe(Math.min(near.length, awake_max));
    const far = Math.max(...stepped.map((a) => d2([spotOf(a.spot).x, spotOf(a.spot).y], s.player.at)));
    for (const a of w.animals.filter((x) => !x.stepped)) expect(d2([spotOf(a.spot).x, spotOf(a.spot).y], s.player.at)).toBeGreaterThanOrEqual(far);
  });

  test('left alone by day they graze and wander inside their reach, on ground their flight allows, on whole tiles', () => {
    const s = started();
    s.player.at = [32, 2];
    const w = wildWorld(bundle);
    const start = 2 * HOUR; // 14:00
    run(w, s, start, start + 120_000);
    const walk = walkableFor(bundle);
    let moved = 0;
    for (const a of w.animals.filter((x) => x.stepped)) {
      const sp = spotOf(a.spot);
      const kind = wildKindOf(bundle, a.kind)!;
      expect(a.c.at.every(Number.isSafeInteger)).toBe(true);
      expect(d2(a.c.at, [sp.x, sp.y])).toBeLessThanOrEqual(wildReach(kind) ** 2);
      if (a.c.at[0] !== sp.x || a.c.at[1] !== sp.y) moved++;
      const tag = tagAt(bundle.map, a.c.at[0], a.c.at[1]);
      if (kind.flight === 'swim') expect(tag).toBe('water');
      else if (kind.flight !== 'fly' && (a.c.at[0] !== sp.x || a.c.at[1] !== sp.y)) expect(walk(a.c.at[0], a.c.at[1], s.player)).toBe(true);
    }
    expect(moved).toBeGreaterThan(3);
  });

  test('a roe flees a player who walks at it and stands farther off than the player came', () => {
    const s = started();
    const w = wildWorld(bundle);
    const roe = w.animals.find((a) => a.kind === 'core/roe' && a.spot === 15)!;
    const sp = spotOf(roe.spot);
    const start = 2 * HOUR;
    // the player waits out of sight 18 tiles east (past the sparrows of the village, whose flight would alarm the roe), so the roe is stepped and calm
    s.player.at = [sp.x + 18, sp.y];
    run(w, s, start, start + 4_000);
    expect(['IDLE', 'GRAZE', 'WANDER']).toContain(roe.c.state);
    // then walks west at it, a tile every walk step, until two tiles from its anchor
    const sense: WildSense = { face: [-1, 0], gait: 'walk', asleep: false };
    let ms = start + 4_000;
    let fled = false;
    const walk = walkableFor(bundle);
    for (let x = sp.x + 17; x >= sp.x + 2; x--) {
      if (walk(x, sp.y, s.player)) s.player.at = [x, sp.y];
      ms += bundle.params.walk_step_ms;
      wildStep(bundle, w, s, sense, ms);
      if (roe.c.state === 'FLEE') fled = true;
    }
    // and stands there, two tiles off, while the roe makes up its mind
    for (const end = ms + 8_000; ms <= end && !fled; ms += 50) {
      wildStep(bundle, w, s, { face: [-1, 0], gait: 'still', asleep: false }, ms);
      if (roe.c.state === 'FLEE') fled = true;
    }
    run(w, s, ms, ms + 4_000, { face: [-1, 0], gait: 'still', asleep: false });
    expect(fled).toBe(true);
    expect(d2(roe.c.at, s.player.at)).toBeGreaterThan(4 * 4);
  });

  test('a hare put up runs for its den and goes under; it is not shown there, and comes out again', () => {
    const s = started();
    const w = wildWorld(bundle);
    const hare = w.animals.find((a) => a.kind === 'core/hare')!;
    const sp = spotOf(hare.spot);
    s.player.at = [sp.x, sp.y + 12];
    const start = 2 * HOUR;
    run(w, s, start, start + 2_000);
    // pulled off its den first, so its flight has somewhere to go
    hare.c.at = [sp.x + 3, sp.y];
    s.player.at = [sp.x + 5, sp.y];
    let under = false;
    let ms = start + 2_000;
    for (let i = 0; i < 40 && !under; i++) {
      ms += 200;
      wildStep(bundle, w, s, { face: [-1, 0], gait: 'run', asleep: false }, ms);
      under = hare.c.under === true;
    }
    expect(under).toBe(true);
    expect(wildShown(hare)).toBe(false);
    // the player steps back past a walk's hearing of the den (gait.noise_walk + the hare's ear) and waits
    s.player.at = [sp.x, sp.y + 12];
    run(w, s, ms, ms + 30_000);
    expect(hare.stepped).toBe(true);
    expect(hare.c.under).toBeFalsy();
  });

  test('by their hours: at 21:00 the day kinds have left the map and the roe and the trout are still out', () => {
    const s = started();
    s.player.at = [12, 12];
    const w = wildWorld(bundle);
    const nine = 9 * HOUR; // 12:00 + 9 h
    expect(hourOf(bundle, nine)).toBe(21);
    run(w, s, nine, nine + 20_000);
    for (const a of w.animals.filter((x) => x.stepped)) {
      const late = a.kind === 'core/roe' || a.kind === 'core/trout';
      expect(wildShown(a), `${a.kind} at spot ${a.spot}`).toBe(late);
    }
  });

  test('the same inputs give the same world; the same animal walks another way the next day', () => {
    const s = started();
    s.player.at = [32, 2];
    const a = wildWorld(bundle);
    const b = wildWorld(bundle);
    run(a, s, 2 * HOUR, 2 * HOUR + 60_000);
    run(b, s, 2 * HOUR, 2 * HOUR + 60_000);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const trail = (from: number) => {
      const w = wildWorld(bundle);
      const out: string[] = [];
      for (let ms = from; ms <= from + 90_000; ms += 100) {
        wildStep(bundle, w, s, STILL, ms);
        out.push(w.animals.filter((x) => x.stepped).map((x) => x.c.at.join(',')).join(' '));
      }
      return out.join('|');
    };
    const day = bundle.params.day_length_ms;
    expect(trail(2 * HOUR)).not.toBe(trail(day + 2 * HOUR));
  });

  test('a long gap is not replayed: one round of pulses, and every animal settles', () => {
    const s = started();
    s.player.at = [12, 12];
    const w = wildWorld(bundle);
    run(w, s, 2 * HOUR, 2 * HOUR + 10_000);
    const later = 5 * HOUR;
    const t0 = performance.now();
    wildStep(bundle, w, s, STILL, later);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(w.pulse).toBe(later / bundle.params.wild.tick_ms);
    for (const a of w.animals.filter((x) => x.stepped)) {
      expect(a.last).toBeGreaterThan(later - bundle.params.wild.think_ms);
      expect(a.path).toEqual([]);
    }
  });

  test('a thrown stone names where the animal stands now, held to its reach', () => {
    const b = structuredClone(bundle);
    const s = started(b);
    const walk = walkableFor(b);
    const i = b.map.creatures!.spots.findIndex((sp) => sp.kind === 'core/hare');
    const sp = b.map.creatures!.spots[i]!;
    const reach = wildReach(wildKindOf(b, 'core/hare')!);
    const near = ([[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2]] as const).map(([dx, dy]) => [sp.x + dx, sp.y + dy] as [number, number]).find(([x, y]) => walk(x, y, s.player))!;
    s.player.at = [near[0], near[1] + 1];
    if (!walk(s.player.at[0], s.player.at[1], s.player)) s.player.at = [near[0] + 1, near[1]];
    s.player.bag[b.params.hunt.throw_item] = 1;
    expect(stonePrey(b, s, 0, i, s.player.at, near)).toBeDefined();
    expect(stonePrey(b, s, 0, i, s.player.at, [sp.x + reach + 1, sp.y])).toBeUndefined();
    expect(stonePrey(b, s, 0, i, s.player.at, [0.5, 1] as never)).toBeUndefined();
    // a short throw from the tile beside it comes down on the tile it stands on
    const take: Action = { t: 'throw', at: s.player.at, aim: near, kind: b.params.hunt.throw_item, power: b.params.stones.throw_min_power, prey: i, stands: near };
    const r = step(b, s, take, 0);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.carcasses![0]).toMatchObject({ kind: 'core/hare', at: near });
    // the taken animal leaves the world until it is back
    const w = wildWorld(b);
    wildStep(b, w, r.state, STILL, 1_000);
    expect(w.animals.find((a) => a.spot === i)!.stepped).toBe(false);
  });
});


describe('the old bridge and the painted land\'s walls are no ground for a walking animal', () => {
  /** every tile each roe or hare of the map enters over `minutes` of game time, the player standing at `at` and asleep (nothing flees) */
  function visited(at: [number, number], minutes: number, shut?: number[], restored = false): Set<string> {
    const s = started();
    s.player.at = at;
    if (restored) s.player.restored = ['core/old-bridge'];
    const w = wildWorld(bundle, shut);
    const seen = new Set<string>();
    const asleep = { ...STILL, asleep: true };
    for (let ms = HOUR; ms < HOUR + minutes * 60_000; ms += bundle.params.wild.tick_ms) {
      wildStep(bundle, w, s, asleep, ms);
      for (const a of w.animals) if (a.stepped && (a.kind === 'core/roe' || a.kind === 'core/hare')) for (const t of [a.from, ...a.path]) seen.add(`${t[0]},${t[1]}`);
    }
    return seen;
  }
  /** the old bridge's slot (x 8-9, rows 11-12) and the bank tile at each end, where the abutments stand */
  const BRIDGE = ['7,11', '7,12', '8,11', '9,11', '8,12', '9,12', '10,11', '10,12'];

  test('with the bridge broken no walking animal enters its footprint (the roe stood on the west abutment, tiles 7,11 and 7,12)', () => {
    const seen = visited([6, 12], 40);
    expect(BRIDGE.filter((t) => seen.has(t))).toEqual([]);
  });

  test('once the bridge is restored the animals read the map as it is', () => {
    const seen = visited([6, 12], 40, undefined, true);
    expect(seen.has('7,11') || seen.has('7,12')).toBe(true);
  });

  test('tiles the land shuts are never entered, and the roe still reaches water and grass', () => {
    const open = visited([4, 12], 40);
    const anchors = new Set(bundle.map.creatures!.spots.map((sp) => `${sp.x},${sp.y}`));
    const shut = [...open].filter((t) => !BRIDGE.includes(t) && !anchors.has(t)).slice(0, 3).map((t) => t.split(',').map(Number) as [number, number]);
    expect(shut.length).toBe(3);
    const seen = visited([4, 12], 40, shut.map(([x, y]) => y * bundle.map.width + x));
    for (const [x, y] of shut) expect(seen.has(`${x},${y}`)).toBe(false);
    const tags = new Set([...seen].map((t) => tagAt(bundle.map, ...(t.split(',').map(Number) as [number, number]))));
    expect(tags.has('meadow')).toBe(true);
    expect(tags.has('riverbank')).toBe(true);
  });

  test('a swimmer never enters a water tile the land draws dry, and with every tile dry it stays at its anchor', () => {
    const places = (dry?: number[]): Set<string> => {
      const s = started();
      s.player.at = [7, 14];
      const w = wildWorld(bundle, undefined, dry);
      const seen = new Set<string>();
      for (let ms = HOUR; ms < HOUR + 40 * 60_000; ms += bundle.params.wild.tick_ms) {
        wildStep(bundle, w, s, { ...STILL, asleep: true }, ms);
        for (const a of w.animals) if (a.stepped && a.kind === 'core/trout') for (const t of [a.from, ...a.path]) seen.add(`${t[0]},${t[1]}`);
      }
      return seen;
    };
    const homes = new Set(bundle.map.creatures!.spots.filter((sp) => sp.kind === 'core/trout').map((sp) => `${sp.x},${sp.y}`));
    const free = [...places()].filter((t) => !homes.has(t));
    expect(free.length).toBeGreaterThan(0);
    const index = (t: string) => { const [x, y] = t.split(',').map(Number) as [number, number]; return y * bundle.map.width + x; };
    expect([...places(free.map(index))].filter((t) => free.includes(t))).toEqual([]);
    const all = Array.from({ length: bundle.map.width * bundle.map.height }, (_, i) => i);
    expect([...places(all)].filter((t) => !homes.has(t))).toEqual([]);
  });
});
