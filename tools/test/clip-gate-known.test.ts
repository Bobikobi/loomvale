import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test } from 'vitest';

import type { Check } from '../src/clip-gate';
import { knownSlipOf, knownSlips, type KnownSlip } from '../src/clip-gate-known';
import { checkSteps } from '../src/clip-gate-steps';

/** A real walk over the bar: the skeleton's four poses in the built game, 2.71 art px in its worst stance. */
const FIXTURES = join(import.meta.dirname, 'fixtures/clip-steps');
const cells = readFileSync(join(FIXTURES, 'four-pose-cells.png'));
const { columns, rows } = JSON.parse(readFileSync(join(FIXTURES, 'four-pose-ours.json'), 'utf8')) as { columns: string[]; rows: unknown[][] };
const walk = rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
const TEX = 'core/base-kit:chars/skeleton_jog_left';

const line = (known?: (tex: string) => KnownSlip | undefined, take: readonly object[] = walk): Check =>
  checkSteps({ sheet: PNG.sync.read(cells), log: JSON.stringify({ rows: take }) }, { known }).find((c) => c.id === 'step-slip')!;
const named = (at_most: number) => (tex: string): KnownSlip | undefined => (tex === TEX ? { at_most, entry: 'decisions/x.md' } : undefined);

describe('step-slip of a sheet a decision entry names', () => {
  test('passes up to the number written there, and says the number and the bar', () => {
    expect(line(named(2.71))).toMatchObject({ pass: true, value: { slid_art_px: { worst: 2.71 } }, bar: expect.stringContaining('at most 1 art px'), note: expect.stringContaining('known exception 2.71 art px, bar 1 art px') });
  });

  test('the same film fails with a ceiling below its slip', () => {
    expect(line(named(2.7))).toMatchObject({ pass: false, value: { known: expect.stringContaining('at most 2.7 art px') } });
    expect(line(named(2.7)).note).toBeUndefined();
  });

  test('a sheet that is not on the list fails, as it does with no list', () => {
    const plain = line();
    expect(plain.pass).toBe(false);
    expect(line(() => undefined)).toEqual(plain);
  });

  test('a take that cannot be read well is not excused by a number', () => {
    expect(line(named(99), walk.filter((_, i) => i % 2 === 0))).toMatchObject({ pass: false, value: { unread: expect.stringContaining('hides') } });
    expect(line(named(99), walk.slice(0, 50)).pass).toBe(false);
  });
});

describe('the line of a decision entry', () => {
  const entry = (text: string, path = 'decisions/a.md') => ({ path, text: `## a heading\n\n- **What:** something.\n${text}\n- **Retry when:** never.\n` });

  test('names each sheet with its ceiling', () => {
    const known = knownSlips([entry('- **Known slip:** `human_slow_walk_left` at most 1.5 art px, `human_sneak_left` at most 2.5 art px.')]);
    expect([...known]).toEqual([['human_slow_walk_left', { at_most: 1.5, entry: 'decisions/a.md' }], ['human_sneak_left', { at_most: 2.5, entry: 'decisions/a.md' }]]);
  });

  test('the lower of two numbers holds, in whatever order they stand: a ceiling only falls', () => {
    const [low, high] = [entry('- **Known slip:** `a_left` at most 1.2 art px.', 'decisions/low.md'), entry('- **Known slip:** `a_left` at most 3 art px.', 'decisions/high.md')];
    for (const both of [[low, high], [high, low]]) expect(knownSlips(both).get('a_left')).toEqual({ at_most: 1.2, entry: 'decisions/low.md' });
  });

  test('a line that cannot be read stops the gate', () => {
    for (const bad of ['a_left at most 2 art px', '`a_left` 2 art px', '`a_left` at most 2', '`a_left` at most 1.5.2 art px']) expect(() => knownSlips([entry(`- **Known slip:** ${bad}`)]), bad).toThrow('is not');
  });

  test('words about a slip elsewhere in an entry name nothing', () => {
    expect(knownSlips([entry('- **Foot slip:** `a_left` at most 2 art px.')]).size).toBe(0);
  });
});

describe('the cells of an exception', () => {
  const root = mkdtempSync(join(tmpdir(), 'known-slip-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'content/kit/core/chars'), { recursive: true });
  mkdirSync(join(root, 'decisions'));
  writeFileSync(join(root, 'content/kit/core/chars/skeleton_jog_left.png'), cells);
  writeFileSync(join(root, 'decisions/a.md'), '- **Known slip:** `skeleton_jog_left` at most 2.8 art px.\n');

  test("are the kit's own picture, byte for byte", () => {
    expect(line(knownSlipOf(root, cells))).toMatchObject({ pass: true, note: expect.stringContaining('decisions/a.md') });
    expect(line(knownSlipOf(root, Buffer.concat([cells, Buffer.from([0])]))).pass).toBe(false);
    expect(knownSlipOf(root, undefined)(TEX)).toBeUndefined();
    expect(knownSlipOf(root, cells)('core/base-kit:chars/elf_jog_left')).toBeUndefined();
  });

  test('every entry of this repository can be read', () => {
    const repo = join(import.meta.dirname, '../..');
    const sheet = readFileSync(join(repo, 'content/kit/core/chars/human_jog_left.png'));
    expect(() => knownSlipOf(repo, sheet)('core/base-kit:chars/human_jog_left')).not.toThrow();
  });
});
