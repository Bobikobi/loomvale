import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import rootPackage from '../../package.json';
import gamePackage from '../../game/package.json';

let root: string;
const index = 'game/dist/index.html';
const kept = ['game/dist/assets.js', 'web/dist/index.html', 'game/src/generated/bundle.json'];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'game-build-index-'));
  for (const dir of ['game/dist', 'web/dist', 'game/src/generated', 'tools/src', 'bin']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const file of [index, ...kept]) writeFileSync(join(root, file), file);
  const wrapper = new URL('../src/game-build.mjs', import.meta.url);
  if (existsSync(wrapper)) copyFileSync(wrapper, join(root, 'tools/src/game-build.mjs'));
  // the seats' step of the build (tools/src/seat-build.ts), here one that lays nothing; node reads it without the real tsx
  writeFileSync(join(root, 'tools/src/seat-build.ts'), '');
  mkdirSync(join(root, 'node_modules/tsx'), { recursive: true });
  writeFileSync(join(root, 'node_modules/tsx/package.json'), '{"type":"module","exports":"./index.js"}');
  writeFileSync(join(root, 'node_modules/tsx/index.js'), '');
  // Keep the package scripts and real Node module loading, with tiny build inputs.
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(join(root, 'bin/tsx'), '#!/bin/sh\nexec node "$@"\n', { mode: 0o755 });
  writeFileSync(join(root, 'bin/vite'), '#!/bin/sh\nexec node vite-fixture.mjs "$@"\n', { mode: 0o755 });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function run(script: string, cwd = root) {
  return spawnSync('sh', ['-c', script], {
    cwd, encoding: 'utf8', env: { ...process.env, PATH: join(root, 'bin') + delimiter + process.env.PATH },
  });
}

function expectKept() {
  for (const file of kept) expect(readFileSync(join(root, file), 'utf8')).toBe(file);
}

test('a bundle with a missing sharp import takes away the old game index', () => {
  writeFileSync(join(root, 'tools/src/cli.ts'), "import 'sharp';\n");
  const result = run(rootPackage.scripts.bundle);
  expect(result.stderr).toContain("Cannot find package 'sharp'");
  expect(result.status).not.toBe(0);
  expect(existsSync(join(root, index))).toBe(false);
  expectKept();
});

test('a killed bundle takes away the old game index', () => {
  writeFileSync(join(root, 'tools/src/cli.ts'), "process.kill(process.pid, 'SIGKILL');\n");
  expect(run(rootPackage.scripts.bundle).status).not.toBe(0);
  expect(existsSync(join(root, index))).toBe(false);
  expectKept();
});

test('a successful bundle keeps the other files and a successful build gives a new index', () => {
  writeFileSync(join(root, 'tools/src/cli.ts'), "import { existsSync } from 'node:fs';\nif (existsSync('game/dist/index.html')) process.exit(1);\n");
  expect(run(rootPackage.scripts.bundle).status).toBe(0);
  expect(existsSync(join(root, index))).toBe(false);
  expectKept();
  writeFileSync(join(root, 'game/vite-fixture.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('dist/index.html', 'new build');\n");
  expect(run(gamePackage.scripts.build, join(root, 'game')).status).toBe(0);
  expect(readFileSync(join(root, index), 'utf8')).toBe('new build');
});

test('a game build that fails after writing an index leaves no index', () => {
  writeFileSync(join(root, 'game/vite-fixture.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('dist/index.html', 'unfinished build');\nprocess.exit(7);\n");
  expect(run(gamePackage.scripts.build, join(root, 'game')).status).toBe(7);
  expect(existsSync(join(root, index))).toBe(false);
  expectKept();
});

test('a seat step that fails stops the build with its own code and leaves no index', () => {
  writeFileSync(join(root, 'tools/src/seat-build.ts'), 'process.exit(5);\n');
  writeFileSync(join(root, 'game/vite-fixture.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('dist/index.html', 'new build');\n");
  expect(run(gamePackage.scripts.build, join(root, 'game')).status).toBe(5);
  expect(existsSync(join(root, index))).toBe(false);
  expectKept();
});
