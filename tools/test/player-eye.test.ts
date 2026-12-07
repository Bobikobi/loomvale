import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// The player eye's reviewer (tools/player-eye/review.py) is python with the standard library only; its whole-screen list is
// tested by python's unittest, with no judge called. This file runs those tests.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(root, 'tools', 'player-eye');

const havePython = spawnSync('python3', ['-c', 'import json'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('player-eye: python3 is missing here, so the reviewer tests are SKIPPED');

describe('the player eye reviewer', () => {
  test.skipIf(!havePython)('its unit tests pass', { timeout: 120_000 }, () => {
    const r = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', dir, '-p', 'test_*.py'], { encoding: 'utf8', cwd: root });
    expect(r.stderr + r.stdout).toMatch(/OK/);
    expect(r.status).toBe(0);
  });
});
