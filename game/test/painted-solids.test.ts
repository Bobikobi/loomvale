/**
 * No solid thing of the painted valley waits for a player to walk through it. A thing painted into the ground picture has no piece and no foot, so nothing finds it by code: what was
 * found by eye is listed in `valley-v1.solids.json` with its line or its reason, together with the ground pictures it was read from. A cut piece that looks solid and has no foot is found here.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { makeWalkable } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { ART_PX, FOOT_RADIUS, type Open, SOLE_DRAWN, boxFree } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, '..', ...p), 'utf8')) as T;
type Piece = { kind: string; x0: number; y0: number; w: number; h: number };
type Foot = [number, number, number];
const scene = read<{ objects: Piece[]; feet: Foot[] }>('public', 'painted', 'valley-v1', 'scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const solids = read<{
  groundRead: Record<string, string>;
  ground: { at: [number, number]; line?: string; reason?: string }[];
  pieces: Record<string, { hash: string; reason: string }>;
}>('painted', 'valley-v1.solids.json');
const hashes = read<{ pieces: Record<string, string> }>('painted', 'valley-v1.pieces.json').pieces;
const store = read<{ files: { path: string; sha256: string }[] }>('painted', 'valley-v1.json').files;

const walkable = makeWalkable(loadBundle(), true);
const open: Open = (x, y) => walkable(x, y, { restored: ['core/old-bridge'], camp: [] });
/** trees and bushes: a trunk's foot is the woods' own, leaves are walked through */
const LEAVES = /oak|pine|bush/;

/** The pieces 14 px tall and 300 px large or more, on ground she can stand on, whose lower edge has feet over less than a quarter of its width: a neighbour's foot in passing is not its own. */
function unfooted(objects: readonly Piece[], feet: readonly Foot[]): string[] {
  return objects.flatMap((o, i) => {
    if (LEAVES.test(o.kind) || o.h < 14 || o.w * o.h < 300) return [];
    const foot = o.y0 + o.h;
    const near = feet.filter(([x, y]) => x >= o.x0 - 4 && x <= o.x0 + o.w + 4 && y >= foot - Math.max(24, Math.min(o.h, 44)) && y <= foot + 6);
    const across = Array.from({ length: Math.floor(o.w / 2) }, (_, k) => o.x0 + 1 + 2 * k);
    if (across.filter((x) => near.some(([fx, , r]) => Math.abs(fx - x) <= r + FOOT_RADIUS)).length >= across.length / 4) return [];
    let all = 0;
    let free = 0;
    for (let x = o.x0 + o.w / 4; x <= o.x0 + (o.w * 3) / 4; x += 4) for (let y = foot - 8; y <= foot; y += 4) {
      all++;
      if (boxFree(x + ART_PX, y - SOLE_DRAWN + ART_PX * (1 + PAINTED_TOP_ROWS), open, [])) free++;
    }
    return free / all >= 0.25 ? [String(i)] : [];
  });
}
const feet: Foot[] = [...scene.feet, ...woods.trees.map((t): Foot => [t.x, t.y - 1, t.r]), ...blockFeet(blocks) as Foot[]];

test('a solid piece on open ground has a foot, or a reason in valley-v1.solids.json', () => {
  expect(unfooted(scene.objects, feet).filter((i) => !solids.pieces[i]).map((i) => `${i} ${JSON.stringify(scene.objects[Number(i)])}`)).toEqual([]);
});

test('without its line the open stall is found', () => {
  const less = [...scene.feet, ...woods.trees.map((t): Foot => [t.x, t.y - 1, t.r]), ...blockFeet({ ...blocks, lines: blocks.lines.filter((l) => l.id !== 'stall-91') }) as Foot[]];
  expect(unfooted(scene.objects, less)).toContain('91');
});

test('a piece with a reason is still the picture the reason was given for', () => {
  expect(Object.entries(solids.pieces).filter(([i, p]) => hashes[i] !== p.hash).map(([i]) => `piece ${i} is drawn anew: look at it, then give it a line or renew its reason`)).toEqual([]);
});

test('the ground is still the picture its painted things were read from', () => {
  const now = Object.fromEntries(store.filter((f) => /^tiles\/ground-\d/.test(f.path)).map((f) => [f.path, f.sha256.slice(0, 12)]));
  expect(now, 'a ground picture changed: look it over for solid things painted into it, list them in valley-v1.solids.json, then renew groundRead').toEqual(solids.groundRead);
});

test('every thing painted into the ground is stopped by its line or named with its reason', () => {
  for (const g of solids.ground) {
    expect(!!g.line !== !!g.reason, `${g.at}: a line or a reason`).toBe(true);
    if (!g.line) continue;
    const near = blockFeet({ ...blocks, lines: blocks.lines.filter((l) => l.id === g.line) }).some(([x, y]) => Math.hypot(x - g.at[0], y - g.at[1]) < 40);
    expect(near, `${g.at}: ${g.line} lies there`).toBe(true);
  }
});
