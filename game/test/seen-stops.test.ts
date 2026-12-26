/**
 * What stops the player is seen (the owner, 26.12). The drawn foot lines of the painted valley are held to the drawing: every foot of a line lies within 8 art px of a drawn thing's own
 * pixels. The feet that stop are drawn 12 px above the soles, so a foot is judged from where it stands down to 12 px below.
 *
 * Only cut pieces can be measured. A line whose thing is painted into the ground picture stands in PAINTED_IN by name as not measured: a picture at the game's size judges it, never this
 * file. The list only shrinks. The shut tiles of the map are not judged here either.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { expect, test } from 'vitest';

import { type BlockLine, type BlocksFile, chainOf } from '../src/painted-blocks';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const { lines } = JSON.parse(readFileSync(join(GAME, 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as {
  width: number;
  height: number;
  feet: [number, number, number][];
  objects: { kind: string; x0: number; y0: number; w: number; h: number }[];
  tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
};

const FAR = 8;
const SOLES = 12;
/** Not measured: the thing is painted into the ground picture, whole or in part. */
const PAINTED_IN: readonly string[] = [
  'scarecrow-ring', 'well-fence', 'well-ring', 'hut-rail', 'ring-barrel', 'hut-table',
  'ruin-n-wall', 'ruin-col-1578', 'ruin-frag-sw', 'ruin-south-arc',
  'terr-path-wall', 'terr-step', 'terr-back', 'terr-L', 'terr-encl', 'terr-front',
  'yard-stone', 'ruin-gate-w', 'ruin-north-wall', 'branch-meadow-nw', 'branch-ruin-west', 'branch-ruin-east',
  'branch-reeds', 'branch-south', 'branch-lake', 'log-west', 'planks-shore', 'post-hut',
  'terr-low', 'reeds-river', 'terr-mid', 'bridge-south', 'bridge-north', 'water-1',
  'water-2', 'water-3', 'water-4',
];
/** Not measured: the feet along the tops of the painted terrace walls and banks (radius 0.5 in the land's own list). */
const WALL_TOP_FEET = 261;

/** 1 where a cut thing is drawn; crowns and bushes are no reason for a line to stop anybody */
const drawn = new Uint8Array(scene.width * scene.height);
const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
scene.objects.forEach((o, i) => {
  if (/^(oak|pine|bush)$/.test(o.kind)) return;
  const [unit, sx, sy] = scene.tiles.pieces[i]!;
  const { wide, alpha } = sheets[unit]!;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const [px, py] = [o.x0 + x, o.y0 + y];
    if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) drawn[py * scene.width + px] = 1;
  }
});
const seenBy = (x: number, y: number): boolean => {
  for (let py = Math.floor(y - FAR); py <= y + SOLES + FAR; py++) for (let px = Math.floor(x - FAR); px <= x + FAR; px++) {
    if (px < 0 || py < 0 || px >= scene.width || py >= scene.height || !drawn[py * scene.width + px]) continue;
    if (Math.hypot(px - x, py - Math.min(Math.max(py, y), y + SOLES)) <= FAR) return true;
  }
  return false;
};
const unseen = (line: BlockLine): string[] => chainOf(line).filter(([x, y]) => !seenBy(x, y)).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);

test('every foot of a drawn foot line lies within 8 px of something drawn', () => {
  const over = Object.fromEntries(lines.filter((l) => !PAINTED_IN.includes(l.id)).map((l) => [l.id, unseen(l)] as const).filter(([, at]) => at.length > 0));
  console.log(`OVER ${JSON.stringify(over)}`);
  expect(over).toEqual({});
});

test('the list of what is not measured only shrinks', () => {
  const now = new Map(lines.map((l) => [l.id, unseen(l).length]));
  expect(PAINTED_IN.filter((id) => !now.get(id)), 'measured now, or gone: take the name off the list').toEqual([]);
  expect(scene.feet.filter(([, , r]) => r < 2).length).toBeLessThanOrEqual(WALL_TOP_FEET);
});

test('a line on bare grass is found, and the three heaps as they were are too', () => {
  const laid = (pts: [number, number][], closed = false): number => unseen({ id: 'laid', kind: 'heap', height: 20, r: 3, closed, pts }).length;
  expect(laid([[1900, 1210], [1940, 1210]])).toBeGreaterThan(5);
  expect(laid([[1252, 606], [1263, 592], [1293, 591], [1295, 615], [1284, 637], [1257, 639]], true), 'ruin-heap-c').toBeGreaterThan(0);
  expect(laid([[1206, 735], [1215, 711], [1249, 705], [1267, 723], [1264, 746], [1240, 762], [1213, 755]], true), 'ruin-hole-heap').toBeGreaterThan(0);
  expect(laid([[1420, 553], [1445, 545], [1475, 538], [1503, 530], [1520, 520], [1527, 520], [1527, 569], [1505, 572], [1475, 573], [1445, 580], [1422, 572]], true), 'ruin-heap-nw').toBeGreaterThan(0);
});
