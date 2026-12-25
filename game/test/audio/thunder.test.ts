/** Thunder is a recording that fits the strike's distance: asked for when a storm is charged, never the same take twice running. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';

import { nextThunderStrike, STRIKE_DISTANCE, THUNDER_CHARGE, type ThunderStrike } from '../../src/audio/nature-schedule';
import { NEAR_METRES, OVERHEAD_METRES, pickTake, reachOf, THUNDER_TAKES, thunderShape, ThunderSound, type ThunderTake } from '../../src/audio/thunder';

const strike = (distanceMetres: number, seed = 1): ThunderStrike => ({ atMs: 0, soundAtMs: 0, seed, distanceMetres, pan: 0.3 });
const row = (file: string, reach: ThunderTake['reach']): ThunderTake => ({ file, reach });
const FULL = [row('o1', 'overhead'), row('o2', 'overhead'), row('n1', 'near'), row('n2', 'near'), row('n3', 'near'), row('f1', 'far'), row('f2', 'far')];

test('the strikes of a storm come overhead, near and far, and each takes a take of its own distance', () => {
  const reaches = new Set<string>();
  let last: ThunderTake | undefined;
  let after = 0;
  for (let i = 0; i < 200; i += 1) {
    const next = nextThunderStrike(12, THUNDER_CHARGE, after)!;
    after = next.atMs;
    const take = pickTake(next, FULL, last)!;
    expect(take.reach).toBe(reachOf(next.distanceMetres));
    expect(take).not.toBe(last);
    reaches.add(take.reach);
    last = take;
  }
  expect(reaches.size).toBe(3);
  expect(OVERHEAD_METRES).toBeGreaterThan(STRIKE_DISTANCE[0]);
  expect(NEAR_METRES).toBeLessThan(STRIKE_DISTANCE[1]);
});

test('with a single take of a reach the one beside it follows, and a lone take is all there is', () => {
  const [near, far] = [row('n', 'near'), row('f', 'far')];
  expect(pickTake(strike(500), [near, far])).toBe(near);
  expect(pickTake(strike(500), [near, far], near)).toBe(far);
  expect(pickTake(strike(2_000), [near, far], far)).toBe(near);
  expect(pickTake(strike(2_000), [near], near)).toBe(near);
  expect(pickTake(strike(2_000), [])).toBeUndefined();
});

test('the farther a strike, the quieter and duller, and two strikes at one distance differ', () => {
  const [close, middle, far] = [450, 1_200, 2_200].map((m) => thunderShape(strike(m)));
  expect(close!.level).toBeGreaterThan(middle!.level);
  expect(middle!.level).toBeGreaterThan(far!.level);
  expect(close!.cutoff).toBeGreaterThan(middle!.cutoff);
  expect(middle!.cutoff).toBeGreaterThan(far!.cutoff);
  expect(thunderShape(strike(900, 1)).rate).not.toBe(thunderShape(strike(900, 2)).rate);
});

/** A context whose every node keeps what it was given; the sources started are the thunders heard. */
function stage(answer: (file: string) => boolean = () => true) {
  const started: { buffer: unknown }[] = [];
  const node = () => ({ connect: (to: unknown) => to, disconnect: vi.fn(), frequency: { value: 0 }, gain: { value: 0 }, pan: { value: 0 }, playbackRate: { value: 1 } });
  const context = {
    currentTime: 0,
    createGain: node, createBiquadFilter: node, createStereoPanner: node,
    createBufferSource: () => { const s = { ...node(), buffer: null, onended: undefined as (() => void) | undefined, start: () => { started.push(s); } }; return s; },
    decodeAudioData: (bytes: unknown) => Promise.resolve(bytes),
  };
  const fetcher = vi.fn((file: string) => Promise.resolve({ ok: answer(file), status: 404, arrayBuffer: () => Promise.resolve(file) }));
  const sound = new ThunderSound(context as unknown as BaseAudioContext, {} as AudioNode, fetcher as unknown as typeof fetch, [row('n', 'near'), row('f', 'far')]);
  return { started, context, fetcher, sound };
}
const settled = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

test('the files are asked for once when a storm is charged, and a strike before they come is silent', async () => {
  const { started, fetcher, sound } = stage();
  sound.play(strike(600));
  expect(fetcher).not.toHaveBeenCalled();
  sound.near();
  sound.near();
  sound.play(strike(600));
  expect(started).toHaveLength(0);
  await settled();
  sound.near();
  expect(fetcher.mock.calls.map(([file]) => file)).toEqual(['n', 'f']);
  for (let i = 0; i < 4; i += 1) sound.play(strike(600));
  expect(started.map((s) => s.buffer)).toEqual(['n', 'f', 'n', 'f']);
});

test('a file that will not come is asked for again a minute later, and the other plays meanwhile', async () => {
  const { started, context, fetcher, sound } = stage((file) => file === 'f');
  sound.near();
  await settled();
  sound.play(strike(600));
  sound.play(strike(600));
  expect(started.map((s) => s.buffer)).toEqual(['f', 'f']);
  context.currentTime = 59;
  sound.near();
  expect(fetcher).toHaveBeenCalledTimes(2);
  context.currentTime = 61;
  sound.near();
  expect(fetcher.mock.calls.map(([file]) => file)).toEqual(['n', 'f', 'n']);
});

test('every take has its file, small, and its licence line', () => {
  const home = fileURLToPath(new URL('../../public/', import.meta.url));
  const licence = readFileSync(`${home}sounds/LICENSE.txt`, 'utf8');
  for (const { file } of THUNDER_TAKES) {
    expect(existsSync(home + file), file).toBe(true);
    expect(statSync(home + file).size, file).toBeLessThan(200_000);
    expect(licence).toContain(file.replace('sounds/', ''));
  }
  expect(new Set(THUNDER_TAKES.map((t) => t.reach)).size).toBeGreaterThan(1);
});
