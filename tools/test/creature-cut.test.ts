import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// The creature clip tools (tools/anim/creature): the motion bars and the roe clip cutter with its width gate are tested by
// python's unittest; this file runs them.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(root, 'tools', 'anim', 'creature');

const havePython = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('creature-cut: python3 with numpy and Pillow is missing here, so the creature tool tests are SKIPPED');

describe('the creature clip tools', () => {
  test.skipIf(!havePython)('their unit tests pass', { timeout: 300_000 }, () => {
    const r = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', dir, '-p', 'test_*.py'], { encoding: 'utf8', cwd: root });
    expect(r.stderr + r.stdout).toMatch(/OK/);
    expect(r.status).toBe(0);
  });
});
