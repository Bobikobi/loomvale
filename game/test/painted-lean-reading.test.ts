/**
 * A tree the land's stand file reads stands still and is drawn row by row; every other tree sways and is drawn whole, as before. The terrace edge's trunk ends carry a skirt of
 * ferns under the trunk, and as one swaying picture they covered a body standing in front of the trunk down to the skirt's lowest row.
 */
import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { type Pieces, parsePieces } from '../src/painted-pieces';
import { type Stands, parseStands } from '../src/painted-stand';
import { leanOf } from '../src/painted-wind';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

interface Tree { i: number; kind: string; h: number; w: number; masspart?: boolean }
const file = (name: string): unknown => JSON.parse(readFileSync(new URL(`../painted/valley-v1.${name}.json`, import.meta.url), 'utf8'));
const pictureIds = parsePieces(file('pieces'), 'valley-v1') as Pieces;
const stands = parseStands(file('stand'), 'valley-v1') as Stands;
const numbered = Object.entries(pictureIds.pieces).map(([i, id]) => ({ i: Number(i), id }));
const lean = (o: Tree, ...hold: string[]): number =>
  Object.assign(Object.create(PaintedMount.prototype) as { leanFor(o: Tree): number }, { stands, pictureIds, hold: new Set(hold) }).leanFor(o);

test('the skirted trunk ends of the terrace edge are read, and stand still', () => {
  for (const i of [547, 556, 558, 559, 560, 567]) {
    expect(stands.pieces[pictureIds.pieces[i]!], `piece ${i}`).toBeDefined();
    expect(lean({ i, kind: 'oak', w: 60, h: 83 }), `piece ${i}`).toBe(0);
  }
});

test('a tree with no reading leans as its kind and height do, and so does a read one when the rows are held off', () => {
  const unread = numbered.filter(({ id }) => !stands.pieces[id]);
  expect(unread.length).toBeGreaterThan(500);
  for (const { i } of unread) for (const h of [30, 83, 160]) expect(lean({ i, kind: 'oak', w: 60, h })).toBe(leanOf('oak', h));
  expect(lean({ i: 547, kind: 'oak', w: 91, h: 83 }, 'nostand')).toBe(leanOf('oak', 83));
});

test('a read trunk end stays in front of the oak that grows on it: a lower row let that oak\'s trunk stand over it', () => {
  const { map } = JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8')) as { map: { slots: { id: string; kind: string; x: number; y: number }[] } };
  const { pieces: crowns } = file('crowns') as { pieces: [name: string, x: number, y: number, w: number, h: number, foot: number, mask: string][] };
  const oaks = map.slots.filter((s) => s.kind === 'resource' && s.id.includes('oak'));
  expect(oaks.length).toBeGreaterThan(5);
  let met = 0;
  for (const i of [547, 556, 558, 559, 560, 567]) {
    const [, x, y, w, , foot] = crowns.find(([name]) => name.endsWith(`#${i}`))!;
    for (const oak of oaks) {
      // a tile is 64 art px, the land begins one tile in and below the rows that wait for their paint, and a kit tree stands on its tile's lower edge
      const [ox, row] = [oak.x * 64 - 32, (oak.y - PAINTED_TOP_ROWS) * 64];
      if (ox < x || ox > x + w || row > foot || row < y) continue;
      met++;
      for (const p of stands.pieces[pictureIds.pieces[i]!]!.parts!) expect(y + p.ground, `piece ${i} and ${oak.id}`).toBeGreaterThanOrEqual(row);
    }
  }
  expect(met).toBe(1); // 559 and the oak of tile 15,28
  // that oak's trunk stands in 559's columns, and its drawing reaches over 556 and 558 beside it: their rows are held to its row by name
  const oak = oaks.find((s) => s.x === 15 && s.y === 28)!;
  for (const i of [556, 558, 559]) {
    const [, , y] = crowns.find(([name]) => name.endsWith(`#${i}`))!;
    for (const p of stands.pieces[pictureIds.pieces[i]!]!.parts!) expect(y + p.ground, `piece ${i}`).toBeGreaterThanOrEqual((oak.y - PAINTED_TOP_ROWS) * 64);
  }
});
