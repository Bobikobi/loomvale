/**
 * The creator guide's example passes the check as the guide has a newcomer make it (tools/src/creator-example.ts). The tests
 * themselves run over the same example in .github/workflows/creator-example.yml: too long a run for every change.
 */
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { HANDLE, writeCreatorExample } from '../src/creator-example';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';
import { creatorBorrows } from './helpers/world';

describe("the creator guide's example", () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-example-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  // without the example's own kit: the workflow runs this test in a checkout the example already stands in
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true, filter: (from) => basename(from) !== HANDLE });
  cpSync(join(CONTENT_DIR, 'world.lock.json'), join(root, 'world.lock.json'));
  writeCreatorExample(root);
  const result = runCheck(root);
  const mine = (i: { file: string; where: string; message: string }): boolean => [i.file, i.where, i.message].some((t) => t.includes(HANDLE));

  it('passes the check: no error, and no warning on its files but the core pictures it borrows', () => {
    expect(result.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(result.issues.filter((i) => mine(i) && !creatorBorrows(i))).toEqual([]);
  });

  it('stands the townsperson, cooks the dish, wears the bag and draws the item at 4x density', () => {
    const b = result.assembled.bundle!;
    expect(b.npcs[`${HANDLE}/mira`]?.place.slot).toBe('core/trainers-stall');
    expect(b.items[`${HANDLE}/reed-broth`]?.kind).toBe('food');
    expect(b.items[`${HANDLE}/reed-satchel`]?.wear?.grid).toBeDefined();
    expect(b.items[`${HANDLE}/reed-whistle`]?.sprite).toBe(`${HANDLE}/kit:items/reed-whistle`);
    expect(b.sprites[`${HANDLE}/kit:items/reed-whistle`]?.density).toBe(4);
    for (const id of ['reed-whistle', 'reed-broth', 'reed-satchel']) expect(b.values[`${HANDLE}/${id}`], id).toBeGreaterThan(0);
  });
});
