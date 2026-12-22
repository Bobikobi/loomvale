import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { readFileSync } from 'node:fs';

import { OPENING_LOG_MAX, type Bundle, newState, serialize, step, widenSeed } from '@game/kernel';
import { openingReason, takeOpening } from '../../server/src/handover';
import { app } from '../src/app';
import { SAVE_KEY } from '../src/config';
import { Session } from '../src/session';
import { birthDateOf, signupBody } from '../src/ui/signup';
import { loadBundle } from '../../tools/test/helpers/world';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
  app.bundle = bundle;
});
beforeEach(() => void vi.stubGlobal('localStorage', new MemoryStorage()));
afterEach(() => vi.unstubAllGlobals());

function begun(): Session {
  const session = Session.fresh(bundle);
  expect(session.act({ t: 'start', starter: 'core/forager', name: 'Tess' }).ok).toBe(true);
  return session;
}

/** Walk the player a tile at a time east or west, as the world reports it. */
function walk(session: Session, tiles: number): void {
  for (let i = 0; i < tiles; i += 1) {
    session.tick += bundle.params.walk_step_ms;
    const [x, y] = session.state.player.at;
    for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]) {
      if (session.check({ t: 'move', at: next }) === undefined && session.state.player.at.join() !== next.join()) {
        session.report(next);
        break;
      }
    }
  }
}

describe('the phone keeps the opening (NEXT 18 d)', () => {
  test('the upload is the seed, every step since the start, and the state they end on: the kernel plays it to the same state', () => {
    const session = begun();
    const seed = session.state.seed;
    walk(session, 12);
    const upload = session.openingUpload()!;
    expect(upload.seed).toEqual(seed);
    expect(upload.log[0]!.a.t).toBe('start');
    expect(upload.log.length).toBeGreaterThan(5);
    let state = newState(bundle, upload.seed);
    for (const { a, tick } of upload.log) {
      const result = step(bundle, state, a, tick);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    expect(serialize(state)).toBe(upload.state);
  });

  test('it outlives the 40-action tail, and a reload keeps it', () => {
    const session = begun();
    walk(session, 60);
    expect(session.tail.length).toBeLessThanOrEqual(40);
    const before = session.openingUpload()!;
    expect(before.log.length).toBeGreaterThan(40);
    session.save();
    expect(localStorage.getItem(SAVE_KEY)).toContain('"opening"');
    expect(Session.restore(bundle)!.openingUpload()).toEqual(before);
  });

  test('work walked away from is taken back out of the log with the state', () => {
    const session = begun();
    const length = session.openingUpload()!.log.length;
    const node = Object.entries(bundle.instances).find(([, i]) => i.kind === 'resource')![0];
    const near = session.check({ t: 'gather', node, grade: 3, at: session.state.player.at });
    if (near !== undefined) return; // not reachable from the wake tile: nothing to take back here
    session.act({ t: 'gather', node, grade: 3, at: session.state.player.at });
    expect(session.cancelWork()).toBe(true);
    expect(session.openingUpload()!.log).toHaveLength(length);
  });

  test(`a log past ${OPENING_LOG_MAX} steps is too long to hand over: no upload, the account starts fresh`, () => {
    const session = begun();
    const sink = session as unknown as { keep(a: { t: 'move'; at: [number, number] }, tick: number, seed: number): void };
    for (let i = 0; i < OPENING_LOG_MAX + 1; i += 1) sink.keep({ t: 'move', at: [0, 0] }, i, 1);
    expect(session.openingUpload()).toBeUndefined();
  });

  test('a game saved before the log existed has nothing to hand over', () => {
    const session = begun();
    session.save();
    const file = JSON.parse(localStorage.getItem(SAVE_KEY)!);
    delete file.opening;
    localStorage.setItem(SAVE_KEY, JSON.stringify(file));
    expect(Session.restore(bundle)!.openingUpload()).toBeUndefined();
  });
});

describe('a release between the save and the sign-up (the opening outlives a new world)', () => {
  /** The parts of a serialized state a hand edit reaches. */
  type PhoneCopy = { player: { gold: number; bag: Record<string, number>; at: [number, number] } };
  const SECRET = widenSeed(99);

  /** A race start, as the browser sends it, then a walk away from the wake (an outing is open when it is saved). */
  function raceBegun(tiles = 12): Session {
    const session = Session.fresh(bundle);
    expect(session.act({ t: 'start', race: 'core/human', name: 'Tess' }).ok).toBe(true);
    walk(session, tiles);
    return session;
  }

  /** The game as a browser left it before a release: the saved world is another one, in the file and in the state. */
  function savedUnderOlderWorld(tag: string): void {
    const file = JSON.parse(localStorage.getItem(SAVE_KEY)!) as { content: string; state: string };
    file.content = tag;
    const state = JSON.parse(file.state) as { content: string };
    state.content = tag;
    file.state = JSON.stringify(state);
    localStorage.setItem(SAVE_KEY, JSON.stringify(file));
  }

  /** What the sign-up would hand over, from a copy of the phone's state edited by `edit`. */
  function handedOver(upload: { seed: ReturnType<typeof widenSeed>; log: unknown[]; state: string }, edit: (state: PhoneCopy) => void) {
    const state = JSON.parse(upload.state) as PhoneCopy;
    edit(state);
    return takeOpening(bundle, { ...upload, state: JSON.stringify(state) }, SECRET, 0);
  }

  test('a guest who walked out and reloads after a release: the log survives the adapt, the server keeps the game by the adapt compare, and the kept state is the replay\'s own', () => {
    const session = raceBegun();
    expect((session.state.player as { outing: unknown }).outing).not.toBeNull();
    session.save();
    savedUnderOlderWorld('an-older-world');
    const restored = Session.restore(bundle)!;
    expect(restored.adapted).toBe(true);
    expect((restored.state.player as { outing: unknown }).outing).toBeNull();
    const upload = restored.openingUpload();
    expect(upload).toBeDefined();
    const taken = takeOpening(bundle, upload, SECRET, 0);
    if (!taken.kept) throw new Error(`not kept: ${taken.problem}`);
    expect(taken.via).toBe('adapt');
    expect(openingReason(taken)).toBe('opening kept (compare: adapt)');
    // the replay's own state: the outing the adapt had ended is still open in it
    expect((taken.record.state.player as { outing: unknown }).outing).not.toBeNull();
    expect(taken.record.state.player.at).toEqual(session.state.player.at);
  });

  test('a guest who never left the wake: the copy is the replay token for token, the strict compare keeps it', () => {
    raceBegun(0).save();
    savedUnderOlderWorld('an-older-world');
    const taken = takeOpening(bundle, Session.restore(bundle)!.openingUpload(), SECRET, 0);
    if (!taken.kept) throw new Error(`not kept: ${taken.problem}`);
    expect(taken.via).toBe('same');
  });

  test('two releases in a row between the save and the sign-up', () => {
    raceBegun().save();
    savedUnderOlderWorld('an-older-world');
    const first = Session.restore(bundle)!;
    expect(first.adapted).toBe(true);
    first.save();
    savedUnderOlderWorld('an-even-older-world');
    const second = Session.restore(bundle)!;
    expect(second.adapted).toBe(true);
    const taken = takeOpening(bundle, second.openingUpload(), SECRET, 0);
    expect(taken.kept).toBe(true);
  });

  test('a release that hands the outfit out again: kept by the adapt compare, and the kept state holds nothing the replay does not have', () => {
    // the legacy start wears no outfit: the adapt gives it, and the copy holds it
    const session = begun();
    walk(session, 12);
    session.save();
    savedUnderOlderWorld('an-older-world');
    const restored = Session.restore(bundle)!;
    const outfit = (bundle.races[restored.state.player.race]!.outfit ?? []).map((stack) => stack.item).filter((id) => (restored.state.player.bag[id] ?? 0) > 0);
    expect(outfit.length).toBeGreaterThan(0);
    const taken = takeOpening(bundle, restored.openingUpload(), SECRET, 0);
    if (!taken.kept) throw new Error(`not kept: ${taken.problem}`);
    expect(taken.via).toBe('adapt');
    for (const id of outfit) expect(taken.record.state.player.bag[id]).toBeUndefined();
    expect(JSON.parse(serialize(taken.record.state)).player.bag).toEqual(JSON.parse(serialize(session.state)).player.bag);
  });

  test.each([
    ['coins', (state: PhoneCopy) => { state.player.gold += 500; }],
    ['an item', (state: PhoneCopy) => { state.player.bag['core/stone'] = (state.player.bag['core/stone'] ?? 0) + 3; }],
    ['a position', (state: PhoneCopy) => { state.player.at = [state.player.at[0] + 4, state.player.at[1]]; }],
  ])('a phone copy edited by hand (%s) is refused on the adapt compare and on the strict one, and the account starts fresh', (_what, edit) => {
    // the adapt path: a guest who walked out and reloaded after a release
    raceBegun().save();
    savedUnderOlderWorld('an-older-world');
    const adapt = Session.restore(bundle)!.openingUpload()!;
    expect(takeOpening(bundle, adapt, SECRET, 0).kept).toBe(true);
    const refusedAdapt = handedOver(adapt, edit);
    expect(refusedAdapt.kept).toBe(false);
    if (!refusedAdapt.kept) expect(refusedAdapt.problem).toBe("the replay does not land on the phone's state");
    // the strict path: the same guest, no release in between
    const strict = raceBegun().openingUpload()!;
    expect(takeOpening(bundle, strict, SECRET, 0).kept).toBe(true);
    expect(handedOver(strict, edit).kept).toBe(false);
  });

  test('a log holding a row the new kernel refuses: no crash, the server answers fresh and nothing is half-written', () => {
    raceBegun().save();
    savedUnderOlderWorld('an-older-world');
    const file = JSON.parse(localStorage.getItem(SAVE_KEY)!) as { opening: { log: { a: unknown; tick: number }[] } };
    const last = file.opening.log.at(-1)!;
    file.opening.log.push({ a: { t: 'gather', node: 'core/a-node-the-release-removed', grade: 3, at: [0, 0] }, tick: last.tick + 1 });
    localStorage.setItem(SAVE_KEY, JSON.stringify(file));
    const upload = Session.restore(bundle)!.openingUpload();
    expect(upload).toBeDefined();
    const taken = takeOpening(bundle, upload, SECRET, 0);
    expect(taken.kept).toBe(false);
    if (taken.kept) return;
    expect(taken.problem).toContain('does not play');
    expect(serialize(taken.record.state)).toBe(serialize(newState(bundle, SECRET)));
  });

  test('a release in the middle of the log, with play after it, that changed no step: still kept (the limit is a release that changes what a step does, and the row test above lands fresh)', () => {
    const session = raceBegun(6);
    session.save();
    savedUnderOlderWorld('an-older-world');
    const restored = Session.restore(bundle)!;
    walk(restored, 6);
    const taken = takeOpening(bundle, restored.openingUpload(), SECRET, 0);
    expect(taken.kept).toBe(true);
  });

  test('a real guest opening of kernel 0.52.0 (a race start, three gatherings), reloaded after the release that halved the bag\'s cells', () => {
    const real = JSON.parse(readFileSync(new URL('./fixtures/old-race-opening-kernel-0.52.0.json', import.meta.url), 'utf8')) as { seed: ReturnType<typeof widenSeed>; log: { a: unknown; tick: number }[]; state: string; content: string };
    raceBegun(0).save();
    const file = JSON.parse(localStorage.getItem(SAVE_KEY)!) as Record<string, unknown>;
    file.state = real.state;
    file.content = real.content;
    file.tick = real.log.at(-1)!.tick;
    file.opening = { seed: real.seed, log: real.log, full: false };
    localStorage.setItem(SAVE_KEY, JSON.stringify(file));
    const restored = Session.restore(bundle)!;
    expect(restored.adapted).toBe(true);
    const upload = restored.openingUpload();
    expect(upload).toBeDefined();
    const taken = takeOpening(bundle, upload, SECRET, 0);
    if (!taken.kept) throw new Error(`not kept: ${taken.problem}`);
    expect(taken.via).toBe('adapt');
    // what the guest gathered is in the kept game, and nothing the phone's copy made up
    const kept = JSON.parse(serialize(taken.record.state)).player.bag as Record<string, number>;
    const sent = JSON.parse(real.state).player.bag as Record<string, number>;
    expect(kept).toEqual(sent);
  });
});

describe('the sign-up box (the neutral age screen)', () => {
  test('the date is sent only when the day, the month and the year are all answered', () => {
    expect(birthDateOf({ day: '', month: '5', year: '2000' })).toBeUndefined();
    expect(birthDateOf({ day: '7', month: '', year: '2000' })).toBeUndefined();
    expect(birthDateOf({ day: '7', month: '5', year: '' })).toBeUndefined();
    expect(birthDateOf({ day: '7', month: '5', year: '20' })).toBeUndefined();
    expect(birthDateOf({ day: '7', month: '5', year: '2000' })).toBe('2000-05-07');
  });

  test('the body carries the name, the date, the agreement and the opening, and nothing else', () => {
    const form = { name: 'Tess', day: '7', month: '5', year: '2000', oneAccount: true };
    expect(signupBody(form, undefined)).toEqual({ name: 'Tess', birthDate: '2000-05-07', oneAccount: true });
    const upload = { seed: widenSeed(1), log: [], state: '' };
    expect(signupBody(form, upload)).toEqual({ name: 'Tess', birthDate: '2000-05-07', oneAccount: true, opening: upload });
    expect(signupBody({ ...form, day: '' }, upload)).toBeUndefined();
  });
});
