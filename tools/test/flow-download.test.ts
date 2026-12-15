import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// The Flow downloader (tools/flow/flowdl.py): a download that comes back empty (credits spent, 0 bytes) is pressed again, and three
// empty files in a row fail loudly. The tests fake the file and stub playwright, so they need only python3; this file runs them.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(root, 'tools', 'flow');

const havePython = spawnSync('python3', ['-c', 'pass'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('flow-download: python3 is missing here, so the Flow downloader tests are SKIPPED');

describe('the Flow downloader', () => {
  test.skipIf(!havePython)('retries an empty download and keeps the good file', { timeout: 120_000 }, () => {
    const r = spawnSync('python3', ['-I', '-m', 'unittest', 'discover', '-s', dir, '-p', 'test_*.py'], { encoding: 'utf8', cwd: root });
    expect(r.stderr + r.stdout).toMatch(/OK/);
    expect(r.status).toBe(0);
  });
});
