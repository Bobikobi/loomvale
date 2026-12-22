/**
 * The torch's check rows (DECISIONS.md, 2026-11-12): a thrown one flies as a hand liftable that exists, and an item of the
 * tool kind `torch` is held in the hand and has its numbers in the params. Each world is a copy of the core with one file edited.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ParamsFile } from '@game/schema';
import { afterAll, describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function errorsAfter<T>(rel: string, change: (data: T) => void): string[] {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-torch-'));
  roots.push(root);
  for (const dir of ['core', 'kit']) cpSync(join(CONTENT_DIR, dir), join(root, dir), { recursive: true });
  const file = join(root, 'core', rel);
  const data = JSON.parse(readFileSync(file, 'utf8')) as T;
  change(data);
  writeFileSync(file, JSON.stringify(data, null, 2));
  return runCheck(root).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
}

describe('the torch', () => {
  it('flies as a hand liftable, never as a large stone or as nothing', () => {
    const row = 'params.torch.flies_as: a thrown torch flies as a hand liftable';
    expect(errorsAfter<ParamsFile>('params.json', () => undefined)).not.toContain(row);
    for (const id of ['core/large-stone', 'core/none']) {
      expect(errorsAfter<ParamsFile>('params.json', (f) => void (f.params.torch!.flies_as = id))).toContain(row);
    }
  });

  it('is held in the hand, and needs its numbers', () => {
    expect(errorsAfter<{ items: { wear?: unknown }[] }>('recipes/torch.json', (f) => delete f.items[0]!.wear))
      .toContain('items.core/torch.wear: a torch is held: give it "wear" with the slot "hand"');
    expect(errorsAfter<ParamsFile>('params.json', (f) => delete f.params.torch))
      .toContain('items.core/torch.tool.kind: a torch needs the numbers of `params.torch`');
  });
});
