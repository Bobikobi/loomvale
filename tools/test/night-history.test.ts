import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { gateFile } from '../src/counter-gate';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { HELD_SKY_SINCE, holdsSky, SCENES } from '../src/feel-scenes';
import { addToHistory, commitOf, compare, definitions, exitCodeOf, heldSkySinceOf, historyFile, keptCommit, pullsBetween, readHistory, reportOf, rowsOf, showOf, standingFault, type Definitions, type Run } from '../src/night-history';
import type { NightRow } from '../src/night-rows';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const defs: Definitions = { ms: () => 'ms1', count: () => 'c1' };
const temp = (): string => mkdtempSync(join(tmpdir(), 'night-'));
type Over = Partial<NightRow>;
const row = (night: string, over: Over): NightRow => ({ night, job: 'nightly-speed', rig: 'speed:lines', rig_version: 'r', series: 'ms1', commit: night === 'n1' ? A : B, pr: 'develop', scene: 'meadow-wind', side: 'night', run: 1, times: 'counted', counters: 'counted', source: 'f', ...over });
/** A night's timed runs: two of one GPU p90. */
const timed = (night: string, gpu_p90: number, over: Over = {}): NightRow[] => [1, 2].map((run) => row(night, { run, gpu_p90, ...over }));
const draws = (night: string, draws_p50: number, over: Over = {}): NightRow[] => [row(night, { rig: 'counter:gate', series: 'c1', times: 'none', draws_p50, ...over })];
const kinds = (history: NightRow[], night: string) => compare(history, night).map((n) => `${n.what}: ${n.kind}`);

describe('two nights', () => {
  // real GPU and main p90 of five runs a side, 23.12, the meadow at noon: develop against the mist of #1754; one mist run was slow (GPU 18.6) and the median carries it
  test('the mist pair passes', () => {
    const night = (n: string, gpu: number[]) => gpu.map((gpu_p90, i) => row(n, { run: i + 1, gpu_p90 }));
    expect(kinds([...night('n1', [14.86, 15.24, 15.3, 15.1, 15.3]), ...night('n2', [15.21, 15.2, 15.3, 18.6, 15.1])], 'n2')).toEqual(['GPU p90: ok']);
  });
  // real GPU p90 of one build, 23.12: the valley dry and in rain with puddles
  test('a p90 3.6 ms up is a rise and names both builds; 1 ms is not', () => {
    expect(compare([...timed('n1', 11.79), ...timed('n2', 15.4)], 'n2')).toMatchObject([{ kind: 'rise', range: [A, B] }]);
    expect(kinds([...timed('n1', 11), ...timed('n2', 12)], 'n2')).toEqual(['GPU p90: ok']);
  });
  test('a counter is held by the gate\'s own tolerance: 447 to 556 draw calls is a rise, +9% is not', () => {
    expect(kinds([...draws('n1', 447), ...draws('n2', 556)], 'n2')).toEqual(['draw calls a frame, p50: rise']);
    expect(kinds([...draws('n1', 447), ...draws('n2', 487)], 'n2')).toEqual(['draw calls a frame, p50: ok']);
  });
  test('a night without a verdict is a gap and never the base', () => {
    const history = [...timed('n1', 12), ...timed('n2', 30, { times: 'void', times_why: 'load 4.10, over 3' }), ...timed('n3', 14)];
    expect(compare(history, 'n2')).toMatchObject([{ kind: 'gap', text: 'meadow-wind: GPU p90 no verdict tonight (load 4.10, over 3): not compared' }]);
    expect(compare(history, 'n3')[0]).toMatchObject({ kind: 'rise', range: [A, B], text: expect.stringContaining('since n1') });
    expect(kinds([...timed('n1', 12), row('n2', { gpu_p90: 20 })], 'n2')).toEqual(['GPU p90: gap']);
  });
  test('a pull request\'s rows and a build with no id are never a base', () => {
    expect(kinds([...timed('n1', 5, { pr: '#9' }), ...timed('n2', 14)], 'n2')).toEqual(['GPU p90: first']);
    expect(kinds([...timed('n1', 5, { commit: 'unknown' }), ...timed('n2', 14)], 'n2')).toEqual(['GPU p90: first']);
  });
  test('a scene that holds the sky starts a new series the day a held sky changes its work', () => {
    const sha = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);
    const plain = JSON.stringify(SCENES['town-noon']);
    expect(holdsSky(SCENES['town-noon'])).toBe(true);
    expect(definitions().ms('town-noon')).toBe(sha(`${plain}\nheld sky since ${HELD_SKY_SINCE}`));
    expect(definitions().ms('town-noon')).not.toBe(sha(plain));
    // a scene holds its sky when its address names the sky, the clouds or the gloom; a page that names none is a player's, and its series does not move
    for (const n of ['town-noon', 'town-night', 'woods-torch-night', 'town-rain'] as const) expect(holdsSky(SCENES[n]), n).toBe(true);
    expect(holdsSky({ query: '&torch=1' })).toBe(false);
    expect(holdsSky({ query: '' })).toBe(false);
    for (const q of ['&sky=rain', '&cloud=0', '&torch=1&gloom=2']) expect(holdsSky({ query: q }), q).toBe(true);
  });

  test('the mark is the measured build\'s own: a build from before it stays in the old series, also when the tool is newer', () => {
    const sha = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);
    const plain = JSON.stringify(SCENES['town-noon']);
    // the build's own feel-scenes.ts names the day
    expect(heldSkySinceOf(A, () => "export const HELD_SKY_SINCE = '2027-03-04';")).toBe('2027-03-04');
    // a build from before the mark has none, and its held scene keeps the plain series
    expect(heldSkySinceOf(A, () => 'export const SCENES = {};')).toBeNull();
    expect(definitions(undefined, undefined, null).ms('town-noon')).toBe(sha(plain));
    expect(definitions(undefined, undefined, '2027-03-04').ms('town-noon')).toBe(sha(`${plain}\nheld sky since 2027-03-04`));
    // no commit id, or a commit this clone does not hold: the tool's own day
    expect(heldSkySinceOf('unknown', () => '')).toBe(HELD_SKY_SINCE);
    expect(heldSkySinceOf(A, () => { throw new Error('no such commit'); })).toBe(HELD_SKY_SINCE);
  });

  test('a changed definition starts a new series and says so, then compares within it', () => {
    const history = [...draws('n1', 100), ...draws('n2', 500, { series: 'c2' }), ...draws('n3', 505, { series: 'c2' })];
    expect(kinds(history, 'n2')).toEqual(['draw calls a frame, p50: new series']);
    expect(kinds(history, 'n3')).toEqual(['draw calls a frame, p50: ok']);
  });
  test('one scene over the nights: the void rows are counted, not read', () => {
    const lines = showOf([...timed('n1', 12), ...timed('n2', 30, { times: 'void' }), ...timed('n3', 5, { pr: '#9' })], 'meadow-wind');
    expect(lines.slice(1)).toEqual([`n1 ${A.slice(0, 9)} develop | -, 12 | -, - | 0`, `n2 ${B.slice(0, 9)} develop | -, - | -, - | 2`]);
  });
});

describe('a night\'s folder', () => {
  test('the gate\'s file carries every run beside the median, and each becomes a row', () => {
    const dir = temp();
    writeFileSync(join(dir, 'counter-gate.json'), JSON.stringify(gateFile(90, 3, { 'town-rain': [{ draws_p50: 550 }, { draws_p50: 570 }, { draws_p50: 554 }] })));
    expect(rowsOf({ night: 'n1', dir, commit: A }, defs, null).map((r) => [r.run, r.draws_p50])).toEqual([[1, 550], [2, 570], [3, 554]]);
  });
  const run = (scene: string, load: number, gpu: number) => ({ scene, load, frames: 1200, main: { p50: 9, p90: 11, p99: 17 }, gpu: { p50: 9, p90: gpu, p99: 20 }, interval: { over_33ms_pct: 0 } });
  test('one row a run; a loaded run keeps its counters, a scene that did not walk is void, and an added night replaces itself', () => {
    const dir = temp();
    writeFileSync(join(dir, 'speed-lines.json'), JSON.stringify({ runs: [run('town-noon', 2.7, 15), run('town-noon', 4.2, 30)], verdicts: [{ scene: 'town-noon' }, { scene: 'cross-valley', reason: 'route blocked' }] }));
    writeFileSync(join(dir, 'counter-gate.json'), JSON.stringify({ frames: 90, scenes: { 'town-rain': { draws_p50: 555 } }, each: { 'town-rain': [{ draws_p50: 554 }, { draws_p50: 555 }] } }));
    const rows = rowsOf({ night: 'n1', dir, commit: A }, defs, null);
    expect(rows.map((r) => [r.scene, r.run, r.times, r.counters])).toEqual([['town-noon', 1, 'counted', 'none'], ['town-noon', 2, 'void', 'none'], ['cross-valley', 0, 'void', 'void'], ['town-rain', 1, 'none', 'counted'], ['town-rain', 2, 'none', 'counted']]);
    expect(rows[1]!.times_why).toBe('load 4.20, over 3');
    expect(rows[0]).not.toHaveProperty('draws_p50');
    expect(rowsOf({ night: 'n1', dir, commit: A, counters: false }, defs, null)).toHaveLength(3);
    const file = join(dir, 'history.jsonl');
    addToHistory(file, rows);
    addToHistory(file, rows);
    expect(readHistory(file)).toHaveLength(5);
  });
  test('a half-written night file is no verdict, never a rise', () => {
    const dir = temp();
    writeFileSync(join(dir, 'speed-lines.json'), '{"runs": [');
    expect(exitCodeOf(['add', '--night', dir, '--commit', A, '--history', join(dir, 'h.jsonl')])).toBe(3);
  });
  test('before #1930 the standing counts are void', () => {
    expect(standingFault('body.place(at)')).toMatch(/waking place/);
    expect(standingFault('export function viewFault() {}')).toBeUndefined();
  });
  test('the history is the private record\'s when it is there', () => {
    const dir = temp();
    expect(historyFile(undefined, '/x', dir)).toBe(join(dir, 'speed-history', 'history.jsonl'));
    expect(historyFile(undefined, '/x', join(dir, 'none'))).toBe('/x/history.jsonl');
  });
  test('the commit comes from the remote build\'s result.json, through a link, or from the caller: never guessed', () => {
    const dir = temp();
    mkdirSync(join(dir, 'remote', 'game-dist'), { recursive: true });
    writeFileSync(join(dir, 'remote', 'result.json'), JSON.stringify({ sha: A }));
    symlinkSync(join(dir, 'remote', 'game-dist'), join(dir, 'dist'));
    expect(commitOf(join(dir, 'dist'))).toBe(A);
    expect(() => commitOf(join(dir, 'dist'), B)).toThrow(/the build says/);
    expect(() => commitOf(dir)).toThrow(/no commit id/);
    expect(() => commitOf(dir, 'abc123')).toThrow(/not a full commit id/);
    expect(commitOf(dir, B)).toBe(B);
    expect(() => keptCommit(join(dir, 'commit.txt'))).toThrow(/pass --commit/);
  });
});

describe('the range', () => {
  const sh: Run = (cmd, args) => (cmd === 'gh' ? JSON.stringify({ body: '#11 one thing\r\n#12 another\r\n\r\nTree: none' }) : args[0] === 'log' ? 'Batch landing 1 (#20)\nA fix (#13)' : '');
  test('a batch is opened into its members', () => {
    expect(pullsBetween(A, B, sh)).toEqual(['#11 one thing', '#12 another', '#13 A fix']);
    const notes = compare([...timed('n1', 11), ...timed('n2', 14)], 'n2');
    expect(reportOf('n2', notes, (a, b) => pullsBetween(a, b, sh)).join('\n')).toContain('- #12 another');
  });
  test('the same build twice, and a range that cannot be read, say so', () => {
    expect(pullsBetween(A, A)[0]).toContain('the same build');
    expect(pullsBetween(A, B, () => { throw new Error('no such commit'); })[0]).toContain('cannot be read');
  });
});
