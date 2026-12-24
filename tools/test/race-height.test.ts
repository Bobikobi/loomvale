import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { knownOff, STAND_LAST, measureRaceSheets, raceHeightIssues, raceHeightLine, raceHeightProblems, RACE_HEIGHT, type RaceHeights, type RaceSheet } from '../src/art/race-height.js';

const sheet = (name: string, race: string, height: number, view = 'front'): RaceSheet => ({ name, race, view, kind: 'idle', frame: 0, height });
const heights = (...measured: RaceSheet[]): RaceHeights => ({ measured, unmeasured: {}, unknown: [] });

describe('a walk sheet is read at its stand frame', () => {
  test('a stride at frame 0 is not read as the height: the last frame is', () => {
    const rows = measureRaceSheets().measured.filter((m) => m.kind === 'walk');
    expect(rows.length).toBe(STAND_LAST.length);
    const w = rows.find((m) => m.name === 'chars/human_w_left')!;
    expect(w.frame).toBe(10);
    expect(w.height).toBe(66);
    expect(w.height).not.toBe(54);
  });

  test('a walk sheet that is not on the stand list is not measured', () => {
    expect(STAND_LAST).not.toContain('chars/human_idle_left');
    expect(Object.keys(measureRaceSheets().unmeasured)).toContain('action sheets');
  });

  test('a real walk sheet outside the stand list is counted as having no stand frame, and never measured', () => {
    // a kit of its own: one walk sheet (a stride, no clip) whose name is not in STAND_LAST; the branch never reads its picture
    const root = mkdtempSync(join(tmpdir(), 'raceheight-'));
    try {
      mkdirSync(join(root, 'content/kit/core'), { recursive: true });
      mkdirSync(join(root, 'tools/kit-gen/bases'), { recursive: true });
      writeFileSync(join(root, 'tools/kit-gen/bases/bases.json'), JSON.stringify({ retired: [] }));
      const name = 'chars/human_w_nowhere';
      expect(STAND_LAST).not.toContain(name);
      writeFileSync(join(root, 'content/kit/core/kit.json'), JSON.stringify({ kit: { sprites: { [name]: { file: 'missing.png', w: 64, h: 64, frames: 8, stride: 12 } } } }));
      const r = measureRaceSheets(root);
      expect(r.unmeasured).toEqual({ 'walk sheets with no stand frame': 1 });
      expect(r.measured).toEqual([]);
      expect(r.unknown).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('one standing height per race', () => {
  test('the numbers of DECISIONS 2026-12-14', () => {
    expect(RACE_HEIGHT).toEqual({ human: 67.0, elf: 75.8, skeleton: 54.5 });
  });

  test('a skeleton sheet drawn at 67 is refused (red before the check)', () => {
    const p = raceHeightProblems(heights(sheet('chars/skeleton_idle_front', 'skeleton', 67)), {});
    expect(p).toHaveLength(1);
    expect(p[0]!.message).toContain('the skeleton is 54.5');
  });

  test('a sheet within 2 px passes, at any view', () => {
    expect(raceHeightProblems(heights(sheet('a', 'elf', 77.7, 'back'), sheet('b', 'human', 65), sheet('c', 'skeleton', 52.6)), {})).toEqual([]);
    expect(raceHeightProblems(heights(sheet('a', 'elf', 77.9)), {})).toHaveLength(1);
  });

  test('a frozen sheet stays quiet while it is off, is refused once it fits, and may not get worse', () => {
    expect(raceHeightProblems(heights(sheet('x', 'human', 71)), { x: 71 })).toEqual([]);
    expect(raceHeightProblems(heights(sheet('x', 'human', 67.5)), { x: 71 })[0]!.message).toContain('take it off');
    expect(raceHeightProblems(heights(sheet('x', 'human', 69.5)), { x: 71 })).toEqual([]);
    expect(raceHeightProblems(heights(sheet('x', 'human', 73)), { x: 71 })[0]!.message).toContain('further');
  });

  test('a listed sheet that is gone is refused; an unknown race is refused', () => {
    expect(raceHeightProblems(heights(), { gone: 71 })[0]!.message).toContain('take it off');
    expect(raceHeightProblems({ measured: [], unmeasured: {}, unknown: ['chars/dwarf_idle_front'] }, {})).toHaveLength(1);
  });

  test('the line names what was not measured and why', () => {
    const line = raceHeightLine({ measured: [sheet('a', 'human', 67)], unmeasured: { 'action sheets': 140 }, unknown: [] }, {});
    expect(line).toContain('1 idle and walk sheets measured (human front 1)');
    expect(line).toContain('140 action sheets');
    expect(line).toContain('pose');
  });

  test('the kit today: every idle and walk sheet is within tolerance or frozen by name, and the three races are all measured at every view', () => {
    expect(raceHeightIssues()).toEqual([]);
    const r = measureRaceSheets();
    for (const race of Object.keys(RACE_HEIGHT)) for (const view of ['front', 'left', 'back']) expect(r.measured.some((m) => m.race === race && m.view === view)).toBe(true);
    expect(Object.keys(knownOff()).length).toBeGreaterThan(0);
  });
});
