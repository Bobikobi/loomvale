import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { type Check, checkMeta } from '../src/clip-gate';
import { STEP_SLID_MAX_ART_PX, type StepsToday, checkSteps, readCells, readSteps, soleOnItsRow } from '../src/clip-gate-steps';

const FIXTURES = join(import.meta.dirname, 'fixtures/clip-steps');
type Row = Parameters<typeof readSteps>[0][number];
type Tone = 'lit' | 'dark';

/** A sheet of `count` cells, 128 px each, filled by boxes `[x, y, w, h, tone]`. */
function sheetOf(count: number, boxes: (cell: number) => [number, number, number, number, Tone][], size = 128): PNG {
  const png = new PNG({ width: count * size, height: size });
  for (let n = 0; n < count; n++) for (const [x, y, w, h, tone] of boxes(n)) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
    const at = (j * png.width + n * size + i) * 4;
    png.data.fill(tone === 'lit' ? 200 : 20, at, at + 3);
    png.data[at + 3] = 255;
  }
  return png;
}

/** A run of 16 pictures, 64 art px a cycle: each foot stands for 6 pictures and goes back under the body by 4 px a picture, which is what the body covers in one. */
const PICTURE_PX = 4;
const run = sheetOf(16, (n) => {
  const at = n % 8;
  const leg: [number, number, number, number, Tone] = [56, 60, 8, 40, 'lit'];
  return at < 6 ? [leg, [70 - at * PICTURE_PX, 100, 14, 22, 'lit']] : [leg, [58, 96, 14, 14, 'lit']];
});

/** The log of that run: the body covers `1 + slide` of what its feet do, each picture up for `held` frames of `fps`. */
function take({ slide = 0, held = 2, fps = 60, frames = 260, left = false } = {}): Row[] {
  const px = (PICTURE_PX / held) * (1 + slide);
  const way = left ? -1 : 1;
  return Array.from({ length: frames }, (_, i) => ({ take: left ? 1 : 0, tex: 'core/base-kit:chars/human_jog_left', frame: String(Math.floor(i / held) % 16), flip: false,
    x: (1000 + way * i * px) / 4, dw: 32, ox: 0.5, bpx: 1000 + way * i * px, bpy: 0, speed: px * fps, moving: true }));
}
const meta16 = { poses: 16, cycle_ms: 545.45, ground_speed_art_px_per_s: 176, steps_per_cycle: 2 };
const slipLine = (rows: readonly object[], sheet = run): Check => checkSteps({ sheet, log: JSON.stringify({ rows }) }, { meta: { steps_per_cycle: 2 } }).find((c) => c.id === 'step-slip')!;
const worst = (c: Check): number => (c.value as { slip?: number; worst: number }).worst;

describe('step-slip: a planted foot against the step', () => {
  test('a foot that keeps its place passes, though each picture is held two frames', () => {
    const line = slipLine(take());
    expect(line.value).toMatchObject({ median: expect.closeTo(1 / 16, 2), worst: expect.closeTo(1 / 16, 2), of_it_slid: { median: 0, worst: 0 }, fps: 60 });
    expect(line.pass).toBe(true);
  });

  test.each([0.1, 0.2, 0.5, -0.1, -0.2, -0.5])('the same foot made to slide by %d of the ground speed fails', (slide) => {
    const line = slipLine(take({ slide }));
    expect(line.pass).toBe(false);
    expect((line.value as { of_it_slid: { median: number } }).of_it_slid.median).toBeGreaterThan(0.03);
  });

  test('the slip grows with the slide, which the drift speed it replaces did not', () => {
    const read = [0, 0.1, 0.2, 0.3].map((slide) => worst(slipLine(take({ slide }))));
    expect([...read].sort((a, b) => a - b)).toEqual(read);
    expect(new Set(read).size).toBe(4);
  });

  test('a picture held three frames is printed and holds no bar: the screen makes it, not the drawing', () => {
    expect(slipLine(take({ held: 3, frames: 400 }))).toMatchObject({ pass: true, value: { slid_art_px: { worst: expect.closeTo(0, 1) }, of_it_held: { median: expect.closeTo(1 / 12, 2) }, of_it_slid: { worst: expect.closeTo(0, 2) } } });
  });

  test.each([[1, true], [3, false]] as const)('one foot of the cycle drawn %d art px off its place passes: %s, though the median foot is still', (off, pass) => {
    const one = sheetOf(16, (n) => {
      const at = n % 8;
      return at < 6 ? [[56, 60, 8, 40, 'lit'], [70 - at * PICTURE_PX + (n >= 8 && at >= 3 ? off : 0), 100, 14, 22, 'lit']] : [[56, 60, 8, 40, 'lit'], [58, 96, 14, 14, 'lit']];
    });
    const line = slipLine(take(), one);
    expect(line).toMatchObject({ pass, value: { slid_art_px: { worst: expect.closeTo(off, 1) }, step_art_px: expect.closeTo(32, 0) } });
  });

  test('a rolling foot keeps its place: the heel leaves while the toe stays', () => {
    const rolling = sheetOf(16, (n) => {
      const at = n % 8;
      if (at >= 6) return [[58, 96, 14, 14, 'lit']];
      const lift = Math.max(0, at - 2) * 3;
      return [[70 - at * PICTURE_PX, 100, 14, 20, 'lit'], [70 - at * PICTURE_PX + lift, 120, 14 - lift, 2, 'lit']];
    });
    expect(slipLine(take(), rolling)).toMatchObject({ pass: true, value: { of_it_slid: { worst: 0 } } });
  });

  test('both ways, and the sheet mirrored', () => {
    const mirrored = take().map((r) => ({ ...r, flip: true, x: 500 - r.x, bpx: 2000 - r.bpx }));
    const back = take({ slide: 0 });
    expect(slipLine([...mirrored, ...back.map((r) => ({ ...r, take: 2 }))])).toMatchObject({ pass: true, value: { worst: expect.closeTo(1 / 16, 2) } });
  });

  test('a take of 30 frames a second is refused: it shows every picture once and hides the hold', () => {
    const line = slipLine(take({ held: 1, fps: 30 }));
    expect(line).toMatchObject({ pass: false, value: { worst: 0, fps: 30, unread: expect.stringContaining('hides') } });
  });

  test('a log whose body never moves in art px is refused: its frame rate cannot be read', () => {
    expect(slipLine(take().map((r) => ({ ...r, bpx: 1000 })))).toMatchObject({ pass: false, value: expect.stringContaining('no steady stretch') });
  });

  test('too few planted feet give no verdict', () => {
    expect(slipLine(take({ frames: 90 }))).toMatchObject({ pass: false, value: { unread: expect.stringContaining('too few') } });
  });

  test('a missing or foreign input fails and says which', () => {
    const line = (inputs: Parameters<typeof checkSteps>[0], meta = {}): Check => checkSteps(inputs, { meta: { steps_per_cycle: 2, ...meta } }).find((c) => c.id === 'step-slip')!;
    const log = JSON.stringify({ rows: take() });
    expect(line({})).toMatchObject({ pass: false, value: expect.stringContaining('no --sheet') });
    expect(line({ sheet: run })).toMatchObject({ pass: false, value: expect.stringContaining('no --steps') });
    expect(line({ sheet: run, log: '{' }).pass).toBe(false);
    for (const foreign of ['{}', '[]', '{"columns":[],"rows":[[1]]}']) expect(line({ sheet: run, log: foreign })).toMatchObject({ pass: false, value: expect.stringContaining('one object a frame') });
    expect(line({ sheet: run, log: '{"rows":[]}' })).toMatchObject({ pass: false, value: expect.stringContaining('no frame') });
    expect(line({ sheet: sheetOf(8, () => [[60, 100, 10, 22, 'lit']]), log })).toMatchObject({ pass: false, value: expect.stringContaining('not the sheet of this take') });
    expect(line({ sheet: run, cellWidth: 100, log })).toMatchObject({ pass: false, value: expect.stringContaining('--cell-width') });
    expect(line({ sheet: run, log }, { poses: 16, ground_speed_art_px_per_s: 120 }).pass).toBe(true);
    expect(line({ sheet: run, log }, { poses: 12 })).toMatchObject({ pass: false, value: { unread: expect.stringContaining('12 poses') } });
    expect(line({ sheet: run, log }, { ground_speed_art_px_per_s: 176 })).toMatchObject({ pass: false, value: { unread: expect.stringContaining('176') } });
  });

  test('a turn at full speed in one stretch is read as two ways, not as a foot that never moved', () => {
    const there = take({ slide: 0.5, frames: 200 });
    const end = there[there.length - 1]!;
    const back = there.map((r, i) => ({ ...r, flip: false, x: end.x - (i + 1) * 0.75, bpx: end.bpx - (i + 1) * 3 }));
    expect(slipLine([...there, ...back]).pass).toBe(false);
  });

  test('a meta that names no count fails step-slip and a walk always down, and says which field', () => {
    const line = checkSteps({ sheet: run, log: JSON.stringify({ rows: take() }) }).find((c) => c.id === 'step-slip');
    expect(line).toMatchObject({ pass: false, value: expect.stringContaining('steps_per_cycle') });
    const held = checkSteps({ sheet: run }, { slip: false, hold: 'figure-sneak', meta: { ...meta16, steps_per_cycle: undefined } }).find((c) => c.id === 'foot-hold');
    expect(held).toMatchObject({ pass: false, value: { unread: expect.stringContaining('steps_per_cycle') } });
  });

  test('the sheet is one cycle of as many steps as the meta says', () => {
    const line = (steps_per_cycle?: number): Check => checkSteps({ sheet: run, log: JSON.stringify({ rows: take() }) }, { meta: { steps_per_cycle } }).find((c) => c.id === 'step-slip')!;
    expect((line(2).value as { steps: number }).steps * 2).toBeCloseTo((line(4).value as { steps: number }).steps, 0);
  });

  test('front and back views read the cells only', () => {
    expect(checkSteps({ sheet: run }, { slip: false }).map((c) => c.id)).toEqual(['sheet-shadow']);
    expect(checkSteps({ sheet: run }, { slip: false, hold: 'figure-walk' }).map((c) => c.id)).toEqual(['foot-hold', 'sheet-shadow']);
  });
});

describe('foot-hold: a sole seen from the front or the back', () => {
  /** 16 poses of 6 art px: each foot is down for `down` poses and goes up the cell by `rise` a pose; its place across the cell tells the two apart. */
  const front = (down: number, rise: number): PNG => sheetOf(16, (n) => {
    const at = n % 8;
    return [[50, 40, 28, 40, 'lit'], [n < 8 ? 52 : 68, 80, 8, (at < down ? 40 - at * rise : 24), 'lit']];
  });
  const meta = { poses: 16, cycle_ms: 545.45, ground_speed_art_px_per_s: 176, steps_per_cycle: 2 };
  const line = (hold: string, sheet: PNG | undefined, over = {}, today?: StepsToday): Check => checkSteps({ sheet }, { slip: false, hold, meta: { ...meta, ...over }, today }).find((c) => c.id === 'foot-hold')!;

  test.each(['figure-walk', 'figure-run'])('%s: a foot that rises with the ground passes, one that keeps its row fails by the ground that passed', (gait) => {
    expect(line(gait, front(2, 8))).toMatchObject({ pass: true, value: { slides_art_px: 0, poses_on_one_row: 1 } });
    expect(line(gait, front(2, 0))).toMatchObject({ pass: false, value: { slides_art_px: 6, poses_on_one_row: 2 } });
    expect(line(gait, front(5, 0))).toMatchObject({ pass: false, value: { slides_art_px: 24, poses_on_one_row: 5 } });
  });

  test('a still foot is caught when its row flickers by a pixel, when it stands higher than the other one, and when the other foot touches it', () => {
    const body: [number, number, number, number, Tone] = [50, 40, 28, 40, 'lit'];
    const flicker = sheetOf(16, (n) => [body, [52, 80, 8, 39 + (n % 2), 'lit']]);
    expect(soleOnItsRow(flicker)).toEqual({ poses: 16, passes: 16 });
    const once = sheetOf(16, (n) => [body, [52, 80, 8, 39 + (n === 5 ? 1 : 0), 'lit']]);
    expect(soleOnItsRow(once)).toEqual({ poses: 16, passes: 16 });
    const higher = sheetOf(16, (n) => [body, [52, 80, 8, 37, 'lit'], ...(n === 5 ? [[68, 80, 8, 40, 'lit'] as [number, number, number, number, Tone]] : [])]);
    expect(soleOnItsRow(higher)).toEqual({ poses: 16, passes: 16 });
    const touched = sheetOf(16, (n) => (n < 5 ? [body, [52, 80, 8, 40, 'lit'], ...(n === 2 ? [[60, 80, 10, 40, 'lit'] as [number, number, number, number, Tone]] : [])] : [body]));
    expect(soleOnItsRow(touched)).toEqual({ poses: 5, passes: 4 });
  });

  test("reports the shipped sheet's own slide as INFO once the subject is proved", () => {
    const sheet = front(2, 0);
    const today: StepsToday = { shipped: () => false, shippedHold: (width) => width === 128 };
    expect(line('figure-walk', sheet, {}, today)).toMatchObject({
      pass: true, info: true, value: { slides_art_px: 6, poses_on_one_row: 2 }, bar: expect.stringContaining("held to today's game"),
    });
    expect(line('figure-walk', sheet)).toMatchObject({ pass: false, value: { slides_art_px: 6 } });
    expect(line('figure-walk', sheet, {}, { ...today, shippedHold: () => false })).toMatchObject({ pass: false });
    expect(line('figure-walk', sheet, { poses: 12 }, today)).toMatchObject({ pass: false });
    expect(line('figure-walk', undefined, {}, today)).toMatchObject({ pass: false });
  });

  test('two poses a pixel apart are a foot coming down, not a slide', () => {
    const landing = sheetOf(16, (n) => [[50, 40, 28, 40, 'lit'], [52, 80, 8, [37, 39, 40, 30][n] ?? 20, 'lit']]);
    expect(soleOnItsRow(landing)).toEqual({ poses: 2, passes: 0 });
  });

  test('a sole that never leaves its row slides the whole cycle', () => {
    const still = sheetOf(4, () => [[50, 40, 28, 40, 'lit'], [52, 80, 8, 40, 'lit']]);
    expect(soleOnItsRow(still)).toEqual({ poses: 4, passes: 4 });
    expect(line('figure-walk', still, { poses: 4 })).toMatchObject({ pass: false, value: { slides_art_px: 96 } });
  });

  test('the slow walk and the sneak print the share they must slide, with no bar', () => {
    expect(line('figure-slow_walk', front(7, 0), { cycle_ms: 476, ground_speed_art_px_per_s: 123.08 })).toMatchObject({ pass: true, info: true, value: { poses_on_one_row: 7, step_art_px: 29.3, must_slide: 0.36 } });
    expect(line('figure-sneak', front(7, 0), { cycle_ms: 726, ground_speed_art_px_per_s: 87.9 })).toMatchObject({ pass: true, info: true, value: { must_slide: 0.42 } });
  });

  test('a missing sheet or number fails, in the gaits with no bar too', () => {
    for (const gait of ['figure-walk', 'figure-sneak']) {
      expect(line(gait, undefined)).toMatchObject({ pass: false, value: expect.stringContaining('no --sheet') });
      expect(line(gait, front(2, 8), { cycle_ms: undefined })).toMatchObject({ pass: false, value: expect.stringContaining('cycle_ms') });
      expect(line(gait, front(2, 8), { poses: 12 })).toMatchObject({ pass: false, value: expect.stringContaining('12 poses') });
    }
  });
});

describe('sheet-shadow: a video\'s drop shadow left in the cells', () => {
  const line = (sheet: PNG, cellWidth?: number): Check => checkSteps({ sheet, cellWidth }).find((c) => c.id === 'sheet-shadow')!;

  test('a flat dark band under a foot fails and names its pictures', () => {
    const sheet = sheetOf(4, (n) => [[60, 90, 12, 32, 'lit'], ...(n === 2 ? [[48, 122, 30, 2, 'dark'] as [number, number, number, number, Tone]] : [])]);
    expect(line(sheet)).toMatchObject({ pass: false, value: { pictures_with_a_shadow: [2] } });
  });

  test('a dark shoe with a leg on it is no shadow, whatever its colour', () => {
    expect(line(sheetOf(4, () => [[60, 80, 12, 38, 'lit'], [56, 118, 20, 4, 'dark']]))).toMatchObject({ pass: true, value: { widest: 0 } });
    expect(line(sheetOf(4, () => [[60, 80, 12, 42, 'dark']]))).toMatchObject({ pass: true });
  });

  test('the bar scales with the cell, and a cell that is not square is named', () => {
    const big = sheetOf(2, () => [[120, 180, 24, 60, 'lit'], [80, 240, 6, 3, 'dark']], 256);
    expect(line(big)).toMatchObject({ pass: true, value: { widest: 3 } });
    const narrow = new PNG({ width: 96, height: 128 });
    for (const [y, w] of [[118, 12], [119, 40], [120, 40], [121, 40]] as const) for (let x = 20; x < 20 + w; x++) narrow.data.set(y === 118 ? [0, 0, 0, 0] : [20, 20, 20, 255], (y * 96 + x) * 4);
    expect(line(narrow, 96)).toMatchObject({ pass: false });
    expect(line(run, 0).pass).toBe(false);
    expect(line(run, Number.NaN).pass).toBe(false);
  });
});

/** The bad case this gate was made on: a jog of 16 pictures whose spacing sat a hair over two frames, so that one stance in sixteen rode a picture for three and its foot slid 1.8 art px, and whose cells kept the video's shadow (silhouettes only). */
describe('the refused jog of 2026-12-22', () => {
  const sheet = PNG.sync.read(readFileSync(join(FIXTURES, 'shadow-cells.png')));
  const { columns, rows } = JSON.parse(readFileSync(join(FIXTURES, 'three-frame-hold.json'), 'utf8')) as { columns: string[]; rows: unknown[][] };
  const log = rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))) as unknown as Row[];

  test('fails on its worst foot by what the drawing slides, and prints the picture held three frames', () => {
    const line = slipLine(log, sheet);
    expect(line).toMatchObject({ pass: false, value: { median: 0.088, worst: 0.136, of_it_held: { median: 0.063, worst: 0.119 }, of_it_slid: { median: 0.025, worst: 0.038 }, stances: 37 } });
    expect((line.value as { slid_art_px: { worst: number } }).slid_art_px.worst).toBeGreaterThan(STEP_SLID_MAX_ART_PX);
  });

  test('its shadow is found in the nine pictures that show it', () => {
    expect(readCells(sheet).flatMap((c, i) => (c.shadow > 3 ? [i] : []))).toEqual([0, 1, 2, 3, 8, 9, 10, 11, 15]);
  });
});

describe("step-slip of a clip about something else, beside today's game", () => {
  /** The skeleton's walk as it ships (4 poses), from the built game at 60 frames a second: today's take, and one of the same walk with dark smoke round the body (23.12). */
  const cells = PNG.sync.read(readFileSync(join(FIXTURES, 'four-pose-cells.png')));
  const real = (name: string): Row[] => {
    const { columns, rows } = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as { columns: string[]; rows: unknown[][] };
    return rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))) as unknown as Row[];
  };
  const [was, ours] = [real('four-pose-today'), real('four-pose-ours')];
  const beside = (rows: readonly object[] = was, over: Partial<StepsToday> = {}): StepsToday => ({ log: JSON.stringify({ rows }), shipped: () => true, ...over });
  const line = (rows: readonly object[], today?: StepsToday, sheet: PNG = cells): Check => checkSteps({ sheet, log: JSON.stringify({ rows }) }, { today, meta: { steps_per_cycle: 2 } }).find((c) => c.id === 'step-slip')!;

  test('a missing stride is INFO only with the subject proof and a passing step-slip', () => {
    const meta = { body: 'figure-walk', view: 'side', poses: 4, cycle_ms: 333.3, ground_speed_art_px_per_s: 176 };
    const foot = (today?: StepsToday, stride?: number) =>
      checkMeta({ ...meta, stride_art_px: stride }, meta.body, undefined, {}, today !== undefined && line(ours, today).pass).find((c) => c.id === 'foot-slip');
    expect(foot(beside())).toMatchObject({ pass: true, info: true, value: 'missing', bar: expect.stringContaining('step-slip passed') });
    expect(foot()).toMatchObject({ pass: false });
    expect(foot(beside(was, { shipped: () => false }))).toMatchObject({ pass: false });
    expect(foot(beside(), 1)).toMatchObject({ pass: false });
  });
  /** The body covers `by` times the ground its pictures walk. */
  const outrun = (rows: readonly Row[], by: number): Row[] => {
    const travel = 7.47 * by;
    return rows.map((r) => ({ ...r, frame: Math.floor((r.bpx - rows[0]!.bpx) / travel) % 4 }));
  };

  test('the walk as it ships fails alone and passes beside itself, both numbers printed', () => {
    expect(line(ours)).toMatchObject({ pass: false, value: { slid_art_px: { worst: 2.71 } } });
    expect(line(ours, beside())).toMatchObject({ pass: true, value: { slid_art_px: { worst: 2.71 }, today: { slid_art_px: { worst: 2.71 }, at_most: { median: 0, worst: 2.71 } }, shipped: expect.stringContaining('itself is over the bar') }, bar: expect.stringContaining("bar 2.71 = today's highest of 65 readings") });
  });

  test('feet the reader does not tell apart in either take are printed and do not count', () => {
    expect(line(was, beside(ours))).toMatchObject({ pass: true, value: { stances: 38, unread: expect.stringContaining('38 planted feet'), today: { stances: 37 } } });
  });

  test('one odd moment of a walk that is read well excuses no clip, nor does its reading raise the bar', () => {
    // the stances of today fall apart in the last quarter only: 1.5 a step is passed at a few moments, not by the take itself
    const today = take({ frames: 400 }).map((r, i) => ({ ...r, x: r.x + Math.floor(Math.max(0, i - 288) / 6) * 8 }));
    const alone = line(today, undefined, run).value as { unread?: string };
    const split = take().map((r, i) => ({ ...r, x: r.x + Math.floor(i / 6) * 8 }));
    expect(alone.unread).toBeUndefined();
    expect(line(split, beside(today), run).pass).toBe(false);
  });

  test("such feet count against the clip when today's walk is read well at every moment", () => {
    // the drawing leaps ahead every third picture: each stance falls apart, and no piece of it slides
    const split = take().map((r, i) => ({ ...r, x: r.x + Math.floor(i / 6) * 8 }));
    expect(line(split, beside(take()), run)).toMatchObject({ pass: false, value: { slid_art_px: { worst: 0 }, unread: expect.stringContaining('not told apart'), today: { slid_art_px: { worst: 0 } }, shipped: expect.stringContaining('within the bar') } });
  });

  test("today's take by chance read low: the bar is what its walk reads at any moment of the picture change", () => {
    const low = outrun(was, 1);
    expect((line(low).value as { slid_art_px: { worst: number } }).slid_art_px.worst).toBeLessThan(2.71);
    expect(line(ours, beside(low))).toMatchObject({ pass: true, value: { today: { at_most: { worst: 2.71 } } } });
  });

  test.each([1.1, 1.2, 1.3, 1.5])('fails a clip that slips more than today: a body that covers %d times the ground of its feet', (by) => {
    expect(line(outrun(ours, by), beside()).pass).toBe(false);
  });

  test("fails a clip whose steps are today's but whose feet slide further in them", () => {
    let ahead = 0;
    const pushed = ours.map((r, i) => ({ ...r, x: r.x + (ahead += i > 0 && r.frame !== ours[i - 1]!.frame ? 0.5 : 0) }));
    const read = line(pushed, beside());
    expect(read).toMatchObject({ pass: false, value: { step_art_px: 15.2, today: { at_most: { worst: 2.71 } } } });
    expect((read.value as { slid_art_px: { worst: number } }).slid_art_px.worst).toBeGreaterThan(2.71);
  });

  test('a walk under the bar needs no take beside it', () => {
    expect(line(take(), { shipped: () => false }, run)).toMatchObject({ pass: true });
    expect(line(take(), { shipped: () => false }, run).value).not.toHaveProperty('today');
  });

  test.each([
    ['no log named', { log: undefined }, 'names no log'],
    ['a log that is not there', { problem: 'the log of the clip beside it is not there: gone.json' }, 'gone.json'],
    ['a changed sheet', { shipped: () => false }, "not develop's picture of core/base-kit:chars/skeleton_jog_left"],
    ['a log that is none', { log: '{' }, 'the log of the clip beside it'],
    ['another sheet', { log: JSON.stringify({ rows: was.map((r) => ({ ...r, tex: 'core/base-kit:chars/elf_jog_left' })) }) }, 'elf_jog_left'],
    ['a short take', { log: JSON.stringify({ rows: was.slice(0, 50) }) }, 'gives no reading'],
    ['another speed', { log: JSON.stringify({ rows: was.map((r) => ({ ...r, x: r.x * 1.2, bpx: r.bpx * 1.2, speed: r.speed * 1.2 })) }) }, 'art px a second'],
  ] as const)('keeps the bar of 1 art px and says why: %s', (_name, over, why) => {
    expect(line(ours, beside(was, over as Partial<StepsToday>))).toMatchObject({ pass: false, value: { today: expect.stringContaining(why) } });
  });

  test('a take of 30 frames a second is not excused by the one beside it', () => {
    expect(line(ours.filter((_, i) => i % 2 === 0), beside())).toMatchObject({ pass: false, value: { unread: expect.stringContaining('hides') } });
  });
});

describe('footfalls: the steps one cycle of the sheet holds, read from its cells', () => {
  /** The first human's jog as film c of 26.12 showed it: the side cells (5 pictures), its take, and the back cells (8 pictures) of the same gait. */
  const png = (name: string): PNG => PNG.sync.read(readFileSync(join(FIXTURES, `${name}.png`)));
  const [side, back] = [png('jog-side-cells'), png('jog-back-cells')];
  /** What film c's meta says: no count, but 4.69 steps a second over a 426.9 ms cycle, which is two. */
  const meta = { poses: 5, cycle_ms: 426.9, ground_speed_art_px_per_s: 123.08, compare: { ours: { steps_per_s: 4.69 } } };
  const feet = (sheet: PNG, over: object = {}, view = 'side'): Check => checkSteps({ sheet }, { slip: false, meta: { ...meta, poses: sheet.width / sheet.height, ...over }, count: { view } }).find((c) => c.id === 'footfalls')!;

  test('the back sheet holds four steps, and a meta that says two fails with both numbers', () => {
    expect(feet(back, {}, 'back')).toMatchObject({ pass: false, value: { cells: 4, steps_per_cycle: 'not named', cells_steps_per_s: 9.37, compare_steps_per_s: 4.69, pictures: expect.any(Array) } });
    expect(feet(back, { steps_per_cycle: 2, compare: undefined }, 'back')).toMatchObject({ pass: false, value: { cells: 4, steps_per_cycle: 2 } });
    expect(feet(back, { steps_per_cycle: 4, compare: undefined }, 'back')).toMatchObject({ pass: true });
  });

  test("another take's sheet and a count that is no number are refused, and lend no count", () => {
    expect(feet(back, { poses: 5 }, 'back')).toMatchObject({ pass: false, value: 'the meta names 5 poses, the sheet has 8 pictures' });
    expect(feet(side, { steps_per_cycle: '4' })).toMatchObject({ pass: false, value: expect.stringContaining('a positive number') });
    const log = JSON.stringify({ rows: take() });
    expect(checkSteps({ sheet: side, log }, { meta: { steps_per_cycle: 0 }, count: {} }).find((c) => c.id === 'step-slip')).toMatchObject({ pass: false, value: expect.stringContaining('steps_per_cycle') });
  });

  test('the side sheet holds two: the landing drawn over two pictures is one step, and the near leg is named', () => {
    expect(feet(side)).toMatchObject({ pass: true, value: { cells: 2, pictures: [[2], [4, 0]] }, note: 'the near leg leads in every contact' });
  });

  test('that landing drawn twice is what step-slip refuses', () => {
    const { columns, rows } = JSON.parse(readFileSync(join(FIXTURES, 'jog-side-take.json'), 'utf8')) as { columns: string[]; rows: unknown[][] };
    const log = JSON.stringify({ rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))) });
    const line = checkSteps({ sheet: side, log }, { meta: { ...meta, steps_per_cycle: 2 } }).find((c) => c.id === 'step-slip')!;
    expect(line).toMatchObject({ pass: false, value: { slid_art_px: { worst: 11.81 } } });
  });

  test('a meta with no count is judged by the count of the cells', () => {
    const { columns, rows } = JSON.parse(readFileSync(join(FIXTURES, 'jog-side-take.json'), 'utf8')) as { columns: string[]; rows: unknown[][] };
    const log = JSON.stringify({ rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))) });
    const line = checkSteps({ sheet: side, log }, { meta, count: { view: 'side' } }).find((c) => c.id === 'step-slip')!;
    expect(line).toMatchObject({ value: { slid_art_px: { worst: 11.81 } } });
  });

  test('cells that show no swing give no count', () => {
    const still = sheetOf(4, () => [[56, 60, 14, 62, 'lit']]);
    expect(feet(still)).toMatchObject({ pass: true, info: true, value: 'not read from the cells' });
    expect(feet(still, {}, 'front')).toMatchObject({ info: true });
  });
});
