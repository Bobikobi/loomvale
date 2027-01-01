import { readFileSync } from 'node:fs';
import type { Bundle } from '@game/kernel';

import { parseTrees, tileKey } from '../../src/painted-fall';

const file = parseTrees(JSON.parse(readFileSync(new URL('../../painted/valley-v1.trees.json', import.meta.url), 'utf8')), 'valley-v1');
if (!file) throw new Error('Missing painted oak joins for the valley');
const joined = new Set(file.trees.map(({ x, y }) => tileKey(x, y)));

/** The published valley draws these nodes itself. The kit foot is only for the fallback drawing. */
export const paintedOakAt = (b: Bundle) => (id: string): boolean => {
  const inst = b.instances[id];
  return !!inst && joined.has(tileKey(inst.x, inst.y));
};
