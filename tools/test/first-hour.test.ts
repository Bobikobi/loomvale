import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseArgs } from '../src/first-hour/cli';
import { deaths, judge, report, tilesWalked, type Bars, type Frame, type Known, type Run } from '../src/first-hour/judge';

const read = <T,>(f: string): T => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')) as T;
const bars = read<Bars>('../src/first-hour/bars.json');
const known = read<Known[]>('../src/first-hour/known.json');

/** A look every 100 ms, a tile a look: free, the task's words up, nothing hunting. */
const looks = (n: number, at: (i: number) => Partial<Frame> = () => ({})): Frame[] =>
  Array.from({ length: n }, (_, i) => ({ t: i * 100, can: true, box: false, away: false, work: false, words: true, spark: false, hunt: false, points: false, hp: 100, foe: -1, seen: '', at: [i, 1] as const, says: `w${i}`, ...at(i) }));
const run = (frames: Frame[], acts: number[] = []): Run => ({ frames, acts, keys: [] });
const reds = (r: Run): string[] => judge(r, bars).filter((l) => l.red).map((l) => l.name).sort();

/** The kept run: tools/test/fixtures/first-hour says what a row holds. */
function kept(): Run {
  const k = read<{ acts: number[]; keys: number[]; says: string[]; rows: [number, string, number, number, number, number, number, number][] }>('./fixtures/first-hour/west-bank-9980f23b7.json');
  return {
    acts: k.acts, keys: k.keys,
    frames: k.rows.map(([t, f, hp, foe, seen, x, y, says]) => ({
      t, can: f.includes('c'), box: f.includes('b'), away: false, work: f.includes('w'), words: f.includes('t'), spark: f.includes('s'), hunt: f.includes('h'), points: f.includes('p'),
      hp, foe, seen: String(seen), at: [x, y] as const, says: k.says[says]!,
    })),
  };
}

describe('the played run that was refused', () => {
  const lines = judge(kept(), bars);
  test('reads the numbers its whole recording gave', () => {
    expect(Object.fromEntries(lines.map((l) => [l.name, l.value]))).toEqual({ goal_gone_max_s: 353, press_unanswered: 2, box_unasked: 0, hands_held_max_ms: 0, bite_unseen: 1, hunt_pointed_share: 0 });
    expect(deaths(kept().frames)).toHaveLength(3);
  });
  test('names the place and the words of a red', () => {
    expect(lines.find((l) => l.name === 'bite_unseen')!.at).toEqual([{ s: 632, tile: [23, 11], says: 'The floor gave way under you / A Look at the Broken arch' }]);
  });
  test('stays loud for the presses and for the pit the night hid: the other two are held by name', () => {
    const r = report('core/west-bank', 'Human', lines, known, bars);
    expect(r.loud).toBe(true);
    expect(r.text.match(/^ {2}RED +(\S+)/gm)).toHaveLength(2);
    expect(r.text).toMatch(/RED +press_unanswered 2/);
    // the pit is drawn at night since #2140 and #2141, so nobody holds this one any more: a new run that reads it again is a new fault
    expect(r.text).toMatch(/RED +bite_unseen 1/);
  });
});

describe('judge', () => {
  test('an hour with the words up, answered presses, a hunt that points and a bite by a creature beside her is green', () => {
    expect(reds(run(looks(900, (i) => ({ seen: i > 100 ? 'a' : '', hunt: i > 500, points: i > 500, hp: i > 600 ? 75 : 100, foe: i > 500 ? 1 : -1 })), [10_000]))).toEqual([]);
  });
  test('each bar can fail', () => {
    const bad = looks(900, (i) => {
      const box = i >= 700 && i < 720;
      return { words: i < 60, box, can: !box && !(i >= 300 && i < 330), hunt: i > 750, hp: i > 800 ? 75 : 100 };
    });
    expect(reds(run(bad, [20_000]))).toEqual(Object.keys(bars).filter((k) => k !== '_').sort());
  });
  test('a box she opened is hers, and the time in it is no missing goal', () => {
    const r = looks(900, (i) => { const box = i >= 100 && i < 500; return { words: i < 100 || i >= 500, box, can: !box, seen: i >= 100 ? 'b' : '' }; });
    expect(reds(run(r, [9_900]))).toEqual([]);
  });
  test('a box or a house stops the clock of a missing goal and does not set it back', () => {
    const r = (between: Partial<Frame>) => judge(run(looks(600, (i) => ({ words: i >= 500, ...(i >= 200 && i < 300 ? between : {}) }))), bars).find((l) => l.name === 'goal_gone_max_s')!;
    expect([r({ box: true, can: false }), r({ away: true, can: false }), r({ words: true })].map((l) => [l.value, l.red])).toEqual([[40, true], [40, true], [20, false]]);
  });
  test('the time in a house is not taken from her', () => expect(reds(run(looks(100, (i) => ({ away: i >= 20 && i < 60, can: i < 20 || i >= 60 }))))).toEqual([]));
  test('a hunt pointed at almost all the way is not all of it', () => {
    expect(judge(run(looks(1000, (i) => ({ hunt: true, points: i > 3 }))), bars).find((l) => l.name === 'hunt_pointed_share')).toMatchObject({ value: 0.99, red: true });
  });
  test('three seconds of a work she asked for are not taken from her', () => {
    expect(reds(run(looks(100, (i) => ({ can: i < 50 || i >= 80, work: i >= 50 && i < 80, seen: i >= 50 ? 'c' : '' })), [4_950]))).toEqual([]);
  });
  test('the box after a death is the death\'s own; the same box with no death is not', () => {
    const dies = (far: number) => looks(900, (i) => { const box = i >= 510 && i < 530; return { hp: i >= 500 ? 100 : 25, at: [i >= 500 ? far : 0, 1] as const, box, can: !box }; });
    expect([deaths(dies(20)), reds(run(dies(20)))]).toEqual([[50_000], []]);
    expect([deaths(dies(1)), reds(run(dies(1)))]).toEqual([[], ['box_unasked']]);
  });
  test('a press under the words that say why has its answer up; the same press with no words has not', () => {
    expect(reds(run(looks(100, () => ({ says: 'You need an axe for this.' })), [5_000]))).toEqual([]);
    expect(reds(run(looks(100, () => ({ says: 'Your bag is full.' })), [5_000]))).toEqual([]);
    expect(judge(run(looks(100), [5_000]), bars).find((l) => l.red)!.at).toEqual([{ s: 5, tile: [50, 1], says: 'w50' }]);
  });
  test('no hunt met is no pass, and a run that never frees her has no verdict', () => {
    const lines = judge(run(looks(10)), bars);
    expect(lines.some((l) => l.name === 'hunt_pointed_share')).toBe(false);
    expect(report('x', 'y', lines, [], bars).text).toMatch(/NO ANSWER {2}hunt_pointed_share/);
    expect(() => judge(run(looks(10, () => ({ can: false }))), bars)).toThrow(/no verdict/);
  });
  test('tiles are counted once each', () => expect(tilesWalked(looks(9, (i) => ({ at: [i % 3, 1] as const })))).toBe(3));
});

describe('known reds', () => {
  const lines = judge(run(looks(100), [5_000]), bars);
  const held = (upTo: number) => report('x', 'y', lines, [{ name: 'press_unanswered', upTo, by: 'a lane, #1' }], bars);
  test('a held red is quiet and named; one that grew worse is loud', () => {
    expect([report('x', 'y', lines, [], bars).loud, held(1).loud, held(0).loud]).toEqual([true, false, true]);
    expect(held(1).text).toMatch(/known red {2}press_unanswered 1 .*a lane, #1\n {6}5 s, tile 50,1: "w50"/);
  });
  test('a red held at one place is not held at another', () => {
    const at = (place: string) => report(place, 'y', lines, [{ name: 'press_unanswered', place: 'a', upTo: 1, by: 'a lane, #1' }], bars).loud;
    expect([at('a'), at('b')]).toEqual([false, true]);
  });
  test('every held name is a bar', () => {
    for (const k of known) expect(Object.keys(bars)).toContain(k.name);
  });
});

describe('parseArgs', () => {
  const dist = mkdtempSync(join(tmpdir(), 'first-hour-'));
  writeFileSync(join(dist, 'index.html'), '');
  test('takes the build, the place and the race', () => expect(parseArgs(['--dist', dist, '--pocket', 'core/slid-bank', '--race', 'Skeleton'])).toEqual({ dist, pocket: 'core/slid-bank', race: 'Skeleton' }));
  test('refuses a place that is none, a build with no page and a flag alone', () => {
    for (const argv of [['--dist', dist, '--pocket', 'core/nowhere'], ['--dist', join(dist, 'none')], ['--dist']]) expect(parseArgs(argv)).toMatch(/^bad use/);
  });
});
