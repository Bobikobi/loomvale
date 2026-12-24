import { describe, expect, it } from 'vitest';
import { BLOOM_SPREAD_MS, BLOOM_STEP_MS, Blooms, bloomDelay } from '../src/bloom';

const FRAMES = 7;

/** A clock the test turns by hand. */
function clock() {
  let now = 0;
  let waiting: { at: number; run: () => void }[] = [];
  return {
    later: (ms: number, run: () => void) => {
      const t = { at: now + ms, run };
      waiting.push(t);
      return { remove: () => { waiting = waiting.filter((w) => w !== t); } };
    },
    pass(ms: number) {
      now += ms;
      const due = waiting.filter((w) => w.at <= now).sort((a, b) => a.at - b.at);
      waiting = waiting.filter((w) => w.at > now);
      for (const w of due) w.run();
    },
    get waiting() { return waiting.length; },
  };
}

describe('a plant that opens with the hour', () => {
  it('stands closed before its hour and open inside it, with nothing playing', () => {
    const c = clock();
    const blooms = new Blooms(c.later);
    expect(blooms.frame('a', false, FRAMES, 3, 4, () => {})).toBe(0);
    expect(blooms.frame('b', true, FRAMES, 5, 4, () => {})).toBe(FRAMES - 1);
    expect(c.waiting).toBe(0);
  });

  it('plays the opening once when the hour turns, every frame in turn, inside two seconds', () => {
    const c = clock();
    const blooms = new Blooms(c.later);
    const seen: number[] = [];
    const ask = (open: boolean) => blooms.frame('a', open, FRAMES, 3, 4, (f) => seen.push(f));
    ask(false);
    expect(ask(true)).toBe(0);
    ask(true);
    expect(c.waiting).toBe(FRAMES - 1);
    c.pass(2000);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ask(true)).toBe(FRAMES - 1);
    expect(c.waiting).toBe(0);
    seen.length = 0;
    ask(false);
    c.pass(2000);
    expect(seen).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it('turns back from the frame it shows, without a jump', () => {
    const c = clock();
    const blooms = new Blooms(c.later);
    const seen: number[] = [];
    const ask = (open: boolean) => blooms.frame('a', open, FRAMES, 0, 0, (f) => seen.push(f));
    ask(false);
    ask(true);
    c.pass(bloomDelay(0, 0) + BLOOM_STEP_MS);
    ask(false);
    c.pass(2000);
    expect(seen).toEqual([1, 2, 1, 0]);
  });

  it('starts at the same offset for the same place, for every player, and not at one for all', () => {
    expect(bloomDelay(7, 3)).toBe(bloomDelay(7, 3));
    const offsets = [[7, 3], [8, 3], [9, 3], [7, 4]].map(([x, y]) => bloomDelay(x!, y!));
    expect(new Set(offsets).size).toBeGreaterThan(1);
    for (const ms of offsets) expect(ms).toBeLessThan(BLOOM_SPREAD_MS);
  });
});
