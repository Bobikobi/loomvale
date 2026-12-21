import { describe, expect, test } from 'vitest';
import type { FeelLog } from '../src/clip-gate-feel';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exitOf, figuresOf, judge, LINE_120_MS, LINE_60_MS, parseArgs, pendingLine, rowOf, sendPending, tableOf, type Clock3, type Figures, type Row } from '../src/speed-lines';

const logOf = (o: { total?: number[]; gpu?: number[]; load?: number; interval?: number; frames?: number; draws?: number }): FeelLog => {
  const n = o.frames ?? 200;
  const frames = Array.from({ length: n }, (_, i) => ({ t_ms: i * (o.interval ?? 16.7) }));
  return {
    load_avg: o.load ?? 1,
    frames,
    draw_calls: Array.from({ length: n }, () => o.draws ?? 300),
    b6_ms: { total: o.total ?? Array.from({ length: n }, () => 5), ...(o.gpu ? { gpu: o.gpu } : {}) },
  } as unknown as FeelLog;
};
const flat = (v: number, n = 200): number[] => Array.from({ length: n }, () => v);
const clock = (p50: number, p90: number, p99 = p90): Clock3 => ({ p50, p90, p99 });
const row = (o: Partial<Row> & { scene?: string } = {}): Row => ({
  scene: 'town-noon', runs: 3, load: 1, main: clock(4, 6), gpu: clock(5, 7), interval: { p50: 16.7, p99: 17, over_33ms_pct: 0 }, ...o,
});

describe('the lines', () => {
  test('the two bars are the ones the owner named', () => {
    expect(LINE_60_MS).toBe(16.7);
    expect(LINE_120_MS).toBe(8.3);
  });
});

describe('figuresOf', () => {
  test('reads the two work clocks and the interval, leaves out frames the step never closed', () => {
    const total = [0, 0, ...flat(6, 98), ...flat(12, 2)];
    const f = figuresOf('town-noon', logOf({ total, gpu: flat(7, 100), frames: 100 }));
    expect(f.main.p50).toBe(6);
    expect(f.main.p90).toBe(6);
    expect(f.main.p99).toBe(12);
    expect(f.gpu?.p90).toBe(7);
    expect(f.counters?.draws_p50).toBe(300);
  });
  test('a log with no GPU samples has no GPU clock (never a zero that would pass)', () => {
    expect(figuresOf('town-noon', logOf({})).gpu).toBeUndefined();
  });
  test('the interval share over 33.3 ms is read from the frame stamps', () => {
    const log = logOf({ frames: 101 });
    let t = 0;
    (log.frames as { t_ms: number }[]).forEach((fr, i) => { t += i > 0 && i % 10 === 0 ? 50 : 16.7; fr.t_ms = t; });
    expect(figuresOf('x', log).interval.over_33ms_pct).toBeCloseTo(10, 5);
  });
});

describe('rowOf: the median of the runs', () => {
  const fig = (main90: number, gpu90: number, load = 1): Figures => ({ scene: 's', load, frames: 100, main: clock(1, main90), gpu: clock(1, gpu90), interval: { p50: 16.7, p99: 17, over_33ms_pct: 0 } });
  test('each figure on its own, the load the worst', () => {
    const r = rowOf('s', [fig(5, 9, 0.5), fig(7, 8, 2.9), fig(6, 20, 1)]);
    expect(r.main.p90).toBe(6);
    expect(r.gpu?.p90).toBe(9);
    expect(r.load).toBe(2.9);
    expect(r.runs).toBe(3);
  });
  test('one run without a GPU sample means no GPU clock for the row', () => {
    const noGpu: Figures = { ...fig(5, 5), gpu: undefined };
    expect(rowOf('s', [fig(5, 5), noGpu, fig(5, 5)]).gpu).toBeUndefined();
  });
});

describe('judge', () => {
  test('both p90s under 8.3: the 60 line passes and the 120 line is met, with the headroom', () => {
    const v = judge(row({ main: clock(3, 6), gpu: clock(4, 7.5) }));
    expect(v.line60).toBe('PASS');
    expect(v.line120).toBe('MET');
    expect(v.headroom_ms).toBeCloseTo(0.8, 5);
  });
  test('between 8.3 and 16.7: the 60 line passes, the 120 line only warns, the headroom is negative', () => {
    const v = judge(row({ main: clock(8, 9.4), gpu: clock(9, 10.5) }));
    expect(v.line60).toBe('PASS');
    expect(v.line120).toBe('WARN');
    expect(v.headroom_ms).toBeCloseTo(-2.2, 5);
    expect(exitOf([v])).toBe(0);
  });
  test('a p90 at or over 16.7 on either clock is RED and fails the run', () => {
    expect(judge(row({ main: clock(8, 16.7), gpu: clock(3, 4) })).line60).toBe('RED');
    expect(judge(row({ main: clock(3, 4), gpu: clock(9, 17.2) })).line60).toBe('RED');
    expect(exitOf([judge(row({ gpu: clock(9, 17.2) }))])).toBe(1);
    expect(judge(row({ main: clock(3, 16.69), gpu: clock(3, 16.69) })).line60).toBe('PASS');
  });
  test('above the proof load the milliseconds are withheld: no verdict, never a pass', () => {
    const v = judge(row({ load: 3.4 }));
    expect(v.line60).toBe('NO VERDICT');
    expect(v.reason).toMatch(/withheld/);
    expect(exitOf([v])).toBe(3);
  });
  test('no GPU timer: no verdict, unless the main thread alone is already RED', () => {
    expect(judge(row({ gpu: undefined })).line60).toBe('NO VERDICT');
    expect(judge(row({ gpu: undefined, main: clock(10, 18) })).line60).toBe('RED');
  });
  test('a red scene beats a missing verdict in the exit code', () => {
    expect(exitOf([judge(row({ load: 9 })), judge(row({ scene: 'b', gpu: clock(3, 20) }))])).toBe(1);
  });
});

describe('the table and the pending line', () => {
  const rows = [row(), row({ scene: 'future-load', main: clock(7, 9), gpu: clock(8, 17.5) })];
  const verdicts = rows.map(judge);
  test('one row a scene with the headroom signed, the counters beneath', () => {
    const t = tableOf(rows, verdicts).join('\n');
    expect(t).toMatch(/\| town-noon \| 3 \| 1\.00 \| 4\.0 \/ 6\.0 \/ 6\.0 \| 5\.0 \/ 7\.0 \/ 7\.0 \| PASS \| MET, \+1\.3 \|/);
    expect(t).toMatch(/\| future-load .* RED \| WARN, -9\.2 \|/);
    expect(t).toMatch(/future-load: RED: GPU p90 17\.5 ms is not under 16\.7/);
  });
  test('milliseconds read "withheld" above the proof load', () => {
    const t = tableOf([row({ load: 5 })], [judge(row({ load: 5 }))]).join('\n');
    expect(t).toMatch(/withheld \| withheld \| NO VERDICT/);
  });
  test('the pending line names the red scene and its numbers, and is absent when nothing is red', () => {
    const l = pendingLine(verdicts, rows, 'develop abc123', '2026-12-22T02:00:00Z');
    expect(l).toBe('2026-12-22T02:00:00Z speed-lines: the 60 line is RED on future-load (main p90 9.0, GPU p90 17.5 ms) [develop abc123]');
    expect(pendingLine([verdicts[0]!], rows, '', 'now')).toBeUndefined();
  });
});

describe('parseArgs', () => {
  test('refuses a build with no index.html and an unknown flag', () => {
    expect(parseArgs(['--dist', '/nonexistent'])).toMatch(/no index\.html/);
    expect(parseArgs(['--bogus'])).toMatch(/bad use: --bogus/);
    expect(parseArgs(['--runs', '0'])).toMatch(/bad use/);
  });
});

describe('the pending channel', () => {
  test('a line goes to the command as one argument; a missing channel is said and not fatal', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sl-'));
    try {
      const cmd = join(dir, 'pend.sh');
      writeFileSync(cmd, `#!/bin/bash\nprintf '%s' "$1" > ${join(dir, 'got.txt')}\n`);
      chmodSync(cmd, 0o755);
      expect(sendPending('RED on x', cmd)).toBe(true);
      expect(readFileSync(join(dir, 'got.txt'), 'utf8')).toBe('RED on x');
      expect(sendPending('RED', join(dir, 'nope.sh'))).toBe(false);
      expect(parseArgs(['--pending', '--dist', dir])).toMatch(/no index\.html/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
