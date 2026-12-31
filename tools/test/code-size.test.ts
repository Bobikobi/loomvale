import { describe, expect, it } from 'vitest';
import { codeSizeNotes } from '../src/code-size';

const path = 'game/src/scenes/world.ts';
const today = new Date('2026-12-28');
const growth = { status: 'M', path, before: 2000, after: 2020 };
const growthNote = `${path} grew from 2000 to 2020 lines (+20). A new thing gets its own file.`;

describe('code size notes', () => {
  it('notes growth at the 2,000 line boundary', () => {
    expect(codeSizeNotes([growth], today)).toEqual([growthNote]);
  });

  it.each([
    ['shorter', 2001, 2000],
    ['equal', 2000, 2000],
    ['longer by a few lines, the call into a file of its own', 2000, 2019],
    ['just below the base threshold', 1999, 2100],
  ])('is quiet when the file is %s', (_case, before, after) => {
    expect(codeSizeNotes([{ ...growth, before, after }], today)).toEqual([]);
  });

  it('notes a new file at 1,000 lines', () => {
    const added = { status: 'A', path: 'tools/src/new.ts', before: 0, after: 1000 };
    expect(codeSizeNotes([added], today)).toEqual(['tools/src/new.ts is a new file of 1000 lines. Split it into smaller files.']);
    expect(codeSizeNotes([{ ...added, after: 999 }], today)).toEqual([]);
  });

  it('is quiet for a removal', () => {
    expect(codeSizeNotes([{ ...growth, status: 'D', after: 0 }], today)).toEqual([]);
  });

  it('uses the old length for a rename', () => {
    const renamed = { ...growth, status: 'R099', path: 'game/src/scenes/valley.ts' };
    expect(codeSizeNotes([renamed], today)).toEqual([growthNote.replace(path, renamed.path)]);
    expect(codeSizeNotes([{ ...renamed, before: 1999 }], today)).toEqual([]);
  });

  it('adds the trial reminder after the last day', () => {
    expect(codeSizeNotes([growth], new Date('2027-01-11T23:59:59Z'))).toEqual([growthNote]);
    expect(codeSizeNotes([growth], new Date('2027-01-12'))).toEqual([
      `${growthNote} This note's trial is over: keep it, with what it caught, or take it out.`,
    ]);
    expect(codeSizeNotes([], new Date('2027-01-12'))).toEqual([]);
  });

  it('is quiet when either count is unreadable', () => {
    expect(codeSizeNotes([{ ...growth, before: undefined }, { ...growth, after: undefined }], today)).toEqual([]);
  });
});
