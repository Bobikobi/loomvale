/** The painted valley's source data. Tests that change a fixture make their own copy. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BlocksFile } from '../../src/painted-blocks';
import type { StreamUnitMeta } from '../../src/painted-stream';

export const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LAND = join(GAME, 'public', 'painted', 'valley-v1');
export const fixture = <T>(name: string): T => JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', name), 'utf8')) as T;
export const painted = <T>(name: string): T => JSON.parse(readFileSync(join(GAME, 'painted', `valley-v1.${name}.json`), 'utf8')) as T;

export const blocks = painted<BlocksFile>('blocks');
interface Scene {
  cols: number;
  rows: number;
  cells: string[];
  width: number;
  height: number;
  feet: [number, number, number][];
  objects: { i: number; kind: string; x0: number; y0: number; w: number; h: number; fx: number; fy: number; masspart?: boolean }[];
  tiles: { units: (StreamUnitMeta & { alpha: string })[]; pieces: [number, number, number][] };
}

let scene: Scene | undefined;
export const valleyScene = (): Scene => (scene ??= JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as Scene);
