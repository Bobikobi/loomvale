import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test } from 'vitest';

import type { Check } from '../src/clip-gate';
import { entriesOf, knownSlipOf, knownSlips, type KnownSlip } from '../src/clip-gate-known';
import { checkSteps } from '../src/clip-gate-steps';
import { foldText } from '../src/decisions/fold';

/** A run of 16 pictures, 64 art px a cycle, each up for two frames of 60 a second. One foot of the two is drawn 3 art px off its place from its fourth picture on: over the bar of 1. */
const PICTURE_PX = 4;
const drawn = new PNG({ width: 16 * 128, height: 128 });
const box = (cell: number, x: number, y: number, w: number, h: number): void => {
  for (let j = y; j < y + h; j++) drawn.data.fill(Buffer.from([200, 200, 200, 255]), (j * drawn.width + cell * 128 + x) * 4, (j * drawn.width + cell * 128 + x + w) * 4);
};
for (let n = 0; n < 16; n++) {
  const at = n % 8;
  box(n, 56, 60, 8, 40);
  if (at < 6) box(n, 70 - at * PICTURE_PX + (n >= 8 && at >= 3 ? 3 : 0), 100, 14, 22);
  else box(n, 58, 96, 14, 14);
}
const cells = PNG.sync.write(drawn);
const TEX = 'core/base-kit:chars/human_jog_left';
const walk = Array.from({ length: 260 }, (_, i) => ({ take: 0, tex: TEX, frame: String(Math.floor(i / 2) % 16), flip: false, x: (1000 + i * 2) / 4, dw: 32, ox: 0.5, bpx: 1000 + i * 2, bpy: 0, speed: 120, moving: true }));

const line = (known?: (tex: string) => KnownSlip | undefined, take: readonly object[] = walk): Check =>
  checkSteps({ sheet: PNG.sync.read(cells), log: JSON.stringify({ rows: take }) }, { known, meta: { steps_per_cycle: 2 } }).find((c) => c.id === 'step-slip')!;
const named = (at_most: number) => (tex: string): KnownSlip | undefined => (tex === TEX ? { at_most, entry: 'decisions/x.md' } : undefined);

describe('step-slip of a sheet a decision entry names', () => {
  test('passes up to the number written there, and says the number and the bar', () => {
    expect(line(named(3.05))).toMatchObject({ pass: true, value: { slid_art_px: { worst: expect.closeTo(3, 1) } }, bar: expect.stringContaining('at most 1 art px'), note: expect.stringContaining('known exception 3.05 art px, bar 1 art px') });
  });

  test('the same film fails with a ceiling below its slip', () => {
    expect(line(named(2.9))).toMatchObject({ pass: false, value: { known: expect.stringContaining('at most 2.9 art px') } });
    expect(line(named(2.9)).note).toBeUndefined();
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
  const entry = (text: string, path = 'decisions/a.md') => ({ path, heading: '2026-12-24 ✅ a heading', lines: ['- **What:** something.', ...text.split('\n'), '- **Retry when:** never.'] });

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

  test('a sheet with a hyphen, and one of another creator, can be named', () => {
    expect([...knownSlips([entry('- **Known slip:** `elf_reed-walker_left` at most 2 art px, `someone/a_left` at most 3 art px.')]).keys()]).toEqual(['elf_reed-walker_left', 'someone/a_left']);
  });

  test('a line that means to name a slip in another form stops the gate too', () => {
    for (const bad of ['* **Known slip:** `a_left` at most 2 art px', '  - **Known slip:** `a_left` at most 2 art px', '- **Known slips:** `a_left` at most 2 art px', '- **Known slip**: `a_left` at most 2 art px']) expect(() => knownSlips([entry(bad)]), bad).toThrow('is not');
  });

  test('an example in a fenced block names nothing', () => {
    expect(knownSlips([entry('```\n- **Known slip:** `a_left` at most 2 art px\n```')]).size).toBe(0);
  });

  test('an entry that failed or was superseded has withdrawn its sheets', () => {
    const stands = entry('- **Known slip:** `a_left` at most 2 art px');
    expect(knownSlips([stands]).size).toBe(1);
    for (const sign of ['❌', '⏸ superseded', '🔁']) expect(knownSlips([{ ...stands, heading: `2026-12-24 ${sign} a heading` }]).size, sign).toBe(0);
  });

  test('words about a slip elsewhere in an entry name nothing', () => {
    expect(knownSlips([entry('- **Foot slip:** `a_left` at most 2 art px.')]).size).toBe(0);
  });
});

describe('an entry a release folded into DECISIONS.md', () => {
  const made: string[] = [];
  afterAll(() => { for (const root of made) rmSync(root, { recursive: true, force: true }); });
  const name = '2026-12-24-her-walk.md';
  const entry = (most: number, heading = 'Her walk is over the bar') => `## 2026-12-24 ✅ ${heading}\n\n- **Known slip:** \`human_jog_left\` at most ${most} art px.\n- **Retry when:** it is redrawn.\n`;
  /** a repository with these entries in the log and, when there is one, a file in the folder; the fold takes the folder away with its last file */
  const repo = (folded: string[], file?: string): string => {
    const root = mkdtempSync(join(tmpdir(), 'known-fold-'));
    made.push(root);
    mkdirSync(join(root, 'content/kit/core/chars'), { recursive: true });
    writeFileSync(join(root, 'content/kit/core/chars/human_jog_left.png'), cells);
    writeFileSync(join(root, 'DECISIONS.md'), foldText('# Decisions\n\nWords.\n', folded.map((text) => ({ name, text }))));
    if (file !== undefined) { mkdirSync(join(root, 'decisions')); writeFileSync(join(root, 'decisions', name), file); }
    return root;
  };
  const slipOf = (root: string) => knownSlipOf(root, cells)(TEX);

  test('still names its sheet, by its heading', () => {
    expect(slipOf(repo([], entry(3.1)))).toEqual({ at_most: 3.1, entry: `decisions/${name}` });
    const after = repo([entry(3.1)]);
    expect(slipOf(after)).toEqual({ at_most: 3.1, entry: 'DECISIONS.md, "2026-12-24 ✅ Her walk is over the bar"' });
    expect(line(knownSlipOf(after, cells))).toMatchObject({ pass: true, note: expect.stringContaining('DECISIONS.md') });
  });

  test('the lower of two numbers holds across the log and the folder, whichever has it', () => {
    expect(slipOf(repo([entry(3.1)], entry(2, 'Her walk is better')))).toMatchObject({ at_most: 2, entry: `decisions/${name}` });
    expect(slipOf(repo([entry(2)], entry(3.1, 'Her walk is worse')))).toMatchObject({ at_most: 2, entry: expect.stringContaining('DECISIONS.md') });
    expect(line(knownSlipOf(repo([entry(2)], entry(3.1, 'Her walk is worse')), cells)).pass).toBe(false);
  });

  test('a repository with neither names nothing', () => {
    const none = mkdtempSync(join(tmpdir(), 'known-none-'));
    made.push(none);
    expect(entriesOf(none)).toEqual([]);
  });
});

describe('the cells of an exception', () => {
  const root = mkdtempSync(join(tmpdir(), 'known-slip-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'content/kit/core/chars'), { recursive: true });
  mkdirSync(join(root, 'decisions'));
  writeFileSync(join(root, 'content/kit/core/chars/human_jog_left.png'), cells);
  writeFileSync(join(root, 'decisions/a.md'), '## 2026-12-24 ✅ a heading\n\n- **Known slip:** `human_jog_left` at most 3.1 art px.\n');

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
