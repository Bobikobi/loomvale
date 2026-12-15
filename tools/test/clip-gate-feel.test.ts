import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test, vi } from 'vitest';

import { main } from '../src/clip-gate';
import { checkFeel, FEEL_IDS, type FeelLog } from '../src/clip-gate-feel';

const PACE = 100;
const H = 25;
// a check's value is whatever the line printed; the tests read it by key
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Value = Record<string, any>;
const lines = (log: unknown) => Object.fromEntries(checkFeel(typeof log === 'string' ? log : JSON.stringify(log)).checks.map((c) => [c.id, c]));
const feelOf = (log: unknown, id: string) => lines(log)[id]!;
const value = (log: unknown, id: string): Value => feelOf(log, id).value as Value;

/** A route sampled every `dt` ms from 0 to `end`: speed(t) in art px/s is integrated into the position, so the speed at a frame is exact. */
function route(speed: (t: number) => number, inputs: FeelLog['inputs'], extra: Partial<FeelLog> = {}, dt = 10, end = 1200): FeelLog {
  let x = 0;
  const frames = [];
  for (let t = 0; t <= end; t += dt) {
    if (t > 0) x += (speed(t) * dt) / 1000;
    frames.push({ t_ms: t, x_art: x, y_art: 0, pose: 'p0', view: 'right' });
  }
  return { realtime: true, load_avg: 1.5, screen_h_px: 800, standing_h_art_px: H, frames, inputs, pace_art_px_per_s: PACE, ...extra };
}
const keys = (down: number, up: number): FeelLog['inputs'] => [{ t_ms: down, kind: 'key', phase: 'down' }, { t_ms: up, kind: 'key', phase: 'up' }];
// up from rest over `ramp` ms (to 90% of the pace at `ramp`), full pace until `up`, then down to nothing over `fall` steps of 10 ms
const walk = (ramp: number, fall: number, down = 200, up = 700) => route((t) => (t < down ? 0 : t < up ? Math.min(PACE, (0.9 * PACE * (t - down)) / ramp) : PACE * Math.max(0, 1 - (t - up) / 10 / fall)), keys(down, up));

describe('feel-frame-time', () => {
  const steady = (gap = 0): FeelLog => {
    const log = route(() => 0, []);
    log.frames = Array.from({ length: 120 }, (_, i) => ({ t_ms: Math.round(i * 167) / 10 + (i > 60 ? gap : 0), x_art: 0, y_art: 0, pose: 'p0', view: 'right' }));
    return log;
  };
  test('60 fps steady passes and prints its percentiles and the load', () => {
    const c = feelOf(steady(), 'feel-frame-time');
    expect(c.pass).toBe(true);
    expect(c.value).toMatchObject({ p50_ms: 16.7, p90_ms: 16.7, p99_ms: 16.7, over_50ms: 0, load_avg: 1.5 });
  });
  test('one 80 ms interval fails and names it', () => {
    const c = feelOf(steady(63.3), 'feel-frame-time');
    expect(c.pass).toBe(false);
    expect(c.value).toMatchObject({ max_ms: 80, over_50ms: 1 });
    expect(c.note).toContain('80');
  });
  test('a stepped recording fails with its own message', () => {
    const c = feelOf({ ...steady(), realtime: false }, 'feel-frame-time');
    expect(c.pass).toBe(false);
    expect(c.value).toBe('a stepped recording says nothing about frame time: record in real time');
  });
});

describe('feel-set-off-stop', () => {
  test('a ramp to 90% of the pace 100 ms after the down, and a fall under 10% 80 ms after the up, pass', () => {
    const c = feelOf(walk(100, 8), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_ms: 100, stop_ms: 80 });
    expect(c.pass).toBe(true);
  });
  test('an instant jump in one frame (16.7 ms) fails', () => {
    const log = route((t) => (t > 201 ? PACE : 0), keys(200, 700), {}, 16.7, 1200);
    log.inputs[0]!.t_ms = log.frames[12]!.t_ms;
    const c = feelOf(log, 'feel-set-off-stop');
    expect(c.pass).toBe(false);
    expect((c.value as Value).set_off_ms).toBeCloseTo(16.7, 1);
  });
  test('a 300 ms coast fails', () => {
    const c = feelOf(walk(100, 31), 'feel-set-off-stop');
    expect(c.pass).toBe(false);
    expect((c.value as Value).stop_ms).toBeGreaterThan(120);
  });
  test('no down and up pair fails', () => {
    expect(feelOf({ ...walk(100, 8), inputs: [] }, 'feel-set-off-stop')).toMatchObject({ pass: false, value: expect.stringContaining('pair') });
  });
});

describe('feel-input-latency', () => {
  const log = (delays: number[]): FeelLog => {
    const at = delays.map((_, i) => 100 + 400 * i);
    const base = route(() => 0, at.map((t) => ({ t_ms: t, kind: 'key' as const, phase: 'down' as const })), {}, 1, 1400);
    // her position steps once per press, `delays[i]` ms after it
    return { ...base, frames: base.frames.map((f) => ({ ...f, x_art: at.filter((t, i) => f.t_ms >= t + delays[i]!).length })) };
  };
  test('three presses that first move after 33, 50 and 67 ms give p50 50 and p90 67', () => {
    const c = feelOf(log([33, 50, 67]), 'feel-input-latency');
    expect(c).toMatchObject({ pass: true, info: true });
    expect((c.value as Value).key).toMatchObject({ n: 3, p50_ms: 50, p90_ms: 67 });
    expect((c.value as Value).drag.n).toBe(0);
  });
  test('a press that never moves is printed as no response', () => {
    const c = feelOf(log([5000]), 'feel-input-latency');
    expect(c.pass).toBe(true);
    expect((c.value as Value).no_response.key).toBe(1);
    expect(c.note).toContain('no response');
  });
});

describe('the size and shape lines on a constructed walk (never fail)', () => {
  // 8 poses of 60 ms (a cycle of 480 ms) from the first moving frame; the head rises and falls 8 px over a cycle on a 100 px figure
  const bob = [0, 4, 8, 4, 0, 4, 8, 4];
  const steady = (head = true): FeelLog => {
    const log = route(() => PACE, keys(0, 5000), {}, 10, 2000);
    log.frames = log.frames.map((f) => {
      const k = Math.floor(Math.max(0, f.t_ms - 10) / 60) % 8;
      return { ...f, pose: `p${k}`, fig_h_px: 100, ...(head ? { head_top_px: 300 + bob[k]! } : {}) };
    });
    return log;
  };
  test('exact numbers', () => {
    const log = steady();
    expect(value(log, 'feel-figure-share')).toEqual({ share: 0.125 });
    expect(value(log, 'feel-ground-h')).toEqual({ h_per_s: 4 });
    expect(value(log, 'feel-cadence')).toMatchObject({ cycles: 4, steps_per_s: 4.167, stride_h: 0.96 });
    expect(feelOf(log, 'feel-cadence').note).toContain('pose cycles x 2');
    expect(value(log, 'feel-head-travel')).toEqual({ right: { h: 0.08, cycles: 4, side: true } });
    for (const id of ['feel-figure-share', 'feel-ground-h', 'feel-cadence', 'feel-head-travel']) expect(feelOf(log, id)).toMatchObject({ pass: true, info: true });
  });
  test('no head_top_px: head travel is unchecked; no fig_h_px: the share too', () => {
    expect(feelOf(steady(false), 'feel-head-travel')).toMatchObject({ pass: true, value: 'unchecked' });
    const log = steady();
    log.frames.forEach((f) => delete f.fig_h_px);
    expect(feelOf(log, 'feel-figure-share')).toMatchObject({ pass: true, value: 'unchecked' });
  });
  test('a field a line needs and does not find fails it, naming the field', () => {
    const log: Partial<FeelLog> = steady();
    delete log.pace_art_px_per_s;
    delete log.screen_h_px;
    for (const id of ['feel-set-off-stop', 'feel-ground-h', 'feel-cadence', 'feel-head-travel']) expect(feelOf(log, id)).toMatchObject({ pass: false, value: 'the feel log has no pace_art_px_per_s' });
    expect(feelOf(log, 'feel-figure-share')).toMatchObject({ pass: false, value: 'the feel log has no screen_h_px' });
  });
  test('print rounds, the record keeps the raw number', () => {
    const log = steady();
    log.frames = log.frames.map((f, i) => ({ ...f, t_ms: i * 16.66666 }));
    const out = checkFeel(JSON.stringify(log));
    expect(out.checks.find((c) => c.id === 'feel-frame-time')!.value).toMatchObject({ p50_ms: 16.7 });
    expect((out.feel['feel-frame-time'] as Value).p50_ms).toBeCloseTo(16.66666, 5);
  });
});

describe('feel-facing-8', () => {
  const headed = (pairs: [number, number][]): FeelLog => ({ ...walk(100, 8), headings: pairs.map(([h, f], i) => ({ t_ms: i, heading_deg: h, facing_deg: f })) });
  test('a 30 degree error (wrapped across north) prints 30 and stays INFO', () => {
    const c = feelOf(headed([[350, 20], [10, 0]]), 'feel-facing-8');
    expect(c).toMatchObject({ pass: true, info: true });
    expect((c.value as Value).worst_deg).toBe(30);
  });
  test('absent headings are unchecked', () => {
    expect(feelOf(walk(100, 8), 'feel-facing-8')).toMatchObject({ pass: true, value: 'unchecked' });
  });
});

describe('a malformed log', () => {
  const bad = ['not json', '[]', '{"frames": 3}', JSON.stringify({ ...walk(100, 8), frames: [{ t_ms: null, x_art: 0, y_art: 0 }] }),
    JSON.stringify({ ...walk(100, 8), frames: [{ t_ms: 5, x_art: 0, y_art: 0 }, { t_ms: 5, x_art: 0, y_art: 0 }] }), JSON.stringify({ ...walk(100, 8), pace_art_px_per_s: 'fast' })];
  test.each(bad)('fails every feel line with one message: %s', (text) => {
    const { checks } = checkFeel(text);
    expect(checks.map((c) => c.id)).toEqual([...FEEL_IDS]);
    expect(checks.every((c) => !c.pass)).toBe(true);
    expect(new Set(checks.map((c) => c.value)).size).toBe(1);
  });
});

describe('the flag', () => {
  const quiet = (argv: string[]) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      return main(argv);
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  };
  test('a derived cut with --feel is a usage error', () => {
    expect(quiet(['cut.mp4', '--derived-from', 'parent.mp4', '--crop', '0,0,10,10', '--feel', 'log.json'])).toBe(2);
  });
  const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
  describe.skipIf(!ffmpeg)('on a real clip (skipped when ffmpeg or ffprobe is not on PATH)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clip-gate-feel-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    const record = (clip: string) => JSON.parse(readFileSync(`${clip}.gate.json`, 'utf8'));
    test('without --feel the record is the same as before; with it the feel lines and the raw numbers are added to the same record', () => {
      const clip = join(dir, 'tiny.mp4');
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=3', '-pix_fmt', 'yuv420p', clip]);
      quiet([clip, '--body', 'none']);
      const plain = readFileSync(`${clip}.gate.json`, 'utf8');
      expect(Object.keys(JSON.parse(plain))).not.toContain('feel');
      expect(record(clip).checks.some((c: { id: string }) => c.id.startsWith('feel-'))).toBe(false);
      const logFile = join(dir, 'feel.json');
      writeFileSync(logFile, JSON.stringify({ ...walk(100, 8), realtime: false }));
      quiet([clip, '--body', 'none', '--feel', logFile]);
      const withFeel = record(clip);
      expect(withFeel.checks.filter((c: { id: string }) => c.id.startsWith('feel-')).map((c: { id: string }) => c.id)).toEqual([...FEEL_IDS]);
      expect(withFeel.feel['feel-set-off-stop']).toMatchObject({ set_off_ms: 100 });
      const { feel, ...rest } = withFeel;
      rest.checks = rest.checks.filter((c: { id: string }) => !c.id.startsWith('feel-'));
      expect(JSON.stringify(rest)).toBe(JSON.stringify(JSON.parse(plain)));
      expect(feel).toBeDefined();
      expect(quiet([clip, '--body', 'none', '--feel', join(dir, 'nowhere.json')])).toBe(2);
    }, 60_000);
  });
});
