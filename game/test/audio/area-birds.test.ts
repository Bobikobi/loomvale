/** The birds of each area as the owner approved them on 28.12: which, when, how often and how loud, and a whole day of the real map heard from each area. */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { minuteOfDay, tagAt } from '@game/kernel';

import { loadBundle } from '../../../tools/test/helpers/world';
import { APART_S, AREA_BIRD_IDS, AREA_BIRDS, type AreaBirdId, Chorus, gapOf, levelOf, singsAt, TOGETHER } from '../../src/audio/area-birds';
import { type Area, areaAt } from '../../src/audio/areas';
import { NaturePlayer } from '../../src/audio/nature-player';
import { birdSchedule, NIGHTFALL, type Spot, SUNRISE } from '../../src/audio/nature-schedule';
import { type Recordings, type VoiceId, VOICES } from '../../src/audio/recorded';
import { seeded } from '../../src/flicker';
import { natureAt } from '../../src/soundscape';

afterEach(() => { vi.restoreAllMocks(); });

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
/** The hours a kind sings in, read off the clock minute by minute, from noon to noon so that a night is one stretch. */
function hoursOf(id: AreaBirdId, sunrise = SUNRISE): string[] {
  const out: string[] = [];
  let from: number | undefined;
  for (let i = 0; i <= 1_440; i += 1) {
    const minute = (i + 240) % 1_440;
    const on = i < 1_440 && singsAt(id, minute, sunrise);
    if (on && from === undefined) from = minute;
    if (!on && from !== undefined) { out.push(`${clock(from)}-${clock(minute)}`); from = undefined; }
  }
  return out;
}

/** The hours at a sunrise of 05:30, the mean rest in seconds, the level its file is played at. Each number is the approved one: a change here is a change of what the owner heard. */
const APPROVED: Record<AreaBirdId, [hours: string[], rest: number, gain: number]> = {
  woodpecker: [['06:30-17:30'], 40, 0],
  'woodpecker-deep': [['06:30-17:30'], 40, 0],
  'song-thrush': [['05:30-07:30', '17:30-19:50'], 14, 0],
  skylark: [['06:00-17:30'], 30, 0],
  'corn-bunting': [['06:30-19:00'], 20, 0],
  sandpiper: [['05:30-19:50'], 25, 0],
  coot: [['05:30-19:50'], 30, 0],
  'black-redstart': [['05:30-08:30', '17:30-19:50'], 16, 0],
  'rock-thrush': [['06:30-17:30'], 30, 0],
  'wood-pigeon': [['06:30-19:00'], 25, 0],
  blackbird: [['05:30-07:00', '17:30-19:50'], 16, 0],
  nightingale: [['21:00-03:00'], 35, 0],
};

test.each(AREA_BIRD_IDS)('%s: its hours, its rest and its level are the approved ones', (id) => {
  const [hours, rest, gain] = APPROVED[id];
  expect(hoursOf(id)).toEqual(hours);
  const [least, most] = gapOf(id, 4, 0);
  expect((least + most) / 2 - 4).toBeCloseTo(rest);
  expect(least).toBeCloseTo(rest * 0.65 + 4);
  expect(VOICES[id]!.gain).toBe(gain);
});

test('a later sunrise moves the morning, and by day a call is as much softer as the songbird\'s', () => {
  expect(hoursOf('blackbird', SUNRISE + 60)).toEqual(['06:30-08:00', '17:30-19:50']);
  for (const minute of [SUNRISE + 30, 12 * 60, 18 * 60]) for (const rain of [0, 1]) expect(levelOf('coot', minute, SUNRISE, rain)).toBe(birdSchedule(minute, SUNRISE, rain).level);
  expect(levelOf('coot', SUNRISE + 30, SUNRISE, 0)).toBe(1);
  expect(levelOf('coot', 12 * 60, SUNRISE, 0)).toBe(0.8);
  expect(levelOf('nightingale', 23 * 60, SUNRISE, 0)).toBe(1);
});

test('in the rain none falls silent: each is softer and rests longer, as the songbird does', () => {
  for (const id of AREA_BIRD_IDS) {
    expect(levelOf(id, 23 * 60, SUNRISE, 1) / levelOf(id, 23 * 60, SUNRISE, 0)).toBeCloseTo(0.4);
    expect(gapOf(id, 0, 1)[0] / gapOf(id, 0, 0)[0]).toBeCloseTo(2.5);
  }
});

describe('who may begin', () => {
  test('one of a kind, two together, and a breath of quiet before the same kind again', () => {
    const c = new Chorus();
    c.begun('coot', 3, 0);
    expect(c.room('coot', 2)).toBe(0);
    expect(c.room('coot', 3 + APART_S - 0.1)).toBe(0);
    expect(c.room('coot', 3 + APART_S)).toBe(1);
    expect(c.room('sandpiper', 1)).toBe(1);
    c.begun('sandpiper', 4, 1);
    expect(c.room('skylark', 2)).toBe(0);
    expect(c.room('skylark', 3.5)).toBe(1);
  });
  test('the songbird sings as before while it is alone, and gives way to two that sing', () => {
    const c = new Chorus();
    for (let i = 0; i < 3; i += 1) { expect(c.room('songbird', 0)).toBe(Infinity); c.begun('songbird', 3, 0); }
    expect(c.room('skylark', 1)).toBe(0);
    c.begun('skylark', 9, 4);
    expect(c.room('songbird', 5)).toBe(TOGETHER - 1);
    c.begun('songbird', 9, 5);
    expect(c.room('songbird', 6)).toBe(0);
  });
  test('the owl and the nightingale never sing into each other', () => {
    const c = new Chorus();
    c.begun('owl', 3, 0);
    expect(c.room('nightingale', 5)).toBe(0);
    expect(c.room('nightingale', 3 + APART_S)).toBe(1);
    c.begun('nightingale', 14, 10);
    expect(c.room('owl', 15)).toBe(0);
    expect(c.room('owl', 14 + APART_S)).toBe(Infinity);
  });
});

/** One call as the player starts it: when, until when (s), and the minute of the day. */
interface Heard { voice: VoiceId; from: number; until: number; minute: number; ends: number; gain: number }

/** A whole day of the game's own clock heard from one spot of the real map. */
function day(b: ReturnType<typeof loadBundle>, trees: readonly Spot[], at: readonly [number, number], rain: number, asked: Set<string>): Heard[] {
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), playbackRate: param(), type: '', loop: false, connect: (to: unknown) => to, disconnect() {}, start() {}, stop() {} });
  const context = { currentTime: 0, sampleRate: 8_000, createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }) };
  const heard: Heard[] = [];
  const draw = seeded(5);
  let tick = 0;
  const recordings = {
    voice: (voice: VoiceId) => ({
      near: () => void asked.add(voice),
      start: (_to: unknown, { gain }: { gain: number }) => {
        const { takes, pace } = VOICES[voice]!;
        const lasts = takes[Math.floor(draw() * takes.length)]![1] / (1 - pace);
        const until = context.currentTime + lasts;
        heard.push({ voice, from: context.currentTime, until, minute: minuteOfDay(b, tick), ends: minuteOfDay(b, tick + lasts * 1_000), gain });
        return { until, move() {} };
      },
    }),
  };
  const player = new NaturePlayer(context as unknown as AudioContext, node() as unknown as AudioNode, undefined, recordings as unknown as Recordings);
  vi.spyOn(Math, 'random').mockImplementation(seeded(3));
  for (; tick < b.params.day_length_ms; tick += 250) {
    context.currentTime = tick / 1_000;
    player.update(natureAt(b, tick, at[0], at[1], 1, SUNRISE, Infinity, trees), rain, 0, false);
  }
  return heard.filter(({ voice }) => voice !== 'frog');
}

describe('a whole day on the real map', () => {
  const b = loadBundle();
  const trees: Spot[] = [];
  const spots: Partial<Record<Area, Spot[]>> = {};
  const days = new Map<string, Heard[]>();
  const asked = new Map<Area, Set<string>>();
  beforeAll(() => {
    const tag = (x: number, y: number) => tagAt(b.map, x, y);
    for (let i = 0; i < b.map.width * b.map.height; i += 1) {
      const [x, y] = [i % b.map.width, Math.floor(i / b.map.width)];
      const area = tag(x, y) === 'water' ? undefined : areaAt(tag, x, y);
      if (tag(x, y) === 'grove') trees.push({ x, y, area });
      if (area) (spots[area] ??= []).push({ x, y });
    }
    for (const [area, own] of Object.entries(spots) as [Area, Spot[]][]) {
      // from the middle of the area's ground, on foot
      const mean = [own.reduce((n, s) => n + s.x, 0) / own.length, own.reduce((n, s) => n + s.y, 0) / own.length] as const;
      const { x, y } = own.reduce((a, s) => (Math.hypot(s.x - mean[0], s.y - mean[1]) < Math.hypot(a.x - mean[0], a.y - mean[1]) ? s : a));
      const files = new Set<string>();
      asked.set(area, files);
      for (const rain of [0, 1]) days.set(`${area} ${rain}`, day(b, trees, [x + 0.5, y + 0.5], rain, files));
    }
  });

  test('every bird is heard from its own area, in the dry and in the rain', () => {
    for (const id of AREA_BIRD_IDS) for (const rain of [0, 1]) expect(days.get(`${AREA_BIRDS[id].area} ${rain}`)!.filter(({ voice }) => voice === id).length, `${id} ${rain}`).toBeGreaterThan(rain ? 0 : 3);
    console.info([...days].map(([where, heard]) => `${where}: ${Object.entries(heard.reduce<Record<string, number>>((n, { voice }) => ({ ...n, [voice]: (n[voice] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(', ')}`).join('\n'));
  });

  test('each in its hours, and nothing of the day after dark', () => {
    for (const heard of days.values()) {
      for (const { voice, minute, ends } of heard) {
        if (voice === 'owl') continue;
        if (voice !== 'songbird') expect(singsAt(voice as AreaBirdId, minute, SUNRISE), `${voice} at ${clock(minute)}`).toBe(true);
        if (voice === 'nightingale') continue;
        expect(minute, voice).toBeGreaterThanOrEqual(SUNRISE);
        expect(ends, voice).toBeLessThanOrEqual(NIGHTFALL);
      }
    }
  });

  test('never two of one kind at once, never three together with one of these, and each rests as it should', () => {
    for (const heard of days.values()) {
      const last = new Map<VoiceId, Heard>();
      for (const [i, call] of heard.entries()) {
        const under = heard.slice(0, i).filter(({ until }) => until > call.from);
        if (call.voice !== 'songbird' && call.voice !== 'owl') {
          const before = last.get(call.voice);
          if (before) expect(call.from - before.until, call.voice).toBeGreaterThanOrEqual(APART_S - 0.001);
        }
        last.set(call.voice, call);
        const all = [...under, call].filter(({ voice }) => voice !== 'owl');
        if (all.some(({ voice }) => voice !== 'songbird')) expect(all.length).toBeLessThanOrEqual(TOGETHER);
        if (call.voice === 'nightingale' || call.voice === 'owl') expect(under.filter(({ voice }) => voice === 'nightingale' || voice === 'owl')).toEqual([]);
      }
    }
  });

  test('a file is asked for only where its bird can be heard', () => {
    // each area lies out of some birds' reach: nobody downloads them all from one spot
    for (const [area, files] of asked) {
      for (const id of AREA_BIRD_IDS) if (AREA_BIRDS[id].area === area) expect(files.has(id), id).toBe(true);
      for (const { voice } of [...days.get(`${area} 0`)!, ...days.get(`${area} 1`)!]) expect(files.has(voice), voice).toBe(true);
    }
  });
});
