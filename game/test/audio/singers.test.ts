/** A bird keeps its tree: she can walk to it, and it grows louder all the way (the owner, 27.12). */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { singsAt } from '../../src/audio/area-birds';
import { DISTANCES } from '../../src/audio/distance';
import { NaturePlayer } from '../../src/audio/nature-player';
import { birdSchedule, livesIn, type NatureFrame, type Spot, SUNRISE } from '../../src/audio/nature-schedule';
import type { Recordings } from '../../src/audio/recorded';
import { OWLS, SONGBIRDS, type Singer, Singers, type SingersLook, spellAt, UNDER } from '../../src/audio/singers';
import { seeded } from '../../src/flicker';

afterEach(() => { vi.restoreAllMocks(); });

const LOOK = 250;
const wood: Spot[] = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 3, y: Math.floor(i / 20) * 3 }));
const look = (tick: number, own: Partial<SingersLook> = {}): SingersLook => ({
  trees: wood, at: [30, 30], seed: 7, tick, row: DISTANCES.songbird, share: 1, gap: [6, 10], seconds: LOOK / 1000, ...own,
});
/** Every call in these ms of looks, with its time. */
function listen(singers: Singers, from: number, to: number, own: Partial<SingersLook> = {}): (Singer & { tick: number })[] {
  const heard: (Singer & { tick: number })[] = [];
  for (let tick = from; tick < to; tick += LOOK) for (const s of singers.look(look(tick, own))) heard.push({ ...s, tick });
  return heard;
}
const name = ({ tree }: Singer) => `${tree.x},${tree.y}`;

describe('a spell', () => {
  test('lasts one to three minutes for a small bird, and the clock alone says which one it is', () => {
    for (const ground of [0, 5, 4_097]) {
      const starts: number[] = [];
      let was = spellAt(7, ground, 0, SONGBIRDS.spell);
      for (let tick = 0; tick < 7_200_000; tick += LOOK) {
        const now = spellAt(7, ground, tick, SONGBIRDS.spell);
        if (now !== was) { expect(now).toBe(was + 1); starts.push(tick); }
        was = now;
      }
      const spells = starts.slice(1).map((t, i) => t - starts[i]!);
      expect(Math.min(...spells)).toBeGreaterThanOrEqual(60_000 - LOOK);
      expect(Math.max(...spells)).toBeLessThanOrEqual(180_000 + LOOK);
      expect(Math.max(...spells) - Math.min(...spells)).toBeGreaterThan(20_000);
    }
  });

  test('all the calls of one spell come from one tree, and the next spell is sung from another near it', () => {
    const lone = wood.filter(({ x, y }) => x < SONGBIRDS.ground && y < SONGBIRDS.ground);
    const heard = listen(new Singers(SONGBIRDS, seeded(1)), 0, 1_800_000, { trees: lone, at: [5, 5] });
    const spells = new Map<number, Set<string>>();
    for (const call of heard) {
      const spell = spellAt(7, 0, call.tick, SONGBIRDS.spell);
      spells.set(spell, (spells.get(spell) ?? new Set()).add(name(call)));
    }
    expect(spells.size).toBeGreaterThan(10);
    expect(heard.length).toBeGreaterThan(spells.size * 5);
    for (const trees of spells.values()) expect(trees.size).toBe(1);
    const order = [...spells.values()].map((trees) => [...trees][0]);
    order.slice(1).forEach((tree, i) => expect(tree).not.toBe(order[i]));
  });

  test('two players hear the same bird from the same tree, wherever each came from', () => {
    const sung = (draw: number, at: [number, number]) => new Map(listen(new Singers({ ...SONGBIRDS, most: 99 }, seeded(draw)), 600_000, 640_000, { at }).map((s) => [name(s), s.kind]));
    const one = sung(1, [28, 30]);
    const other = sung(2, [33, 31]);
    const both = [...one.keys()].filter((tree) => other.has(tree));
    expect(both.length).toBeGreaterThan(1);
    for (const tree of both) expect(one.get(tree)).toBe(other.get(tree));
  });
});

describe('who is heard', () => {
  test('a few at once, none past its reach, none from right over her, and an hour with fewer birds has fewer', () => {
    const at = [30, 30] as const;
    for (const card of [SONGBIRDS, OWLS]) {
      const heard = listen(new Singers(card, seeded(3)), 0, 40_000);
      expect(heard.length).toBeGreaterThan(0);
      expect(new Set(heard.map(name)).size).toBeLessThanOrEqual(card.most * 2);
    }
    const all = listen(new Singers({ ...SONGBIRDS, most: 99 }, seeded(3)), 0, 600_000);
    for (const { tree } of all) expect(Math.hypot(tree.x + 0.5 - at[0], tree.y + 0.5 - at[1])).toBeLessThan(DISTANCES.songbird.gone);
    const some = listen(new Singers({ ...SONGBIRDS, most: 99 }, seeded(3)), 0, 600_000, { share: 0.25 });
    expect(some.length).toBeLessThan(all.length / 2);
    expect(some.length).toBeGreaterThan(0);
    const alone = [{ x: 30, y: 30 }];
    expect(listen(new Singers(SONGBIRDS, seeded(3)), 0, 60_000, { trees: alone, at: [30.5, 31.5 + UNDER - 1.1] }).length).toBe(0);
    expect(listen(new Singers(SONGBIRDS, seeded(3)), 0, 60_000, { trees: alone, at: [30.5, 32.5] }).length).toBeGreaterThan(5);
    expect(listen(new Singers(SONGBIRDS), 0, 60_000, { trees: [] })).toEqual([]);
  });

  test('a tree where none of these birds lives is never sung from, so at a border the birds change with the trees', () => {
    const border = wood.map((tree): Spot => ({ ...tree, area: tree.x < 30 ? 'wood' : 'town' }));
    const heard = listen(new Singers(SONGBIRDS, seeded(3), ({ area }) => livesIn('songbird', area)), 0, 1_200_000, { trees: border });
    expect(heard.length).toBeGreaterThan(5);
    for (const { tree } of heard) expect(tree.area).toBe('wood');
    expect(livesIn('songbird', undefined)).toBe(false);
  });

  test('a tree is picked as a spell begins and at no other look', () => {
    let reads = 0;
    const trees = new Proxy([...wood], { get: (own, key) => { reads += 1; return Reflect.get(own, key) as unknown; } });
    const singers = new Singers(SONGBIRDS, seeded(1));
    singers.look(look(0, { trees }));
    expect(reads).toBeGreaterThan(0);
    reads = 0;
    for (let tick = LOOK; tick < 600_000; tick += LOOK) singers.look(look(tick, { trees }));
    expect(reads).toBe(0);
  });
});

/** A context that makes nodes and nothing more: what is asked here is what the takes are told. */
function rig() {
  const param = () => ({ value: 0, setTargetAtTime: () => undefined, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, cancelScheduledValues: () => undefined });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), playbackRate: param(), type: '', connect: (to: unknown) => to, disconnect: () => undefined, start: () => undefined, stop: () => undefined });
  const context = { currentTime: 0, sampleRate: 8_000, createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }) };
  const told: { t: number; call: number; voice: string; level: number; pan: number }[] = [];
  let calls = 0;
  const recordings = {
    voice: (voice: string) => ({
      near: () => undefined,
      start: (_to: unknown, { gain, pan }: { gain: number; pan: number }) => {
        const call = calls++;
        told.push({ t: context.currentTime, call, voice, level: gain, pan });
        return { until: context.currentTime + 3.5, move: (h: { level: number; pan: number }) => told.push({ t: context.currentTime, call, voice, ...h }) };
      },
    }),
  };
  return { told, context, player: new NaturePlayer(context as unknown as AudioContext, node() as unknown as AudioNode, undefined, recordings as unknown as Recordings) };
}

test('she walks 12 tiles to a singing tree and past it: it rises, is loudest beside it, and falls, and its side turns over', () => {
  const trees: Spot[] = [{ x: 20, y: 10, area: 'wood' }];
  const frame = (tick: number, x: number): NatureFrame => ({
    seed: 7, tick, minute: SUNRISE + 30, sunrise: SUNRISE, cover: 0, meadow: { distance: Infinity, pan: 0 }, water: { distance: Infinity, pan: 0 }, grove: { distance: Infinity, pan: 0 },
    trees, at: [x, 12.5], hunter: Infinity,
  });
  // the bird of this one tree sings in some spells and not in others: a minute it is heard in, away from the ends of a spell
  const singsAt = Array.from({ length: 60 }, (_, i) => i * 60_000).find((from) => {
    const { share, gap } = birdSchedule(SUNRISE + 30, SUNRISE, 0);
    const spell = (t: number) => spellAt(7, 1, t, SONGBIRDS.spell);
    return spell(from) === spell(from + 60_000) && listen(new Singers(SONGBIRDS, seeded(1)), from, from + 40_000, { trees, at: [15, 12.5], share, gap }).length > 1;
  })!;
  expect(singsAt).toBeDefined();
  vi.spyOn(Math, 'random').mockImplementation(seeded(11));
  const walks = Array.from({ length: 12 }, () => {
    const { told, context, player } = rig();
    // 24 tiles in 48 s, half a tile a second: a slow walk, so that several calls are heard on the way
    for (let i = 0; i <= 192; i += 1) {
      context.currentTime = i / 4;
      player.update(frame(singsAt + i * LOOK, 8.5 + i / 8), 0, 0, false);
    }
    // a song thrush of the wood takes its turns between the songbird's calls
    expect(singsAt('song-thrush', SUNRISE + 30, SUNRISE)).toBe(true);
    return told.filter((c) => c.voice === 'songbird');
  });
  for (const told of walks) {
    const calls = new Set(told.map((c) => c.call)).size;
    expect(calls).toBeGreaterThan(2);
    // a call is told again on every look while it sounds
    expect(told.length).toBeGreaterThan(calls * 10);
    const x = (t: number) => 8.5 + t / 2;
    const way = [...told].sort((a, b) => a.t - b.t);
    for (const [i, c] of way.entries()) {
      const before = way[i - 1];
      if (!before) continue;
      if (x(c.t) <= 20.5) expect(c.level).toBeGreaterThanOrEqual(before.level);
      else if (x(before.t) >= 20.5) expect(c.level).toBeLessThanOrEqual(before.level);
      if (Math.abs(x(c.t) - 20.5) > 0.5) expect(Math.sign(c.pan)).toBe(Math.sign(20.5 - x(c.t)));
    }
    expect(way.at(-1)!.level).toBeLessThan(Math.max(...way.map((c) => c.level)));
  }
  const all = walks.flat();
  const loudest = all.reduce((a, b) => (b.level > a.level ? b : a));
  // whole within 2.5 tiles of the tree, which she passes two tiles below: the same height all along those three tiles
  expect(Math.abs(8.5 + loudest.t / 2 - 20.5)).toBeLessThanOrEqual(1.5);
  expect(Math.min(...all.map((c) => c.level))).toBeLessThan(loudest.level / 4);
});
