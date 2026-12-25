import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

import type { FeelLog } from '../src/clip-gate-feel';
import { allocOf, countersOf, counterText, msProof, MS_PROOF_LOAD, powerSource, withheld } from '../src/feel-counters';
import { buildLog, frameLine, mayRecord, RECORDER, type Capture } from '../src/feel-record';
import { costLines, judge, statsOf, type Outcome } from '../src/frame-gate';

const MB = 1024 * 1024;

/** The page's recorder run in a script context with a fake game: `frames` calls its frame callback once each, after the page's `between(i, gl)` made its GL calls. */
function runRecorder(frames: number, between: (i: number, gl: Record<string, (...a: unknown[]) => unknown>) => void, heap: (i: number) => number = () => 0): Capture {
  const gl: Record<string, (...a: unknown[]) => unknown> = {};
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'bindTexture', 'createFramebuffer', 'texImage2D', 'texSubImage2D']) gl[name] = () => undefined;
  const queue: ((now: number) => void)[] = [];
  let clock = 0;
  let i = 0;
  const player = { texture: { key: 'chars/human_idle_left' }, frame: { name: '0', realHeight: 4, realWidth: 4 }, scaleY: 1, y: 0, originY: 0, displayHeight: 4 };
  const g = { game: { renderer: { gl } }, session: { facing: 'left' }, world: { body: { x: 1, y: 2 }, player, cameras: { main: { zoom: 2, scrollY: 0 } }, textures: { getPixelAlpha: () => 255 } } };
  const ctx: Record<string, unknown> = { __game: g, performance: { now: () => clock, get memory() { return { usedJSHeapSize: heap(i) }; } }, requestAnimationFrame: (cb: (now: number) => void) => queue.push(cb), addEventListener: () => undefined };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(RECORDER, ctx);
  for (i = 0; i < frames; i++) {
    between(i, gl);
    clock += 16.7;
    queue.shift()!(clock);
  }
  const f = (ctx.__feel as Capture & { stop: boolean });
  return { ...f, t0: 0 } as Capture;
}

describe('the recorder counts what a frame did on the game\'s own GL context', () => {
  const cap = runRecorder(4, (i, gl) => {
    if (i === 1) {
      gl.bindTexture!(0, {});
      gl.bindTexture!(0, {});
      gl.bindTexture!(0, {});
      gl.drawElements!();
      gl.createFramebuffer!();
      gl.texImage2D!(0, 0, 0, 64, 32, 0, 0, 0, null);
      gl.texSubImage2D!(0, 0, 0, 0, { width: 10, height: 10 });
    }
    if (i === 3) gl.drawArrays!();
  });

  test('binds, framebuffers made, uploads and their bytes land on the frame that follows the calls, draw calls beside them', () => {
    expect(cap.counts).toEqual({ binds: [0, 3, 0, 0], fbos: [0, 1, 0, 0], ups: [0, 2, 0, 0], upb: [0, 64 * 32 * 4 + 10 * 10 * 4, 0, 0] });
    expect(cap.draws).toEqual([0, 1, 0, 1]);
  });

  test('buildLog carries them and the counters are read from the log: totals for the leg, a median a frame for binds', () => {
    const log = buildLog(cap, { load_avg: 1, screen_h_px: 1080 });
    expect(log.tex_binds).toEqual([0, 3, 0, 0]);
    const c = countersOf(log)!;
    expect(c.fbo_made).toBe(1);
    expect(c.uploads).toBe(2);
    expect(c.upload_mb).toBeCloseTo((64 * 32 * 4 + 400) / MB, 6);
    expect(c.binds_p90).toBe(3);
    expect(c.draws_max).toBe(1);
  });

  test('a page whose recorder is started twice does not count twice (the context is wrapped once)', () => {
    expect(RECORDER).toContain('__feelCounted');
  });

  test('a recording from before the counters has none and the cost lines say what they can', () => {
    const old = buildLog({ ...cap, counts: undefined, draws: undefined }, { load_avg: 1, screen_h_px: 1080 });
    expect(old.tex_binds).toBeUndefined();
    expect(countersOf(old)?.binds_p50).toBeUndefined();
  });
});

describe('bytes allocated a frame: the heap\'s growth, a collection counts as nothing', () => {
  test('allocOf', () => {
    expect(allocOf([0, 100, 150, 120, 200, 0, 300])).toEqual([0, 0, 50, 0, 80, 0, 0]);
  });
  test('the p50, p90 and the leg\'s total come from the heap column', () => {
    const heap = Array.from({ length: 101 }, (_, i) => 50 * MB + i * 100_000);
    const cap = runRecorder(101, () => undefined, (i) => heap[i]!);
    const c = countersOf(buildLog(cap, { load_avg: 1, screen_h_px: 1080 }))!;
    expect(c.alloc_kb_p50).toBeCloseTo(100_000 / 1024, 3);
    expect(c.alloc_mb).toBeCloseTo((100 * 100_000) / MB, 3);
    expect(counterText(c)).toContain('allocated p50 98 kB');
  });
});

describe('a millisecond figure counts only at a load under 3', () => {
  const log = (load: number): FeelLog => buildLog(runRecorder(120, (i, gl) => { if (i % 2) gl.drawElements!(); }), { load_avg: load, screen_h_px: 1080 });
  const runs = (load: number): Outcome[] => [statsOf(log(load)), statsOf(log(load)), statsOf(log(load))];

  test('the boundary: 3 is proof, anything over is not', () => {
    expect(MS_PROOF_LOAD).toBe(3);
    expect(msProof(3)).toBe(true);
    expect(msProof(3.01)).toBe(false);
  });

  test('frame:gate at load 3 reads a verdict; the same runs at load 3.5 give no millisecond line, exit 3, and still print the counters', () => {
    expect(judge(runs(3), runs(3)).code).not.toBe(3);
    const v = judge(runs(3.5), runs(3.5));
    expect(v.code).toBe(3);
    expect(v.lines[0]).toBe(withheld(3.5));
    expect(v.lines.some((l) => /^p90:|^p99:/.test(l))).toBe(false);
    expect(v.lines.some((l) => l.includes('draw calls a frame p50'))).toBe(true);
    expect(v.lines.at(-1)).toContain('no millisecond verdict');
  });

  test('one loaded run on one side is enough to withhold, and it names the run', () => {
    const v = judge([statsOf(log(1)), statsOf(log(1)), statsOf(log(1))], [statsOf(log(1)), statsOf(log(4)), statsOf(log(1))]);
    expect(v.code).toBe(3);
    expect(v.lines[1]).toBe('runs over the load: head 2 (load 4.00)');
  });

  test('the recorder\'s own line withholds above the load and prints the counters at any load', () => {
    const quiet = frameLine(log(1));
    expect(quiet).toMatch(/p90=/);
    const busy = frameLine(log(9));
    expect(busy).not.toMatch(/p90=/);
    expect(busy).toContain('milliseconds withheld');
    expect(busy).toContain('draws p50');
  });

  test('the recorder runs at any load when asked for counters and refuses above 3 otherwise', () => {
    expect(mayRecord(9, { anyLoad: true })).toBe(true);
    expect(mayRecord(9, {})).toBe(false);
    expect(mayRecord(3, {})).toBe(true);
    expect(mayRecord(5, { maxLoad: 6 })).toBe(true);
  });

  test('cost lines print the new counters when both sides have them, and leave a missing one out', () => {
    const c = countersOf(log(1))!;
    const lines = costLines([{ cost: c }], [{ cost: { ...c, fbo_made: 4 } }], 'town-night');
    expect(lines[0]).toContain('scene town-night');
    expect(lines.find((l) => l.includes('framebuffers made in the leg'))).toContain('head 4');
    expect(lines.some((l) => l.includes('allocated in the leg'))).toBe(false);
  });
});

describe('the power the record was taken on', () => {
  test('mains, battery and unknown, from the first battery\'s status', () => {
    const dir = mkdtempSync(join(tmpdir(), 'power-'));
    try {
      expect(powerSource(dir)).toBe('mains');
      mkdirSync(join(dir, 'BAT0'));
      writeFileSync(join(dir, 'BAT0', 'status'), 'Discharging\n');
      expect(powerSource(dir)).toBe('battery');
      writeFileSync(join(dir, 'BAT0', 'status'), 'Charging\n');
      expect(powerSource(dir)).toBe('mains');
      expect(powerSource(join(dir, 'nowhere'))).toBe('unknown');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test('the log carries it', () => {
    expect(buildLog(runRecorder(5, () => undefined), { load_avg: 1, screen_h_px: 1080, power: 'battery' }).power).toBe('battery');
  });
});

/** The page's recorder on a fake sprite whose pose changes: every read of a sheet's pixels is counted with the frame it fell in. */
function runPoses(poses: string[], opts: { drop?: string } = {}) {
  const queue: ((now: number) => void)[] = [];
  const reads: { key: string; after: number }[] = [];
  let ran = 0;
  // a texture the game has dropped answers null for every pixel, as Phaser's own getPixelAlpha does
  // a sheet per pose: opaque from its own head row down to its own sole row
  const rows: Record<string, [number, number]> = { human_walk_left: [3, 17], human_idle_left: [2, 18], human_run_left: [5, 16], human_idle_right: [2, 18] };
  const gone = new Set<string>();
  const sheets = Object.fromEntries(Object.entries(rows).map(([key, [top, bot]]) => [key, { key, top, bot }]));
  let drawn: { key: string; top: number; bot: number } | undefined;
  const c2d = {
    canvas: { width: 0, height: 0 },
    clearRect: () => undefined,
    drawImage: (img: { key: string; top: number; bot: number }) => { if (gone.has(img.key)) throw new Error('the picture is closed'); drawn = img; },
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      reads.push({ key: drawn!.key, after: ran });
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = drawn!.top; y <= drawn!.bot; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = 255;
      return { data };
    },
  };
  const player = { texture: { key: '' }, frame: {} as object, scaleY: 0.5, y: 0, originY: 1, displayHeight: 10 };
  const cam = { zoom: 2, scrollY: 0 };
  const g = { game: {}, session: { facing: 'left' }, world: { body: { x: 1, y: 2 }, player, cameras: { main: cam }, textures: { getPixelAlpha: () => null } } };
  const ctx: Record<string, unknown> = { __game: g, document: { createElement: () => ({ getContext: () => c2d }) }, performance: { now: () => 0 }, requestAnimationFrame: (cb: (now: number) => void) => queue.push(cb), addEventListener: () => undefined };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(RECORDER, ctx);
  poses.forEach((key, i) => {
    player.texture = { key };
    player.frame = { name: '0', realWidth: 4, realHeight: 20, x: 0, y: 0, cutX: 0, cutY: 0, cutWidth: 4, cutHeight: 20, source: { image: sheets[key] } };
    player.y = 100 + 3 * i;
    cam.scrollY = 7 * i;
    queue.shift()!(i * 16.7);
    ran = i + 1;
  });
  if (opts.drop) gone.add(opts.drop);
  const feel = ctx.__feel as Capture & { stop: boolean };
  const during = reads.length;
  feel.stop = true;
  return { feel, during, reads, rows };
}

describe('her sheets are read after the leg, never in a walking frame', () => {
  const poses = ['human_walk_left', 'human_walk_left', 'human_idle_left', 'human_run_left', 'human_walk_left', 'human_idle_left'];

  test('no frame of the leg reads a pixel, and each pose is read once after the stop', () => {
    const { feel, during, reads } = runPoses(poses);
    expect(during).toBe(0);
    expect([feel.head!.length, feel.figH!.length]).toEqual([6, 6]);
    expect(feel.stand).toBeGreaterThan(0);
    expect(reads.map((r) => r.key).sort()).toEqual(['human_idle_left', 'human_run_left', 'human_walk_left']);
  });

  test('the heights are the ones the read in the frame gave: the head from the frame\'s own place and scale, her height from the first side-view idle on', () => {
    const { feel, rows } = runPoses(poses);
    expect(feel.head).toEqual(poses.map((key, i) => (100 + 3 * i - 10 + rows[key]![0] * 0.5 - 7 * i) * 2));
    // 17 opaque rows (2 to 18) at half scale and zoom 2 are 17 screen px, from the third frame, where she first stands
    expect(feel.figH!.slice(0, 2)).toEqual([null, null]);
    for (const h of feel.figH!.slice(2)) expect(h).toBeCloseTo(17, 9);
  });

  test('a sheet closed before the leg ended costs its own pose its head and nothing else, and is named', () => {
    const { feel } = runPoses(poses, { drop: 'human_run_left' });
    expect(feel.head!.map((h) => h === null)).toEqual([false, false, false, true, false, false]);
    expect(feel.stand).toBeGreaterThan(0);
    expect(feel.rowFault!.some((f) => f.includes('human_run_left') && f.includes('(no rows)'))).toBe(true);
    // a first idle that cannot be read leaves her height to the next one that can
    const later = runPoses(['human_idle_left', 'human_walk_left', 'human_idle_right'], { drop: 'human_idle_left' }).feel;
    expect([later.figH!.slice(0, 2), later.figH![2]! > 0]).toEqual([[null, null], true]);
    const log = buildLog({ ...feel, t0: 0 }, { load_avg: 1, screen_h_px: 1080 });
    expect(log.frames.map((f) => f.head_top_px === undefined)).toEqual([false, false, false, true, false, false]);
  });
});
