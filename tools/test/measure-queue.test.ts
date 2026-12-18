import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { FeelRunError, LoadRefused } from '../src/feel-record';
import { MAX_NIGHTS, add, discharging, listLines, parseArgs, queueBytes, readJobs, resultPath, runQueue, takeLock, voidReason, type Deps, type Recorded } from '../src/measure-queue';

let tmp = '';
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'measure-queue-'));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

/** A built folder: an index.html and one more file of `kb` kilobytes. */
function dist(name: string, kb = 10): string {
  const d = join(tmp, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'index.html'), '<html></html>');
  writeFileSync(join(d, 'blob.bin'), Buffer.alloc(kb * 1024));
  return d;
}

/** A recorder-shaped log of a 20 s leg: frame intervals from `dt(i)`. */
function fakeLog(dt: (i: number) => number, legMs = 20_000): Recorded {
  const frames = [];
  let t = 0;
  for (let i = 0; t <= legMs; i++) {
    frames.push({ t_ms: t, x_art: 100 + t / 100, y_art: 100, pose: 'core/base-kit:chars/human_jog_front#0', view: 'front' });
    t += dt(i);
  }
  return { realtime: true, load_avg: 1, screen_h_px: 1080, standing_h_art_px: 50, frames, inputs: [], pace_art_px_per_s: 175.8, meta: { leg_ms: legMs, start_tile: [20, 3], mirrored: { x: false, y: false } } };
}

interface Rig {
  deps: Deps;
  calls: string[];
  clock: { t: number };
}
/** `script(side, call)` gives each recording's log (or throws); `wall(side, call)` is the wall time the recording takes on the fake clock. */
function rig(script: (side: string, call: number) => Recorded, o: Partial<Deps> & { wall?: (call: number) => number } = {}): Rig {
  const clock = { t: Date.parse('2026-12-17T01:00:00Z') };
  const calls: string[] = [];
  const deps: Deps = {
    record: async (r) => {
      const side = r.dist.endsWith('base') ? 'base' : 'head';
      calls.push(`${r.scene}/${side}`);
      clock.t += o.wall ? o.wall(calls.length) : 60_000;
      return script(side, calls.length);
    },
    load: () => 1,
    cores: 12,
    onBattery: () => false,
    now: () => new Date(clock.t),
    log: () => undefined,
    sleep: async () => undefined,
    loadWaitMs: 0,
    ...o,
  };
  return { deps, calls, clock };
}
const smooth = () => fakeLog(() => 16.7);
const root = () => join(tmp, 'queue');
const addJob = (note: string, runs = 2, kb = 10, at = '2026-12-16T20:00:00Z') => add(root(), { base: dist(`b-${note}`, kb), head: dist(`h-${note}`, kb), scenes: ['town-noon'], runs, note }, 50, new Date(at));

describe('add', () => {
  test('copies both builds into the job and prints where the result will be; the source can go', () => {
    const job = addJob('#1');
    const d = join(root(), 'jobs', job.id);
    expect(existsSync(join(d, 'base', 'index.html'))).toBe(true);
    expect(existsSync(join(d, 'head', 'blob.bin'))).toBe(true);
    expect(job.id).toBe('20261216-200000');
    expect(resultPath(root(), job.id)).toBe(join(d, 'result.txt'));
    rmSync(join(tmp, 'b-#1'), { recursive: true });
    expect(existsSync(join(d, 'base', 'index.html'))).toBe(true);
  });
  test('a second job in the same second gets its own id', () => {
    expect(addJob('a').id).not.toBe(addJob('b').id);
  });
  test('refuses what would pass the cap, a build with no index.html, an unknown scene and a missing note', () => {
    addJob('one', 2, 1000); // 2 MB held
    expect(() => add(root(), { base: dist('b2', 40_000), head: dist('h2', 40_000), scenes: ['town-noon'], runs: 3, note: 'big' }, 50, new Date())).toThrow(/over its cap of 50 MB/);
    expect(readJobs(root()).length).toBe(1);
    const empty = join(tmp, 'empty');
    mkdirSync(empty);
    expect(() => add(root(), { base: empty, head: dist('h3'), scenes: ['town-noon'], runs: 3, note: 'x' }, 50, new Date())).toThrow(/no index.html in the base/);
    expect(() => add(root(), { base: dist('b4'), head: dist('h4'), scenes: ['nowhere'], runs: 3, note: 'x' }, 50, new Date())).toThrow(/unknown scene/);
    expect(() => add(root(), { base: dist('b5'), head: dist('h5'), scenes: ['town-noon'], runs: 3, note: ' ' }, 50, new Date())).toThrow(/--note/);
  });
  test('a note is one short line, the runs are 1 to 9, and a half-copied job of an interrupted add counts against the cap', () => {
    const base = { base: dist('bn'), head: dist('hn'), scenes: ['town-noon'], runs: 3 };
    expect(() => add(root(), { ...base, note: 'two\nlines' }, 50, new Date())).toThrow(/one line/);
    expect(() => add(root(), { ...base, note: 'x'.repeat(201) }, 50, new Date())).toThrow(/one line/);
    expect(() => add(root(), { ...base, note: 'n', runs: 300 }, 50, new Date())).toThrow(/--runs is 1 to 9/);
    // an add killed during the copy leaves a folder with no job.json: it is held bytes all the same
    mkdirSync(join(root(), 'jobs', 'orphan', 'base'), { recursive: true });
    writeFileSync(join(root(), 'jobs', 'orphan', 'base', 'half.bin'), Buffer.alloc(4096));
    expect(queueBytes(root())).toBe(4096);
    expect(readJobs(root())).toEqual([]);
  });
  test('a job file is written whole: no half-written file stays beside it', () => {
    const j = addJob('whole');
    expect(readdirSync(join(root(), 'jobs', j.id)).sort()).toEqual(['base', 'head', 'job.json']);
  });
  test('the arguments', () => {
    expect(parseArgs(['add', '--base', 'a', '--head', 'b', '--note', 'n'])).toMatchObject({ cmd: 'add', add: { scenes: ['town-noon'], runs: 3, note: 'n' } });
    expect(parseArgs(['add', '--base', 'a', '--head', 'b'])).toMatch(/--note/);
    expect(parseArgs(['add', '--base', 'a', '--head', 'b', '--note', 'n', '--runs', '0'])).toMatch(/bad use: --runs 0/);
    // a typo of 300 runs would hold the night for ten hours
    expect(parseArgs(['add', '--base', 'a', '--head', 'b', '--note', 'n', '--runs', '300'])).toMatch(/bad use: --runs 300/);
    expect(parseArgs(['add', '--base', 'a', '--head', 'b', '--note', 'n', '--runs', '9'])).toMatchObject({ add: { runs: 9 } });
    expect(parseArgs(['run', 'x'])).toMatch(/bad use/);
    expect(parseArgs(['list'])).toEqual({ cmd: 'list' });
  });
});

describe('run', () => {
  test('measures the jobs oldest first, writes each result and one verdict line, deletes the copies, and lists them', async () => {
    const second = addJob('#2', 2, 10, '2026-12-16T21:00:00Z');
    const first = addJob('#1', 2, 10, '2026-12-16T20:00:00Z');
    const r = rig(() => smooth());
    const lines: string[] = [];
    r.deps.log = (l) => lines.push(l);
    expect(await runQueue(r.deps, root())).toBe(0);
    expect(r.calls).toEqual(['town-noon/base', 'town-noon/head', 'town-noon/base', 'town-noon/head', 'town-noon/base', 'town-noon/head', 'town-noon/base', 'town-noon/head']);
    expect(lines.findIndex((l) => l.startsWith(`job ${first.id}`))).toBeLessThan(lines.findIndex((l) => l.startsWith(`job ${second.id}`)));
    const text = readFileSync(resultPath(root(), first.id), 'utf8');
    expect(text.split('\n')[0]).toMatch(new RegExp(`^${first.id} \\[#1\\] PASS: town-noon PASS \\(p90 \\+0\\.00 ms, p99 \\+0\\.00 ms\\)$`));
    expect(existsSync(join(root(), 'jobs', first.id, 'result.json'))).toBe(true);
    expect(existsSync(join(root(), 'jobs', first.id, 'base'))).toBe(false);
    expect(existsSync(join(root(), 'jobs', second.id, 'head'))).toBe(false);
    expect(lines.at(-1)).toMatch(/^queue run: 2 PASS, 0 FAIL, 0 NO VERDICT, 0 still queued/);
    expect(listLines(root()).every((l) => /done/.test(l) && /PASS/.test(l))).toBe(true);
    expect(existsSync(join(root(), 'run.lock'))).toBe(false);
  });
  test('a head with slower frames fails, and the verdict line says by how much', async () => {
    const j = addJob('#slow');
    const r = rig((side) => fakeLog((i) => (side === 'head' && i % 10 < 3 ? 33.3 : 16.7)));
    expect(await runQueue(r.deps, root())).toBe(1);
    expect(readFileSync(resultPath(root(), j.id), 'utf8').split('\n')[0]).toMatch(/\[#slow\] FAIL: town-noon FAIL \(p90 \+16\.60 ms/);
  });
  test('a frame over 1000 ms is a stopped browser: the recording is thrown away and made once more', async () => {
    const j = addJob('#stop', 1);
    const r = rig((side, call) => (call === 1 ? fakeLog((i) => (i === 400 ? 1500 : 16.7)) : smooth()));
    expect(await runQueue(r.deps, root())).toBe(0);
    expect(r.calls.length).toBe(3); // base twice, head once
    const txt = readFileSync(resultPath(root(), j.id), 'utf8');
    expect(txt).toMatch(/thrown away: .*base 1\/1 try 1: a frame took 1500 ms: the browser was stopped/);
  });
  test('a slot thrown away twice is an error: NO VERDICT, never a pass', async () => {
    const j = addJob('#twice', 1);
    const r = rig(() => fakeLog((i) => (i === 400 ? 1500 : 16.7)));
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(r.calls.length).toBe(2);
    expect(readFileSync(resultPath(root(), j.id), 'utf8').split('\n')[0]).toMatch(/NO VERDICT/);
    // a night's bad luck is no verdict on the build: the job and its builds wait for the next night
    expect(existsSync(join(root(), 'jobs', j.id, 'base'))).toBe(true);
    expect(readJobs(root())[0]).toMatchObject({ status: 'queued', nights: 1 });
    expect(listLines(root())[0]).toMatch(/queued .*last try: .*night 1 of 3 ended with no verdict/);
  });
  test(`a job with no verdict ${MAX_NIGHTS} nights running is closed as NO VERDICT and its builds go`, async () => {
    const j = addJob('#nights', 1);
    const r = rig(() => fakeLog((i) => (i === 400 ? 1500 : 16.7)));
    for (let night = 1; night <= MAX_NIGHTS; night++) {
      expect(await runQueue(r.deps, root())).toBe(3);
      expect(readJobs(root())[0]!.status).toBe(night < MAX_NIGHTS ? 'queued' : 'done');
    }
    expect(existsSync(join(root(), 'jobs', j.id, 'base'))).toBe(false);
    expect(listLines(root())[0]).toMatch(/done .*NO VERDICT/);
  });
  test('a scene is held to its own scene\'s wall times: a 60 s scene after a 20 s one is not thrown away', async () => {
    const j = addJob('#walls', 1);
    const job = readJobs(root())[0]!;
    writeFileSync(join(root(), 'jobs', j.id, 'job.json'), JSON.stringify({ ...job, scenes: ['town-noon', 'cross-valley'] }));
    // town-noon: 60 s of wall for a 20 s leg; cross-valley: 100 s for a 60 s leg (over a fifth more than the first scene's 60 s)
    const r = rig((side, call) => (call <= 2 ? smooth() : fakeLog(() => 16.7, 60_000)), { wall: (call) => (call <= 2 ? 60_000 : 100_000) });
    expect(await runQueue(r.deps, root())).toBe(0);
    expect(r.calls.length).toBe(4);
    expect(readFileSync(resultPath(root(), j.id), 'utf8')).not.toMatch(/thrown away/);
  });
  test('a run whose wall time is over a fifth more than its job\'s earlier ones is thrown away; one inside the fifth stands', () => {
    const l = smooth();
    expect(voidReason(l, 70_000, 60_000)).toBeUndefined();
    expect(voidReason(l, 73_000, 60_000)).toMatch(/over a fifth more than the expected 60 s/);
    expect(voidReason(l, 10 * 60_000, undefined)).toMatch(/expected 480 s/);
  });
  test('a leg whose frames span over a fifth more than the leg is thrown away', () => {
    const slow = fakeLog(() => 16.7, 25_000);
    slow.meta.leg_ms = 20_000;
    expect(voidReason(slow, 60_000, 60_000)).toMatch(/span 25\.0 s for a 20 s leg/);
    expect(voidReason(fakeLog(() => 16.7), 60_000, 60_000)).toBeUndefined();
  });
  test('the queue retries on a wall time too: the third recording runs long and is made again', async () => {
    addJob('#wall', 2);
    const r = rig(() => smooth(), { wall: (call) => (call === 3 ? 200_000 : 60_000) });
    expect(await runQueue(r.deps, root())).toBe(0);
    expect(r.calls.length).toBe(5);
  });
  test('refuses on the battery, and measures nothing', async () => {
    const j = addJob('#batt');
    const r = rig(() => smooth(), { onBattery: () => true });
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(r.calls).toEqual([]);
    expect(readJobs(root())[0]!.status).toBe('queued');
    expect(existsSync(join(root(), 'jobs', j.id, 'base'))).toBe(true);
  });
  test('the battery is read again before every recording: a cable pulled mid-job leaves the job queued with its copies', async () => {
    const j = addJob('#pulled', 2);
    let n = 0;
    const r = rig(() => smooth(), { onBattery: () => ++n > 3 });
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(readJobs(root())[0]!.last_try).toMatch(/battery/);
    expect(existsSync(join(root(), 'jobs', j.id, 'head'))).toBe(true);
  });
  test('a laptop that stays loaded leaves the job queued, with the reason', async () => {
    addJob('#load');
    const r = rig(() => smooth(), { load: () => 20 });
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(r.calls).toEqual([]);
    expect(listLines(root())[0]).toMatch(/queued .*last try: .*stayed over the 12 cores/);
  });
  test('a load the recorder itself refuses is told by its type, not its words: the job stays queued, whatever the message says', async () => {
    addJob('#refused', 1);
    const r = rig(() => {
      throw new LoadRefused('worded in some other way');
    });
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(listLines(root())[0]).toMatch(/queued .*last try: .*worded in some other way/);
    // a failed run that merely mentions a loaded laptop is no refusal: it is the build's NO VERDICT
    const j = addJob('#says-loaded', 1, 10, '2026-12-16T21:00:00Z');
    const r2 = rig(() => {
      throw new FeelRunError('a measure on a loaded laptop lies, but this run failed on its own');
    });
    await runQueue(r2.deps, root());
    expect(readFileSync(resultPath(root(), j.id), 'utf8')).toMatch(/NO VERDICT/);
  });
  test('a run that fails inside the recorder (the route) is NO VERDICT, with the recorder\'s words', async () => {
    const j = addJob('#route', 1);
    const r = rig(() => {
      throw new FeelRunError('the walk from 2000 to 3400 ms moved her 79 art px of 220: the route is blocked');
    });
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(readFileSync(resultPath(root(), j.id), 'utf8')).toMatch(/base run 1 failed: the walk from 2000/);
  });
  test('a second run while one holds the lock is refused', async () => {
    addJob('#lock');
    mkdirSync(root(), { recursive: true });
    writeFileSync(join(root(), 'run.lock'), String(process.pid));
    const r = rig(() => smooth());
    expect(await runQueue(r.deps, root())).toBe(3);
    expect(r.calls).toEqual([]);
  });
  test('the lock: taken whole, a live holder is named, a dead one\'s is replaced, and no temp file stays', () => {
    const lock = join(tmp, 'q.lock');
    expect(takeLock(lock)).toBe(true);
    expect(readFileSync(lock, 'utf8')).toBe(String(process.pid));
    expect(readdirSync(tmp).filter((f) => f.startsWith('q.lock'))).toEqual(['q.lock']);
    expect(takeLock(lock)).toBe(process.pid);
    writeFileSync(lock, '999999999'); // no such process
    expect(takeLock(lock)).toBe(true);
    writeFileSync(lock, ''); // an empty lock holds nobody
    expect(takeLock(lock)).toBe(true);
    expect(readdirSync(tmp).filter((f) => f.startsWith('q.lock'))).toEqual(['q.lock']);
  });
  test('an empty queue is a pass', async () => {
    expect(await runQueue(rig(() => smooth()).deps, root())).toBe(0);
    expect(listLines(root())).toEqual(['the queue is empty']);
  });
});

describe('the battery reader', () => {
  const ps = (status: string) => {
    const d = join(tmp, 'ps');
    mkdirSync(join(d, 'BAT0'), { recursive: true });
    mkdirSync(join(d, 'ADP0'), { recursive: true });
    writeFileSync(join(d, 'BAT0', 'status'), status + '\n');
    return d;
  };
  test('only Discharging counts: a full or "Not charging" battery on the charger is fine', () => {
    expect(discharging(ps('Discharging'))).toBe(true);
    expect(discharging(ps('Not charging'))).toBe(false);
    expect(discharging(ps('Charging'))).toBe(false);
    expect(discharging(join(tmp, 'none'))).toBe(false);
  });
});
