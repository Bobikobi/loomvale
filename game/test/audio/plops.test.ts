/** What falls into water is a recording: a set a kind, never one take twice in a row, silent past its reach, and the plop made by code only until the file has come. */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';

import { hearing } from '../../src/audio/heard';
import { nextTake, PLOP_FILE, PLOP_PACE, PLOP_TAKES, PLOP_TOP, PlopSound, type PlopId } from '../../src/audio/plops';

const KINDS = Object.keys(PLOP_TAKES) as PlopId[];
const spans = [...new Set(KINDS.flatMap((id) => [...PLOP_TAKES[id].takes] as (readonly [number, number])[]))].sort((a, b) => a[0] - b[0]);

function rig(answer: () => Promise<Response> = async () => new Response(new ArrayBuffer(8))) {
  const made: { from: number; seconds: number; rate: number; level: number; end: (() => void) | null }[] = [];
  let left = 0;
  const node = <T extends object>(own: T) => ({ ...own, connect: (to: unknown) => { left += 1; return to; }, disconnect: () => { left -= 1; } });
  let level = { gain: { value: 0 } };
  const context = {
    currentTime: 0,
    decodeAudioData: async () => ({ duration: 17.45 }),
    createGain: () => (level = node({ gain: { value: 0 } })),
    createStereoPanner: () => node({ pan: { value: 0 } }),
    createBiquadFilter: () => node({ type: '', frequency: { value: 0 } }),
    createBufferSource: () => {
      const source = node({ buffer: null, playbackRate: { value: 1 }, onended: null as (() => void) | null, start: (_at: number, from: number, seconds: number): void => {
        const own = level;
        made.push({ from, seconds, rate: source.playbackRate.value, get level() { return own.gain.value; }, get end() { return source.onended; } });
      } });
      return source;
    },
  };
  const fetcher = vi.fn(answer);
  return { made, context, fetcher, nodes: () => left, plops: new PlopSound(context as unknown as BaseAudioContext, {} as AudioNode, fetcher as unknown as typeof fetch) };
}

test('fourteen takes lie in the file, a tenth of a second of silence between any two', () => {
  expect(KINDS.map((id) => PLOP_TAKES[id].takes.length)).toEqual([4, 5, 3, 2, 2]);
  expect(spans).toHaveLength(14);
  spans.slice(1).forEach(([from], i) => expect(from - spans[i]![0] - spans[i]![1], `before ${from}`).toBeGreaterThan(0.099));
  const file = fileURLToPath(new URL(`../../public/${PLOP_FILE}`, import.meta.url));
  // 80 kbit a second: the file is as long as its last take needs
  expect((statSync(file).size * 8) / 80_000).toBeGreaterThan(spans.at(-1)![0] + spans.at(-1)![1] + 0.1);
  expect(statSync(file).size).toBeLessThan(200_000);
  expect(readFileSync(fileURLToPath(new URL('../../public/sounds/LICENSE.txt', import.meta.url)), 'utf8')).toMatch(/plops\.mp3[\s\S]*sforsman[\s\S]*CC BY 3\.0/);
});

test('a stone and a fish never share a take, and the float is a small stone', () => {
  const starts = (id: PlopId) => PLOP_TAKES[id].takes.map(([from]) => from);
  const kinds = ['stoneplop', 'boulderplop', 'fishrise', 'fishout'] as const;
  expect(new Set(kinds.flatMap(starts)).size).toBe(14);
  expect(starts('stoneplop')).toEqual(expect.arrayContaining(starts('floatplop')));
  expect(PLOP_TAKES.floatplop.gain).toBeLessThan(PLOP_TAKES.stoneplop.gain);
});

test('no take comes twice in a row, and every one comes', () => {
  for (const count of [2, 3, 4]) {
    const seen = new Set<number>();
    let last: number | undefined;
    for (let i = 0; i < 200; i += 1) {
      const next = nextTake(last, count, Math.random);
      expect(next).not.toBe(last);
      expect(next).toBeLessThan(count);
      seen.add((last = next));
    }
    expect(seen.size).toBe(count);
  }
});

test('the file is asked for once, the caller stands in until it is here, and nothing is left after a take', async () => {
  const { plops, fetcher, made, nodes } = rig();
  expect(fetcher).not.toHaveBeenCalled();
  expect(plops.play('stoneplop')).toBe(false);
  plops.near();
  await vi.waitFor(() => expect(plops.play('stoneplop')).toBe(true));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(plops.play('floatplop', { gain: 0.5, pan: 0.2, lowpass: 1_200 })).toBe(true);
  const [stone, float] = made;
  expect(stone!.level).toBeCloseTo(PLOP_TOP);
  expect(float!.level).toBeCloseTo(PLOP_TOP * 0.5 * PLOP_TAKES.floatplop.gain);
  expect(Math.abs(stone!.rate - 1)).toBeLessThanOrEqual(PLOP_PACE);
  for (const take of made) take.end!();
  expect(nodes()).toBe(0);
});

test('a file that would not come is asked for again a minute later', async () => {
  const { plops, fetcher, context } = rig(async () => new Response(null, { status: 404 }));
  plops.near();
  await new Promise((done) => setTimeout(done));
  context.currentTime = 59;
  plops.near();
  expect(fetcher).toHaveBeenCalledTimes(1);
  context.currentTime = 60;
  plops.near();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('each is whole beside the player, softer on the way and silent past its row of the distance table', () => {
  const reach = { stoneplop: [1.5, 7], boulderplop: [2, 14], fishrise: [1.5, 7], fishout: [1.5, 7], floatplop: [1, 5] } as const;
  for (const id of KINDS) {
    const [whole, gone] = reach[id];
    expect(hearing(id, { tiles: whole })?.gain, id).toBe(1);
    const half = hearing(id, { tiles: (whole + gone) / 2 })!.gain;
    expect(half, id).toBeGreaterThan(0);
    expect(half, id).toBeLessThan(1);
    expect(hearing(id, { tiles: gone }), id).toBeNull();
  }
});
