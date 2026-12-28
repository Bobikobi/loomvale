/** The kinds that are recordings: takes in a file, never one twice in a row, asked for once, and until the file has come a blow is the made sound and a step is silent. A recorded step keeps the body of each race. */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';

import { RECORDED, type RecordedId, Recordings, type VoiceId, VOICES } from '../../src/audio/recorded';
import { playStep, recordedStep, STEP_BODIES, STEP_RECORDING, STEP_VOICES, type StepVoice } from '../../src/audio/steps';
import { PURR } from '../../src/room-sound';
import { nextOften, nextSeldom, nextTake, TakePlayer, type TakeSet, WAIT_MS } from '../../src/audio/takes';

const ALL: Record<string, TakeSet> = { ...RECORDED, ...VOICES };
const KINDS = Object.keys(ALL);
/** Sounds of one take, each with its reason: every other has two, or wanders wider (`swell`), so it is never the same twice in a row. */
const ONE_TAKE: Readonly<Record<string, string>> = {
  growl: 'the wolf\'s warning: the owner picked this one alone on 26.12, over every other that was found',
};
/** An effect is heard over and over: three takes, or fewer that wander wider. A voice of the land comes half a minute apart, and two are enough. */
const tooFew = (id: string, takes: number): boolean => !(id in ONE_TAKE) && !(ALL[id] && 'swell' in ALL[id]) && takes < (id in VOICES ? 2 : 3);
const at = (path: string) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));

function rig(answer: () => Promise<Response> = async () => new Response(new ArrayBuffer(8))) {
  const made: { at: number; from?: number; seconds?: number; rate: number; level?: number; fades: number; end: (() => void) | null }[] = [];
  let left = 0;
  const node = <T extends object>(own: T) => ({ ...own, connect: (to: unknown) => { left += 1; return to; }, disconnect: () => { left -= 1; } });
  let level: { gain: { value: number }; fades: number } | undefined;
  const context = {
    currentTime: 0, sampleRate: 44_100,
    decodeAudioData: vi.fn(async () => ({ duration: 6 })),
    createBuffer: vi.fn((_n: number, length: number) => ({ getChannelData: () => new Float32Array(length) })),
    createGain: () => { const own = { gain: { value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => void (own.fades += 1) }, fades: 0 }; level = own; return node(own); },
    createStereoPanner: () => node({ pan: { value: 0 } }),
    createBiquadFilter: () => node({ type: '', frequency: { value: 0 } }),
    createBufferSource: () => {
      const source = node({ buffer: null, playbackRate: { value: 1 }, onended: null as (() => void) | null, start: (when: number, from?: number, seconds?: number): void => {
        made.push({ at: when, from, seconds, rate: source.playbackRate.value, level: from === undefined ? undefined : level?.gain.value, fades: level?.fades ?? 0, get end() { return source.onended; } });
        level = undefined;
      } });
      return source;
    },
  };
  const fetcher = vi.fn(answer);
  const audio = context as unknown as BaseAudioContext;
  return { made, context, audio, fetcher, nodes: () => left, player: (id: RecordedId) => new TakePlayer(audio, RECORDED[id], fetcher as unknown as typeof fetch) };
}
afterEach(() => { vi.unstubAllGlobals(); });

test.each(KINDS)('%s: its takes lie apart inside its file, and its source is named', (id) => {
  const { file, takes: spans } = ALL[id]!;
  expect(tooFew(id, spans.length)).toBe(false);
  spans.slice(1).forEach(([from], i) => expect(from - spans[i]![0] - spans[i]![1]).toBeGreaterThan(0.049));
  const { size } = statSync(at(file));
  // 64 kbit a second
  expect((size * 8) / 64_000).toBeGreaterThan(spans.at(-1)![0] + spans.at(-1)![1] + 0.05);
  // a call goes on for seconds, a blow does not
  const calls = id in VOICES || id === 'howl' || id === 'snarl' || id === 'bag' || id === 'latch';
  expect(size).toBeLessThan(calls ? 110_000 : 50_000);
  expect(readFileSync(at('sounds/LICENSE.txt'), 'utf8')).toContain(file.slice('sounds/'.length));
});

test('a sound of one take is refused, but the one named', () => {
  expect(tooFew('growl', 1)).toBe(false);
  for (const id of ['snarl', 'howl', 'owl', 'frog']) expect(tooFew(id, 1), id).toBe(true);
  expect(Object.keys(ONE_TAKE).filter((id) => ALL[id]?.takes.length !== 1), 'it has more now: take it off').toEqual([]);
});

test('no sound plays the same take twice in a row, but the one of a single take', async () => {
  const { made, audio, fetcher } = rig();
  for (const [id, set] of Object.entries(ALL)) {
    const player = new TakePlayer(audio, set, fetcher as unknown as typeof fetch);
    player.near();
    await vi.waitFor(() => expect(player.play({} as AudioNode)).toBe(true));
    made.length = 0;
    for (let i = 0; i < 60; i += 1) player.play({} as AudioNode);
    const twice = made.slice(1).filter(({ from }, i) => from === made[i]!.from).length;
    expect(twice > 0, id).toBe(ALL[id]!.takes.length === 1);
  }
});

test('only an approved voice has a file: the other animals are silent', () => {
  expect((Object.keys(VOICES) as VoiceId[]).sort()).toEqual(['cricket', 'crow', 'frog', 'hare-thump', 'owl', 'purr', 'roe', 'songbird', 'sparrow']);
  const all = new Recordings(rig().audio);
  for (const id of ['woodpecker', 'dove', 'sparrow-lift', 'crow-lift', 'roe-run', 'hare-run'] as string[]) expect(all.voice(id as VoiceId), id).toBeUndefined();
});

test('no take comes twice in a row, and every one comes', () => {
  for (const count of [1, 2, 5, 10]) {
    const seen = new Set<number>();
    let last: number | undefined;
    for (let i = 0; i < 400; i += 1) {
      const next = nextTake(last, count, Math.random);
      if (count > 1) expect(next).not.toBe(last);
      seen.add((last = next));
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
  }
});

test('the owner\'s growl before a leap comes about every second time, the other four share the rest, and none twice in a row', () => {
  const { takes, lastOften } = RECORDED.snarl;
  expect(lastOften).toBe(true);
  let x = 26;
  const draw = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const heard = takes.map(() => 0);
  let last: number | undefined;
  for (let i = 0; i < 4_000; i += 1) {
    const next = nextOften(last, takes.length, draw);
    expect(next).not.toBe(last);
    heard[(last = next)]! += 1 / 4_000;
  }
  expect(heard[4]).toBeGreaterThan(0.44);
  expect(heard[4]).toBeLessThan(0.5);
  for (const share of heard.slice(0, 4)) expect(Math.abs(share - (1 - heard[4]!) / 4)).toBeLessThan(0.03);
});

test('the door\'s two long creaks come about one time in ten, never two running, and no take twice in a row', () => {
  const { takes, seldom } = RECORDED.latch;
  expect(seldom).toBe(2);
  for (const take of takes.slice(-seldom)) expect(take[1]).toBeGreaterThan(3);
  let x = 26;
  const draw = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const heard = takes.map(() => 0);
  let last: number | undefined;
  for (let i = 0; i < 20_000; i += 1) {
    const next = nextSeldom(last, takes.length, seldom, draw);
    expect(next).not.toBe(last);
    expect(next >= 3 && last !== undefined && last >= 3).toBe(false);
    heard[(last = next)]! += 1 / 20_000;
  }
  expect(heard[3]! + heard[4]!).toBeGreaterThan(0.09);
  expect(heard[3]! + heard[4]!).toBeLessThan(0.11);
  for (const share of heard) expect(share).toBeGreaterThan(0.03);
});

test('the two halves of the purr take turns at the loop\'s own pace, and each runs on into the next', () => {
  const { takes, pace } = VOICES.purr!;
  expect(pace).toBe(0);
  expect(takes).toHaveLength(2);
  for (const [, seconds] of takes) expect(seconds - PURR.stretch / 1_000).toBeCloseTo(0.35, 2);
});

test('nothing is asked for before the kind is near; then once, also when she crosses between two grounds again and again', async () => {
  const { audio, context } = rig();
  const fetched = vi.fn(async (_file: string) => new Response(new ArrayBuffer(8)));
  vi.stubGlobal('fetch', fetched);
  const all = new Recordings(audio);
  const out = {} as AudioNode;
  expect(fetched).not.toHaveBeenCalled();
  for (let i = 0; i < 20; i += 1) for (const id of ['step-stone', 'step-grass'] as const) all.of(id).play(out);
  await vi.waitFor(() => expect(all.of('step-grass').play(out)).toBe(true));
  for (let i = 0; i < 20; i += 1) for (const id of ['step-stone', 'step-grass'] as const) all.of(id).play(out);
  expect(fetched.mock.calls.map(([file]) => file)).toEqual(['sounds/step-stone.mp3', 'sounds/step-grass.mp3']);
  expect(context.decodeAudioData).toHaveBeenCalledTimes(2);
});

test('a tree hits the ground with the take that belongs to its break', async () => {
  const { audio, made, fetcher } = rig();
  vi.stubGlobal('fetch', fetcher);
  const all = new Recordings(audio);
  all.of('treebreak').near();
  all.of('treehit').near();
  await new Promise((done) => setTimeout(done));
  for (let i = 0; i < 30; i += 1) {
    expect(all.of('treebreak').play({} as AudioNode)).toBe(true);
    expect(all.of('treehit').play({} as AudioNode)).toBe(true);
    const [start, hit] = made.slice(-2);
    expect(RECORDED.treehit.takes.findIndex(([from]) => from === hit!.from)).toBe(RECORDED.treebreak.takes.findIndex(([from]) => from === start!.from));
  }
});

test('a file that would not come is asked for again a minute later', async () => {
  const { player, fetcher, context } = rig(async () => new Response(null, { status: 404 }));
  const axe = player('axe');
  axe.near();
  await new Promise((done) => setTimeout(done));
  context.currentTime = 59;
  axe.near();
  expect(fetcher).toHaveBeenCalledTimes(1);
  context.currentTime = 60;
  axe.near();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('a step is silent until its recording has come, bones too, then the recording alone; an elf is softer, shorter and higher, a skeleton clicks over it', async () => {
  const { player, made, context, audio, nodes } = rig();
  const stone = player('step-stone');
  const bones = player('bone-click');
  bones.near();
  const step = (race: string) => { made.length = 0; playStep(audio, {} as AudioNode, 'stone', 3, false, 1.5, { id: 'player', race }, stone, bones); return [...made]; };
  expect(step('core/human')).toEqual([]);
  expect(step('core/skeleton')).toEqual([]);
  await vi.waitFor(() => expect(stone.play({} as AudioNode)).toBe(true));
  context.createBuffer.mockClear();
  const [human, ...more] = step('core/human');
  expect(more).toEqual([]);
  expect(context.createBuffer).not.toHaveBeenCalled();
  expect(human).toMatchObject({ at: 1.5, level: RECORDED['step-stone'].gain, fades: 0 });
  const [elf, ...none] = step('core/elf');
  expect(none).toEqual([]);
  expect(elf!.level).toBeCloseTo(human!.level! * STEP_BODIES['core/elf']!.gain);
  expect(elf!.fades).toBe(1);
  expect(elf!.rate).toBeGreaterThan(human!.rate);
  const skeleton = step('core/skeleton');
  expect(skeleton).toHaveLength(2);
  expect(RECORDED['bone-click'].takes.map(([from]) => from)).toContain(skeleton[1]!.from);
  expect(context.createBuffer).not.toHaveBeenCalled();
  expect(skeleton[0]!.level).toBeLessThan(human!.level!);
  for (const { end } of made) end!();
  expect(nodes()).toBeLessThan(20);
});

test('every ground has a recording, and a race softens it or not', () => {
  for (const voice of Object.keys(STEP_VOICES) as StepVoice[]) {
    expect(STEP_RECORDING[voice]).toBeDefined();
    expect(recordedStep(voice, false, 'core/elf').gain).toBeLessThan(recordedStep(voice, false).gain / 2);
    expect(recordedStep(voice, true).gain).toBeGreaterThan(recordedStep(voice, false).gain);
  }
});

test('ten steps in a row through water, one take, differ in speed and in level', async () => {
  const { player, made } = rig();
  const water = player('step-water');
  water.near();
  await vi.waitFor(() => expect(water.play({} as AudioNode)).toBe(true));
  made.length = 0;
  for (let i = 0; i < 10; i += 1) water.play({} as AudioNode);
  expect(new Set(made.map(({ rate }) => rate.toFixed(4))).size).toBeGreaterThan(8);
  expect(new Set(made.map(({ level }) => level!.toFixed(5))).size).toBeGreaterThan(8);
  const { pace, swell, gain } = RECORDED['step-water'];
  for (const { rate, level } of made) {
    expect(Math.abs(rate - 1)).toBeLessThanOrEqual(pace);
    expect(Math.abs(level! / gain - 1)).toBeLessThanOrEqual(swell + 1e-9);
  }
});

test('a moment waits a breath for its file, and stays silent when the file comes later than that', async () => {
  for (const [ms, heard] of [[WAIT_MS - 1, 1], [WAIT_MS + 1, 0]] as const) {
    let come = (_: Response): void => undefined;
    const { player, made, context } = rig(() => new Promise((done) => { come = done; }));
    player('map').soon({} as AudioNode);
    expect(made).toHaveLength(0);
    context.currentTime = ms / 1_000;
    come(new Response(new ArrayBuffer(8)));
    await new Promise((done) => setTimeout(done));
    expect(made).toHaveLength(heard);
  }
});
