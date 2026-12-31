/**
 * The two lines that let a front walk, and a slow walk from the side, past 30 drawings a second. The sheets under fixtures/clip-many are real ones with every cell's pixels put in one other order, the same in all cells
 * (a drawing nobody picked is not published): what changes from drawing to drawing, and by how much, reads exactly as on the sheet itself.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test } from 'vitest';

import { jointsFileOf, shortHoldProblem } from '../src/check';
import { type ClipMeta, checkMeta } from '../src/clip-gate';
import { BLINK_MAX, type JointCell, STEP_CHANGE_MAX_PX, checkDrawings, parseJoints, readBlink, readStepChange } from '../src/clip-gate-many';

const FIXTURES = join(import.meta.dirname, 'fixtures/clip-many');
const sheet = (name: string): { sheet: Buffer; joints: string } => ({ sheet: readFileSync(join(FIXTURES, `${name}.png`)), joints: readFileSync(join(FIXTURES, `${name}.joints.json`), 'utf8') });
const dropped = sheet('one-frame-drop');
const close = sheet('close-drawings');
const side = sheet('side-close-drawings');
/** A side sheet of 22 drawings cut from a video and refused (December 2026): her hair and trunk drop out for one drawing at a time. It has no joints file. */
const flashes = readFileSync(join(FIXTURES, 'side-head-flashes.png'));
const arm = JSON.parse(readFileSync(join(FIXTURES, 'arm-join.json'), 'utf8')) as { joined_from_two: JointCell[]; one_arm: JointCell[] };

/** Her slow walk from the front, 28 drawings a round, one a frame of the screen. */
const walk = (change: Partial<ClipMeta> = {}): ClipMeta => ({ body: 'figure-slow_walk', view: 'front', poses: 28, cycle_ms: 469.4, ...change }) as ClipMeta;
const rate = (meta: ClipMeta, inputs = {}) => checkMeta(meta, meta.body, undefined, inputs).filter((c) => ['poses-per-second', 'drawing-blink', 'step-change'].includes(c.id));
const failed = (meta: ClipMeta, inputs = {}): string[] => rate(meta, inputs).filter((c) => !c.pass).map((c) => c.id);

describe('drawing-blink', () => {
  test('refuses the walk whose body dropped a pixel for one drawing at each landing', () => {
    const { worst, cell } = readBlink(PNG.sync.read(dropped.sheet));
    expect(worst).toBeCloseTo(0.228, 3);
    expect(cell).toBe(14);
    expect(worst).toBeGreaterThan(BLINK_MAX);
  });

  test('passes the same walk with that drop mended', () => {
    expect(readBlink(PNG.sync.read(close.sheet)).worst).toBeCloseTo(0.048, 3);
  });

  test('seen from the side: refuses the sheet whose head flashes out, passes her walk of close drawings', () => {
    expect(readBlink(PNG.sync.read(flashes)).worst).toBeCloseTo(0.171, 3);
    expect(readBlink(PNG.sync.read(side.sheet)).worst).toBeCloseTo(0.055, 3);
    expect(readStepChange((JSON.parse(side.joints) as { cells: JointCell[] }).cells).worst).toBeCloseTo(2.3, 1);
  });

  test('sees a shade that switches on for one drawing, over the join too, and not one that stays', () => {
    const shaded = (dark: number[]): PNG => {
      const png = new PNG({ width: 80, height: 10 });
      for (let n = 0; n < 8; n++) for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
        const i = (y * 80 + n * 10 + x) * 4;
        png.data.fill(dark.includes(n) && y < 5 ? 60 : 200, i, i + 3);
        png.data[i + 3] = 255;
      }
      return png;
    };
    expect(readBlink(shaded([0]))).toEqual({ worst: 0.5, cell: 0 });
    expect(readBlink(shaded([7]))).toEqual({ worst: 0.5, cell: 7 });
    expect(readBlink(shaded([3, 4])).worst).toBe(0);
    expect(readBlink(shaded([])).worst).toBe(0);
  });

  test('a sheet that is no row of cells, or an empty one, is an error', () => {
    expect(() => readBlink(new PNG({ width: 25, height: 10 }))).toThrow(/whole cells/);
    expect(() => readBlink(new PNG({ width: 40, height: 10 }))).toThrow(/empty/);
  });
});

describe('a sheet wrapped into rows', () => {
  const [one, joints] = [PNG.sync.read(close.sheet), JSON.parse(close.joints) as { sheet_sha256: string; cells: JointCell[] }];
  const wrap = (cols: number): Buffer => {
    const png = new PNG({ width: cols * 128, height: Math.ceil(28 / cols) * 128 });
    for (let n = 0; n < 28; n++) PNG.bitblt(one, png, n * 128, 0, 128, 128, (n % cols) * 128, Math.floor(n / cols) * 128);
    return PNG.sync.write(png);
  };
  const read = (sheetBytes: Buffer, poses: number) =>
    checkDrawings({ sheet: sheetBytes, cellWidth: 128, cellHeight: 128, joints: JSON.stringify({ ...joints, sheet_sha256: createHash('sha256').update(sheetBytes).digest('hex') }) }, poses).map((c) => [c.pass, c.value]);

  test('reads the same as in one row, a short last row included, and a count a row off fails', () => {
    const flat = checkDrawings(close, 28).map((c) => [c.pass, c.value]);
    expect(read(wrap(7), 28)).toEqual(flat);
    expect(read(wrap(10), 28)).toEqual(flat);
    expect(read(wrap(7), 21).map(([pass]) => pass)).toEqual([false, false]);
  });
});

describe('step-change', () => {
  test('refuses the round joined from two drawings, where the far hand jumps', () => {
    const { worst, part } = readStepChange(arm.joined_from_two);
    expect(worst).toBeCloseTo(8.15, 1);
    expect(part).toBe('hands[1]');
    expect(worst).toBeGreaterThan(STEP_CHANGE_MAX_PX);
  });

  test('passes that round with one arm all through, and the walk of close drawings', () => {
    expect(readStepChange(arm.one_arm).worst).toBeCloseTo(3.4, 1);
    expect(readStepChange((JSON.parse(close.joints) as { cells: JointCell[] }).cells).worst).toBeCloseTo(3, 1);
  });

  test('a joints file of another picture, of another count, or with a hand missing is an error', () => {
    const cells = [0, 1, 2].map(() => ({ hands: [[0, 0], [1, 1]], feet: [[0, 9], [1, 9]] }));
    const picture = Buffer.from('a picture');
    const sheet_sha256 = createHash('sha256').update(picture).digest('hex');
    const parse = (joints: unknown, count = 3) => () => parseJoints(JSON.stringify(joints), picture, count);
    expect(parse({ sheet_sha256, cells })).not.toThrow();
    expect(parse({ sheet_sha256: 'other', cells })).toThrow(/another picture/);
    expect(parse({ sheet_sha256, cells }, 4)).toThrow(/3 cells, the sheet 4/);
    expect(parse({ sheet_sha256, cells: [...cells.slice(1), { hands: [[0, 0]], feet: [[0, 9], [1, 9]] }] })).toThrow(/cell 2 wants two hands/);
    expect(parse(null)).toThrow(/joints file holds/);
  });
});

test('a joints file with every point in the corner is no reading', () => {
  const zeros = { ...(JSON.parse(close.joints) as object), cells: Array.from({ length: 28 }, () => ({ hands: [[-9, -9], [-9, -9]], feet: [[-9, -9], [-9, -9]] })) };
  expect(checkDrawings({ ...close, joints: JSON.stringify(zeros) }, 28)[1]).toMatchObject({ id: 'step-change', pass: false, value: expect.stringMatching(/off the figure/) });
});

describe('poses-per-second over 30', () => {
  test('a front walk of close drawings passes at one a frame', () => {
    expect(failed(walk(), close)).toEqual([]);
    expect(rate(walk(), close)).toHaveLength(3);
  });

  test('the walk that drops for one drawing fails, and the line that failed is named', () => {
    expect(failed(walk(), dropped)).toEqual(['poses-per-second', 'drawing-blink']);
  });

  test('a number that cannot be read fails: no joints, no sheet, a sheet of another count', () => {
    expect(failed(walk(), { sheet: close.sheet })).toEqual(['poses-per-second', 'step-change']);
    expect(failed(walk())).toEqual(['poses-per-second', 'drawing-blink', 'step-change']);
    expect(failed(walk({ poses: 27 }), close)).toEqual(['poses-per-second', 'drawing-blink', 'step-change']);
  });

  test('more than one drawing a frame fails', () => {
    expect(failed(walk({ cycle_ms: 400 }), close)).toEqual(['poses-per-second']);
  });

  test('a slow walk from the side is held to the same two lines', () => {
    expect(failed(walk({ view: 'side' }), side)).toEqual([]);
    expect(rate(walk({ view: 'side' }), side)).toHaveLength(3);
    expect(failed(walk({ view: 'side', poses: 22 }), { ...side, sheet: flashes })).toEqual(['poses-per-second', 'drawing-blink', 'step-change']);
    expect(failed(walk({ view: 'side', body: 'figure-walk' }), side)).toEqual(['poses-per-second']);
    expect(failed(walk({ view: 'side' }))).toEqual(['poses-per-second', 'drawing-blink', 'step-change']);
  });

  test.each([['back'], [undefined]])('seen from the %s it stays at 30', (view) => {
    expect(rate(walk({ view } as Partial<ClipMeta>), close).map((c) => [c.id, c.pass, c.bar])).toEqual([['poses-per-second', false, 'at most 30']]);
  });

  test('a run stays at 30, and a walk under it is not asked for the two lines', () => {
    expect(failed(walk({ body: 'figure-run' }), close)).toEqual(['poses-per-second']);
    expect(rate(walk({ poses: 14 })).map((c) => [c.id, c.pass])).toEqual([['poses-per-second', true]]);
  });
});

describe('hold_ms in the kit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hold-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['one-frame-drop', 'close-drawings', 'side-close-drawings']) for (const end of ['.png', '.joints.json']) copyFileSync(join(FIXTURES, name + end), join(dir, name + end));
  copyFileSync(join(FIXTURES, 'close-drawings.png'), join(dir, 'alone.png'));
  const problem = (file: string, clip: { view?: string; verb?: string; hold_ms?: number; travel_mpx?: number } = {}) =>
    shortHoldProblem({ w: 128, h: 128, frames: 28, clip: { view: 'front', verb: 'slow_walk', hold_ms: 12, travel_mpx: 2064, ...clip } }, join(dir, file));

  test('only a front walk or a side slow walk whose drawings hold both numbers may name one', () => {
    expect(jointsFileOf('chars/a.png')).toBe('chars/a.joints.json');
    expect(problem('close-drawings.png')).toBeUndefined();
    expect(problem('one-frame-drop.png')).toMatch(/drawing-blink/);
    expect(problem('alone.png')).toMatch(/no --joints/);
    expect(problem('side-close-drawings.png', { view: 'left' })).toBeUndefined();
    expect(problem('side-close-drawings.png', { view: 'left', verb: 'jog' })).toMatch(/only a front walk/);
    expect(problem('one-frame-drop.png', { view: 'left' })).toMatch(/drawing-blink/);
    expect(problem('close-drawings.png', { view: 'back' })).toMatch(/only a front walk/);
    expect(problem('close-drawings.png', { verb: 'run' })).toMatch(/only a front walk/);
    expect(problem('close-drawings.png', { travel_mpx: 1500 })).toMatch(/82.1 drawings a second/);
    expect(problem('close-drawings.png', { travel_mpx: undefined })).toMatch(/no travel_mpx/);
    expect(problem('close-drawings.png', { hold_ms: undefined })).toMatch(/59.6 drawings a second.*at most 30/);
    expect(problem('one-frame-drop.png', { hold_ms: undefined, travel_mpx: 6250 })).toBeUndefined();
  });

  test('the drawings are read as this check reads them', () => {
    expect(checkDrawings(close, 28).map((c) => c.pass)).toEqual([true, true]);
  });
});
