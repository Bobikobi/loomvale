/** The voices of the land come from somewhere: an unseen bird from a tree on the map, a drawn animal from where it is drawn, the crickets from the grass; each in its hours, softer farther off and gone at its row's end. */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { AmbiencePlayer } from '../../src/audio/ambience';
import { DISTANCES, type DistanceId } from '../../src/audio/distance';
import { heardBy } from '../../src/audio/heard';
import { BIRD_ROW, birdSchedule, NightHush, NIGHTFALL, owlAt, pickSpot, POUR_FROM, POUR_UNDER, type Spot, SUNRISE } from '../../src/audio/nature-schedule';
import { CALLS_AT_ONCE, type HeardAnimal, WILD_CARDS, WildCalls, wildReach, type WildSound } from '../../src/audio/wild-calls';
import { seeded } from '../../src/flicker';

/** Tiles to the edge of a wide view, from the player in its middle. */
const OFF_SCREEN = 10;

describe('a call from a tree', () => {
  const HER = [50.5, 50.5] as const;
  const wood: Spot[] = Array.from({ length: 101 * 101 }, (_, i) => ({ x: i % 101, y: Math.floor(i / 101) }));

  test.each(['owl', 'songbird', 'dove', 'woodpecker'] as const)('%s: farther is softer, gone at its end, to its own side, and heard from off the screen', (id) => {
    const row = DISTANCES[id];
    const from = (dx: number) => heardBy(id, pickSpot([{ x: 50 + dx, y: 50 }], HER, row, 0.5)!)!;
    expect(from(6).gain).toBeLessThan(from(3).gain);
    expect(from(-6).pan).toBeLessThan(0);
    expect(from(6).pan).toBeGreaterThan(0);
    expect(from(OFF_SCREEN).gain).toBeGreaterThan(0.05);
    expect(pickSpot([{ x: 50 + row.gone, y: 50 }], HER, row, 0.5)).toBeUndefined();
    expect(pickSpot([], HER, row, 0.5)).toBeUndefined();
  });

  test('in a wood some calls are near and some far, on both sides, and the same draw picks the same tree', () => {
    const row = DISTANCES.owl;
    const draw = seeded(5);
    const calls = Array.from({ length: 400 }, () => pickSpot(wood, HER, row, draw())!);
    const near = calls.filter(({ tiles }) => tiles < row.gone / 3).length;
    expect(near).toBeGreaterThan(80);
    expect(near).toBeLessThan(200);
    expect(calls.filter(({ tiles }) => tiles > OFF_SCREEN).length).toBeGreaterThan(150);
    expect(calls.filter(({ dx }) => dx < 0).length).toBeGreaterThan(140);
    expect(calls.filter(({ dx }) => dx > 0).length).toBeGreaterThan(140);
    expect(pickSpot(wood, HER, row, 0.3)).toEqual(pickSpot(wood, HER, row, 0.3));
    for (const edge of [0, 1 - 1e-12]) expect(pickSpot(wood, HER, row, edge)).toBeDefined();
  });

  test('the owl carries farther than any small bird, and each keeps its hours', () => {
    for (const id of Object.values(BIRD_ROW)) expect(DISTANCES.owl.gone).toBeGreaterThan(DISTANCES[id].gone);
    expect(owlAt(12 * 60, SUNRISE)).toBe(false);
    expect(birdSchedule(NIGHTFALL, SUNRISE, 0).level).toBe(0);
  });
});

describe('the drawn animals', () => {
  const HER = [20, 20] as const;
  const KINDS = Object.keys(WILD_CARDS);
  const animal = (kind: string, dx: number): HeardAnimal => ({ kind, at: [20 + dx, 20] });

  /** What is heard in `seconds` of looks, four a second. */
  function listen(calls: WildCalls, seconds: number, hour: number, near: HeardAnimal[], wolf = false, fled: (i: number) => HeardAnimal[] = () => []) {
    const heard: (WildSound & { now: number })[] = [];
    for (let i = 0; i < seconds * 4; i += 1) for (const s of calls.look({ now: i / 4, hour, at: HER, near, fled: fled(i), wolf })) heard.push({ ...s, now: i / 4 });
    return heard;
  }

  test.each(KINDS.filter((k) => WILD_CARDS[k]!.call))('%s calls from where it stands, in its hours and at uneven times', (kind) => {
    const { voice, row, hours, gap } = WILD_CARDS[kind]!.call!;
    const inside = hours[0]![0] + 0.5;
    const heard = listen(new WildCalls(seeded(3)), gap[1] * 12, inside, [animal(kind, -4)]);
    expect(heard.length).toBeGreaterThan(8);
    for (const s of heard) expect(s).toMatchObject({ voice, row, tiles: 4, dx: -4 });
    expect(heardBy(row, heard[0]!)!.pan).toBeLessThan(0);
    const gaps = heard.slice(1).map((s, i) => s.now - heard[i]!.now);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(gap[0] - 0.5);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan((gap[1] - gap[0]) / 3);
    expect(listen(new WildCalls(seeded(3)), gap[1] * 3, 2, [animal(kind, -4)])).toEqual([]);
    expect(listen(new WildCalls(seeded(3)), gap[1] * 3, inside, [animal(kind, -4)], true)).toEqual([]);
    expect(listen(new WildCalls(seeded(3)), gap[1] * 3, inside, [animal(kind, DISTANCES[row].gone + 1)])).toEqual([]);
  });

  test.each(KINDS)('%s that runs is heard once for all that go together, from the nearest, also from a wolf', (kind) => {
    const { voice, row, alarm } = WILD_CARDS[kind]!.flee;
    const each = [...(alarm ? [alarm] : []), voice];
    const flock = [animal(kind, 4), animal(kind, 2), animal(kind, 3)];
    // the flock goes within a second of its first
    const heard = listen(new WildCalls(seeded(1)), 3, 3, flock, true, (i) => (i < 3 ? [flock[i]!] : []));
    expect(heard.map((s) => s.voice)).toEqual(each);
    const all = listen(new WildCalls(seeded(1)), 3, 3, flock, true, (i) => (i === 0 ? flock : []));
    expect(all).toMatchObject(each.map((one) => ({ voice: one, row, tiles: 2, dx: 2 })));
  });

  test('birds wait afresh after a weather hush while flight, alarm and roe keep their voices', () => {
    const calls = new WildCalls(() => 0);
    const near = KINDS.map((kind) => animal(kind, 2));
    const weather = new NightHush();
    const far = { distance: Infinity, pan: 0 };
    const hear = (now: number, rain = 0, hush = 0, fled: HeardAnimal[] = []) => {
      const rest = weather.look({
        seed: 0, tick: now * 1000, minute: 420, sunrise: SUNRISE, cover: 0, at: HER,
        meadow: far, water: far, grove: far, trees: [], hunter: Infinity, hush,
      }, rain);
      return calls.look({ now, hour: 7, at: HER, near, fled, wolf: false, birdsRest: rest.birds }).map(({ voice }) => voice);
    };
    for (let now = 0; now < 7; now++) expect(hear(now)).toEqual([]);
    expect(hear(7, 0, 1, near)).toEqual(['sparrow-lift', 'crow-lift', 'roe-run', 'hare-thump', 'hare-run']);
    expect(hear(8, POUR_FROM)).toEqual([]);
    const easing = (POUR_FROM + POUR_UNDER) / 2;
    for (let now = 9; now < 60; now++) expect(hear(now, easing)).toEqual([]);
    expect(hear(60, easing)).toEqual(['roe']);
    for (let now = 61; now < 68; now++) expect(hear(now)).toEqual([]);
    expect(hear(68)).toEqual(['sparrow']);
  });

  test('a crow carries farther than a sparrow, and a roe farther than both', () => {
    const far = (id: DistanceId) => DISTANCES[id].gone;
    expect(far('crow')).toBeGreaterThan(far('sparrow'));
    expect(far('roe')).toBeGreaterThan(far('crow'));
    for (const id of ['crow', 'roe'] as const) expect(heardBy(id, { tiles: OFF_SCREEN })!.gain).toBeGreaterThan(0.1);
    expect(wildReach('core/roe')).toBe(DISTANCES.roe.gone);
    expect(wildReach('core/trout')).toBe(0);
  });

  test('never more than a few call at once', () => {
    const calls = new WildCalls(() => 0);
    const near = KINDS.map((k) => animal(k, 2));
    // every wait is its shortest, so all come due as often as they can
    const heard = listen(calls, 600, 7, near).filter(({ voice }) => !voice.includes('-'));
    for (const { now } of heard) expect(heard.filter((s) => s.now >= now && s.now < now + 2).length).toBeLessThanOrEqual(CALLS_AT_ONCE);
  });
});

describe('the crickets', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('sit in the grass: soft from beside it, silent far from it, and from its side', () => {
    vi.useFakeTimers();
    const levels: number[] = [];
    const sides: number[] = [];
    const param = (value = 0) => ({ value, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, setTargetAtTime: () => undefined, cancelScheduledValues: () => undefined });
    const node = (own: object = {}) => ({ gain: param(), pan: param(), frequency: param(), connect(to: unknown) { return to; }, disconnect: () => undefined, start: () => undefined, stop: () => undefined, ...own });
    const context = {
      state: 'running', currentTime: 0, sampleRate: 8_000, createPeriodicWave: () => ({}),
      createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
      createBufferSource: node, createBiquadFilter: node,
      createGain: () => { const own = param(); return node({ gain: { ...own, set value(v: number) { if (v > 0 && v <= 0.06) levels.push(v); }, get value() { return 0; } } }); },
      createStereoPanner: () => node({ pan: { set value(v: number) { sides.push(v); }, get value() { return 0; } } }),
      createOscillator: node,
    } as unknown as AudioContext;
    const night = new AmbiencePlayer(context, node() as unknown as AudioNode);
    night.play('night');
    const chirps = (distance: number, pan: number) => { levels.length = sides.length = 0; night.crickets({ distance, pan }); vi.advanceTimersByTime(18_000); return { level: levels[0], count: levels.length, sides: [...sides] }; };
    const inside = chirps(0, 0);
    expect(inside.level).toBeCloseTo(0.06);
    const beside = chirps(5, -0.5);
    expect(beside.count).toBeGreaterThan(1);
    expect(beside.level).toBeLessThan(inside.level!);
    expect(Math.max(...beside.sides)).toBeLessThan(0);
    expect(chirps(DISTANCES.crickets.gone, 0.5).count).toBe(0);
  });
});
