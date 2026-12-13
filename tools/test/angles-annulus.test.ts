/** The video mode of the angle ruler: an ellipse fitted to the edge points in an annulus, frame by frame (pnpm valley:angles --video). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fitAnnulus, fitEllipse, readFrames, startEllipse, type Frame } from '../src/angles/annulus';
import { discOf, maskOf } from '../src/angles/ruler';

const W = 640;
const H = 360;
const sinOf = (deg: number): number => Math.sin((deg * Math.PI) / 180);

interface Scene {
  /** the ring's pitch in degrees */
  pitch: number;
  /** 'ring': a saturated stroke on a grey floor; 'platform': a bright top face on a dark floor, with `wall` pixels of darker side below it */
  kind: 'ring' | 'platform';
  wall?: number;
  /** the ring's colour (a pale one has little contrast with the floor) */
  colour?: [number, number, number];
  /** a bright stray stroke across the annulus: an effect the video model drew */
  stray?: boolean;
  /** the semi-major axis in pixels */
  a?: number;
}

/** One 640 x 360 RGB frame of the scene, edges anti-aliased by 3 x 3 supersampling. */
function render(s: Scene): Frame {
  const a = s.a ?? 110;
  const b = a * sinOf(s.pitch);
  const cx = 320;
  const cy = 190;
  const rgb = new Uint8Array(W * H * 3);
  const floor: [number, number, number] = s.kind === 'ring' ? [96, 100, 98] : [34, 36, 38];
  const ring = s.colour ?? [255, 150, 20];
  const ss = 3;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const acc = [0, 0, 0];
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const px = x + (i + 0.5) / ss;
          const py = y + (j + 0.5) / ss;
          const r = Math.hypot((px - cx) / a, (py - cy) / b);
          let c = floor;
          if (s.kind === 'ring') {
            if (Math.abs(r - 1) * Math.min(a, b) < 2) c = ring;
          } else {
            const u = (px - cx) / a;
            const h = Math.abs(u) < 1 ? b * Math.sqrt(1 - u * u) : 0;
            if (r <= 1) c = [210, 205, 190];
            else if (s.wall && Math.abs(u) < 1 && py > cy + h && py < cy + h + s.wall) c = [120, 112, 100];
          }
          if (s.stray && Math.abs(py - (cy + 0.35 * (px - cx)) - 25) < 1.5 && px > cx - 120 && px < cx - 90) c = [255, 255, 255];
          acc[0]! += c[0];
          acc[1]! += c[1];
          acc[2]! += c[2];
        }
      }
      const o = (y * W + x) * 3;
      rgb[o] = Math.round(acc[0]! / (ss * ss));
      rgb[o + 1] = Math.round(acc[1]! / (ss * ss));
      rgb[o + 2] = Math.round(acc[2]! / (ss * ss));
    }
  }
  return { w: W, h: H, rgb };
}

describe('fitEllipse', () => {
  it('recovers the axes of points on a tilted ellipse', () => {
    const pts: [number, number][] = [];
    const t = (12 * Math.PI) / 180;
    for (let k = 0; k < 90; k++) {
      const u = (k / 90) * 2 * Math.PI;
      const x = 80 * Math.cos(u);
      const y = 30 * Math.sin(u);
      pts.push([300 + x * Math.cos(t) - y * Math.sin(t), 200 + x * Math.sin(t) + y * Math.cos(t)]);
    }
    const e = fitEllipse(pts)!;
    expect(e.cx).toBeCloseTo(300, 3);
    expect(e.cy).toBeCloseTo(200, 3);
    expect(e.major).toBeCloseTo(160, 2);
    expect(e.minor).toBeCloseTo(60, 2);
    expect(e.tilt).toBeCloseTo(12, 2);
  });

  it('answers null for too few points or for points on a line', () => {
    expect(fitEllipse([[0, 0], [1, 1], [2, 2]])).toBeNull();
    expect(fitEllipse(Array.from({ length: 40 }, (_, k) => [k, 2 * k + 1] as [number, number]))).toBeNull();
  });
});

describe('the annulus fit on one frame', () => {
  it('reads the pitch of a flat ring within a degree at 20, 30 and 45', () => {
    for (const pitch of [20, 30, 45]) {
      const f = render({ pitch, kind: 'ring' });
      const s = startEllipse(f, 'ring')!;
      expect(s).not.toBeNull();
      const r = fitAnnulus(f, s)!;
      expect(r).not.toBeNull();
      expect(Math.abs(r.pitch - pitch)).toBeLessThan(1);
      expect(r.n).toBeGreaterThan(60);
    }
  });

  it('reads the top edge of a platform with a side wall, where the outline of the whole platform reads far too high', () => {
    const f = render({ pitch: 30, kind: 'platform', wall: 40 });
    // what pnpm valley:angles --measure does with a cutout of the platform: the outline includes the wall
    const on = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) on[i] = f.rgb[i * 3]! > 90 ? 1 : 0;
    const rim = discOf({ w: W, h: H, on })!;
    expect(rim.pitch).toBeGreaterThan(40);
    // the video mode, started on the top face by hand (--init): the edge between the bright top and the darker wall
    const r = fitAnnulus(f, { cx: 320, cy: 190, a: 110, b: 55 })!;
    expect(r).not.toBeNull();
    expect(Math.abs(r.pitch - 30)).toBeLessThan(2.5);
  });

  it('is not pulled by a bright stray stroke inside the annulus (two outlier rounds)', () => {
    const f = render({ pitch: 30, kind: 'ring', stray: true });
    const r = fitAnnulus(f, startEllipse(f, 'ring')!)!;
    expect(r).not.toBeNull();
    expect(Math.abs(r.pitch - 30)).toBeLessThan(1.2);
  });

  it('answers null for a ring with no contrast to the floor, never a number from a wrong ellipse', () => {
    const f = render({ pitch: 30, kind: 'ring', colour: [99, 103, 101] });
    const s = startEllipse(f, 'ring');
    if (s !== null) expect(fitAnnulus(f, s)).toBeNull();
  });
});

describe('readFrames', () => {
  it('takes the median of the frames that pass the verdict filters and says what it dropped', () => {
    const frames = [render({ pitch: 30, kind: 'ring' }), render({ pitch: 30, kind: 'ring' }), render({ pitch: 30, kind: 'ring', colour: [99, 103, 101] }), render({ pitch: 31, kind: 'ring' })];
    const r = readFrames(frames, { start: 'ring' })!;
    expect(r).not.toBeNull();
    expect(r.tried).toBe(4);
    expect(r.kept).toBe(3);
    expect(Math.abs(r.raw - 30)).toBeLessThan(1);
    expect(r.calibrated).toBeCloseTo(r.raw - r.bias, 6);
    expect(r.dropped.noFit + r.dropped.noStart).toBe(1);
  });

  it('warns when the frames disagree, so a wrong start ellipse never reads as a clean number', () => {
    const r = readFrames([render({ pitch: 20, kind: 'ring' }), render({ pitch: 40, kind: 'ring' }), render({ pitch: 20, kind: 'ring' }), render({ pitch: 40, kind: 'ring' })], { start: 'ring' })!;
    expect(r.warn.join(' ')).toMatch(/frames disagree/);
    expect(readFrames([render({ pitch: 30, kind: 'ring' }), render({ pitch: 30, kind: 'ring' })], { start: 'ring' })!.warn).toEqual([]);
  });

  it('answers null when no frame fits', () => {
    expect(readFrames([render({ pitch: 30, kind: 'ring', colour: [99, 103, 101] })], { start: 'ring' })).toBeNull();
  });

  it('starts from a given ellipse (--init) when the ring cannot be found alone', () => {
    const f = render({ pitch: 30, kind: 'ring' });
    const r = readFrames([f], { init: { cx: 320, cy: 190, a: 110, b: 55 } })!;
    expect(Math.abs(r.raw - 30)).toBeLessThan(1);
  });
});

describe('the command line', () => {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'annulus-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const cli = (...args: string[]) => spawnSync('pnpm', ['-s', 'valley:angles', ...args], { encoding: 'utf8', cwd: join(__dirname, '..', '..') });
  const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

  it('reads a video of a ring: every 8th frame, the pitch printed raw and calibrated', () => {
    if (!hasFfmpeg) return;
    const f = render({ pitch: 30, kind: 'ring' });
    const raw = join(dir, 'ring.rgb');
    writeFileSync(raw, Buffer.concat(Array.from({ length: 24 }, () => Buffer.from(f.rgb))));
    const mp4 = join(dir, 'ring.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '24', '-i', raw, '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv444p', mp4]);
    const r = cli('--video', mp4, '--ring');
    expect(r.status).toBe(0);
    const m = /pitch ([\d.]+) raw, ([\d.]+) calibrated.*3 of 3 frames/.exec(r.stdout);
    expect(m, r.stdout + r.stderr).not.toBeNull();
    expect(Math.abs(Number(m![1]) - 30)).toBeLessThan(1.5);
  }, 60_000);

  it('refuses a missing or bad value for --every and --init instead of falling back silently', () => {
    expect(cli('--video', 'x.mp4', '--every', '0').status).toBe(2);
    expect(cli('--video', 'x.mp4', '--init').stderr).toMatch(/--init takes four numbers/);
    expect(cli('--video', 'x.mp4', '--init', '--ring').status).toBe(2);
  }, 60_000);

  it('does not give the opaque picture a number: a frame of a video has no cutout, so --measure warns and points at --video', () => {
    if (!hasFfmpeg) return;
    const f = render({ pitch: 30, kind: 'ring' });
    // a PNG with every pixel opaque, the way a video frame is
    const png = join(dir, 'opaque.png');
    const raw = join(dir, 'opaque.rgb');
    writeFileSync(raw, Buffer.from(f.rgb));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', raw, '-frames:v', '1', '-pix_fmt', 'rgba', png]);
    const r = cli('--measure', png);
    expect(r.stdout).toMatch(/every pixel is opaque/);
    expect(r.stdout).toMatch(/--video/);
    // the fit of the whole canvas would answer asin(360/640) = 34.2 whatever the picture shows
    const m = maskOf(new Uint8Array(W * H * 4).fill(255), W, H);
    expect(discOf(m)!.pitch).toBeCloseTo(34.2, 0);
  }, 60_000);
});
