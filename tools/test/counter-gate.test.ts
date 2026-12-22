import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { buildLog } from '../src/feel-record';
import { GATE_FRAMES, GATE_KEYS, GATE_SCENES, INFO_KEYS, judge, medianRow, parseArgs, readBaseline, rose, rowOf, TOLERANCE, TOLERANCE_NOISY, type Baseline, type Row } from '../src/counter-gate';
import type { Capture } from '../src/feel-record';

const BASE_ROW: Row = { draws_p50: 100, draws_p90: 120, binds_p50: 50, binds_p90: 60, fbo_per_kframe: 0, uploads_per_kframe: 10, upload_kb_per_frame: 4, alloc_kb_p50: 20, alloc_kb_mean: 25 };
const baseline = (row: Row = BASE_ROW): Baseline => ({ note: 'test', scenes: { 'town-noon': row } });
const now = (patch: Row): Record<string, Row> => ({ 'town-noon': { ...BASE_ROW, ...patch } });

describe('the counter gate: a counter that rose by more than its tolerance (10%, 12% for the p90s) fails', () => {
  test('the same counters pass', () => {
    const v = judge(baseline(), now({}));
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toBe('PASS');
  });

  test('+9% passes, +11% fails, naming the counter and the change', () => {
    expect(judge(baseline(), now({ draws_p50: 109 })).code).toBe(0);
    const v = judge(baseline(), now({ draws_p50: 111 }));
    expect(v.code).toBe(1);
    expect(v.lines.find((l) => l.startsWith('FAIL town-noon'))).toBe('FAIL town-noon: draw calls a frame, p50 rose 100 -> 111 (+11.0%, allowed +10%)');
  });

  test('the noisy counters (the p90s) have 12%: +11% passes, +13% fails', () => {
    expect(judge(baseline(), now({ draws_p90: 133 })).code).toBe(0);
    expect(judge(baseline(), now({ draws_p90: 136 })).code).toBe(1);
  });

  test('the spread of three runs of one build (22.12, software GL) passes against the median of them, and a layer of +20% fails on every counter', () => {
    const med = { draws_p50: 833, draws_p90: 853, binds_p50: 1568, binds_p90: 1629, fbo_per_kframe: 0 };
    const runs: Row[] = [
      { draws_p50: 824, draws_p90: 834, binds_p50: 1569, binds_p90: 1589, fbo_per_kframe: 0 },
      { draws_p50: 853, draws_p90: 886, binds_p50: 1635, binds_p90: 1698, fbo_per_kframe: 0 },
      { draws_p50: 820, draws_p90: 853, binds_p50: 1568, binds_p90: 1629, fbo_per_kframe: 0 },
    ];
    for (const r of runs) expect(judge({ note: 't', scenes: { s: med } }, { s: r }).code).toBe(0);
    for (const { key } of GATE_KEYS) if (key !== 'fbo_per_kframe') expect(judge({ note: 't', scenes: { s: med } }, { s: { ...med, [key]: med[key as keyof typeof med] * 1.2 } }).code, key).toBe(1);
  });

  test('the allocation and upload counters move with the frame rate: printed as INFO against the baseline, never a failure, even at three times the bytes', () => {
    const v = judge(baseline(), now({ alloc_kb_mean: 75, alloc_kb_p50: 60 }));
    expect(v.code).toBe(0);
    expect(v.lines).toContain('INFO town-noon: bytes allocated a frame, kB (mean) 25 -> 75 (+200.0%, not gated)');
    expect(v.lines.at(-1)).toBe('PASS');
    // and a baseline row without them is fine too
    const thin = { ...BASE_ROW };
    delete thin.alloc_kb_mean;
    expect(judge(baseline(thin), now({})).code).toBe(0);
  });

  test('the gate holds the counters that do not depend on the frame rate and none that does', () => {
    expect(GATE_KEYS.map((k) => k.key)).toEqual(['draws_p50', 'draws_p90', 'binds_p50', 'binds_p90', 'fbo_per_kframe']);
    expect(INFO_KEYS.map((k) => k.key)).toEqual(['uploads_per_kframe', 'upload_kb_per_frame', 'alloc_kb_p50', 'alloc_kb_mean']);
  });

  test('framebuffers made: what one build reads by chance passes, one made every tenth frame more fails', () => {
    const at = (was: number, is: number): number => judge(baseline({ ...BASE_ROW, fbo_per_kframe: was }), now({ fbo_per_kframe: is })).code;
    // town-night: the lowest and the highest median of three runs, then a median against the highest single run; and the camp's one framebuffer (22.12)
    expect(at(130.43, 173.91)).toBe(0);
    expect(at(141.3, 195.65)).toBe(0);
    expect(at(0, 10.87)).toBe(0);
    expect(at(0, 100)).toBe(1);
    expect(at(141.3, 241.3)).toBe(1);
    // town-noon, the fullest row
    expect(at(282.61, 382.61)).toBe(1);
    const v = judge(baseline(), now({ fbo_per_kframe: 100 }));
    expect(v.lines.find((l) => l.startsWith('FAIL'))).toContain('rose 0 -> 100 (from 0');
  });

  test('a count of whole things needs a whole one: 1 draw call over a baseline of 10 is +10% but is not a rise below the floor of 1 (a rise of 1 is one)', () => {
    expect(rose(10, 10.4, 1)).toBe(false);
    expect(rose(10, 11, 1)).toBe(false);
    expect(rose(10, 12, 1)).toBe(true);
    expect(rose(100, 105, 1)).toBe(false);
    expect(rose(100, 110.5, 1)).toBe(true);
  });

  test('a counter that fell passes and says how to keep the gain', () => {
    const v = judge(baseline(), now({ fbo_per_kframe: 0, draws_p90: 90 }));
    expect(v.code).toBe(0);
    expect(v.lines.find((l) => l.startsWith('INFO') && l.includes(' fell '))).toContain('fell 120 -> 90 (-25.0%): lower the baseline with --update');
  });

  test('a scene with no baseline row, a counter the recording lost and a counter the baseline lacks each fail naming it (exit 3), never a silent pass', () => {
    expect(judge(baseline(), { 'town-night': BASE_ROW }).lines[0]).toBe('town-night: no baseline row: the baseline is older than this scene (add it with --update on the GPU)');
    expect(judge(baseline(), { 'town-night': BASE_ROW }).code).toBe(3);
    const lost = { ...BASE_ROW };
    delete lost.binds_p50;
    const v = judge(baseline(), { 'town-noon': lost });
    expect(v.code).toBe(3);
    expect(v.lines[0]).toContain('texture binds a frame, p50 is in the baseline (50) and the recording did not carry it');
    const thin = { ...BASE_ROW };
    delete thin.draws_p90;
    const w = judge(baseline(thin), now({}));
    expect(w.code).toBe(3);
    expect(w.lines[0]).toContain('the baseline has no value for it');
    expect(judge(undefined, now({})).code).toBe(3);
  });

  test('a rise wins over a missing row: the exit is 1 when something rose', () => {
    const v = judge(baseline(), { ...now({ draws_p50: 200 }), 'town-night': BASE_ROW });
    expect(v.code).toBe(1);
  });

  test('every counter of the gate is held: raising each one alone by 20% fails (a counter nothing reads is not a bar)', () => {
    for (const { key } of GATE_KEYS) {
      const row: Row = { ...BASE_ROW, [key]: key === 'fbo_per_kframe' ? 100 : BASE_ROW[key]! * 1.2 + 2 };
      expect(judge(baseline(), { 'town-noon': row }).code, key).toBe(1);
    }
  });

  test('the tolerances are 10% and 12%', () => {
    expect(TOLERANCE).toBe(0.1);
    expect(TOLERANCE_NOISY).toBe(0.12);
  });
});

describe('the row of a recording', () => {
  const MB = 1024 * 1024;
  const cap = (n: number, binds: number, fbos: number, ups: number, upb: number): Capture => {
    const t = Array.from({ length: n }, (_, i) => 1000 + i * 16.7);
    const heap = t.map((_, i) => 50 * MB + i * 50 * 1024);
    return { t, x: t.map(() => 5000), y: t.map(() => 3000), pose: t.map(() => 'a#0'), view: t.map(() => 'down'), inputs: [], t0: 1000, draws: t.map(() => 80), heap, counts: { binds: t.map(() => binds), fbos: t.map((_, i) => (i === 3 ? fbos : 0)), ups: t.map((_, i) => (i % 10 === 0 ? ups : 0)), upb: t.map((_, i) => (i % 10 === 0 ? upb : 0)) } };
  };

  test('is per frame: the same work over twice the frames is the same row', () => {
    const a = rowOf(buildLog(cap(1000, 40, 1, 2, 4096), { load_avg: 1, screen_h_px: 1080 }));
    const b = rowOf(buildLog(cap(2000, 40, 1, 2, 4096), { load_avg: 1, screen_h_px: 1080 }));
    expect(a.draws_p50).toBe(80);
    expect(a.binds_p50).toBe(40);
    expect(a.fbo_per_kframe).toBe(1);
    expect(b.fbo_per_kframe).toBe(0.5);
    expect(a.uploads_per_kframe).toBe(200);
    expect(a.alloc_kb_p50).toBe(50);
    expect(a.alloc_kb_mean).toBeCloseTo(50, 0);
    // a slower machine's longer leg has fewer frames: a total would have halved, the row did not move for the per-frame counters
    expect(b.binds_p50).toBe(a.binds_p50);
  });

  test('a recording without the counters has an empty row, not zeros', () => {
    const c = cap(100, 1, 0, 0, 0);
    expect(rowOf(buildLog({ ...c, counts: undefined, draws: undefined, heap: undefined }, { load_avg: 1, screen_h_px: 1080 }))).toEqual({});
  });

  test('the median of three runs ignores one odd run', () => {
    expect(medianRow([{ draws_p50: 100 }, { draws_p50: 101 }, { draws_p50: 160 }]).draws_p50).toBe(101);
  });
});

describe('the baseline file and the command line', () => {
  test('a missing file reads as none', () => {
    expect(readBaseline('/nonexistent/counter-baseline.json')).toBeUndefined();
  });
  test('a committed baseline, when there is one, covers every gate scene with every gate counter (the first is taken on the GPU: none is committed before then, and the run says so, exit 3)', () => {
    const b = readBaseline();
    if (!b) {
      expect(judge(b, { 'town-noon': BASE_ROW }).code).toBe(3);
      return;
    }
    for (const scene of GATE_SCENES) for (const { key } of GATE_KEYS) expect(typeof b.scenes[scene]?.[key], `${scene} ${key}`).toBe('number');
  });
  test('bad use is named', () => {
    expect(parseArgs(['--dist', '/nonexistent'])).toMatch(/no index.html/);
    expect(parseArgs(['--what'])).toMatch(/bad use: --what/);
    expect(parseArgs(['--scenes', 'moon'])).toMatch(/--scenes/);
    const dir = mkdtempSync(join(tmpdir(), 'cg-'));
    try {
      writeFileSync(join(dir, 'index.html'), '');
      const a = parseArgs(['--dist', dir, '--scenes', 'town-night', '--runs', '2', '--update']);
      expect(a).toMatchObject({ scenes: ['town-night'], runs: 2, update: true, frames: GATE_FRAMES });
      expect(parseArgs(['--dist', dir, '--frames', '120'])).toMatchObject({ frames: 120 });
      expect(parseArgs(['--dist', dir, '--viewport', '1280x800'])).toMatchObject({ viewport: { width: 1280, height: 800 } });
      expect(parseArgs(['--dist', dir, '--viewport', 'wide'])).toMatch(/bad use: --viewport wide/);
      expect(parseArgs(['--dist', dir, '--frames', '5'])).toMatch(/bad use: --frames 5/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
