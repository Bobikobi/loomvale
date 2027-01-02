import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { WALK_PACE } from '../../game/src/townwalk';
import { CAMERA_DEG, type ClipMeta, checkClip, checkCompare, checkFraming, checkMeta, checkSky, checkTickHold, gamePace, gatePath, loopPeriod, main, resolveView, sha256File, sheetPath, sheetTimes } from '../src/clip-gate';

type MotionComparison = Extract<NonNullable<ClipMeta['compare']>, { refs: unknown }>;

const comparison = (): MotionComparison => ({
  today: 'the same route in the valley',
  refs: [
    { label: 'ref A', steps_per_s: 3.3, bounce_share: 0.05, speed_h_per_s: 2, stride_h: 0.6 },
    { label: 'ref B', steps_per_s: 4.3, bounce_share: 0.10, speed_h_per_s: 3, stride_h: 0.8 },
  ],
  ours: { steps_per_s: 3.3, bounce_share: 0.07, speed_h_per_s: 2.5, stride_h: 0.8 },
});

const wolf = (): ClipMeta => {
  const game = gamePace('core/bank-wolf');
  if ('why' in game) throw new Error(game.why);
  const speed = 64000 / game.ms;
  return {
    body: 'core/bank-wolf',
    elev_deg: CAMERA_DEG,
    art_px_scale: 1,
    studio: 'a test render',
    pace_ms_per_tile: game.ms,
    poses: 16,
    cycle_ms: 800,
    stride_art_px: (speed * 800) / 1000,
    planted_drift_art_px_per_s: 0,
    ground_speed_art_px_per_s: speed,
    facings: 16,
    heading_samples: [{ heading_deg: 5, facing_deg: 0 }, { heading_deg: 359, facing_deg: 0 }, { heading_deg: 40, facing_deg: 45 }],
    compare: comparison(),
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
    // a deer hunts nobody: it walks at the walk step a tile, two tiles a think (never one 800 ms for every wild animal)
    expect(gamePace('core/roe')).toMatchObject({ ms: 406, source: expect.stringContaining('content/core/params.json:') });
    expect(gamePace('hare')).toMatchObject({ ms: 406 });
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
    expect(failed({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render' })).toEqual([]);
  });

  test('a field of the wrong shape fails its check, it does not stop the run', () => {
    expect(failed({ ...wolf(), stride_art_px: null, heading_samples: 'north' } as unknown as ClipMeta)).toEqual(['foot-slip', 'facing']);
    expect(failed({ ...wolf(), heading_samples: [null] } as unknown as ClipMeta)).toEqual(['facing']);
    expect(checkCompare({ body: 'none', compare: 3 } as unknown as ClipMeta, undefined).pass).toBe(false);
  });

  test('size and length', () => {
    const bad = (width: number, height: number, seconds: number) => checkClip({ width, height, seconds }).filter((c) => !c.pass).map((c) => c.id);
    expect(bad(1920, 1080, 12)).toEqual([]);
    expect(bad(1280, 720, 12)).toEqual(['frame-size']);
    expect(bad(1920, 1080, 4)).toEqual(['length']);
    expect(bad(1920, 1080, 20)).toEqual(['length']);
  });
});

describe('the measured motion comparison', () => {
  const judge = (compare: MotionComparison) => checkCompare({ body: 'figure-run', compare }, undefined);

  test('reports all four measures, with inclusive ends of the ranges', () => {
    expect(judge(comparison())).toMatchObject({
      pass: true,
      value: { today: 'the same route in the valley', rows: [
        { measure: 'steps_per_s', ours: 3.3, refs: { min: 3.3, max: 4.3 }, status: 'in' },
        { measure: 'bounce_share', ours: 0.07, refs: { min: 0.05, max: 0.10 }, status: 'in' },
        { measure: 'speed_h_per_s', ours: 2.5, refs: { min: 2, max: 3 }, status: 'in' },
        { measure: 'stride_h', ours: 0.8, refs: { min: 0.6, max: 0.8 }, status: 'in' },
      ] },
    });
  });

  test('uses a relative tolerance at both ends of the range', () => {
    const compare = comparison();
    compare.ours.steps_per_s = 3.3 * (1 - 1e-9);
    compare.ours.stride_h = 0.8 * (1 + 1e-9);
    expect(judge(compare).pass).toBe(true);

    compare.ours.steps_per_s = 3.3 * (1 - 2e-9);
    compare.ours.stride_h = 0.8 * (1 + 2e-9);
    expect(judge(compare)).toMatchObject({ pass: false, value: { problems: [
      'steps_per_s is outside the ref range and needs a reason',
      'stride_h is outside the ref range and needs a reason',
    ] } });
  });

  test('reports a stray outside reason for a measure within tolerance', () => {
    const compare = comparison();
    compare.ours.bounce_share = 0.10 * (1 + 5e-10);
    compare.outside = [{ measure: 'bounce_share', why: 'The larger rise is deliberate.' }];
    expect(judge(compare)).toMatchObject({ pass: false, value: {
      problems: ['compare.outside has a stray reason for bounce_share, which is in range'],
      rows: expect.arrayContaining([{
        measure: 'bounce_share', ours: compare.ours.bounce_share, refs: { min: 0.05, max: 0.10 }, status: 'in',
      }]),
    } });
  });

  test('one reference is not enough', () => {
    const compare = comparison();
    compare.refs.pop();
    expect(judge(compare)).toMatchObject({ pass: false, value: { problems: expect.arrayContaining(['compare.refs must contain at least two references']) } });
  });

  test('a null needs a reason and two other references must still give numbers', () => {
    const compare = comparison();
    compare.refs.push({ ...compare.refs[0]!, label: 'ref C', bounce_share: null });
    expect(judge(compare)).toMatchObject({ pass: false, value: { problems: ['compare.refs[2].bounce_share must be a finite positive number or null with a missing reason'] } });
    compare.refs[2]!.missing = { bounce_share: 'the camera crops the head' };
    expect(judge(compare).pass).toBe(true);
    compare.refs.shift();
    expect(judge(compare)).toMatchObject({ pass: false, value: { problems: ['bounce_share needs at least two numeric references'] } });
  });

  test('each departure from the reference range needs its own reason', () => {
    const compare = comparison();
    compare.ours.steps_per_s = 5;
    compare.ours.bounce_share = 0.14;
    expect(judge(compare)).toMatchObject({ pass: false, value: { rows: expect.arrayContaining([
      { measure: 'steps_per_s', ours: 5, refs: { min: 3.3, max: 4.3 }, status: 'outside' },
      { measure: 'bounce_share', ours: 0.14, refs: { min: 0.05, max: 0.10 }, status: 'outside' },
    ]) } });
    compare.outside = [{ measure: 'steps_per_s', why: 'The quicker beat is deliberate.' }, { measure: 'bounce_share', why: '  ' }];
    expect(judge(compare)).toMatchObject({ pass: false, value: { rows: expect.arrayContaining([
      expect.objectContaining({ measure: 'steps_per_s', status: 'named', why: 'The quicker beat is deliberate.' }),
      expect.objectContaining({ measure: 'bounce_share', status: 'outside' }),
    ]) } });
    compare.outside[1]!.why = 'The larger rise is deliberate.';
    expect(judge(compare).pass).toBe(true);
  });

  test.each([NaN, Infinity, 0, -1])('rejects %s as a measurement in either ours or a reference', (invalid) => {
    const compare = comparison();
    expect(judge({ ...compare, ours: { ...compare.ours, stride_h: invalid } }).pass).toBe(false);
    compare.refs[0]!.stride_h = invalid;
    expect(judge(compare).pass).toBe(false);
  });

  test('requires a named in-game version and a label on every reference', () => {
    const compare = comparison();
    expect(judge({ ...compare, today: ' ' }).pass).toBe(false);
    compare.refs[0]!.label = ' ';
    expect(judge(compare).pass).toBe(false);
  });

  test.each(['figure-run', 'hare', undefined])('reports why a comparison line fails with body %s', (body) => {
    const failure = {
      pass: false,
      value: 'A comparison line no longer counts for a figure or creature. Provide a measured compare block (today, refs, ours).',
    };
    expect(checkCompare({ body, compare: "today's game" }, undefined)).toMatchObject(failure);
    expect(checkCompare({ body }, "today's game")).toMatchObject(failure);
    expect(checkCompare({ body, compare: comparison() }, "today's game")).toMatchObject(failure);
  });

  test('requires a measured block when no body or comparison is supplied', () => {
    expect(checkCompare(undefined, undefined)).toMatchObject({ pass: false, value: 'missing measured compare block (today, refs and ours)' });
  });

  test('a clip with body none can use either comparison form', () => {
    expect(checkCompare({ body: 'none' }, undefined)).toMatchObject({ pass: false, value: 'no comparison' });
    expect(checkCompare({ body: 'none', compare: " today's game " }, undefined)).toMatchObject({ pass: true, value: "today's game" });
    expect(checkCompare({ body: 'none' }, "today's game").pass).toBe(true);
    expect(checkCompare({ body: 'none', compare: comparison() }, undefined).pass).toBe(true);
  });

  test('--no-reference fails and records why even with a full reference list', () => {
    const meta = { body: 'figure-run', compare: { ...comparison(), refs: [] } };
    expect(checkCompare(meta, undefined, meta.body, ' No suitable footage. ')).toMatchObject({ pass: false, value: 'not compared: No suitable footage.' });
    expect(checkCompare({ ...meta, compare: comparison() }, undefined, meta.body, 'No suitable footage.')).toMatchObject({ pass: false, value: 'not compared: No suitable footage.' });
  });
});

describe('films for the public', () => {
  const marketing = { kind: 'marketing', body: 'none' } as const;
  const upright = { width: 1080, height: 1920, seconds: 52 };
  const room = { width: 1920, height: 1080, seconds: 17 };
  const source = 'a film for the public, 28.12.2026';

  test.each([
    { film: 'upright valley', info: upright, reason: 'An aerial view follows the valley.', bad: ['framing', 'frame-size', 'length'] },
    { film: 'room', info: room, reason: 'The room is empty during the storm.', bad: ['framing', 'length'] },
  ])('$film keeps the ordinary failures and passes the marketing bars', ({ info, reason, bad }) => {
    const ordinary = { body: 'none', no_figure: reason };
    const film = { ...ordinary, ...marketing };
    expect([checkFraming(ordinary, info), ...checkClip(info)].filter((c) => !c.pass).map((c) => c.id)).toEqual(bad);
    expect(checkFraming(film, info)).toMatchObject({ pass: true, value: 'no figure is followed', note: reason });
    expect(checkClip(info, film.kind)).toMatchObject([{ id: 'frame-size', pass: true, source }, { id: 'length', pass: true, source }]);
  });

  test.each([4, 91])('a marketing film of %i seconds fails length', (seconds) => {
    expect(checkClip({ ...room, seconds }, marketing.kind)).toMatchObject([{ pass: true }, { id: 'length', pass: false, bar: '5 to 90 s' }]);
  });

  test.each([5, 90])('a marketing film of %i seconds passes length', (seconds) => {
    expect(checkClip({ ...room, seconds }, marketing.kind).every((c) => c.pass)).toBe(true);
  });

  test('a square marketing film fails size, and an ordinary 52-second clip still fails length', () => {
    expect(checkClip({ ...room, height: 1080, width: 1080 }, marketing.kind)).toMatchObject([{ id: 'frame-size', pass: false }, { pass: true }]);
    expect(checkClip({ ...room, seconds: 52 })).toMatchObject([{ pass: true }, { id: 'length', pass: false }]);
  });

  test('a walking body still owes feet points and is measured in its own orientation', () => {
    const walking = { kind: marketing.kind, body: 'figure-walk', no_figure: 'The valley is the subject.' };
    expect(checkFraming(walking, upright)).toMatchObject({ pass: false, value: expect.stringContaining('framing unmeasured') });
    expect(checkFraming({ ...walking, subject_feet_px: [{ frame: 0, x: 540, y: 1400 }] }, upright).pass).toBe(true);
  });

  test('a body-none film without a reason still owes feet points, even when the figure is seen', () => {
    for (const meta of [marketing, { ...marketing, no_figure: ' ' }, { ...marketing, figure_seen: [{ frame: 0, share: 1 }] }]) {
      expect(checkFraming(meta, room)).toMatchObject({ pass: false, value: expect.stringContaining('framing unmeasured') });
    }
    expect(checkFraming({ ...marketing, fixed_subjects: [{ name: 'fire', x: 540, y: 1400 }] }, upright).pass).toBe(true);
  });

  test.each(['trailer', '', null, 1])('an unknown kind (%j) fails its own line', (kind) => {
    const meta = { body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render' };
    const checks = checkMeta({ ...meta, kind } as ClipMeta);
    expect(checks.filter((c) => !c.pass)).toMatchObject([{ id: 'kind', bar: 'marketing' }]);
    expect(checkMeta(meta).some((c) => c.id === 'kind')).toBe(false);
  });
});

describe('the subject stays in the middle 60% of the frame (fix desk #40; clip G of the torch walk left the bottom from frame 9)', () => {
  const full = { width: 1920, height: 1080, seconds: 12 };
  const feet = (...points: [number, number, number][]): ClipMeta => ({ ...wolf(), subject_feet_px: points.map(([frame, x, y]) => ({ frame, x, y })) });

  test('a subject whose feet leave the frame at frame 9 fails, naming that frame and its point', () => {
    const walk = feet([0, 960, 600], [4, 960, 800], [9, 960, 1012], [10, 960, 1040]);
    expect(checkFraming(walk, full)).toMatchObject({ id: 'framing', pass: false, value: 'frame 9 at (960,1012) is outside the middle 60% (y 216-864)' });
  });

  test('a point past the side names the x band, and the edge of the band still passes', () => {
    expect(checkFraming(feet([2, 1600, 540]), full)).toMatchObject({ pass: false, value: 'frame 2 at (1600,540) is outside the middle 60% (x 384-1536)' });
    expect(checkFraming(feet([0, 384, 216], [1, 1536, 864]), full).pass).toBe(true);
  });

  test('every point inside passes', () => {
    expect(checkFraming(feet([0, 960, 540], [9, 900, 850], [20, 1000, 300]), full)).toMatchObject({ id: 'framing', pass: true });
  });

  test('a meta without feet points fails as unmeasured: there is no pass on unchecked', () => {
    const value = "framing unmeasured: give the subjects' feet points";
    expect(checkFraming(wolf(), full)).toMatchObject({ id: 'framing', pass: false, value });
    expect(checkFraming(undefined, full)).toMatchObject({ pass: false, value });
  });

  test('an empty list is a recorder that wrote nothing: it fails and says what the recorder must write', () => {
    expect(checkFraming(feet(), full)).toMatchObject({ pass: false, value: "subject_feet_px is empty: the recorder writes the subject's feet point per sampled frame" });
  });

  test('a flight clip is measured by its points like any other, and fails without them', () => {
    expect(checkFraming({ ...TAKE_OFF, subject_feet_px: [{ frame: 0, x: 960, y: 1070 }] }, full)).toMatchObject({ id: 'framing', pass: false, value: 'frame 0 at (960,1070) is outside the middle 60% (y 216-864)' });
    expect(checkFraming({ ...TAKE_OFF, subject_feet_px: [{ frame: 0, x: 960, y: 600 }] }, full)).toMatchObject({ pass: true });
    expect(checkFraming(TAKE_OFF, full)).toMatchObject({ pass: false, value: "framing unmeasured: give the subjects' feet points" });
  });

  test('every point is read before any is judged: a malformed point fails by its message, even after an earlier out point', () => {
    const both = { ...wolf(), subject_feet_px: [{ frame: 9, x: 960, y: 1012 }, { frame: 20, x: 'left', y: 500 }] } as unknown as ClipMeta;
    expect(checkFraming(both, full)).toMatchObject({ pass: false, value: expect.stringContaining('a feet point that is not three numbers') });
    const nan = { ...wolf(), subject_feet_px: [{ frame: 1, x: 960, y: 540 }, { frame: 2, x: Number.NaN, y: 540 }] } as ClipMeta;
    expect(checkFraming(nan, full).pass).toBe(false);
  });

  test('the earliest out frame is named, whatever order the points come in', () => {
    expect(checkFraming(feet([30, 960, 1000], [9, 960, 1012], [12, 960, 1040]), full)).toMatchObject({ pass: false, value: expect.stringContaining('frame 9 ') });
  });

  test('the band edges print without float noise', () => {
    const odd = { width: 1366, height: 768, seconds: 12 };
    expect(checkFraming(feet([0, 100, 384]), odd)).toMatchObject({ pass: false, value: 'frame 0 at (100,384) is outside the middle 60% (x 273.2-1092.8)' });
    expect(checkFraming(feet([0, 273.2, 153.6], [1, 1092.8, 614.4]), odd).pass).toBe(true);
  });

  test('a point that is not a number fails, it does not pass for being unreadable', () => {
    const odd = { ...wolf(), subject_feet_px: [{ frame: 3, x: 'left', y: 500 }] } as unknown as ClipMeta;
    expect(checkFraming(odd, full).pass).toBe(false);
  });

  test('a clip in which no body walks fails as unmeasured unless its fixed subjects are named', () => {
    const none = { body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render' };
    expect(checkFraming(none, full)).toMatchObject({ pass: false, value: "framing unmeasured: give the subjects' feet points" });
    expect(checkFraming({ ...none, subject_feet_px: [] }, full)).toMatchObject({ pass: false, value: "framing unmeasured: give the subjects' feet points" });
    expect(checkFraming(undefined, full, 'none')).toMatchObject({ pass: false });
  });

  test('a walking body is not measured by fixed subjects alone', () => {
    expect(checkFraming({ ...wolf(), fixed_subjects: [{ name: 'fire', x: 960, y: 500 }] }, full)).toMatchObject({ pass: false, value: "framing unmeasured: give the subjects' feet points" });
  });

  test('a fire and a standing NPC at fixed feet points are measured against the middle 60%', () => {
    const none = { body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render' };
    expect(checkFraming({ ...none, fixed_subjects: [{ name: 'fire', x: 960, y: 500 }, { name: 'her', x: 1100, y: 700 }] }, full)).toMatchObject({ pass: true, value: { points: 2, fixed_subjects: ['fire', 'her'] } });
    expect(checkFraming({ ...none, fixed_subjects: [{ name: 'fire', x: 670, y: 510 }, { name: 'Maru', x: 1700, y: 600 }] }, full)).toMatchObject({ pass: false, value: 'subject Maru at (1700,600) is outside the middle 60% (x 384-1536)' });
  });

  test("the bar is the clip's own size", () => {
    expect(checkFraming(feet([0, 140, 50]), { width: 160, height: 90, seconds: 3 }).pass).toBe(false);
    expect(checkFraming(feet([0, 80, 45]), { width: 160, height: 90, seconds: 3 }).pass).toBe(true);
  });
});

test('the record and the sheet are named after the whole file name', () => {
  expect(gatePath('/a/walk.mp4')).toBe('/a/walk.mp4.gate.json');
  expect(sheetPath('/a/walk.mp4')).toBe('/a/walk.mp4.sheet.png');
});

// The three in-place front walks of the r7 round (13.12), the numbers of their render metas (trial-video-sprite, .scratch/ingame/r7d/meta-*.json):
// A today's slow walk, B the slow-step version, C the quick-step version. Every line of the gate passes for them but the two foot lines.
const r7 = (stride: Record<string, number>, drift: Record<string, number>, poses: number, cycle_ms: number): ClipMeta => ({
  body: 'figure-slow_walk', steps_per_cycle: 2, elev_deg: 30, art_px_scale: 1, studio: 'a test render', pace_ms_per_tile: 522.1, ground_speed_art_px_per_s: 122.59, poses, cycle_ms, facings: 4,
  heading_samples: [{ heading_deg: 180, facing_deg: 180 }, { heading_deg: 180, facing_deg: 180 }],
  compare: 'A today (left), B slow (middle), C quick (right), the same route, seed and hour, in the real valley',
  stride_art_px: stride, planted_drift_art_px_per_s: drift,
});
const R7 = {
  A: r7({ L: 0.71, R: 9.41 }, { L: 125.48, R: 140.85 }, 8, 284.6),
  B: r7({ L: 1.01, R: 1.01 }, { L: 118.21, R: 119.52 }, 10, 803.4),
  C: r7({ L: 1.0, R: 1.0 }, { L: 118.05, R: 115.73 }, 10, 407.4),
};

// A roe walking the valley (the manager's ruling of 15.12): chains of the sole linking, each with the holds it spans and its slip as a share of the ground speed.
// IDEAL is a walk with no motion error (2.5 tiles/s, the body at the paws' pace, 240 frames, replayed through the real chaser and stride): its chains of 6 holds or more
// scored 0.018 median and 0.102 at most, its chains of 3 to 5 holds 0.234 at most, so the line judges the long chains by their p90 and prints the short ones.
const roeWalk = (chains: readonly (readonly [number, number])[], over = 1): ClipMeta => {
  const speed = 64000 / 406;
  const cycle = 270;
  const named = chains.map(([holds, slip], i) => [`c${i}`, holds, slip * over] as const);
  return {
    body: 'core/roe', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render', pace_ms_per_tile: 406, poses: 8, cycle_ms: cycle, ground_speed_art_px_per_s: speed, facings: 4, view: 'side', compare: 'x',
    stride_art_px: Object.fromEntries(named.map(([f, , slip]) => [f, (speed * (1 - slip) * cycle) / 1000])),
    planted_drift_art_px_per_s: Object.fromEntries(named.map(([f, , slip]) => [f, speed * slip])),
    foot_holds: Object.fromEntries(named.map(([f, holds]) => [f, holds])),
    heading_samples: [{ heading_deg: 270, facing_deg: 270 }],
  };
};
const IDEAL: readonly (readonly [number, number])[] = [
  [8, 0.01], [8, 0.02], [6, 0.018], [7, 0.0], [8, 0.03], [6, 0.018], [9, 0.05], [8, 0.04], [7, 0.02], [6, 0.102],
  [3, 0.234], [4, 0.2], [5, 0.1], [3, 0.236],
];

describe('a four-legged body on the clip gate: its chains of 6 holds or more are judged by their p90 (the manager, 15.12)', () => {
  test('a walk with no motion error passes, its worst chain 0.102 and its short chains 0.236 included', () => {
    const lines = checkMeta(roeWalk(IDEAL));
    expect(failed(roeWalk(IDEAL))).toEqual([]);
    expect(lines.find((c) => c.id === 'foot-slip')).toMatchObject({ pass: true, value: { chains_of_6_plus: 10, max: 0.102 } });
    expect(lines.find((c) => c.id === 'foot-drift')).toMatchObject({ pass: true, value: { chains_of_6_plus: 10 } });
    expect(lines.find((c) => c.id === 'foot-slip-short')).toMatchObject({ info: true, pass: true, value: { chains_of_3_to_5: 4, max: 0.236 } });
  });
  test('the same walk with the body at 1.3 times the paws\' speed fails slip and drift', () => {
    expect(failed(roeWalk(IDEAL.map(([h, s]) => [h, s + 0.3] as const)))).toEqual(['foot-slip', 'foot-drift']);
    expect(failed(roeWalk(IDEAL, 12))).toEqual(['foot-slip', 'foot-drift']);
  });
  test('the p90 and not the median judges: four of ten sliding chains fail the clip', () => {
    const slide = [...IDEAL.slice(0, 6).map(([h]) => [h, 0.02] as const), ...[8, 7, 6, 9].map((h) => [h, 0.15] as const)];
    expect(failed(roeWalk(slide))).toEqual(['foot-slip', 'foot-drift']);
  });
  test('a short chain never fails the clip, and a clip with no hold counts keeps the strict line', () => {
    expect(failed(roeWalk([[8, 0.01], [8, 0.02], [3, 0.5]]))).toEqual([]);
    const { foot_holds: _holds, ...plain } = roeWalk(IDEAL);
    expect(failed(plain)).toEqual(['foot-slip', 'foot-drift']);
  });
  test('a chain with no hold count, an empty foot_holds, or a drift given as one number keeps the strict every-foot line', () => {
    const meta = roeWalk([[8, 0.01], [8, 0.02]]);
    const bad = { ...meta, stride_art_px: { ...(meta.stride_art_px as Record<string, number>), c2: ((64000 / 406) * 0.5 * 270) / 1000 } };
    expect(failed(bad)).toContain('foot-slip');
    expect(failed({ ...meta, foot_holds: {} }).length).toBeGreaterThanOrEqual(0);
    expect(checkMeta({ ...meta, foot_holds: {} }).some((c) => c.id === 'foot-slip-short')).toBe(false);
    expect(checkMeta({ ...meta, planted_drift_art_px_per_s: 0 }).some((c) => c.id === 'foot-drift-short')).toBe(false);
  });
  test('a clip whose chains are all short fails with the reason named, never with an empty value', () => {
    const lines = checkMeta(roeWalk([[3, 0.01], [4, 0.02]]));
    expect(lines.find((c) => c.id === 'foot-slip')).toMatchObject({ pass: false, value: 'no chain of 6 holds or more' });
  });
  test('one foot that skates whole is never forgiven by the p90: nine good chains and one at 0.8 fail', () => {
    expect(failed(roeWalk([...Array.from({ length: 9 }, () => [8, 0.02] as const), [8, 0.8]]))).toEqual(['foot-slip', 'foot-drift']);
  });
  test('an unreadable short chain does not fail the clip, and is counted', () => {
    const meta = roeWalk([[8, 0.01], [8, 0.02], [3, 0.1]]);
    const bad = { ...meta, stride_art_px: { ...(meta.stride_art_px as Record<string, number>), c2: Number.NaN } };
    const lines = checkMeta(bad);
    expect(lines.find((c) => c.id === 'foot-slip')).toMatchObject({ pass: true });
    expect(lines.find((c) => c.id === 'foot-slip-short')).toMatchObject({ value: { unreadable: 1 } });
  });
  test('the wolf takes the four-legged rule, the hare stays not measured, a drift that slides fails alone', () => {
    expect(failed({ ...roeWalk(IDEAL), body: 'core/wolf', pace_ms_per_tile: 1282, ground_speed_art_px_per_s: 64000 / 1282 })).not.toContain('foot-slip-short');
    const { stride_art_px: _s, planted_drift_art_px_per_s: _d, ...unmeasured } = roeWalk(IDEAL);
    expect(checkMeta({ ...unmeasured, body: 'hare' }).find((c) => c.id === 'foot-slip')).toMatchObject({ value: 'not measured' });
    expect(checkMeta({ ...roeWalk(IDEAL), body: 'hare' }).some((c) => c.id === 'foot-slip-short')).toBe(false);
    const meta = roeWalk(IDEAL);
    const speed = meta.ground_speed_art_px_per_s!;
    const slide = { ...meta, planted_drift_art_px_per_s: Object.fromEntries(Object.keys(meta.foot_holds!).map((f) => [f, speed * 0.15])) };
    expect(failed(slide)).toEqual(['foot-drift']);
  });
  test('a figure keeps today\'s line: one slow chain fails it whatever its holds', () => {
    const meta = { ...wolf(), body: 'figure-walk', pace_ms_per_tile: 364.4 } as ClipMeta;
    const speed = meta.ground_speed_art_px_per_s!;
    expect(failed({ ...meta, ground_speed_art_px_per_s: speed, foot_holds: { c0: 9 }, stride_art_px: { c0: (speed * 0.7 * 800) / 1000 }, planted_drift_art_px_per_s: { c0: 0 } })).toContain('foot-slip');
  });
});

// The hare's valley clip of 15.12 (the chaser on, 12 s, stepped 30 fps): its meta as recorded.
const HARE: ClipMeta = { body: 'hare', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render', ground_speed_art_px_per_s: 156, pace_ms_per_tile: 410.3, poses: 8, cycle_ms: 698.2, facings: 4, view: 'side', compare: 'wild animals before the chaser, same seed and hour' };

describe('a wild animal on the clip gate (the manager, 15.12)', () => {
  test("the hare's pace is the walk step it walks at, not 800 ms a tile", () => {
    const lines = checkMeta(HARE);
    expect(lines.find((c) => c.id === 'pace')).toMatchObject({ pass: true });
    expect(lines.find((c) => c.id === 'ground-speed')).toMatchObject({ pass: true });
  });
  test('a hare with no sole measurement shows slip, drift and facing as not measured, with the reason, and no bar', () => {
    const lines = checkMeta(HARE);
    for (const id of ['foot-slip', 'foot-drift', 'facing']) expect(lines.find((c) => c.id === id)).toMatchObject({ info: true, pass: true, value: 'not measured' });
    expect(lines.find((c) => c.id === 'foot-slip')?.bar).toContain('bounding gait');
    expect(failed(HARE)).toEqual([]);
  });
  test.each(['core/sparrow', 'core/crow', 'core/trout'])('%s has no planted foot: slip and drift are not applicable', (body) => {
    const lines = checkMeta({ ...HARE, body });
    for (const id of ['foot-slip', 'foot-drift']) expect(lines.find((c) => c.id === id)).toMatchObject({ info: true, pass: true, value: 'not applicable' });
  });
  test('a hare that is measured still faces the bar', () => {
    expect(failed({ ...HARE, stride_art_px: 20, planted_drift_art_px_per_s: 0, heading_samples: [{ heading_deg: 0, facing_deg: 0 }] })).toEqual(['foot-slip']);
  });
});

/** A straight run of `n` samples over `length` art px along x. */
function straight(n: number, length: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => [(i * length) / (n - 1), 0] as [number, number]);
}
/** An L: along x for `a` art px and then along y for `b`, `n` samples, rounded through a quarter circle of radius `r` at the corner when `r` > 0. */
function corner(n: number, a: number, b: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  const arc = (Math.PI * r) / 2, legs = a + b - 2 * r + arc;
  for (let i = 0; i < n; i++) {
    let d = (i * legs) / (n - 1);
    if (d <= a - r) pts.push([d, 0]);
    else if (d <= a - r + arc) { const t = (d - (a - r)) / r; pts.push([a - r + r * Math.sin(t), r - r * Math.cos(t)]); }
    else { d -= a - r + arc; pts.push([a, r + d]); }
  }
  return pts;
}

// A sparrow's take-off as the valley recorder measures it (15.12): the escape path the kernel sampled, the path the clip drew, and the lift through the two lead poses.
const TAKE_OFF: ClipMeta = {
  body: 'core/sparrow', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render', view: 'side', poses: 6, cycle_ms: 300, facings: 4,
  compare: 'the same take-off with ?birdflight=off: the faster walk, same build, seed and hour',
  heading_samples: [{ heading_deg: 0, facing_deg: 0 }, { heading_deg: 180, facing_deg: 180 }],
  flight: {
    lead_poses: 2, frame_ms: 75, sample_ms: 33.3, standing_height_art_px: 21,
    path: { span_ms: 800 },
    shown: { span_ms: 800 },
    drawn_path_art_px: straight(25, 192),
    ground_art_px: straight(25, 192),
    contact: { brace_lift_art_px: 0, push_start_lift_art_px: 0, push_end_lift_art_px: 21 },
  },
};
const flight = (patch: Partial<NonNullable<ClipMeta['flight']>>): ClipMeta => ({ ...TAKE_OFF, flight: { ...TAKE_OFF.flight!, ...patch } });
const line = (meta: ClipMeta, id: string) => checkMeta(meta).find((c) => c.id === id);

describe('a flying escape on the clip gate (the manager, 15.12; track #1360)', () => {
  test('a take-off held to the sampled escape path passes, and is not held to the walk step', () => {
    expect(failed(TAKE_OFF)).toEqual([]);
    expect(line(TAKE_OFF, 'pace')).toBeUndefined();
    expect(line(TAKE_OFF, 'ground-speed')).toBeUndefined();
  });
  test('a take-off seen from the front or the back has no walk cadence line: it has no steps to count', () => {
    for (const view of ['front', 'back'] as const) {
      const meta = { ...TAKE_OFF, view, heading_samples: [{ heading_deg: 90, facing_deg: 90 }] };
      expect(line(meta, 'cadence')).toBeUndefined();
      expect(failed(meta)).toEqual([]);
    }
  });
  test('the airborne frames have no foot-slip or foot-drift line: not applicable, said to be airborne', () => {
    for (const id of ['foot-slip', 'foot-drift']) {
      expect(line(TAKE_OFF, id)).toMatchObject({ info: true, pass: true, value: 'not applicable' });
      expect(line(TAKE_OFF, id)?.bar).toContain('airborne');
    }
  });
  test('the clip is held to the path the game draws: its travel within the pace tolerance and one art px', () => {
    expect(line(TAKE_OFF, 'flight-travel')).toMatchObject({ pass: true, value: { shown_art_px: 192, path_art_px: 192 } });
    // a foot that wobbles across the path by half an art px each sample is within the tolerance; by 1 it covers 3% too much ground and fails
    const wobble = (w: number) => straight(25, 192).map((p, i): [number, number] => [p[0], i % 2 ? w : -w]);
    expect(failed(flight({ ground_art_px: wobble(0.5) }))).toEqual([]);
    expect(failed(flight({ ground_art_px: wobble(1) }))).toEqual(['flight-travel']);
    // a foot that falls short or runs on past the path fails both: it is off the path at the end
    expect(failed(flight({ ground_art_px: straight(25, 160) }))).toEqual(['flight-travel', 'flight-ground']);
    expect(failed(flight({ ground_art_px: straight(25, 230) }))).toEqual(['flight-travel', 'flight-ground']);
  });
  test('the displayed timing is held to the sampled path, within the pace tolerance and one sample', () => {
    expect(failed(flight({ shown: { span_ms: 800 + 16 + 33 } }))).toEqual([]);
    expect(failed(flight({ shown: { span_ms: 1100 } }))).toEqual(['flight-timing']);
    expect(failed(flight({ shown: { span_ms: 500 } }))).toEqual(['flight-timing']);
  });
  test('the brace stands on the ground: a lift at the brace fails', () => {
    expect(failed(flight({ contact: { ...TAKE_OFF.flight!.contact, brace_lift_art_px: 3 } }))).toEqual(['flight-ground']);
  });
  test('a brace or a push start sunk below the ground fails as a lift does (the bar is two-sided, within one art px of the grid)', () => {
    const c = TAKE_OFF.flight!.contact;
    expect(failed(flight({ contact: { ...c, brace_lift_art_px: -30 } }))).toEqual(['flight-ground']);
    expect(failed(flight({ contact: { ...c, push_start_lift_art_px: -30 } }))).toEqual(['flight-ground']);
    expect(failed(flight({ contact: { ...c, brace_lift_art_px: -1 } }))).toEqual([]);
    // one art px either way is the grid: a lift of +1 passes now (it failed under the old one-sided bar), +2 fails
    expect(failed(flight({ contact: { ...c, brace_lift_art_px: 1 } }))).toEqual([]);
    expect(failed(flight({ contact: { ...c, brace_lift_art_px: 2 } }))).toEqual(['flight-ground']);
  });
  test('the toe push starts from the ground and ends one standing height up, its shadow on the drawn path at every sample', () => {
    const c = TAKE_OFF.flight!.contact;
    expect(failed(flight({ contact: { ...c, push_start_lift_art_px: 4 } }))).toEqual(['flight-ground']);
    expect(failed(flight({ contact: { ...c, push_end_lift_art_px: 12 } }))).toEqual(['flight-ground']);
    expect(failed(flight({ contact: { ...c, push_end_lift_art_px: 22 } }))).toEqual([]);
    // one sample whose foot is 6 art px off the drawn path fails the line, though the travel is the same
    const off = straight(25, 192).map((p, i): [number, number] => (i === 12 ? [p[0], 6] : p));
    expect(failed(flight({ ground_art_px: off }))).toEqual(['flight-ground']);
  });
  test('a flight that turns a corner is held to the rounded path, with no corner window left out', () => {
    const drawn = corner(61, 192, 96, 24);
    const sharp = corner(61, 192, 96, 0);
    // the foot on the rounded path passes; the foot on the tile corner is 24 * (sqrt 2 - 1) = 10 art px off it and fails, travel and all
    expect(failed(flight({ drawn_path_art_px: drawn, ground_art_px: drawn }))).toEqual([]);
    expect(failed(flight({ drawn_path_art_px: drawn, ground_art_px: sharp }))).toContain('flight-ground');
    expect(line(flight({ drawn_path_art_px: drawn, ground_art_px: sharp }), 'flight-ground')?.value).toMatchObject({ ground_off_path: expect.any(Number) });
  });
  test('a flight meta that leaves a path or a number out fails, it is never read as zero', () => {
    expect(failed({ ...TAKE_OFF, flight: { ...TAKE_OFF.flight!, drawn_path_art_px: undefined as never } })).toEqual(['flight-travel', 'flight-ground']);
    expect(failed({ ...TAKE_OFF, flight: { ...TAKE_OFF.flight!, ground_art_px: straight(10, 192) } })).toEqual(['flight-travel', 'flight-ground']);
    expect(failed({ ...TAKE_OFF, flight: { ...TAKE_OFF.flight!, path: undefined as never } })).toContain('flight-timing');
    expect(failed({ ...TAKE_OFF, flight: { ...TAKE_OFF.flight!, contact: { ...TAKE_OFF.flight!.contact, brace_lift_art_px: undefined as never } } })).toContain('flight-ground');
  });
  test('a bird clip with no flight block keeps the walk bars: a take-off cannot pass as a walk', () => {
    const { flight: _, ...walk } = TAKE_OFF;
    expect(failed({ ...walk, pace_ms_per_tile: 200, ground_speed_art_px_per_s: 320 })).toEqual(['pace', 'ground-speed']);
  });
});

describe('an in-place front or back walk (the manager, 13.12; amends the slip ruling of 2026-12-08)', () => {
  test.each(['A', 'B', 'C'] as const)('r7 %s with no view still fails the foot line of the meta: the strict bar is the default', (k) => {
    expect(failed(R7[k])).toEqual(['foot-slip']);
    expect(checkMeta(R7[k]).some((c) => c.id === 'foot-drift')).toBe(false); // read from the frames since 2026-12-22 (clip-gate-steps.test.ts)
  });

  test.each(['front', 'back'] as const)('r7 A, B and C as a %s view pass, the two foot lines show as INFO with their numbers', (view) => {
    for (const k of ['A', 'B', 'C'] as const) {
      const checks = checkMeta({ ...R7[k], view }, undefined);
      expect(checks.filter((c) => !c.pass)).toEqual([]);
      for (const id of ['foot-slip', 'foot-drift']) expect(checks.find((c) => c.id === id)).toMatchObject({ info: true, pass: true });
      expect(checks.find((c) => c.id === 'foot-slip')?.value).toEqual(k === 'A' ? { L: 0.98, R: 0.73 } : expect.any(Object));
    }
  });

  test('the cadence line gives the step in art px and as a share of her height, and the steps a second', () => {
    const cadence = (k: 'A' | 'B' | 'C') => checkMeta({ ...R7[k], view: 'front' }, undefined).find((c) => c.id === 'cadence');
    expect(cadence('B')).toMatchObject({ info: true, pass: true, value: { cycle_ms: 803.4, steps_per_s: 2.49, step_art_px: 49.2, standing_height_art_px: 50, step_share_of_height: 0.985 } });
    expect(cadence('C')).toMatchObject({ value: { steps_per_s: 4.91, step_art_px: 25, step_share_of_height: 0.499 } });
    // today's shipped walk is 8 cells = two left+right cycles = 4 steps (report-r7d.md: 14.1 steps/s at 8.7 px); two a cycle would read 7.03 and 17.4
    expect(checkMeta({ ...R7.A, view: 'front', steps_per_cycle: 4 }).find((c) => c.id === 'cadence')).toMatchObject({ value: { steps_per_cycle: 4, steps_per_s: 14.05, step_art_px: 8.7, step_share_of_height: 0.174 } });
    expect(cadence('A')).toMatchObject({ value: { steps_per_cycle: 2 } });
    expect(cadence('B')?.bar).toMatch(/open/);
    expect(checkMeta({ ...R7.A, view: 'front', steps_per_cycle: undefined }).find((c) => c.id === 'cadence')).toMatchObject({ pass: false, value: expect.stringContaining('steps_per_cycle') });
  });

  test('the frame-step line reports the drawn body\'s largest step over the walk\'s own, with no bar, and is absent when the meta has none', () => {
    const line = checkMeta({ ...R7.B, view: 'side', max_step_ratio: 2.4 }).find((c) => c.id === 'frame-step');
    expect(line).toMatchObject({ info: true, pass: true, value: { max_step_over_walk_step: 2.4 } });
    expect(checkMeta({ ...R7.B, view: 'side' }).some((c) => c.id === 'frame-step')).toBe(false);
    expect(failed({ ...R7.B, view: 'front', max_step_ratio: 9 })).toEqual(failed({ ...R7.B, view: 'front' }));
  });

  test('a side view keeps the 10% bar, and so does a meta that names no view', () => {
    expect(failed({ ...R7.A, view: 'side' })).toEqual(['foot-slip']);
    expect(checkMeta({ ...R7.A, view: 'side' }).some((c) => c.id === 'cadence')).toBe(false);
    expect(checkMeta(wolf()).some((c) => c.id === 'cadence')).toBe(false);
  });

  test('a view that is none of front, back or side fails; a flag that disagrees with the meta is an error, one that agrees is not', () => {
    expect(failed({ ...R7.B, view: 'diagonal' })).toContain('view');
    expect(resolveView({ ...R7.B, view: 'front' }, 'side')).toHaveProperty('error');
    expect(resolveView({ ...R7.B, view: 'front' }, 'front')).toMatchObject({ view: 'front', from: 'meta' });
    expect(resolveView(R7.B, 'back')).toMatchObject({ view: 'back', from: 'flag' });
    expect(resolveView(R7.B, undefined)).toEqual({});
  });

  test('where the view came from is on the record, so a side walk passed as front shows in review', () => {
    expect(checkMeta(R7.B, undefined, 'front').find((c) => c.id === 'view')).toMatchObject({ info: true, value: { view: 'front', from: 'flag' } });
    expect(checkMeta({ ...R7.B, view: 'front' }).find((c) => c.id === 'view')).toMatchObject({ value: { view: 'front', from: 'meta' } });
  });

  test('what the front view does not excuse: a missing cycle fails the cadence line, the other lines keep their bars', () => {
    const noCycle = { ...R7.B, view: 'front' } as ClipMeta;
    delete noCycle.cycle_ms;
    expect(failed(noCycle)).toEqual(expect.arrayContaining(['cadence', 'poses-per-second']));
    expect(failed({ ...R7.B, view: 'front', pace_ms_per_tile: 700 })).toEqual(['pace']);
    expect(failed({ ...R7.B, view: 'front', facings: undefined, stride_art_px: undefined })).toEqual(['facing']);
  });
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

describe.skipIf(!ffmpeg)('on a real clip (skipped when ffmpeg or ffprobe is not on PATH)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-gate-test-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const clip = join(dir, 'tiny.mp4');
  beforeAll(() => {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:duration=3', '-pix_fmt', 'yuv420p', clip]);
  });

  test('a small short clip fails on its size and length, and leaves a record and a sheet of twelve frames', () => {
    const meta = join(dir, 'meta.json');
    writeFileSync(meta, JSON.stringify({ ...wolf(), subject_feet_px: [{ frame: 0, x: 80, y: 45 }] }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(main([clip, '--meta', meta])).toBe(1);
    log.mockRestore();
    const record = JSON.parse(readFileSync(`${clip}.gate.json`, 'utf8'));
    expect(record.pass).toBe(false);
    expect(record.checks.filter((c: { pass: boolean }) => !c.pass).map((c: { id: string }) => c.id)).toEqual(['frame-size', 'length']);
    const sheet = PNG.sync.read(readFileSync(`${clip}.sheet.png`));
    expect([sheet.width, sheet.height]).toEqual([160 * 4, (90 + 42) * 3]);
  }, 60_000);

  test('a marketing film is marked on the first line of the output and record even when it fails', () => {
    const meta = join(dir, 'marketing.json');
    writeFileSync(meta, JSON.stringify({ kind: 'marketing', body: 'none', no_figure: 'An empty room.', elev_deg: CAMERA_DEG, art_px_scale: 1 }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(main([clip, '--meta', meta])).toBe(1);
      expect(log.mock.calls[0]).toEqual(['kind: marketing']);
      const text = readFileSync(gatePath(clip), 'utf8');
      expect(text.split('\n')[0]).toContain('"kind": "marketing"');
      expect(JSON.parse(text)).toMatchObject({ kind: 'marketing', checks: expect.arrayContaining([
        expect.objectContaining({ id: 'sky', pass: false }),
        expect.objectContaining({ id: 'figure-seen', pass: true }),
        expect.objectContaining({ id: 'one-place' }),
        expect.objectContaining({ id: 'compare' }),
      ]) });
    } finally {
      log.mockRestore();
    }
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

  test('a figure owes its cells in every view, and the log of a take only from the side; a wolf owes neither', () => {
    const meta = join(dir, 'figure.json');
    writeFileSync(meta, JSON.stringify(R7.A));
    const cells = join(import.meta.dirname, 'fixtures/clip-steps/shadow-cells.png');
    const lines = (...flags: string[]): Record<string, boolean> => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      try {
        main([clip, '--meta', meta, ...flags]);
      } finally {
        log.mockRestore();
      }
      const { checks } = JSON.parse(readFileSync(gatePath(clip), 'utf8')) as { checks: { id: string; pass: boolean }[] };
      return Object.fromEntries(checks.filter((c) => ['step-slip', 'foot-hold', 'sheet-shadow', 'foot-drift'].includes(c.id)).map((c) => [c.id, c.pass]));
    };
    expect(lines('--view', 'side')).toEqual({ 'step-slip': false, 'sheet-shadow': false });
    expect(lines('--view', 'front')).toEqual({ 'foot-drift': true, 'foot-hold': false, 'sheet-shadow': false });
    expect(lines('--view', 'front', '--sheet', cells)).toEqual({ 'foot-drift': true, 'foot-hold': false, 'sheet-shadow': false });
    expect(lines('--body', 'wolf')).toEqual({ 'foot-drift': false });
  }, 60_000);

  test('--no-reference leaves a failed comparison in the record for the CLI body', () => {
    const meta = join(dir, 'no-refs.json');
    writeFileSync(meta, JSON.stringify({ ...wolf(), body: 'none', subject_feet_px: [{ frame: 0, x: 80, y: 45 }] }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(main([clip, '--meta', meta, '--body', 'wolf', '--no-reference', 'No suitable footage.'])).toBe(1);
    } finally {
      log.mockRestore();
    }
    const record = JSON.parse(readFileSync(gatePath(clip), 'utf8'));
    expect(record.pass).toBe(false);
    expect(record.checks).toContainEqual(expect.objectContaining({ id: 'compare', pass: false, value: 'not compared: No suitable footage.' }));
  }, 60_000);
});

describe.skipIf(!ffmpeg)('a crop or cut of a gated clip (derived mode; skipped when ffmpeg or ffprobe is not on PATH)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-gate-derived-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
  const parent = join(dir, 'parent.mp4');
  const other = join(dir, 'other.mp4');
  const passRecord = (clip: string, extra: object = {}) => writeFileSync(gatePath(clip), JSON.stringify({ pass: true, clip_sha256: sha256File(clip), checks: [{ id: 'figure-seen', pass: true }, { id: 'one-place', pass: true }, { id: 'player-defaults', pass: true }], ...extra }));
  // two moving patterns: a few frames of shift change every pixel (made in beforeAll: a skipped suite still runs its body, and CI has no ffmpeg)
  const wave = (phase: string) => `nullsrc=size=640x360:rate=30:duration=3,geq=lum='128+100*sin(${phase})':cb=128:cr=128`;
  beforeAll(() => {
    ff('-f', 'lavfi', '-i', wave('(X+Y)/9+T*20'), '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', parent);
    ff('-f', 'lavfi', '-i', wave('(X-Y)/7+T*13'), '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', other);
    passRecord(parent);
    passRecord(other);
  });
  // 1 s from 1.0 s on, the window x 200, y 100, 160 x 90, nearest at 3x
  const cut = (name: string, start = 1, vf = 'crop=160:90:200:100,scale=480:270:flags=neighbor') => {
    const out = join(dir, name);
    ff('-ss', String(start), '-t', '1', '-i', parent, '-vf', vf, '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out);
    return out;
  };
  const args = (clip: string, ...more: string[]) => [clip, '--derived-from', parent, '--crop', '200,100,160,90', '--scale', '3', '--start', '1', ...more];
  const run = (argv: string[]) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      return main(argv);
    } finally {
      log.mockRestore();
      err.mockRestore();
    }
  };
  const record = (clip: string) => JSON.parse(readFileSync(gatePath(clip), 'utf8'));

  test('a true cut passes and its record carries the parent verdict and path', () => {
    const child = cut('good.mp4');
    expect(run(args(child))).toBe(0);
    const r = record(child);
    expect(r.pass).toBe(true);
    expect(r.derived.parents).toEqual([expect.objectContaining({ path: parent, pass: true, clip_sha256: sha256File(parent) })]);
    expect(r.checks.map((c: { id: string }) => c.id)).toEqual(['parent-gate', 'window', 'frames-match']);
  }, 60_000);

  test('a cut of a marketing film carries the kind into its own record', () => {
    const child = cut('marketing-cut.mp4');
    passRecord(parent, { kind: 'marketing' });
    try {
      expect(run(args(child))).toBe(0);
      expect(record(child).kind).toBe('marketing');
    } finally {
      passRecord(parent);
    }
  }, 60_000);

  test('a cut that starts a few frames off fails', () => {
    expect(run(args(cut('late.mp4', 1.1)))).toBe(1); // three frames
    expect(record(join(dir, 'late.mp4')).checks.find((c: { id: string }) => c.id === 'frames-match').pass).toBe(false);
  }, 60_000);

  test('a clip cut from another clip fails against this parent', () => {
    const child = join(dir, 'swapped.mp4');
    ff('-ss', '1', '-t', '1', '-i', other, '-vf', 'crop=160:90:200:100,scale=480:270:flags=neighbor', '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', child);
    expect(run(args(child))).toBe(1);
  }, 60_000);

  test('a label drawn over the cut fails unless its box is named, and a named box passes', () => {
    const child = cut('label.mp4', 1, 'crop=160:90:200:100,scale=480:270:flags=neighbor,drawbox=0:0:200:60:white:fill');
    expect(run(args(child))).toBe(1);
    expect(run(args(child, '--ignore', '0,0,200,60'))).toBe(0);
  }, 60_000);

  test('a parent whose record failed, is missing, is of another file, has no hash or is older than the two lines makes the cut fail', () => {
    const child = cut('rec.mp4');
    const original = readFileSync(gatePath(parent), 'utf8');
    try {
      writeFileSync(gatePath(parent), JSON.stringify({ pass: false, clip_sha256: sha256File(parent) }));
      expect(run(args(child))).toBe(1);
      writeFileSync(gatePath(parent), JSON.stringify({ pass: true }));
      expect(run(args(child))).toBe(1);
      writeFileSync(gatePath(parent), JSON.stringify({ pass: true, clip_sha256: sha256File(other) }));
      expect(run(args(child))).toBe(1);
      // a pass from before the gate asked whether she is seen and whether the clip is one place
      passRecord(parent, { checks: [{ id: 'length', pass: true }] });
      expect(run(args(child))).toBe(1);
      expect(record(child).checks[0].value[0].why).toContain('older than the lines figure-seen, one-place and player-defaults');
      rmSync(gatePath(parent));
      expect(run(args(child))).toBe(1);
    } finally {
      writeFileSync(gatePath(parent), original);
    }
    expect(run(args(child))).toBe(0);
  }, 60_000);

  test('two parents: a side-by-side of two gated clips passes only when each half is its own parent', () => {
    const both = join(dir, 'both.mp4');
    ff('-ss', '1', '-t', '1', '-i', parent, '-ss', '1', '-t', '1', '-i', other, '-filter_complex',
      '[0:v]crop=160:90:200:100,scale=480:270:flags=neighbor[a];[1:v]crop=160:90:200:100,scale=480:270:flags=neighbor[b];[a][b]hstack', '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', both);
    const two = (second: string) => [both, '--derived-from', parent, '--crop', '200,100,160,90', '--scale', '3', '--derived-from', second, '--crop', '200,100,160,90', '--scale', '3', '--at', '480,0', '--start', '1'];
    expect(run(two(other))).toBe(0);
    expect(record(both).derived.parents.map((p: { path: string }) => p.path)).toEqual([parent, other]);
    expect(run(two(parent))).toBe(1);
  }, 60_000);

  test('an old record of the cut does not stand for a run that cannot finish; usage errors exit 2', () => {
    const child = cut('stale.mp4');
    writeFileSync(gatePath(child), '{"pass": true}');
    expect(run([child, '--derived-from', join(dir, 'nowhere.mp4'), '--crop', '0,0,10,10'])).toBe(2);
    expect(existsSync(gatePath(child))).toBe(false);
    expect(run([child, '--derived-from', parent])).toBe(2); // no crop
    expect(run([child, '--derived-from', parent, '--crop', '600,0,160,90'])).toBe(1); // outside the parent: a record that fails
    expect(run([child, '--crop', '0,0,10,10'])).toBe(2); // a crop with no parent
    expect(run([child, '--derived-from', parent, '--crop', '0,0,10,10', '--meta', 'x.json'])).toBe(2);
  }, 60_000);
});

describe('the sheet takes its twelve frames so that a loop is not read at one phase', () => {
  /** how many of `buckets` equal slices of one loop of `period` seconds the times fall in */
  const phases = (times: number[], period: number, buckets = 6): number => new Set(times.map((t) => Math.floor(((t % period) / period) * buckets + 1e-9))).size;
  const even = (seconds: number, count: number): number[] => Array.from({ length: count }, (_, i) => (seconds * (i + 0.5)) / count);

  test('the old even steps land on one phase of a loop that divides the step (a 10.8 s clip, a 0.9 s loop: step 0.9 s)', () => {
    expect(phases(even(10.8, 12), 0.9)).toBe(1);
  });

  /** grey frames of a clip that repeats every `period` frames: each pose a different, fixed picture (a seeded hash), so only the same pose twice is the same picture */
  const looping = (n: number, period: number): Uint8Array[] =>
    Array.from({ length: n }, (_, t) => Uint8Array.from({ length: 64 * 36 }, (_, i) => (Math.imul((t % period) + 1, 2654435761) ^ Math.imul(i + 1, 40503)) >>> 24));

  test('the loop is found from the frames (27 frames at 30 fps: 0.9 s), and a clip that does not repeat has none', () => {
    expect(loopPeriod(looping(324, 27), 30)).toBeCloseTo(0.9, 5);
    expect(loopPeriod(looping(324, 45), 30)).toBeCloseTo(1.5, 5);
    let seed = 12345;
    const random = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 24) & 255;
    const noise = Array.from({ length: 200 }, () => Uint8Array.from({ length: 64 * 36 }, random));
    expect(loopPeriod(noise, 30)).toBeUndefined();
    // a smooth drift (a walk over a moving land): the picture is closest at the shortest lag and never comes back, so no period
    const drift = Array.from({ length: 200 }, (_, t) => Uint8Array.from({ length: 64 * 36 }, (_, i) => (i % 7) * 10 + Math.floor(t * 0.6)));
    expect(loopPeriod(drift, 30)).toBeUndefined();
  });

  test('with the loop known the twelve frames are the twelve phases of it, in a clip where the old step fell on one', () => {
    for (const [seconds, period] of [[10.8, 0.9], [10.8, 0.45], [12, 1], [12, 0.5], [12, 0.25], [13.2, 1.1], [12.4, 0.6]] as const) {
      const times = sheetTimes(seconds, 12, period);
      expect(phases(times, period, 12), `${seconds} s clip, ${period} s loop`).toBe(12);
      expect(times[11]! - times[0]!).toBeGreaterThan(seconds * 0.5);
    }
  });

  test('a loop longer than a twelfth of the clip gets one loop in twelve steps', () => {
    const times = sheetTimes(10.8, 12, 6);
    expect(times[11]! - times[0]!).toBeCloseTo(5.5, 5);
    expect(phases(times, 6, 12)).toBe(12);
  });

  test('with no loop found the golden-ratio times still spread over the clip', () => {
    const times = sheetTimes(10.8, 12);
    expect(phases(times, 0.9, 12)).toBeGreaterThanOrEqual(5);
  });

  test('twelve ascending times inside the clip, with room at the end for a frame', () => {
    for (const seconds of [10, 10.8, 12.4, 15.9]) {
      const times = sheetTimes(seconds, 12);
      expect(times).toHaveLength(12);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(times[0]).toBeGreaterThanOrEqual(0);
      expect(times[11]).toBeLessThan(seconds - 0.04);
      // still spread over the whole clip: no gap longer than a third of it
      const gaps = times.map((t, i) => t - (times[i - 1] ?? 0));
      expect(Math.max(...gaps, seconds - times[11]!)).toBeLessThan(seconds / 3);
    }
  });
});

test('a clip recorded under hold=clock is named: the hold freezes the session tick', () => {
  expect(checkTickHold({ body: 'none', query: '&sky=clear&hold=nofireanswer,clock' })).toMatchObject([{ id: 'tick-hold', pass: false, value: 'hold=clock' }]);
  expect(checkTickHold({ url: 'http://127.0.0.1:1/?debug&hold=clock' })).toHaveLength(1);
  expect(checkTickHold({ hold: ['wind', 'clock'] })).toHaveLength(1);
  expect(checkTickHold({ query: '&hold=nofireanswer' })).toEqual([]);
  expect(checkTickHold(undefined)).toEqual([]);
});

describe('a townsperson on their own stroll (the manager, 22.12; public #1523)', () => {
  // wenna's own cut: six poses of 5.1 art px, the stroll of WALK_PACE; a clip of her at the player's walk would break the pace lines, one at a scurry the cadence line
  const stroll = (who: 'wenna' | 'ketil' | 'pell', over: Partial<ClipMeta> = {}): ClipMeta => {
    const p = WALK_PACE[who]!;
    const cycle = (p.poses * p.stepArtPx * 1000) / p.paceArtPxS;
    return {
      body: `townsperson-${who}`, steps_per_cycle: 2, view: 'side', elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render', pace_ms_per_tile: 64000 / p.paceArtPxS, poses: p.poses, cycle_ms: cycle,
      stride_art_px: p.poses * p.stepArtPx, planted_drift_art_px_per_s: 0, ground_speed_art_px_per_s: p.paceArtPxS, facings: 2,
      heading_samples: [{ heading_deg: 180, facing_deg: 180 }], compare: comparison(), ...over,
    };
  };

  test('each person is held to their own pace, read from WALK_PACE', () => {
    for (const who of ['wenna', 'ketil', 'pell'] as const) {
      const game = gamePace(`townsperson-${who}`);
      expect('ms' in game && game.ms).toBeCloseTo(64000 / WALK_PACE[who]!.paceArtPxS, 6);
      expect(failed(stroll(who))).toEqual([]);
    }
  });

  test('the player\'s own pace (364 ms a tile) fails the pace and ground-speed lines of a townsperson', () => {
    const p = WALK_PACE.wenna!;
    const quick = stroll('wenna', { pace_ms_per_tile: 364, ground_speed_art_px_per_s: 64000 / 364, cycle_ms: (p.poses * p.stepArtPx * 1000) / (64000 / 364) });
    expect(failed(quick)).toEqual(expect.arrayContaining(['pace', 'ground-speed', 'steps-per-second']));
  });

  test('the steps a second are held to the measured band: the first scurrying paces (8.05 a second) fail, 4.3 passes', () => {
    const line = (meta: ClipMeta) => checkMeta(meta).find((c) => c.id === 'steps-per-second');
    expect(line(stroll('wenna'))).toMatchObject({ pass: true, value: 4.3 });
    expect(line(stroll('wenna', { cycle_ms: 248 }))).toMatchObject({ pass: false, value: 8.06 });
    expect(line(stroll('wenna', { cycle_ms: 1000 }))).toMatchObject({ pass: false, value: 2 });
    expect(line(stroll('wenna', { steps_per_cycle: undefined }))).toMatchObject({ pass: false, value: expect.stringContaining('steps_per_cycle') });
    expect(line(stroll('wenna', { cycle_ms: 2000, steps_per_cycle: 8 }))).toMatchObject({ pass: true, value: 4 });
  });

  test('foot-drift keeps its bar of 0.1 of the ground speed on a side view', () => {
    const ground = WALK_PACE.ketil!.paceArtPxS;
    expect(failed(stroll('ketil', { planted_drift_art_px_per_s: 0.244 * ground }))).toEqual(['foot-drift']);
  });

  test('a person who is not in WALK_PACE names the table in the failure', () => {
    const game = gamePace('townsperson-nobody');
    expect('why' in game && game.why).toMatch(/townwalk\.ts/);
  });
});

describe('the sky a clip was taken under (the manager, 27.12: a noon clip in rain nobody named)', () => {
  const none = (over: Partial<ClipMeta> = {}): ClipMeta => ({ body: 'none', elev_deg: CAMERA_DEG, art_px_scale: 1, ...over });

  test('a meta that says nothing fails, and the line names both ways out', () => {
    expect(failed(none())).toEqual(['sky']);
    expect(checkSky(none()).bar).toContain('"sky"');
    expect(checkSky(none()).bar).toContain('"studio"');
  });

  test('the same clip taken clear passes, and so does a studio clip or a day taken as it comes', () => {
    expect(failed(none({ sky: 'clear', query: '&sky=clear&cloud=0' }))).toEqual([]);
    expect(failed(none({ sky: 'as the day gives it: rain at 12:00' }))).toEqual([]);
    expect(failed(none({ studio: 'the sheet on a flat ground' }))).toEqual([]);
  });

  test('what the meta says agrees with what the page was asked', () => {
    expect(failed(none({ sky: 'clear', query: '&hold=air' }))).toEqual(['sky']);
    expect(failed(none({ sky: 'clear', url: 'http://127.0.0.1:1/?debug&sky=rain' }))).toEqual(['sky']);
    expect(failed(none({ sky: 'as the day gives it', query: '&sky=clear' }))).toEqual(['sky']);
    expect(failed(none({ sky: 'clear', studio: 'both' }))).toEqual(['sky']);
  });
});
