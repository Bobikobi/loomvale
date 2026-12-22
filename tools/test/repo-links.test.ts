import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** The repository was renamed once. A link by the old name works only while GitHub forwards it, and that ends the day the name is used again. */
test('no page, link or tool people use names the repository by its old name', () => {
  const root = join(import.meta.dirname, '../..');
  let found = '';
  try {
    found = execFileSync('git', ['grep', '-lE', 'Bobikobi/GAME([^-A-Za-z]|$)', '--', '.github', 'docs/creators', 'docs/legal', 'docs/team', 'game/src', 'web', 'tools/src', 'tools/art-library', 'tools/art-pixellab', ':!docs/team/NEXT.md', ':!web/test/dev-privacy.test.ts'], { cwd: root, encoding: 'utf8' });
  } catch (e) {
    if ((e as { status?: number }).status !== 1) throw e; // 1: nothing found
  }
  expect(found).toBe('');
});
