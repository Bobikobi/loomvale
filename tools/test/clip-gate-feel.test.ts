import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test, vi } from 'vitest';

import { main } from '../src/clip-gate';
import { checkFeel, FEEL_IDS, GROUND_SPEED, figureShareTarget, type FeelLog } from '../src/clip-gate-feel';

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
  test('the share of frames over 33 ms is printed beside the p90: the p90 is a step on a 60 Hz clock, the share is not', () => {
    expect((feelOf(steady(), 'feel-frame-time').value as Value).over_33ms_pct).toBe(0);
    // every 8th interval is two vsyncs (33.4 ms): 12.5% of the frames are over 33 ms and the p90 reads 33.4; one frame fewer in ten and the p90 would read 16.7
    const log = steady();
    let t = 0;
    log.frames = log.frames.map((f, i) => ({ ...f, t_ms: (t += i % 8 === 7 ? 33.4 : 16.7) }));
    const v = feelOf(log, 'feel-frame-time').value as Value;
    expect(v.p90_ms).toBe(33.4);
    expect(v.over_33ms_pct as number).toBeCloseTo(12.6, 0);
  });
  test('one 80 ms interval fails and names it', () => {
    const c = feelOf(steady(63.3), 'feel-frame-time');
    expect(c.pass).toBe(false);
    expect(c.value).toMatchObject({ max_ms: 80, over_50ms: 1 });
    expect(c.note).toContain('80');
  });
  test('the printed number and the verdict agree: every interval 16.74 ms prints 16.74 and fails', () => {
    const log = route(() => 0, []);
    log.frames = Array.from({ length: 60 }, (_, i) => ({ t_ms: i * 16.74, x_art: 0, y_art: 0, pose: 'p0', view: 'right' }));
    const c = feelOf(log, 'feel-frame-time');
    expect(c.pass).toBe(false);
    expect(c.value).toMatchObject({ p90_ms: 16.74 });
  });
  test('worst_at_ms is the late frame of the slow interval', () => {
    const c = feelOf(steady(63.3), 'feel-frame-time');
    const late = steady(63.3).frames[61]!.t_ms;
    expect(c.value).toMatchObject({ worst_at_ms: late });
    expect(c.note).toContain(`t=${late}`);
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
  // a walk from `down` (ramp 100 ms to 90%, then full pace) until `fall0`, then a fall over 8 steps of 10 ms; `end` ends the log
  const pace = (down: number, fall0: number, ramp = 100) => (t: number) => (t < down ? 0 : t < fall0 ? Math.min(PACE, (0.9 * PACE * (t - down)) / ramp) : PACE * Math.max(0, 1 - (t - fall0) / 10 / 8));
  const press = (t_ms: number, phase: 'down' | 'up'): FeelLog['inputs'][number] => ({ t_ms, kind: 'key', phase });
  test('a key pressed while she is walking is not a set-off', () => {
    const c = feelOf(route(pace(200, 1000), [press(200, 'down'), press(800, 'down'), press(900, 'up'), press(1000, 'up')]), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_ms: 100, set_off_presses: 1, set_off_found: 1, downs: 2, stop_presses: 1, stop_ms: 80 });
    expect(c.pass).toBe(true);
  });
  test('a key released while she keeps walking has no stop of its own', () => {
    const c = feelOf(route(pace(200, 1900), [press(200, 'down'), press(820, 'up')], {}, 10, 2400), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ stop_presses: 1, stop_found: 0, stop_ms: null });
    expect(c.pass).toBe(false);
    expect(c.note).toContain('fewer found than pressed');
  });
  test('a turn between two held keys is one set-off and one stop', () => {
    const c = feelOf(route(pace(200, 1000), [press(200, 'down'), press(600, 'down'), press(800, 'up'), press(1000, 'up')]), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_ms: 100, set_off_presses: 1, set_off_found: 1, downs: 2, ups: 2, stop_presses: 1, stop_found: 1, stop_ms: 80 });
    expect(c.pass).toBe(true);
  });
  test('drags keep their own held count: a turn between two drags is one set-off and one stop', () => {
    const drag = (t_ms: number, phase: 'down' | 'up'): FeelLog['inputs'][number] => ({ t_ms, kind: 'drag', phase });
    const c = feelOf(route(pace(200, 1000), [drag(200, 'down'), drag(600, 'down'), drag(800, 'up'), drag(1000, 'up')]), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_presses: 1, set_off_found: 1, stop_presses: 1, stop_found: 1 });
    expect(c.pass).toBe(true);
  });
  test('a stray key up with nothing held does not crash and does not count', () => {
    const speed = (t: number) => (t < 1000 ? PACE : t < 1080 ? PACE * (1 - (t - 1000) / 80) : t < 1300 ? 0 : pace(1300, 2200)(t));
    const log = route(speed, [press(300, 'up'), press(1300, 'down'), press(2200, 'up')], {}, 10, 2600);
    const c = feelOf(log, 'feel-set-off-stop');
    expect(c.value).toMatchObject({ ups: 2, set_off_presses: 1, stop_presses: 1, stop_found: 1 });
    expect(c.pass).toBe(true);
  });
  test('a tap that never reaches full pace does not borrow the next press\'s set-off', () => {
    const tap = (t: number) => (t > 200 && t <= 300 ? 30 : t < 600 ? 0 : pace(600, 1000)(t));
    const c = feelOf(route(tap, [press(200, 'down'), press(300, 'up'), press(600, 'down'), press(1000, 'up')]), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_presses: 2, set_off_found: 1, stop_presses: 1, stop_found: 1 });
    expect(c.pass).toBe(false);
    expect(c.note).toContain('set-off for 1 of 2');
  });
  test('a set-off later than 1000 ms is not found', () => {
    const c = feelOf(route(pace(100, 5000, 1100), [press(100, 'down'), press(1900, 'up')], {}, 10, 2400), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ set_off_presses: 1, set_off_found: 0, set_off_ms: null });
    expect(c.pass).toBe(false);
  });
  test('a log that ends inside the 100 ms window does not count its last frame', () => {
    const slow = (t: number) => (t <= 1180 ? PACE : t === 1190 ? 50 : 5);
    const c = feelOf(route(slow, [press(0, 'down'), press(1150, 'up')]), 'feel-set-off-stop');
    expect(c.value).toMatchObject({ stop_found: 0, stop_ms: null });
    expect(c.pass).toBe(false);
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
    expect(value(log, 'feel-figure-share')).toEqual({ share: 0.125, target: 0.125 });
    expect(value(log, 'feel-ground-h')).toEqual({ h_per_s: 4 });
    expect(value(log, 'feel-ground-speed')).toEqual({ art_px_per_s: 100 });
    expect(value(log, 'feel-cadence')).toMatchObject({ cycles: 4, steps_per_s: 4.167, stride_h: 0.96 });
    expect(feelOf(log, 'feel-cadence').note).toContain('pose cycles x 2');
    expect(value(log, 'feel-head-travel')).toEqual({ right: { h: 0.08, cycles: 4, side: true } });
    expect(feelOf(log, 'feel-cadence')).toMatchObject({ pass: true, info: true });
    // since the owner's pick of 50 art px the figure's share is a bar, not INFO
    expect(feelOf(log, 'feel-figure-share')).toMatchObject({ pass: true });
    expect(feelOf(log, 'feel-figure-share').info).toBeUndefined();
    // the head travel of a side view is a bar; the ground is a bar in art px a second (this walk's 100 is far from 176), and her heights a second is information
    expect(feelOf(log, 'feel-head-travel')).toMatchObject({ pass: true });
    expect(feelOf(log, 'feel-head-travel').info).toBeUndefined();
    expect(feelOf(log, 'feel-ground-speed')).toMatchObject({ pass: false });
    expect(feelOf(log, 'feel-ground-speed').info).toBeUndefined();
    expect(feelOf(log, 'feel-ground-h')).toMatchObject({ pass: true, info: true });
    // 8 poses of 60 ms, so a pose is held 60 ms
    expect(value(log, 'feel-pose-hold')).toMatchObject({ shortest_ms: 60 });
    expect(feelOf(log, 'feel-pose-hold')).toMatchObject({ pass: true });
  });
  test('the bars fail outside their bands: a ground speed 4% off 176 art px/s, a head travel of 0.04 or 0.12 H, a pose held 20 ms', () => {
    const at = (speed: number, bobPx: number, poseMs: number): FeelLog => {
      const log = route(() => speed, keys(0, 5000), {}, 10, 2000);
      log.pace_art_px_per_s = speed;
      log.frames = log.frames.map((f) => {
        const k = Math.floor(Math.max(0, f.t_ms - 10) / poseMs) % 8;
        return { ...f, pose: `p${k}`, fig_h_px: 100, head_top_px: 300 + (bob[k]! * bobPx) / 8 };
      });
      return log;
    };
    expect(feelOf(at(GROUND_SPEED, 8, 60), 'feel-ground-speed').pass).toBe(true);
    expect(feelOf(at(GROUND_SPEED * 1.025, 8, 60), 'feel-ground-speed').pass).toBe(true);
    expect(feelOf(at(GROUND_SPEED * 0.975, 8, 60), 'feel-ground-speed').pass).toBe(true);
    expect(feelOf(at(GROUND_SPEED * 0.96, 8, 60), 'feel-ground-speed').pass).toBe(false);
    expect(feelOf(at(GROUND_SPEED * 1.04, 8, 60), 'feel-ground-speed').pass).toBe(false);
    expect(feelOf(at(GROUND_SPEED * 0.85, 8, 60), 'feel-ground-speed').pass).toBe(false);
    expect(feelOf(at(PACE, 4, 60), 'feel-head-travel').pass).toBe(false);
    expect(feelOf(at(PACE, 12, 60), 'feel-head-travel').pass).toBe(false);
    expect(feelOf(at(PACE, 8, 20), 'feel-pose-hold').pass).toBe(false);
  });
  test('the figure share is a bar at the 50 art px pick: 0.139 of a 1080 high screen, 0.0085 either way', () => {
    expect(figureShareTarget(1080)).toBeCloseTo(150 / 1080, 6);
    const at = (figPx: number, screenH: number): FeelLog => {
      const log = steady();
      log.screen_h_px = screenH;
      log.frames = log.frames.map((f) => ({ ...f, fig_h_px: figPx }));
      return log;
    };
    expect(feelOf(at(150, 1080), 'feel-figure-share').pass).toBe(true);
    expect(feelOf(at(141, 1080), 'feel-figure-share').pass).toBe(true); // 0.1306
    expect(feelOf(at(159, 1080), 'feel-figure-share').pass).toBe(true); // 0.1472
    // the 67 art px figure (201 px: 0.186) and the 45 art px one (135 px: 0.125) are over and under the band
    expect(feelOf(at(201, 1080), 'feel-figure-share')).toMatchObject({ pass: false, note: expect.stringContaining('over') });
    // the size the build draws against the pick waits for the manager's check against the record: the FAIL says so
    expect(feelOf(at(201, 1080), 'feel-figure-share').note).toMatch(/^OPEN manager: /);
    expect(feelOf(at(135, 1080), 'feel-figure-share')).toMatchObject({ pass: false, note: expect.stringContaining('under') });
    // a phone screen takes the camera's own whole px per art px (390 high: 1 px): 50 / 390
    expect(feelOf(at(50, 390), 'feel-figure-share').pass).toBe(true);
    expect(feelOf(at(75, 390), 'feel-figure-share').pass).toBe(false);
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
    for (const id of ['feel-set-off-stop', 'feel-ground-speed', 'feel-cadence', 'feel-pose-hold', 'feel-head-travel']) expect(feelOf(log, id)).toMatchObject({ pass: false, value: 'the feel log has no pace_art_px_per_s' });
    expect(feelOf(log, 'feel-figure-share')).toMatchObject({ pass: false, value: 'the feel log has no screen_h_px' });
  });
  test('print rounds, the record keeps the raw number', () => {
    const log = steady();
    log.frames = log.frames.map((f, i) => ({ ...f, t_ms: i * 16.66666 }));
    const out = checkFeel(JSON.stringify(log));
    expect(out.checks.find((c) => c.id === 'feel-frame-time')!.value).toMatchObject({ p50_ms: 16.67 });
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
    JSON.stringify({ ...walk(100, 8), frames: [{ t_ms: 5, x_art: 0, y_art: 0 }, { t_ms: 5, x_art: 0, y_art: 0 }] }), JSON.stringify({ ...walk(100, 8), pace_art_px_per_s: 'fast' }),
    JSON.stringify({ ...walk(100, 8), inputs: [{ t_ms: 250, kind: 'pointer', phase: 'down' }] }), JSON.stringify({ ...walk(100, 8), inputs: [{ t_ms: 250, kind: 'key', phase: 'hover' }] }),
    JSON.stringify({ ...walk(100, 8), inputs: [{ t_ms: 250, phase: 'down' }] }), JSON.stringify({ ...walk(100, 8), pace_art_px_per_s: 0 }),
    JSON.stringify({ ...walk(100, 8), standing_h_art_px: 0 }), JSON.stringify({ ...walk(100, 8), screen_h_px: -5 })];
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
  test('a derived cut with --feel is a usage error, and the guard says so', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(main(['cut.mp4', '--derived-from', 'parent.mp4', '--crop', '0,0,10,10', '--feel', 'log.json'])).toBe(2);
      expect(err.mock.calls.flat().join('\n')).toContain('--feel belongs to a clip of its own');
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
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
      writeFileSync(logFile, JSON.stringify({ ...walk(100, 8), inputs: [{ t_ms: 250, kind: 'pointer', phase: 'down' }] }));
      expect(quiet([clip, '--body', 'none', '--feel', logFile])).toBe(1);
      expect(record(clip).feel).toEqual({ error: 'inputs[0].kind is not key or drag' });
    }, 60_000);
  });
});
