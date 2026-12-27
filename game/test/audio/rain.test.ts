/** The recorded rain: three recordings on one scale, asked for when due, and nothing left of them under a dry sky. */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';

import { RAIN_FIRST, RAIN_KEPT, RAIN_LOOP, RAIN_TOP, RAINS, rainMix, RainSound } from '../../src/audio/rain';

const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
interface Made { outputs: unknown[]; disconnect: ReturnType<typeof vi.fn>; gain: ReturnType<typeof param>; buffer?: unknown; loopStart?: number; loopEnd?: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended?: () => void }

function stage(answer: (file: string) => boolean = () => true) {
  const made = { gains: [] as Made[], sources: [] as Made[] };
  const node = (list: Made[]) => (): Made => {
    const n: Made = { outputs: [], disconnect: vi.fn(), gain: param(), start: vi.fn(), stop: vi.fn() };
    Object.assign(n, { connect: (to: unknown) => { n.outputs.push(to); return to; } });
    list.push(n);
    return n;
  };
  const files: string[] = [];
  const context = { currentTime: 100, createGain: node(made.gains), createBufferSource: node(made.sources), decodeAudioData: () => Promise.resolve({ duration: 40.5 }) };
  const fetcher = (file: string) => { files.push(file); return Promise.resolve({ ok: answer(file), status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); };
  const rain = new RainSound(context as unknown as BaseAudioContext, {} as AudioNode, fetcher as unknown as typeof fetch, () => 0);
  const come = async (level: number) => { rain.day(level); for (let i = 0; i < 8; i += 1) await Promise.resolve(); rain.day(level); };
  return { ...made, files, context, rain, come };
}

test('on the scale each recording has its own stretch alone, and between two they cross with no dip', () => {
  expect(rainMix(0)).toEqual([0, 0, 0]);
  expect(rainMix(0.05)[0]).toBeCloseTo(0.5);
  for (const [i, { at }] of RAINS.entries()) expect(rainMix(at).map((v) => Math.round(v * 1e6) / 1e6)).toEqual(RAINS.map((_, k) => (k === i ? 1 : 0)));
  expect(rainMix(1)).toEqual([0, 0, 1]);
  expect(rainMix(3)).toEqual(rainMix(1));
  let was = rainMix(0);
  for (let level = 0.005; level <= 1; level += 0.005) {
    const mix = rainMix(level);
    if (level >= RAINS[0].at) expect(mix.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1);
    mix.forEach((v, i) => expect(Math.abs(v - was[i]!)).toBeLessThan(0.06));
    was = mix;
  }
});

test('only the recordings that are due are fetched, once, and not in the first seconds of a game', async () => {
  const { context, come, files, sources } = stage();
  context.currentTime = RAIN_FIRST - 1;
  await come(0.05);
  expect(files).toEqual([]);
  context.currentTime = RAIN_FIRST;
  await come(0.05);
  await come(0.08);
  expect(files).toEqual([RAINS[0].file]);
  await come(0.3);
  expect(files).toEqual([RAINS[0].file, RAINS[1].file]);
  expect(sources).toHaveLength(2);
  expect(sources[1]).toMatchObject({ loop: true, loopStart: RAIN_LOOP.from, loopEnd: RAIN_LOOP.to });
});

test('the drops lead: the sound follows each frame, and the day\'s level waits until the feed ends', async () => {
  const { context, rain, come, gains } = stage();
  await come(0.3);
  context.currentTime += 5;
  rain.day(0.5);
  const level = () => gains[1]!.gain.setTargetAtTime.mock.lastCall!;
  expect(level()[0]).toBeCloseTo(RAIN_TOP);
  rain.feed(0.4);
  expect(level()[0]).toBeCloseTo(rainMix(0.4)[1]! * RAIN_TOP);
  expect(level()[2]).toBeLessThanOrEqual(0.05);
  const calls = gains[1]!.gain.setTargetAtTime.mock.calls.length;
  context.currentTime += 0.25;
  rain.day(0.5);
  expect(gains[1]!.gain.setTargetAtTime.mock.calls).toHaveLength(calls);
  rain.endFeed();
  rain.day(0.5);
  expect(level()[0]).toBeCloseTo(RAIN_TOP);
});

test('a recording that comes into a falling rain rises slowly, though its level is set every frame', async () => {
  const { context, rain, come, gains } = stage();
  await come(0.5);
  const slow = gains[0]!.gain.setTargetAtTime.mock.lastCall![2] as number;
  context.currentTime += 0.016;
  rain.feed(0.49);
  expect(gains[0]!.gain.setTargetAtTime.mock.lastCall![2]).toBe(slow);
  context.currentTime += 5;
  rain.feed(0.48);
  expect(gains[0]!.gain.setTargetAtTime.mock.lastCall![2]).toBeLessThan(slow / 2);
});

test('when the rain ends its sources stop, and after a while the recordings are let go', async () => {
  const { context, rain, come, files, sources, gains } = stage();
  await come(0.5);
  rain.day(0);
  expect(gains[0]!.gain.setTargetAtTime.mock.lastCall![0]).toBe(0);
  expect(sources[0]!.stop).toHaveBeenCalledTimes(1);
  sources[0]!.onended!();
  expect(gains[0]!.disconnect).toHaveBeenCalled();
  // a short dry spell keeps them
  context.currentTime += RAIN_KEPT - 1;
  rain.day(0);
  await come(0.5);
  expect(files).toHaveLength(1);
  rain.day(0);
  context.currentTime += RAIN_KEPT + 1;
  rain.day(0);
  await come(0.5);
  expect(files).toHaveLength(2);
});

test('in a long steady rain the recording it left is let go, and the same level asks for nothing more', async () => {
  const { context, rain, come, files, gains } = stage();
  await come(0.05);
  await come(0.5);
  expect(files).toEqual([RAINS[0].file, RAINS[1].file]);
  context.currentTime += RAIN_KEPT + 1;
  rain.day(0.5);
  const calls = gains[1]!.gain.setTargetAtTime.mock.calls.length;
  for (let i = 0; i < 5; i += 1) rain.day(0.5);
  expect(gains[1]!.gain.setTargetAtTime.mock.calls).toHaveLength(calls);
  // back to a light rain: its file is asked for again
  await come(0.05);
  expect(files).toEqual([RAINS[0].file, RAINS[1].file, RAINS[0].file]);
});

test('while a recording that is due does not come the nearest one falls in its place, and it is asked for again after a minute', async () => {
  let here = false;
  const { context, rain, come, files, sources, gains } = stage((file) => here || file === RAINS[1].file);
  await come(0.5);
  await come(1);
  expect(files).toEqual([RAINS[1].file, RAINS[2].file]);
  context.currentTime += 5;
  rain.day(1);
  expect(sources[0]!.stop).not.toHaveBeenCalled();
  expect(gains[0]!.gain.setTargetAtTime.mock.lastCall![0]).toBeCloseTo(RAIN_TOP);
  here = true;
  context.currentTime += 61;
  await come(1);
  expect(files).toEqual([RAINS[1].file, RAINS[2].file, RAINS[2].file]);
  // the two change places at one pace
  const [out, into] = [gains[0]!, gains[1]!].map((g) => g.gain.setTargetAtTime.mock.lastCall!);
  expect([out![0], into![0]]).toEqual([0, RAIN_TOP]);
  expect(out![2]).toBe(into![2]);
});

test('a level fed every frame that stays the same is set a few times a second at most, also while a file is missing', async () => {
  const { context, rain, come, gains } = stage((file) => file === RAINS[1].file);
  await come(0.5);
  await come(0.7);
  const calls = () => gains[0]!.gain.setTargetAtTime.mock.calls.length;
  const before = calls();
  for (let i = 0; i < 60; i += 1) { context.currentTime += 1 / 60; rain.feed(0.7); }
  expect(calls() - before).toBeLessThanOrEqual(5);
});

test('a recording that comes after its rain has ended is let go too', async () => {
  const { context, rain, files, come } = stage();
  rain.day(0.5);
  rain.day(0);
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
  rain.day(0);
  context.currentTime += RAIN_KEPT + 1;
  rain.day(0);
  await come(0.5);
  expect(files).toHaveLength(2);
});

test('its files are there, under 1.5 MB in all, each with its licence line', () => {
  const home = fileURLToPath(new URL('../../public/', import.meta.url));
  expect(RAINS.reduce((sum, { file }) => sum + statSync(home + file).size, 0)).toBeLessThan(1_500_000);
  const licence = readFileSync(`${home}sounds/LICENSE.txt`, 'utf8');
  for (const { file } of RAINS) expect(licence).toContain(file.replace('sounds/', ''));
});
