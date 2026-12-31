import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const valley = join(root, 'game', 'public', 'painted', 'valley-v1');
const haveValley = existsSync(join(valley, 'scene.json'));
const havePython = spawnSync('python3', ['-c', 'import numpy, PIL']).status === 0;

test.skipIf(!havePython || (!haveValley && !process.env.CI))('the served valley has the mended crown silhouettes', () => {
  const result = spawnSync('python3', [join(root, 'tools', 'art', 'test_crown_edges.py'), valley], { encoding: 'utf8' });
  expect(result.status, result.stderr || result.error?.message).toBe(0);
});
