import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// The torch in her hand (#1204): game/src/held-torch.data.json, the patches `<race>_torch_<view>` and the flames are made by tools/art/held_torch.py from
// the pictures beside it. No data file in the game has a maker that lives only in somebody's scratch folder: regenerating gives the committed data byte for byte
// and the committed pictures pixel for pixel.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = join(root, 'tools', 'art', 'held_torch.py');

const havePython = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('held-torch-tool: python3 with numpy and Pillow is missing here, so the regeneration check is SKIPPED');

describe('the held torch tool', () => {
  test.skipIf(!havePython)('regenerating gives the committed data byte for byte and the committed pictures pixel for pixel', { timeout: 300_000 }, () => {
    const r = spawnSync('python3', [tool, '--check'], { encoding: 'utf8', cwd: root });
    expect(r.stdout + r.stderr).toContain('0 output(s) differ');
    expect(r.status).toBe(0);
  });
});
