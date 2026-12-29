/**
 * The lists that know a thing by its picture's name, held against the names the valley's things really wear: a painted land draws many of them from a copy of the picture, and a list that does not
 * know the copy passes the thing by without a word (the oaks on paving, #2073; the fallen logs, whose shade and grass were gone from the day their trunks took the painting's colours).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as PhaserNS from 'phaser';
import { afterAll, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { drawingAt, familyOf } from '../src/nodedrawing';
import { PLACED, STANDS_KIT } from '../src/painted-blades-core';
import type { CutsData } from '../src/painted-cuts-core';
import { LIES, STANDING } from '../src/painted-threads-core';
import { seatsOnStone } from '../src/tree-seat-core';

vi.mock('phaser', () => ({ Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } } }));
const { PaintedBark, barkSetOf } = await import('../src/painted-bark');
const { PaintedCuts } = await import('../src/painted-cuts');

const b = loadBundle();
app.bundle = b;
afterAll(() => void (app.bundle = undefined as never));

/** every texture is already there, so the makers only name their copies */
const textures = { exists: () => true } as unknown as PhaserNS.Textures.TextureManager;
const data = JSON.parse(readFileSync(join(__dirname, '../painted/valley-v1.cuts.json'), 'utf8')) as CutsData;
const cuts = new PaintedCuts(textures, b, { data, sheet: {} as HTMLCanvasElement }, 1, 1);
const bark = new PaintedBark(textures, barkSetOf('valley-v1')!);

/** each thing of the map with the names it can be drawn under, as painted.ts `lightKit` dresses it, and `stoneSkin` where it may take a seat on paving */
const things = [
  ...b.map.props.map((p) => ({ ref: p.sprite, x: p.x + p.w / 2, y: p.y + p.h })),
  ...Object.entries(b.instances).map(([id, i]) => ({ ref: drawingAt(b, id), x: i.x + 0.5, y: i.y + 1 })),
].flatMap(({ ref, x, y }) => {
  if (!ref) return [];
  const worn = cuts.skin(ref, x * 16, y * 16) ?? bark.skin(ref, x * 16, y * 16);
  return [{ ref, at: `${Math.floor(x)},${y - 1}`, names: seatsOnStone(familyOf(b, worn)) ? [worn, `stone:${worn}`] : [worn] }];
});

test('the valley draws things from copies of every kind', () => {
  const kinds = new Set(things.flatMap((t) => t.names.filter((n) => n !== t.ref).map((n) => n.replace(/\d.*|:.*/, ''))));
  expect([...kinds].sort()).toEqual(['bark', 'cut', 'stone']);
});

test.each([['PLACED', PLACED], ['STANDS_KIT', STANDS_KIT], ['STANDING', STANDING], ['LIES', LIES]] as const)('%s knows a thing of the valley by every name it wears', (_, list) => {
  const missed = things.flatMap((t) => t.names.filter((n) => list.test(familyOf(b, t.ref)) && !list.test(familyOf(b, n))).map((n) => `${n} at ${t.at}`));
  expect(missed).toEqual([]);
});
