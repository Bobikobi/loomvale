import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const KEPT = [
  'DECISIONS.md', 'decisions', // what was written then
  'schema/json', 'schema/src/emit.ts', 'schema/test/feed.test.ts', 'schema/test/hub-data.test.ts', // a schema's $id is an identifier, not a page
  'tools/test/fixtures/hub/pulls.json', // GitHub's answer as it was recorded
  'tools/test/pre-push-hook.test.ts', 'web/test/dev-privacy.test.ts', 'tools/test/repo-links.test.ts', // they name the old address to refuse it
];

/** The repository was renamed once. A link by the old name works only while GitHub forwards it, and that ends the day the name is used again. */
test('no page, link or tool names the repository by its old name', () => {
  const root = join(import.meta.dirname, '../..');
  let found = '';
  try {
    found = execFileSync('git', ['grep', '-lE', 'Bobikobi/GAME([^-A-Za-z]|$)', '--', '.', ...KEPT.map((f) => `:!${f}`)], { cwd: root, encoding: 'utf8' });
  } catch (e) {
    if ((e as { status?: number }).status !== 1) throw e; // 1: nothing found
  }
  expect(found).toBe('');
});
