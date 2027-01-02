/**
 * A key held over the whole painted valley, in lines, under each of the eight ways. Four measures that know no place (helpers/walk-sweep.ts): she trembles, she glides on one pose, she is stopped with nothing seen at her
 * feet, she is stopped where a small step aside opens the way. The lines lie 48 px apart and a fifth or a sixth of them is walked, the same ones each time; `SWEEP_FULL=1` walks all of them, and all of a second set 32 px apart.
 */
import { makeWalkable } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { Walker, canEnter } from '../src/walking';
import { type GroundOptions, blocks, flood, inkNear, names, seenFrom, valleyGround, valleyInk } from './helpers/valley-ground';
import { type Fault, type Kind, type Way, sweep, tileOf, wayName } from './helpers/walk-sweep';

const FULL = process.env.SWEEP_FULL === '1';
const APART = 48;
const SEED = 20270102;

/**
 * What the sweep finds on the valley as it is, by kind and tile, with the most it measured there and why it is left. A place that is mended comes off: the full run says so.
 */
const KNOWN: Readonly<Record<string, { n: number; why: string }>> = {
  'unseen 19,17': { n: 1, why: 'the kiln: the map shuts its whole tile 20,17 and its stones are drawn from 20 px inside it (2.1.2027)' },
  'unseen 20,18': { n: 1, why: 'the kiln from below, the same tile' },
  'unseen 22,14': { n: 1, why: 'the road under the broken arch, seen-stops STOPS: open with its quarrying' },
  'unseen 25,14': { n: 1, why: 'the same road from the east' },
  'unseen 8,7': { n: 1, why: 'the sand past the end of the west bank, seen-stops STEPS: the map\'s height step' },
  'pose 5,8': { n: 21, why: 'along the wooded bank of the north west, down to the right: a slide so slow that her legs stand for a third of a second' },
  'pose 6,7': { n: 21, why: 'the same bank' },
  'pose 6,8': { n: 21, why: 'the same bank, up to the left' },
  'pose 37,25': { n: 22, why: 'the corner of the moor\'s wall, up to the right: the same slow slide' },
};

interface Walked extends GroundOptions { box?: readonly [number, number, number, number]; ways?: readonly Way[]; without?: string[]; all?: boolean; apart?: number }
function walked({ box, ways, without, all, apart = APART, ...ground }: Walked = {}): ReturnType<typeof sweep> {
  const valley = valleyGround(ground);
  const starts: [number, number][] = [];
  flood(valley, [valley.b.map.spawn.x * 64 + 32, valley.b.map.spawn.y * 64 + 32])!.each((x, y) => {
    if (x % apart === 16 && y % apart === 16 && (!box || (x >= box[0] && y >= box[1] && x < box[2] && y < box[3]))) starts.push([x, y]);
  });
  return sweep(valley, { starts, seen: seenFrom(inkNear(valleyInk(new Set(without))), valley.by), ways, share: all || FULL ? undefined : { seed: SEED, apart } });
}
const keyOf = (f: Fault): string => `${f.kind} ${tileOf(f.at)}`;
const told = (f: Fault): string => `${keyOf(f)}: held ${wayName(f.way)} from ${f.from.join()}, at ${f.at.map(Math.round).join()}, ${f.n}`;
const news = (faults: readonly Fault[]): string[] => faults.filter((f) => f.n > (KNOWN[keyOf(f)]?.n ?? 0)).map(told);
const count = (faults: readonly Fault[], kind: Kind): number => faults.filter((f) => f.kind === kind && f.n > (KNOWN[keyOf(f)]?.n ?? 0)).length;

test('a key held anywhere in the valley never trembles, glides on one pose, stops at nothing seen or stops beside an open way', () => {
  const got = walked();
  if (FULL) {
    const closer = walked({ apart: 32 });
    for (const k of ['walks', 'frames', 'stops'] as const) got[k] += closer[k];
    got.faults.push(...closer.faults);
  }
  expect(got.walks, 'the walks').toBeGreaterThan(FULL ? 11000 : 600);
  expect(got.stops, 'the stops that were judged').toBeGreaterThan(200);
  expect(news(got.faults)).toEqual([]);
  if (FULL) expect(Object.keys(KNOWN).filter((k) => !got.faults.some((f) => keyOf(f) === k)), 'mended: take it off').toEqual([]);
}, 600_000);

describe('what was wrong once is found', () => {
  const box = (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] => [x0 * 64, y0 * 64, x1 * 64, y1 * 64];
  const shut = (...tiles: string[]): GroundOptions => ({
    land: (b, walkable, state) => (x, y, from) => !tiles.includes(`${x},${y}`) && canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true),
    names: { ...names, tiles: names.tiles.filter((t) => !tiles.includes(t.join())), cut: names.cut.filter((t) => !tiles.includes(t.join())) },
  });
  test('her body held by the map\'s shut tiles and not by what is drawn on them (#2192)', () => {
    expect(count(walked({ wide: false, box: box(4, 6, 11, 13), all: true }).faults, 'unseen')).toBeGreaterThan(5);
  }, 60_000);
  test('two tiles of open moor the map shut (#2170)', () => {
    expect(count(walked({ ...shut('33,23', '34,24'), box: box(31, 21, 37, 27), all: true }).faults, 'unseen')).toBeGreaterThan(0);
  }, 60_000);
  test('open earth beside a log the map shut (#2128)', () => {
    expect(count(walked({ ...shut('13,9'), box: box(11, 7, 16, 12), all: true }).faults, 'unseen')).toBeGreaterThan(0);
  }, 60_000);
  test('the shut road before its stones were drawn (#2133)', () => {
    const stones = ['arch-fall-north', 'arch-fall-seam', 'arch-fall-west', 'arch-fall-east', 'arch-loose-head', 'arch-loose-west', 'arch-loose-east', 'arch-loose-corner', 'nook-w', 'nook-c', 'nook-e'];
    const before = { ...blocks, lines: blocks.lines.filter((l) => !l.id.startsWith('ruin-arch-fall')) };
    expect(count(walked({ ...shut('24,15', '23,15'), land: undefined, blocks: before, without: stones, box: box(21, 13, 27, 19), all: true }).faults, 'unseen')).toBeGreaterThan(0);
  }, 60_000);
  test('a thing of the kit that closes its whole tile (#1036)', () => {
    const land: GroundOptions['land'] = (b, _walkable, state) => { const whole = makeWalkable(b); return (x, y, from) => canEnter(b, whole, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, false); };
    expect(count(walked({ land, box: box(18, 16, 24, 21), all: true }).faults, 'unseen')).toBeGreaterThan(5);
  }, 60_000);

  const wrong = (frame: (this: Walker, ...a: Parameters<Walker['frame']>) => ReturnType<Walker['frame']>): new () => Walker => {
    class Wrong extends Walker {}
    Wrong.prototype.frame = frame;
    return Wrong;
  };
  test('a walk that is thrown back at every touch (as in #1370)', () => {
    let back = false;
    const walker = wrong(function (way, ...rest) {
      const [x, y] = [this.x, this.y];
      const out = Walker.prototype.frame.call(this, way, ...rest);
      // turned off the held way: the next frame throws her back by what she gained
      if (back) [this.x, this.y] = [this.x - 2 * (this.x - x), this.y - 2 * (this.y - y)];
      back = !back && Math.abs((this.x - x) * way[1] - (this.y - y) * way[0]) > 0.5;
      return out;
    });
    expect(count(walked({ walker, box: box(20, 18, 23, 21), all: true }).faults, 'tremble')).toBeGreaterThan(5);
  }, 60_000);
  test('a walk whose legs stand while it slides (as in #949)', () => {
    const walker = wrong(function (...a) {
      const [was, x, y] = [this.walked, this.x, this.y];
      const out = Walker.prototype.frame.apply(this, a);
      // her legs count the way along the held key alone
      const [dx, dy] = a[0];
      this.walked = was + Math.max(0, (this.x - x) * dx + (this.y - y) * dy) / Math.hypot(dx, dy) * (Math.hypot(this.x - x, this.y - y) > 2.8 ? 1 : 0);
      return out;
    });
    expect(count(walked({ walker, box: box(20, 18, 23, 21), all: true }).faults, 'pose')).toBeGreaterThan(5);
  }, 60_000);
  test('a walk that stops dead at every touch (as in #943)', () => {
    const walker = wrong(function (way, ...rest) {
      const [x, y] = [this.x, this.y];
      const out = Walker.prototype.frame.call(this, way, ...rest);
      if (Math.abs((this.x - x) * way[1] - (this.y - y) * way[0]) > 0.1) [this.x, this.y] = [x, y];
      return out;
    });
    expect(count(walked({ walker, box: box(20, 18, 26, 24), all: true }).faults, 'stall')).toBeGreaterThan(5);
  }, 60_000);
});
