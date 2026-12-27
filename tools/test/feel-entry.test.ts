import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { ENTRY_RECORDER, entryLines, entryReport, type EntryCapture } from '../src/feel-entry';
import { parseArgs } from '../src/feel-record';

/** Frames 16 ms apart to 2 s, but for one picture that stands from 1000 to 1400 once she can move and one of 300 in the wait. */
const capture = (over: Partial<EntryCapture> = {}): EntryCapture => {
  const t = [0, 100, 116, 132, 500, 800, 816];
  for (let at = 832; at <= 1000; at += 16) t.push(at);
  t.push(1000, 1400);
  for (let at = 1416; at <= 2000; at += 16) t.push(at);
  return {
    t,
    x: t.map((at) => (at < 500 ? null : at < 1500 ? 640 : 640 + (at - 1500) / 10)),
    y: t.map((at) => (at < 500 ? null : 640)),
    calls: [
      [10, 5, 'upload', 4e6, 'HTMLImageElement'],
      [600, 40, 'upload', 2e6, 'HTMLImageElement'],
      [1010, 90, 'upload', 3e6, 'HTMLImageElement'],
      [1100, 80, 'upload', 3e6, 'HTMLImageElement', 1],
      [1200, 60, 'read', 3e6, ''],
    ],
    long: [{ at: 1000, ms: 400, scripts: [{ by: 'IMG.onload', fn: 'onload', file: 'phaser.js', ms: 170 }, { by: 'FrameRequestCallback', fn: 'step', file: 'phaser.js', ms: 20 }] }],
    marks: { 'boot:title': 90, wake: 520, 'wake:light': 820 },
    clicks: [60, 300, 510, 1700],
    sheets: [[400, 'k:chars/a'], [1100, 'k:chars/b'], [1190, 'k:chars/c']],
    ...over,
  };
};

describe('the entry report', () => {
  it('counts from the click that began the game, and tells the wait from the play', () => {
    const r = entryReport(capture());
    if (typeof r === 'string') throw new Error(r);
    expect(r.pressed).toBe(510);
    expect(r.stops.map((s) => [s.phase, s.at, s.ms])).toEqual([['title', 0, 100], ['title', 132, 368], ['waking', 500, 300], ['play', 1000, 400]]);
    expect(r.play.over_50).toBe(1);
    expect(r.play.longest).toBe(400);
    expect(r.longest_early).toBe(400);
    expect(r.stepped).toBeGreaterThan(1500);
    expect(r.sheets).toEqual({ n: 2, last: 1190 });
  });

  it('says what a stop held: its uploads, the ones sent again, its readbacks and the scripts', () => {
    const r = entryReport(capture());
    if (typeof r === 'string') throw new Error(r);
    const stop = r.stops.at(-1)!;
    expect(stop).toMatchObject({ uploads: 2, upload_mb: 6, upload_ms: 170, again: 1, reads: 1, read_ms: 60 });
    expect(stop.scripts[0]).toEqual({ name: 'IMG.onload onload (phaser.js)', ms: 170 });
    expect(r.after_press.uploads).toBe(3);
  });

  it('counts a stop that the light came on in as one she met', () => {
    const r = entryReport(capture({ marks: { wake: 520, 'wake:light': 1200 } }));
    if (typeof r === 'string') throw new Error(r);
    expect(r.stops.at(-1)).toMatchObject({ phase: 'play', ms: 400 });
    expect(r.play.longest).toBe(400);
  });

  it('is no report where the game did not begin', () => {
    expect(entryReport(capture({ marks: {} }))).toContain('no mark "wake"');
    expect(entryReport(capture({ marks: { wake: 520 } }))).toContain('no mark "wake:light"');
    expect(entryReport(capture({ clicks: [900] }))).toContain('no click');
  });

  it('withholds its milliseconds over the proof load and keeps the counts', () => {
    const r = entryReport(capture());
    if (typeof r === 'string') throw new Error(r);
    const busy = entryLines(r, 5).join('\n');
    expect(busy).toContain('withheld');
    expect(busy).toContain('play stop: 2 uploads 6.0 MB (1 of a picture that had gone up before), 1 readbacks 3.0 MB; IMG.onload onload (phaser.js); FrameRequestCallback step (phaser.js)');
    expect(busy).not.toMatch(/\d ms/);
    expect(busy).toContain('3 uploads 8.0 MB (1 of a picture that had gone up before), 1 readbacks 3.0 MB;');
    expect(entryLines(r, 1).join('\n')).toContain('play 1.00 s stood 400 ms');
  });
});

describe('the recorder in the page', () => {
  it('notes a picture sent twice, passes the call on, and tells an empty storage from an upload', () => {
    class HTMLImageElement { width = 100; height = 100; }
    class ImageBitmap {}
    const sent = vi.fn();
    class WebGL2RenderingContext { texImage2D(...a: unknown[]): void { sent(...a); } }
    const window: Record<string, unknown> = { WebGL2RenderingContext, addEventListener: () => undefined };
    runInNewContext(ENTRY_RECORDER, { window, performance, HTMLImageElement, ImageBitmap, requestAnimationFrame: () => 0 });
    const gl = new WebGL2RenderingContext();
    const img = new HTMLImageElement();
    gl.texImage2D(1, 0, 1, 1, 1, img);
    gl.texImage2D(1, 0, 1, 1, 1, img);
    gl.texImage2D(1, 0, 1, 512, 512, 0, 1, 1, null);
    expect(sent).toHaveBeenCalledTimes(3);
    const calls = (window.__entry as { calls: unknown[][] }).calls;
    expect(calls.map((c) => [c[2], c[3], c[4], c[5]])).toEqual([['upload', 40_000, 'HTMLImageElement', undefined], ['upload', 40_000, 'HTMLImageElement', 1], ['storage', 1_048_576, 'empty', undefined]]);
  });
});

describe('feel:record --entry', () => {
  it('holds the game\'s levers, for the two ways of one build', () => {
    expect(parseArgs(['--entry', '--hold', 'nosheetqueue'])).toMatchObject({ entry: true, hold: 'nosheetqueue' });
    expect(parseArgs(['--hold', 'nosheetqueue'])).toContain('bad use');
    expect(parseArgs(['--entry', '--profile'])).toMatchObject({ entry: true, profile: true });
    expect(parseArgs(['--profile'])).toContain('bad use');
    expect(parseArgs(['--entry', '--hold', 'a&b=c'])).toContain('bad use');
  });

  it('is its own recording: no scene and no clouds beside it', () => {
    expect(parseArgs(['--entry', '--runs', '3'])).toMatchObject({ entry: true, runs: 3 });
    expect(parseArgs([])).toMatchObject({ entry: false });
    expect(parseArgs(['--entry', '--clouds'])).toContain('bad use');
    expect(parseArgs(['--entry', '--scene', 'town-night'])).toContain('bad use');
    expect(parseArgs(['--entry', '--scene', 'town-noon'])).toContain('bad use');
  });
});
