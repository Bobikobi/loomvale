import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { reportBuilds } from '../src/build-provenance';
import { main as stills } from '../src/painted-stills';
import { main as compare } from '../src/pixel-compare';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'build-provenance-')); });
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

test('stills stops on a missing index before reading scenes or opening a browser', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await stills(['--dist', root, '--scenes', join(root, 'missing-scenes.json'), '--out', root])).toBe(1);
  expect(error).toHaveBeenCalledExactlyOnceWith(`No index.html in the build folder ${root}.`);
});

test('pixel compare stops on a missing index in either build', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const dist = join(root, 'a');
  mkdirSync(dist);
  writeFileSync(join(dist, 'index.html'), 'abc');
  expect(await compare(['--a', dist, '--b', root])).toBe(2);
  expect(error).toHaveBeenCalledExactlyOnceWith(`No index.html in the build folder ${root}.`);
});

test('reports index bytes and time once per build, including an existing remote commit', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const dist = join(root, 'game-dist');
  const index = join(dist, 'index.html');
  const date = new Date('2026-12-30T10:11:12.000Z');
  const sha = 'a'.repeat(40);
  mkdirSync(dist);
  writeFileSync(index, 'abc');
  utimesSync(index, date, date);
  writeFileSync(join(root, 'result.json'), JSON.stringify({ kind: 'test', sha, steps: [{ name: 'build', exit: 0 }] }));
  expect(reportBuilds(dist, `${dist}/.`)).toBe(true);
  expect(log).toHaveBeenCalledExactlyOnceWith(`Build ${dist} · index ba7816bf8f01 · built ${date.toISOString()} (index mtime) · commit ${sha}`);

  log.mockClear();
  writeFileSync(join(root, 'result.json'), JSON.stringify({ kind: 'test', sha, steps: [{ name: 'build', exit: 1 }] }));
  expect(reportBuilds(dist)).toBe(true);
  expect(log).toHaveBeenCalledExactlyOnceWith(`Build ${dist} · index ba7816bf8f01 · built ${date.toISOString()} (index mtime)`);
});
