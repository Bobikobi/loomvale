/** Thunder is a recording that fits the strike's distance: asked for when a storm is charged, never the same take twice running. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';

import { NEAREST, nextThunderStrike, STRIKE_DISTANCE, THUNDER_CHARGE, type ThunderStrike } from '../../src/audio/nature-schedule';
import { BLOW_NEAR, CLAP_ROLL, PACE, pickRoll, pickTake, RAIN_DIP, RAIN_UNDER, rainWay, REACH_METRES, reachOf, REST, ROLL_CUT, ROLL_SHARE, THUNDER_REACH, THUNDER_TAKES, thunderShape, ThunderSound, type ThunderTake } from '../../src/audio/thunder';

const strike = (distanceMetres: number, seed = 1): ThunderStrike => ({ atMs: 0, soundAtMs: 0, seed, distanceMetres, leadMs: distanceMetres <= NEAREST.metres ? NEAREST.leadMs : 0, pan: 0.3 });
const row = (file: string, weight: ThunderTake['weight'], lead?: number): ThunderTake => ({ file, weight, gain: 1, lead });
const TEAR = THUNDER_TAKES[0]!;

/** Every strike of a storm without an end, with the take it draws. */
function storm(seed: number, strikes: number) {
  let heard: ThunderTake[] = [];
  let after = 0;
  return Array.from({ length: strikes }, () => {
    const at = nextThunderStrike(seed, THUNDER_CHARGE, after)!;
    after = at.atMs;
    const take = pickTake(at, THUNDER_TAKES, heard)!;
    heard = [take, ...heard].slice(0, REST);
    return { at, take };
  });
}

test('a long storm has variety: every take plays, none twice in a row, none too often, and no beat is even', () => {
  const long = storm(12, 600);
  const count = (file: string) => long.filter(({ take }) => take.file === file).length;
  console.info(THUNDER_TAKES.map(({ file }) => `${file} ${count(file)}`).join(', '));
  for (const { file } of THUNDER_TAKES) {
    expect(count(file), file).toBeGreaterThan(10);
    expect(count(file), file).toBeLessThan(600 * 0.4);
  }
  long.forEach(({ take }, i) => { if (i > 0) expect(take).not.toBe(long[i - 1]!.take); });
  // and hardly ever one of the three before it
  const soon = long.filter(({ take }, i) => long.slice(Math.max(0, i - REST), i).some((b) => b.take === take)).length;
  expect(soon / long.length).toBeLessThan(0.02);
  // the gaps between two thunders, and between two of the nearest, are spread wide
  const spread = (at: number[]) => {
    const gaps = at.slice(1).map((v, i) => v - at[i]!);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) / mean;
  };
  expect(spread(long.map(({ at }) => at.soundAtMs))).toBeGreaterThan(0.15);
  const nearest = long.filter(({ at }) => reachOf(at.distanceMetres) === 'nearest');
  expect(spread(nearest.map(({ at }) => at.soundAtMs))).toBeGreaterThan(0.5);
  expect(nearest.length / long.length).toBeLessThan(0.12);
  // the tearing one is the nearest strike's usual thunder, not its only one, and no other's
  const tears = nearest.filter(({ take }) => take === TEAR).length;
  expect(tears / nearest.length).toBeGreaterThan(0.5);
  expect(tears).toBeLessThan(nearest.length);
  expect(tears).toBe(count(TEAR.file));
});

test('no ten minutes of a storm are the same few thunders over and over', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const ten = storm(seed, 200).filter(({ at }) => at.atMs < 600_000);
    expect(ten.length).toBeGreaterThan(8);
    expect(new Set(ten.map(({ take }) => take)).size, `storm ${seed}`).toBeGreaterThanOrEqual(4);
    // each playing is its own: side, level, highs, pace and roll
    const looks = ten.map(({ at }) => JSON.stringify([at.pan, thunderShape(at)]));
    expect(new Set(looks).size).toBe(ten.length);
  }
});

test('the reaches cover every strike there is, and every one has more than one take', () => {
  expect(REACH_METRES.nearest).toBeGreaterThan(STRIKE_DISTANCE[0]);
  expect(REACH_METRES.near).toBeLessThan(STRIKE_DISTANCE[1]);
  for (const reach of THUNDER_REACH) expect(THUNDER_TAKES.filter((take) => take.weight[reach]).length, reach).toBeGreaterThan(1);
});

test('while the files are still coming a strike with no take of its reach, or only the one just heard, is silent', () => {
  const [near, far] = [row('n', { close: 1 }), row('f', { far: 1 })];
  expect(pickTake(strike(700), [near, far])).toBe(near);
  expect(pickTake(strike(700), [near, far], [near])).toBeUndefined();
  expect(pickTake(strike(2_000), [near])).toBeUndefined();
  expect(pickTake(strike(2_000), [])).toBeUndefined();
});

test('the farther a strike, the quieter and duller, and its own seed sets its pace and the length of its roll', () => {
  const [close, middle, far] = [60, 1_200, 2_200].map((m) => thunderShape(strike(m)));
  expect(close!.level).toBeGreaterThan(middle!.level);
  expect(middle!.level).toBeGreaterThan(far!.level);
  expect(close!.cutoff).toBeGreaterThan(middle!.cutoff);
  expect(middle!.cutoff).toBeGreaterThan(far!.cutoff);
  const shapes = Array.from({ length: 200 }, (_, seed) => thunderShape(strike(900, seed)));
  for (const [key, [from, to]] of [['rate', PACE], ['roll', ROLL_SHARE]] as const) {
    const values = shapes.map((shape) => shape[key]);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(from);
    expect(Math.max(...values)).toBeLessThanOrEqual(to);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan((to - from) * 0.8);
  }
});

/** A context whose every node keeps what it was given; the sources started are the thunders heard. */
function stage(answer: (file: string) => boolean = () => true, takes = [row('n', { close: 1 }), row('f', { close: 1 })], rain?: AudioParam) {
  const nodes: { disconnect: ReturnType<typeof vi.fn> }[] = [];
  const node = () => {
    const made = { connect: (to: unknown) => to, disconnect: vi.fn(), frequency: { value: 0 },
      gain: { value: 0, setTargetAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, pan: { value: 0 }, playbackRate: { value: 1 } };
    nodes.push(made);
    return made;
  };
  const source = () => {
    const made = { ...node(), buffer: null as unknown, at: 0, offset: 0, stop: vi.fn(),
      onended: undefined as (() => void) | undefined,
      start: (at: number, offset = 0) => { made.at = at; made.offset = offset; started.push(made); } };
    return made;
  };
  const started: ReturnType<typeof source>[] = [];
  const context = {
    currentTime: 0,
    createGain: node, createBiquadFilter: node, createStereoPanner: node,
    createBufferSource: source,
    decodeAudioData: (name: unknown) => Promise.resolve({ name, duration: 12 }),
  };
  const fetcher = vi.fn((file: string) => Promise.resolve({ ok: answer(file), status: 404, arrayBuffer: () => Promise.resolve(file) }));
  const sound = new ThunderSound(context as unknown as BaseAudioContext, {} as AudioNode, fetcher as unknown as typeof fetch, takes, rain);
  return { started, context, fetcher, sound, nodes };
}
const settled = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

test('the files are asked for once when a storm is charged, and a strike before they come is silent', async () => {
  const { started, fetcher, sound } = stage();
  sound.strike(strike(600));
  expect(fetcher).not.toHaveBeenCalled();
  sound.near();
  sound.near();
  sound.strike(strike(600));
  expect(started).toHaveLength(0);
  await settled();
  sound.near();
  expect(fetcher.mock.calls.map(([file]) => file)).toEqual(['n', 'f']);
  for (let i = 0; i < 4; i += 1) sound.strike(strike(600));
  const names = started.map((s) => (s.buffer as { name: string }).name);
  expect(names).toHaveLength(4);
  names.forEach((name, i) => { if (i > 0) expect(name).not.toBe(names[i - 1]); });
});

test('a file that will not come is asked for again a minute later, and the other plays meanwhile', async () => {
  const { started, context, fetcher, sound } = stage((file) => file === 'f');
  sound.near();
  await settled();
  sound.strike(strike(600));
  expect(started.map((s) => (s.buffer as { name: string }).name)).toEqual(['f']);
  context.currentTime = 59;
  sound.near();
  expect(fetcher).toHaveBeenCalledTimes(2);
  context.currentTime = 61;
  sound.near();
  expect(fetcher.mock.calls.map(([file]) => file)).toEqual(['n', 'f', 'n']);
});

test('the blow comes when the sound of the strike does, and what crackles before it leads up to it from the flash', async () => {
  const { started, context, sound } = stage(undefined, [row('tear', { nearest: 1 }, 1.3)]);
  context.currentTime = 100;
  sound.near();
  await settled();
  for (const seed of [1, 2, 3]) {
    const { at, playbackRate } = (sound.strike(strike(50, seed)), started.at(-1)!);
    // the crackle starts with the first faint flicker, or within a third of a second of it, and the blow is where the distance puts it
    expect(at).toBeGreaterThanOrEqual(100);
    expect(at).toBeLessThan(100.34);
    expect(at + 1.3 / playbackRate.value).toBeGreaterThanOrEqual(101.3 + 50 / 343 - 0.001);
    expect(at + 1.3 / playbackRate.value).toBeLessThan(101.3 + 50 / 343 + 0.12);
  }
});

test('a thunder still on its way does not come once the storm is left, and one that sounds plays out', async () => {
  const { started, context, sound } = stage(undefined, [row('n', { close: 1 }), row('f', { far: 1 })]);
  sound.near();
  await settled();
  sound.strike(strike(700));
  context.currentTime = 3;
  sound.strike(strike(2_000));
  const stops = started.map((s) => s.stop.mock.calls.length);
  sound.drop();
  expect(started.map((s, i) => s.stop.mock.calls.length - stops[i]!)).toEqual([0, 1]);
});

test('the rain gives way under a near blow, by how near it is, and comes back slowly', async () => {
  const moves: [number, number, number][] = [];
  const cancelled: number[] = [];
  const rain = { setTargetAtTime: (...move: [number, number, number]) => { moves.push(move); }, cancelScheduledValues: (at: number) => { cancelled.push(at); } };
  const { context, sound } = stage(undefined, [row('tear', { nearest: 1 }, 1.3), row('n', { close: 1 }), row('m', { near: 1 }), row('f', { far: 1 })], rain as unknown as AudioParam);
  sound.near();
  await settled();
  context.currentTime = 100;
  sound.strike(strike(54));
  // with the blow and not with the crackle before it
  const blow = 100 + 1.3 + 54 / 343;
  expect(moves).toHaveLength(2);
  expect(moves[0]![0]).toBeCloseTo(RAIN_UNDER.left);
  expect(moves[0]![1]).toBeGreaterThanOrEqual(blow - 0.001);
  expect(moves[0]![1]).toBeLessThan(blow + 0.2);
  // nearly all the way down within a tenth of a second, and back over two to three
  expect(Math.exp(-0.1 / moves[0]![2])).toBeLessThan(0.05);
  expect(moves[1]).toEqual([1, moves[0]![1] + RAIN_UNDER.hold, RAIN_UNDER.back]);
  expect(3 * RAIN_UNDER.back).toBeGreaterThanOrEqual(2);
  expect(3 * RAIN_UNDER.back).toBeLessThanOrEqual(3);
  // from 800 m on it only dips, slowly, and is heard with the thunder
  sound.strike(strike(BLOW_NEAR.gone));
  sound.strike(strike(2_000));
  expect(moves).toHaveLength(6);
  for (const down of [moves[2]!, moves[4]!]) expect([down[0], down[2]]).toEqual([RAIN_DIP.left, RAIN_DIP.fall]);
  for (const up of [moves[3]!, moves[5]!]) expect([up[0], up[2]]).toEqual([1, RAIN_DIP.back]);
  // a thunder that never comes leaves the rain as it was
  sound.strike(strike(700));
  sound.drop();
  expect(cancelled).toEqual([100]);
  expect(moves.at(-1)).toEqual([1, 100, RAIN_UNDER.back]);
});

test('the nearer the blow, the louder it is and the less rain is left under it', () => {
  const shapes = [50, 150, 300, 500, 700, 800, 1_500].map((m) => thunderShape(strike(m)));
  shapes.forEach((shape, i) => {
    if (i === 0) return;
    expect(shape.level).toBeLessThanOrEqual(shapes[i - 1]!.level);
    expect(shape.rain).toBeGreaterThanOrEqual(shapes[i - 1]!.rain);
  });
  expect(shapes[0]!.level).toBeGreaterThan(1.1 * shapes[5]!.level);
  expect(shapes.map(({ rain }) => rain).filter((left) => left === RAIN_DIP.left)).toHaveLength(2);
});

test('the rain stays down longer the farther the thunder, with no step at the end of a near blow', () => {
  const holds = [150, 300, 500, 700, 799, 800].map((m) => rainWay(m).hold);
  holds.slice(1).forEach((hold, i) => expect(hold).toBeGreaterThan(holds[i]!));
  expect(holds.at(-1)! - holds.at(-2)!).toBeLessThan(0.05);
});

test('every take has its file, small, and its licence line', () => {
  const home = fileURLToPath(new URL('../../public/', import.meta.url));
  const licence = readFileSync(`${home}sounds/LICENSE.txt`, 'utf8');
  for (const { file } of THUNDER_TAKES) {
    expect(existsSync(home + file), file).toBe(true);
    expect(statSync(home + file).size, file).toBeLessThan(200_000);
    expect(licence).toContain(file.replace('sounds/', ''));
  }
});

test('the strike seed gives about one clap in three a separate roll, only through the near reach', () => {
  const approved = ['sounds/thunder-near-2.mp3', 'sounds/thunder-far-1.mp3', 'sounds/thunder-far-2.mp3'];
  for (const [metres, draws] of [[50, true], [700, true], [1_400, true], [2_200, false]] as const) {
    let rolls = 0;
    for (let seed = 0; seed < 3_200; seed += 1) {
      const blow = strike(metres, seed);
      const clap = pickTake(blow, THUNDER_TAKES)!;
      const roll = pickRoll(blow, clap);
      expect(pickRoll(blow, clap)).toBe(roll);
      if (!roll) continue;
      expect(approved).toContain(roll.file);
      expect(roll.file).not.toBe(clap.file);
      rolls += 1;
    }
    if (draws) {
      expect(rolls / 3_200).toBeGreaterThanOrEqual(0.28);
      expect(rolls / 3_200).toBeLessThanOrEqual(0.38);
    } else expect(rolls).toBe(0);
  }
});

test('a roll starts under the clap, makes no second rain dip, and both paths disconnect', async () => {
  const rain = { setTargetAtTime: vi.fn() };
  const { started, sound, nodes } = stage(undefined, [...THUNDER_TAKES], rain as unknown as AudioParam);
  sound.near();
  await settled();
  const blow = strike(50, 2);
  sound.strike(blow);
  expect(started).toHaveLength(2);
  const [clap, roll] = started;
  const arrival = clap!.at + TEAR.lead! / clap!.playbackRate.value;
  expect(roll!.at - arrival).toBeCloseTo(CLAP_ROLL.startsSeconds);
  expect(roll!.at).toBeLessThan(clap!.stop.mock.calls[0]![0]);
  expect(roll!.offset).toBeGreaterThan(0);
  expect(roll!.stop.mock.calls[0]![0] - arrival).toBeCloseTo(CLAP_ROLL.endsSeconds);
  expect(rain.setTargetAtTime).toHaveBeenCalledTimes(2);
  expect(clap!.onended).toBeTypeOf('function');
  expect(roll!.onended).toBeTypeOf('function');
  clap!.onended!();
  roll!.onended!();
  expect(nodes.every(({ disconnect }) => disconnect.mock.calls.length === 1)).toBe(true);
});

test('a selected roll that has not loaded falls back to the clap and a cellar only plays the clap', async () => {
  const blow = strike(50, 2);
  const tail = pickRoll(blow, TEAR)!;
  for (const cellar of [false, true]) {
    const { started, sound } = stage((file) => cellar || file !== tail.file, [...THUNDER_TAKES]);
    sound.near();
    await settled();
    sound.strike(blow, undefined, cellar);
    expect(started.map(({ buffer }) => (buffer as { name: string }).name)).toEqual([TEAR.file]);
  }
});

test('another strike can start while the previous roll sounds without stacking the two rolls', async () => {
  const { context, started, sound } = stage(undefined, [...THUNDER_TAKES]);
  sound.near();
  await settled();
  sound.strike(strike(350, 6));
  expect(started).toHaveLength(2);
  context.currentTime = 4;
  expect(context.currentTime).toBeLessThan(started[1]!.stop.mock.calls[0]![0]);
  sound.strike(strike(350, 2));
  expect(started).toHaveLength(4);
  expect(started[1]!.stop).toHaveBeenLastCalledWith(started[2]!.at + ROLL_CUT);
});

test('leaving the storm before the clap cancels both sources, and the sleep cue plays a single far take', async () => {
  const { started, sound } = stage(undefined, [...THUNDER_TAKES]);
  sound.near();
  await settled();
  const blow = strike(350, 6);
  sound.strike(blow);
  expect(started).toHaveLength(2);
  sound.drop();
  for (const source of started) expect(source.stop).toHaveBeenLastCalledWith();
  await sound.farRoll(blow, {} as AudioNode, new AbortController().signal);
  expect(started).toHaveLength(3);
  expect((started[2]!.buffer as { name: string }).name).toBe(pickTake(strike(STRIKE_DISTANCE[1], blow.seed), THUNDER_TAKES)!.file);
});
