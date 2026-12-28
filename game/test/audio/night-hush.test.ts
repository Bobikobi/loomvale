/** The night falls silent (#2009): the frogs for a step beside the water, and the frogs, the owl and the crickets for a wolf near. */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { loadBundle } from '../../../tools/test/helpers/world';
import { AmbiencePlayer } from '../../src/audio/ambience';
import { NaturePlayer } from '../../src/audio/nature-player';
import {
  FROG_SHY, HUSH_FADE, NightHush, RETURN_FADE, STILL_MS, SUNRISE, WOLF_GONE_MS, WOLF_NEAR, type NatureFrame,
} from '../../src/audio/nature-schedule';
import { natureAt } from '../../src/soundscape';
import { nearestHunter, telegraphOf, type Threat } from '../../src/telegraph';

const LOOK = 250;

/** The land's one tree, one list as in the game: a new list is a new land, and its owl would wait afresh at every look. */
const TREES = [{ x: FROG_SHY + 6, y: 5, area: 'wood' as const }];
/** A look at the night, `x` tiles from the water on a straight bank. */
const look = (tick: number, x: number, hunter = Infinity): NatureFrame => ({
  seed: 7, tick, minute: 22 * 60, sunrise: SUNRISE, cover: 0, meadow: { distance: 0, pan: 0 }, trees: TREES,
  water: { distance: x, pan: 0 }, grove: { distance: Infinity, pan: 0 }, at: [x, 5], hunter,
});

describe('the rule', () => {
  test('a step beside the water silences the frogs, and standing still brings them back', () => {
    const hush = new NightHush();
    expect(hush.look(look(0, 3)).frogs).toBe(false);
    expect(hush.look(look(LOOK, 2)).frogs).toBe(true);
    expect(hush.look(look(LOOK + STILL_MS - 1, 2)).frogs).toBe(true);
    expect(hush.look(look(LOOK + STILL_MS, 2)).frogs).toBe(false);
    expect(hush.look(look(2 * LOOK + STILL_MS, 1.5)).frogs).toBe(true);
  });

  test('a player who walks off from the water leaves the frogs to start again behind them', () => {
    const hush = new NightHush();
    hush.look(look(0, 3));
    expect(hush.look(look(LOOK, 3.5)).frogs).toBe(true);
    expect(hush.look(look(2 * LOOK, FROG_SHY + 0.5)).frogs).toBe(true);
    expect(hush.look(look(LOOK + STILL_MS, FROG_SHY + 3)).frogs).toBe(false);
  });

  test('a walk away from the water leaves the frogs alone, and so does turning on the spot', () => {
    const hush = new NightHush();
    hush.look(look(0, FROG_SHY + 2));
    expect(hush.look(look(LOOK, FROG_SHY + 1)).frogs).toBe(false);
    hush.look(look(2 * LOOK, FROG_SHY));
    expect(hush.look(look(3 * LOOK, FROG_SHY)).frogs).toBe(false);
    const still = new NightHush();
    still.look(look(0, 2));
    expect(still.look(look(LOOK, 2.01)).frogs).toBe(false);
  });

  test('a wolf near silences the night, and it comes back once the wolf has been gone a while', () => {
    const hush = new NightHush();
    expect(hush.look(look(0, 9, WOLF_NEAR)).wolf).toBe(false);
    expect(hush.look(look(LOOK, 9, WOLF_NEAR - 0.1)).wolf).toBe(true);
    // a wolf that walks its round on the edge of the range does not switch the night on and off
    expect(hush.look(look(2 * LOOK, 9, WOLF_NEAR + 1)).wolf).toBe(true);
    expect(hush.look(look(LOOK + WOLF_GONE_MS, 9, WOLF_NEAR + 1)).wolf).toBe(false);
  });

  test('the wolf is told by its own layer from farther than the silence reaches', () => {
    expect(WOLF_NEAR).toBeLessThan(telegraphOf(loadBundle(), 'predator')!.near_tiles);
  });
});

test('the frame carries where she stands and the nearest wolf that is out', () => {
  const b = loadBundle();
  const wolf = (id: string, at: [number, number], out: boolean): Threat => ({ id, kind: 'predator', at, out });
  expect(nearestHunter([10, 10], [])).toBe(Infinity);
  expect(nearestHunter([10, 10], [wolf('asleep', [10, 11], false)])).toBe(Infinity);
  const near = nearestHunter([10, 10], [wolf('far', [10, 19], true), wolf('near', [13, 14], true), wolf('asleep', [10, 11], false)]);
  expect(near).toBe(5);
  expect(natureAt(b, 0, 10.5, 10.25, 0, SUNRISE, near)).toMatchObject({ at: [10.5, 10.25], hunter: 5 });
  expect(natureAt(b, 0, 10.5, 10.25, 0).hunter).toBe(Infinity);
});

class Param {
  value = 1;
  readonly targets: { value: number; constant: number }[] = [];
  setTargetAtTime(value: number, _at: number, constant: number) { this.targets.push({ value, constant }); }
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  cancelScheduledValues() {}
}

class Node {
  readonly outputs: Node[] = [];
  readonly gain = new Param();
  readonly pan = new Param();
  readonly frequency = new Param();
  readonly playbackRate = new Param();
  buffer: unknown;
  started = false;
  connect(to: Node) { this.outputs.push(to); return to; }
  disconnect() {}
  start() { this.started = true; }
  stop() {}
  setPeriodicWave() {}
}

function audio() {
  const made: Node[] = [];
  const make = () => { const n = new Node(); made.push(n); return n; };
  const context = {
    state: 'running', currentTime: 0, sampleRate: 8_000,
    createGain: make, createStereoPanner: make, createBiquadFilter: make, createBufferSource: make, createOscillator: make,
    createPeriodicWave: () => ({}),
    createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
  };
  return { context: context as unknown as AudioContext, out: new Node(), made };
}

/** Every node between `from` and the end of the chain. */
function chain(from: Node): Node[] {
  const next = from.outputs[0];
  return next ? [next, ...chain(next)] : [];
}

/** What a call plays into: behind its gain and its panner, and a far call's filter before them. */
function into(call: Node): Node {
  const way = chain(call);
  return way[way[0]!.frequency.value === 1 ? 2 : 3]!;
}

/** A player fed four looks a second; `calls` are the night calls it started, by the node chain each one sounds through. */
function night() {
  const { context, out, made } = audio();
  const player = new NaturePlayer(context, out as unknown as AudioNode);
  let tick = 0;
  const calls = () => made.filter((n) => n.started);
  return {
    player, calls,
    run(seconds: number, x: (i: number) => number, hunter = Infinity) {
      const before = calls().length;
      for (let i = 0; i < seconds * 1_000 / LOOK; i++) {
        tick += LOOK;
        player.update(look(tick, x(i), hunter), 0, 0, false);
      }
      return calls().slice(before);
    },
    jump(ms: number) { tick += ms; },
  };
}

const pacing = (i: number) => 2 + (i % 2) * 0.5;
const standing = () => 2;
const inland = () => FROG_SHY + 3;

describe('the frogs and the owl as played', () => {
  test('no frog calls while she walks the bank, the call under way fades, and they start again soon after she stands', () => {
    const n = night();
    const singing = n.run(20, standing);
    expect(singing.length).toBeGreaterThan(1);
    const frogs = into(singing[0]!);
    expect(frogs.gain.targets).toEqual([]);
    n.run(LOOK / 1_000, () => 3);
    expect(frogs.gain.targets).toEqual([{ value: 0, constant: HUSH_FADE }]);
    // the owl may call in this minute: the frogs are the calls through the frogs' own gain
    const throughFrogs = (calls: Node[]) => calls.filter((c) => chain(c).includes(frogs));
    expect(throughFrogs(n.run(60, pacing))).toEqual([]);
    const back = throughFrogs(n.run(STILL_MS / 1_000 + 2.5, standing));
    expect(back.length).toBeGreaterThan(0);
    expect(frogs.gain.targets.at(-1)).toEqual({ value: 1, constant: RETURN_FADE });
  });

  test('a wolf near stops the frogs and the owl, and both come back when it is gone', () => {
    const n = night();
    const before = n.run(150, inland);
    const frogs = into(before[0]!);
    const all = chain(frogs)[0]!;
    const owls = (calls: Node[]) => calls.filter((c) => !chain(c).includes(frogs));
    expect(owls(before).length).toBeGreaterThan(0);
    // the owl has a way of its own, through the walls, and the wolf shuts that too
    const owl = into(owls(before)[0]!);
    expect(before.every((c) => chain(c).includes(owls([c]).length ? owl : all))).toBe(true);
    expect(n.run(200, inland, WOLF_NEAR - 1)).toEqual([]);
    expect(n.player.wolfNear).toBe(true);
    for (const voices of [all, owl]) expect(voices.gain.targets).toEqual([{ value: 0, constant: HUSH_FADE }]);
    const after = n.run(150, inland);
    expect(n.player.wolfNear).toBe(false);
    for (const voices of [all, owl]) expect(voices.gain.targets.at(-1)).toEqual({ value: 1, constant: RETURN_FADE });
    expect(owls(after).length).toBeGreaterThan(0);
    expect(after.length).toBeGreaterThan(owls(after).length);
  });

  test('a save loaded beside the water finds the frogs singing; her first step there silences them', () => {
    const n = night();
    expect(n.run(12, standing).length).toBeGreaterThan(0);
    // another save, far off on the bank and hours later: the jump is no step
    n.jump(3_600_000);
    expect(n.run(12, () => 1).length).toBeGreaterThan(0);
    expect(n.run(30, pacing).length).toBeLessThanOrEqual(1);
  });

  test('a save loaded beside a wolf is silent from the first look', () => {
    const n = night();
    n.run(LOOK / 1_000, standing, 2);
    expect(n.player.wolfNear).toBe(true);
    expect(n.run(120, standing, 2)).toEqual([]);
  });

  test('leaving the game for the title forgets the wolf', () => {
    const n = night();
    n.run(1, standing, 2);
    n.player.update(undefined, 0, 0, false);
    expect(n.player.wolfNear).toBe(false);
  });
});

describe('the crickets', () => {
  afterEach(() => { vi.useRealTimers(); });

  /** The bed's crickets: each chirp's chain is envelope, pan, level, the crickets' gain, the bed, the output. */
  const cricketsOf = (made: Node[]) => chain(made.filter((n) => n.started).at(-1)!)[3]!;

  test('fade for a wolf while the bell goes on, and come back after it', () => {
    vi.useFakeTimers();
    const { context, out, made } = audio();
    const bed = new AmbiencePlayer(context, out as unknown as AudioNode);
    bed.play('night');
    vi.advanceTimersByTime(10_000);
    const crickets = cricketsOf(made);
    expect(chain(crickets)).toHaveLength(2);
    bed.hush(true);
    bed.hush(true);
    expect(crickets.gain.targets).toEqual([{ value: 0, constant: HUSH_FADE }]);
    bed.hush(false);
    expect(crickets.gain.targets.at(-1)).toEqual({ value: 1, constant: RETURN_FADE });
  });

  test('a night that begins with the wolf already near begins without them', () => {
    vi.useFakeTimers();
    const { context, out, made } = audio();
    const bed = new AmbiencePlayer(context, out as unknown as AudioNode);
    bed.hush(true);
    bed.play('night');
    vi.advanceTimersByTime(10_000);
    const crickets = cricketsOf(made);
    expect(crickets.gain.value).toBe(0);
    bed.hush(false);
    expect(crickets.gain.targets).toEqual([{ value: 1, constant: RETURN_FADE }]);
  });
});
