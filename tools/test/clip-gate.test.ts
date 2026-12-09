import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test, vi } from 'vitest';

import { CAMERA_DEG, type ClipMeta, checkClip, checkCompare, checkMeta, gamePace, gatePath, main, sheetPath } from '../src/clip-gate';

const wolf = (): ClipMeta => {
  const game = gamePace('core/bank-wolf');
  if ('why' in game) throw new Error(game.why);
  const speed = 64000 / game.ms;
  return {
    body: 'core/bank-wolf',
    elev_deg: CAMERA_DEG,
    art_px_scale: 1,
    pace_ms_per_tile: game.ms,
    poses: 16,
    cycle_ms: 800,
    stride_art_px: (speed * 800) / 1000,
    planted_drift_art_px_per_s: 0,
    ground_speed_art_px_per_s: speed,
    facings: 16,
    heading_samples: [{ heading_deg: 5, facing_deg: 0 }, { heading_deg: 359, facing_deg: 0 }, { heading_deg: 40, facing_deg: 45 }],
    compare: "today's wolf in the valley, side by side",
  };
};

const failed = (meta: ClipMeta | undefined): string[] => checkMeta(meta).filter((c) => !c.pass).map((c) => c.id);

// A walk whose paws were measured on the ground as it turned in a circle (08.12): shares of the ground speed, along the path and every way.
const circled = (along: Record<string, number>, anyWay: Record<string, number>): ClipMeta => {
  const meta = wolf();
  const speed = meta.ground_speed_art_px_per_s!;
  const per = (shares: Record<string, number>, of: (share: number) => number) => Object.fromEntries(Object.entries(shares).map(([foot, s]) => [foot, of(s)]));
  return { ...meta, stride_art_px: per(along, (s) => (speed * (1 - s) * 800) / 1000), planted_drift_art_px_per_s: per(anyWay, (s) => speed * s) };
};

describe('a planted paw that slides any way', () => {
  test('fails though along the path it keeps up (the paw lock off)', () => {
    const off = circled({ LB: 0.061, RB: 0.038, LF: 0.042, RF: 0.01 }, { LB: 0.539, RB: 0.568, LF: 0.557, RF: 0.578 });
    expect(failed(off)).toEqual(['foot-drift']);
    expect(checkMeta(off).find((c) => c.id === 'foot-drift')?.value).toEqual({ LB: 0.539, RB: 0.568, LF: 0.557, RF: 0.578 });
  });

  test('passes within a tenth of the ground speed (the same walk, the lock on)', () => {
    expect(failed(circled({ LB: 0.002, RB: 0.02, LF: 0.002, RF: 0.008 }, { LB: 0.053, RB: 0.099, LF: 0.038, RF: 0.096 }))).toEqual([]);
  });

  test('a meta that does not say how its paws drift fails, and so does one that leaves a paw out', () => {
    expect(failed({ ...wolf(), planted_drift_art_px_per_s: undefined })).toEqual(['foot-drift']);
    expect(failed({ ...circled({ LB: 0, RB: 0 }, { LB: 0, RB: 0 }), planted_drift_art_px_per_s: { LB: 0 } })).toEqual(['foot-drift']);
  });
});

describe('the meta checks', () => {
  test('a meta that holds every rule passes every check', () => {
    expect(failed(wolf())).toEqual([]);
    expect(checkCompare(wolf(), undefined).pass).toBe(true);
  });

  test("a creature's pace is read from the game, the way the kernel reads it", () => {
    expect(gamePace('core/bank-wolf')).toMatchObject({ ms: 1282, source: expect.stringContaining('kernel/src/danger.ts:') });
    expect(gamePace('wolf')).toMatchObject({ ms: 1282 });
    expect(gamePace('figure-walk')).toMatchObject({ ms: expect.closeTo(364, 6) });
    expect(gamePace('dragon')).toHaveProperty('why');
    // a deer hunts nobody: one tile a think
    expect(gamePace('core/roe')).toMatchObject({ ms: 800, source: expect.stringContaining('content/core/params.json:') });
    expect(gamePace('hare')).toMatchObject({ ms: 800 });
  });

  test.each([
    ['the camera of the render, 35 degrees', { elev_deg: 35 }, ['camera']],
    ['a sheet scaled up', { art_px_scale: 2 }, ['art-px-scale']],
    ['a pace of its own', { pace_ms_per_tile: 600 }, ['pace']],
    ['a body crossing the ground too fast, its feet kept up with it', { ground_speed_art_px_per_s: 107, stride_art_px: 85.6 }, ['ground-speed']],
    ['more poses a second than the game shows', { poses: 40 }, ['poses-per-second']],
    ['feet that slide', { stride_art_px: 20 }, ['foot-slip']],
    ['one hind foot dragging', { stride_art_px: { LF: 40, RF: 40, LB: 40, RB: 25 } }, ['foot-slip']],
    ['a body facing off its heading', { heading_samples: [{ heading_deg: 45, facing_deg: 64 }] }, ['facing']],
    ['a body the game has not', { body: 'dragon' }, ['pace']],
  ] as const)('%s fails', (_name, change, ids) => {
    expect(failed({ ...wolf(), ...change } as ClipMeta)).toEqual(ids);
  });

  test.each(['elev_deg', 'art_px_scale', 'pace_ms_per_tile', 'poses', 'cycle_ms', 'stride_art_px', 'ground_speed_art_px_per_s', 'facings', 'heading_samples', 'body'] as const)(
    'a meta without %s fails, it is never skipped', (field) => {
      const meta = wolf();
      delete meta[field];
      expect(failed(meta).length).toBeGreaterThan(0);
    });

  test('no meta at all fails; a clip in which nothing walks needs only the camera and the scale', () => {
    expect(failed(undefined)).toEqual(['meta']);
    expect(failed({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1 })).toEqual([]);
  });

  test('a clip with nothing beside it fails as no comparison', () => {
    expect(checkCompare({}, undefined)).toMatchObject({ pass: false, value: 'no comparison' });
    expect(checkCompare({}, "today's game").pass).toBe(true);
  });

  test('a field of the wrong shape fails its check, it does not stop the run', () => {
    expect(failed({ ...wolf(), stride_art_px: null, heading_samples: 'north' } as unknown as ClipMeta)).toEqual(['foot-slip', 'facing']);
    expect(failed({ ...wolf(), heading_samples: [null] } as unknown as ClipMeta)).toEqual(['facing']);
    expect(checkCompare({ compare: 3 } as unknown as ClipMeta, undefined).pass).toBe(false);
  });

  test('size and length', () => {
    const bad = (width: number, height: number, seconds: number) => checkClip({ width, height, seconds }).filter((c) => !c.pass).map((c) => c.id);
    expect(bad(1920, 1080, 12)).toEqual([]);
    expect(bad(1280, 720, 12)).toEqual(['frame-size']);
    expect(bad(1920, 1080, 4)).toEqual(['length']);
    expect(bad(1920, 1080, 20)).toEqual(['length']);
  });
});

test('the record and the sheet are named after the whole file name', () => {
  expect(gatePath('/a/walk.mp4')).toBe('/a/walk.mp4.gate.json');
  expect(sheetPath('/a/walk.mp4')).toBe('/a/walk.mp4.sheet.png');
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

describe.skipIf(!ffmpeg)('on a real clip (skipped when ffmpeg or ffprobe is not on PATH)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-gate-test-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const clip = join(dir, 'tiny.mp4');

  test('a small short clip fails on its size and length, and leaves a record and a sheet of twelve frames', () => {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=3', '-pix_fmt', 'yuv420p', clip]);
    const meta = join(dir, 'meta.json');
    writeFileSync(meta, JSON.stringify(wolf()));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(main([clip, '--meta', meta])).toBe(1);
    log.mockRestore();
    const record = JSON.parse(readFileSync(`${clip}.gate.json`, 'utf8'));
    expect(record.pass).toBe(false);
    expect(record.checks.filter((c: { pass: boolean }) => !c.pass).map((c: { id: string }) => c.id)).toEqual(['frame-size', 'length']);
    const sheet = PNG.sync.read(readFileSync(`${clip}.sheet.png`));
    expect([sheet.width, sheet.height]).toEqual([160 * 4, (90 + 42) * 3]);
  }, 60_000);

  test('a clip that cannot be read is a usage failure and leaves no passing record behind', () => {
    const broken = join(dir, 'broken.mp4');
    writeFileSync(broken, 'not a clip');
    writeFileSync(`${broken}.gate.json`, '{"pass": true}');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main([broken])).toBe(2);
    expect(main([])).toBe(2);
    error.mockRestore();
    expect(existsSync(`${broken}.gate.json`)).toBe(false);
  });
});
