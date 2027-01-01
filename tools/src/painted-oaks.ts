import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';
import { cutSources, cutSpots, oakDrawings, type CutsData } from '../../game/src/painted-cuts-core';
import { CELL, SCENE } from './valley-overlap';

export const OAK_SHEET = `game/painted/${SCENE}.cuts.png`;

export function paintedOaks(b: Bundle, repo: string) {
  const file = join(repo, `game/painted/${SCENE}.cuts.json`);
  if (b.map.id !== 'core/world' || !existsSync(file) || !existsSync(join(repo, OAK_SHEET))) return undefined;
  const data = JSON.parse(readFileSync(file, 'utf8')) as CutsData;
  const x = 1, y = 1 + PAINTED_TOP_ROWS;
  const drawings = oakDrawings(data, cutSpots(b, data), x, y, CELL);
  return { data, drawings, sources: (p: CutsData['pieces'][number]) => cutSources(p, x, y, CELL) };
}
