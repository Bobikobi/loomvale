/**
 * A guest's opening outlives a map that grows (the map's whole ground moved inside a larger one, `map.moved`): the phone moves the tiles of
 * its log with the save it loads, so the server's replay on the new map lands on the phone's state and the sign-up keeps what was played.
 * The worlds here are made for the test: the shipped one, and the same one grown by five rows at the top.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Bundle, serialize, widenSeed } from '@game/kernel';
import { classic } from '../../kernel/test/helpers/painted-frame';
import { shiftedMap, stepInto } from '../../kernel/test/helpers/shifted-map';
import { takeOpening } from '../../server/src/handover';
import { LocalPhone } from '../../server/test/support/phone';
import { outfitted, playTiles, westBankKey } from '../../server/test/support/tile-opening';
import { loadBundle } from '../../tools/test/helpers/world';
import { SAVE_KEY } from '../src/config';
import { Session } from '../src/session';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

const SECRET = widenSeed(99);
const DOWN = { dx: 0, dy: 5 };
type Log = { a: Record<string, unknown> & { t: string }; tick: number }[];

let before: Bundle;
let after: Bundle;
let played: LocalPhone;
let key: ReturnType<typeof westBankKey>;

beforeAll(async () => {
  before = outfitted(loadBundle());
  after = shiftedMap(before, DOWN);
  key = westBankKey(before);
  played = new LocalPhone(before, key.seed);
  await playTiles(played);
});
beforeEach(() => void vi.stubGlobal('localStorage', new MemoryStorage()));
afterEach(() => vi.unstubAllGlobals());

/** The browser's own game of the script's steps, saved. */
function savedGame(world: Bundle = before, log = played.log, seed = key.number): Session {
  const session = Session.fresh(world, seed);
  for (const { a, tick } of log) {
    session.tick = tick;
    if (a.t === 'move') session.report(a.at, false, a.gait);
    else expect(session.act(a), JSON.stringify(a)).toMatchObject({ ok: true });
  }
  session.save();
  return session;
}

const logOf = (session: Session): Log => session.openingUpload()!.log as unknown as Log;
const storedLog = (): string => JSON.stringify((JSON.parse(localStorage.getItem(SAVE_KEY)!) as { opening: { log: unknown } }).opening.log);
const down = (tile: unknown): [number, number] => [(tile as number[])[0]! + DOWN.dx, (tile as number[])[1]! + DOWN.dy];

describe('a guest who played before the map grew and signs up after it', () => {
  test('the script names every kind of tile a step has here', () => {
    const kinds = new Set(played.log.map(({ a }) => a.t));
    for (const kind of ['move', 'gather', 'kindle', 'throw', 'set_snare', 'check_snare', 'lift', 'arrange'] as const) expect(kinds, kind).toContain(kind);
    expect(Object.keys(played.state.player.preySeats ?? {}).length, 'a hare taken comes back at another seat').toBeGreaterThan(0);
    const same = takeOpening(before, savedGame().openingUpload(), SECRET, 0);
    expect(same.kept, same.kept ? '' : same.problem).toBe(true);
  });

  test('keeps what they did: the replay on the new map lands on the phone\'s state', () => {
    savedGame();
    const restored = Session.restore(after)!;
    expect(restored.adapted).toBe(true);
    expect(restored.state.frame).toBe(after.map.frame);
    const taken = takeOpening(after, restored.openingUpload(), SECRET, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    const { at, bag, own, preySeats } = restored.state.player;
    expect(taken.record.state.player).toMatchObject({ at, bag, own, preySeats });
    expect(at).toEqual(down(played.state.player.at));
  });

  test('every tile of the log moves with the map, and the cells of the bag do not', () => {
    const was = logOf(savedGame());
    const now = logOf(Session.restore(after)!);
    expect(now).toHaveLength(was.length);
    for (const [i, { a, tick }] of was.entries()) {
      const moved = { ...a };
      for (const field of ['at', 'tile', 'aim', 'stands', 'target'] as const) if (field in a) moved[field] = down(a[field]);
      if (a.t === 'kindle') moved.fire = down(a.fire);
      expect(now[i], `step ${i} (${a.t})`).toEqual({ a: moved, tick });
    }
    expect(now.filter(({ a }) => a.t === 'arrange')).toEqual(was.filter(({ a }) => a.t === 'arrange'));
  });

  test('plays on after the load, and the later steps stand beside the moved ones', () => {
    savedGame();
    const restored = Session.restore(after)!;
    restored.tick = Math.max(restored.tick, restored.state.player.busyUntil);
    const [x, y] = restored.state.player.at;
    for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]) {
      if (restored.check({ t: 'move', at: next }) !== undefined) continue;
      restored.tick += 5000;
      restored.report(next);
      break;
    }
    expect(restored.state.player.at).not.toEqual([x, y]);
    const taken = takeOpening(after, restored.openingUpload(), SECRET, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
  });
});

describe('a shift is met once', () => {
  test('load, save and load again on the same content moves nothing twice', () => {
    savedGame();
    const once = Session.restore(after)!;
    once.save();
    const first = storedLog();
    const twice = Session.restore(after)!;
    twice.save();
    expect(storedLog()).toBe(first);
    expect(takeOpening(after, twice.openingUpload(), SECRET, 0).kept).toBe(true);
    // a later release that leaves the ground alone moves nothing either
    Session.restore({ ...after, tag: `${after.tag}+later` })!.save();
    expect(storedLog()).toBe(first);
  });

  test('two shifts one after the other, and both met in one load, give the same log, and it is kept', () => {
    const third = shiftedMap(after, { dx: 2, dy: 1 });
    savedGame();
    Session.restore(after)!.save();
    const stepped = Session.restore(third)!;
    const inTwo = logOf(stepped);
    savedGame();
    const leapt = Session.restore(third)!;
    expect(logOf(leapt)).toEqual(inTwo);
    expect(inTwo[1]!.a.at).toEqual([(played.log[1]!.a as { at: number[] }).at[0]! + 2, (played.log[1]!.a as { at: number[] }).at[1]! + 6]);
    const taken = takeOpening(third, leapt.openingUpload(), SECRET, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
  });
});

describe('a log no shift carries is left as it was', () => {
  /** A guest of the valley's first map, a few tiles from the wake. */
  function classicWalk(): void {
    const session = Session.fresh(classic, key.number);
    expect(session.act({ t: 'start', race: 'core/human', name: 'Tess' }).ok).toBe(true);
    for (let i = 0; i < 8; i++) {
      session.tick += 5000;
      const [x, y] = session.state.player.at;
      const next = ([[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]] as [number, number][]).find((at) => session.check({ t: 'move', at }) === undefined)!;
      session.report(next);
    }
    session.save();
  }

  test('a redrawn map between (`map.remap`): the log stays byte for byte, and the account starts fresh with its reason', () => {
    const redrawn = loadBundle();
    // the step that redrew the valley, and one load over it and the shift after it
    for (const world of [redrawn, shiftedMap(redrawn, DOWN)]) {
      expect(stepInto(world).some((step) => step.remap !== undefined)).toBe(true);
      classicWalk();
      const kept = storedLog();
      const restored = Session.restore(world)!;
      expect(JSON.stringify(restored.openingUpload()!.log)).toBe(kept);
      const taken = takeOpening(world, restored.openingUpload(), SECRET, 0);
      expect(taken.kept).toBe(false);
      if (!taken.kept) expect(taken.problem).toMatch(/walks further than the time allows|does not play|does not land/);
    }
  });

  test('a tile the new edge would hold back: no tile of the log moves', () => {
    const columns = played.log.flatMap(({ a }) => ('at' in a ? [a.at[0]] : []));
    const widest = Math.max(...columns);
    expect(Math.min(...columns)).toBeLessThan(widest);
    // the ground slid to the right by one tile more than the farthest tile of the log has room for
    const slid = { ...before, tag: `${before.tag}+slid`, map: { ...before.map, frame: (before.map.frame ?? 1) + 1, moved: { dx: before.map.width - widest, dy: 0 }, earlier: stepInto(before) } } as Bundle;
    delete slid.map.remap;
    savedGame();
    const kept = storedLog();
    expect(JSON.stringify(Session.restore(slid)!.openingUpload()!.log)).toBe(kept);
  });

  test('a log a hand or a fault broke never stops the game from loading', () => {
    for (const broken of [null, 7, {}, { a: null, tick: 1 }, { a: { t: 'move' }, tick: 1 }, { a: { t: 'move', at: 'here' }, tick: 1 }, { a: { t: 'constructor', at: [1, 1] }, tick: 1 }]) {
      savedGame();
      const file = JSON.parse(localStorage.getItem(SAVE_KEY)!) as { opening: { log: unknown[] } };
      file.opening.log.push(broken);
      localStorage.setItem(SAVE_KEY, JSON.stringify(file));
      const restored = Session.restore(after);
      expect(restored, JSON.stringify(broken)).toBeDefined();
      expect(serialize(restored!.state)).not.toBe('');
      expect(takeOpening(after, restored!.openingUpload(), SECRET, 0).kept).toBe(false);
    }
  });
});
