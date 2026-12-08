import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// The painted valley's ground plate carries no straight cut (tools/art/plate_cuts.py): a patch's box left a straight sand/grass edge and a
// step in the water line at the camp's river bank. The tool's unit tests run here, and the check runs on the plate the build fetched.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tiles = join(root, 'game', 'public', 'painted', 'valley-v1', 'tiles');
const tool = join(root, 'tools', 'art', 'plate_cuts.py');

const havePython = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('plate-cuts: python3 with numpy and Pillow is missing here, so the plate checks are SKIPPED');
// CI bundles before it tests, so the plate is there: a missing one fails the check there instead of skipping it
const havePlate = existsSync(join(tiles, 'ground-0-0.webp'));
if (!havePlate) console.warn('plate-cuts: the painted valley is not fetched here (pnpm bundle), so the check of the real plate is SKIPPED');

describe('straight cuts in the painted ground plate', () => {
  test.skipIf(!havePython)('the tool finds a cut and mends it (python unit tests)', { timeout: 300_000 }, () => {
    const r = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', join(root, 'tools', 'art'), '-p', 'test_plate_*.py'], { encoding: 'utf8', cwd: root });
    expect(r.stderr + r.stdout).toMatch(/OK/);
    expect(r.status).toBe(0);
  });

  test.skipIf(!havePython || (!havePlate && !process.env.CI))("the valley's ground plate has none", { timeout: 300_000 }, () => {
    const r = spawnSync('python3', [tool, '--tiles', tiles, '--check'], { encoding: 'utf8', cwd: root });
    expect(r.stdout + r.stderr).toContain('0 straight cut(s) in the ground plate');
    expect(r.status).toBe(0);
  });
});
