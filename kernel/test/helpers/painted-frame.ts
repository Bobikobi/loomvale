/** The painted valley as it stood at frame 2, from its fixture: a map that stays frame 2 however far the shipped one goes on. */
import { readFileSync } from 'node:fs';

import type { Bundle } from '../../src';
import { assemble } from '../../../tools/src/assemble.js';
import { readBoard } from '../../../tools/src/board.js';
import { loadAll } from '../../../tools/src/load.js';
import { loadPixelBundle } from '../../../tools/test/helpers/world.js';

const PAINTED = new URL('../../../tools/test/fixtures/painted-valley/', import.meta.url);

// both frames are core content alone: the tests pin what stands where, and a creator's townsperson adds nothing to it
export const classic: Bundle = loadPixelBundle({ core: true });
export const REMAP = { slots: classic.map.slots.filter((s) => s.id !== 'core/keystone').map(({ id, x, y, w, h }) => ({ id, x, y, w, h })) };

/** The content of today on the painted valley's map and wake tiles, its map one frame on and carrying the classic slots. */
export function paintedBundle(): Bundle {
  const files = loadAll().files.filter((f) => !f.rel.startsWith('extensions/'));
  const file = JSON.parse(readFileSync(new URL('map.json', PAINTED), 'utf8')) as { map: Record<string, unknown> };
  file.map = { ...file.map, frame: 2, remap: REMAP };
  const wakes = JSON.parse(readFileSync(new URL('wakes.json', PAINTED), 'utf8')) as Record<string, { x: number; y: number }>;
  for (const f of files) {
    const data = f.data as unknown as { type: string; id?: string; pocket?: { wake: { x: number; y: number } } };
    if (f.rel === 'core/map.json') f.data = file as unknown as typeof f.data;
    else if (data.type === 'pocket' && data.id && wakes[data.id] && data.pocket) data.pocket.wake = wakes[data.id]!;
  }
  const bundle = assemble(files, readBoard()).bundle;
  if (!bundle) throw new Error('The painted valley did not assemble into a bundle.');
  return { ...bundle, tag: 'painted-frame-2' };
}
