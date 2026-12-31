/**
 * The walker's outline of the round feet (walking.ts) is made when the land loads and then only patched: a felled tree takes its feet out, a fence that opens takes a
 * chain of them, and either may come back. A patched outline must be the very one a fresh walker would make of the same feet, or a walk would depend on what stood before.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

import { type BlocksFile, blockFeet, landDiscs, standingBlocks } from '../src/painted-blocks';
import { type Disc, FACE_DISC_RADIUS, Walker, trunkDiscsOf } from '../src/walking';

const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(LAND, file), 'utf8')) as T;

interface Flat { ax: number; ay: number; bx: number; by: number; nx: number; ny: number }
interface Outline { buckets: Map<number, { rounds: Disc[]; flats: Flat[] }>; paired(d: Disc): boolean }

const flatsOf = (walker: Walker): Set<Flat> => new Set([...(walker as unknown as { outline: Outline }).outline.buckets.values()].flatMap((b) => b.flats));

/** What the walker's outline holds, by value: each tile's feet (and whether each is paired) and its flats, in no order. */
function shape(walker: Walker): Map<number, string> {
  const outline = (walker as unknown as { outline: Outline }).outline;
  const n = (v: number) => v.toFixed(4);
  const out = new Map<number, string>();
  for (const [key, b] of outline.buckets) {
    if (b.rounds.length === 0 && b.flats.length === 0) continue;
    const feet = b.rounds.map((d) => `${d.x},${d.y},${d.r},${outline.paired(d)}`).sort();
    const flats = b.flats.map((e) => [`${n(e.ax)} ${n(e.ay)}`, `${n(e.bx)} ${n(e.by)}`].sort().concat(n(e.nx), n(e.ny)).join(' ')).sort();
    out.set(key, JSON.stringify([feet, flats]));
  }
  return out;
}

const fresh = (feet: readonly Disc[]): Map<number, string> => {
  const walker = new Walker();
  walker.learn(feet);
  return shape(walker);
};

describe("the walker's outline of the round feet", () => {
  const scene = read<{ feet: [number, number, number][] }>('scene.json');
  const woods = read<{ trees: { x: number; y: number; r: number }[] }>('woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const blocks = read<BlocksFile>('blocks.json');
  const lines = blockFeet(blocks);
  const all = trunkDiscsOf([...scene.feet, ...woods, ...lines], 1, 1).filter((d) => d.r !== FACE_DISC_RADIUS);

  test('patched as feet leave and come back, is the one made afresh from the same feet', () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const walker = new Walker();
    walker.learn(all);
    const whole = shape(walker);
    expect(whole.size).toBeGreaterThan(0);
    // one trunk, a handful, the last few hundred (fence chains), then many small changes one after another; a foot that stays is the same disc, as the game's lists keep it
    const takes: ReadonlySet<number>[] = [new Set([100]), new Set(Array.from({ length: 20 }, () => Math.floor(random() * all.length))), new Set(Array.from({ length: 400 }, (_, i) => all.length - 1 - i))];
    for (let k = 0; k < 12; k++) takes.push(new Set(Array.from({ length: 1 + Math.floor(random() * 30) }, () => Math.floor(random() * all.length))));
    for (const [k, take] of takes.entries()) {
      const left = all.filter((_, i) => !take.has(i));
      const before = k === 0 ? flatsOf(walker) : undefined;
      walker.learn(left);
      // one trunk gone leaves the far tangents as they were: a patch, not the whole outline made again
      if (before) expect([...flatsOf(walker)].filter((e) => before.has(e)).length).toBeGreaterThan(before.size * 0.9);
      // making an outline afresh costs more than a patch: the first three, the large ones, and the last are compared
      if (k < 3 || k === takes.length - 1) expect(shape(walker), `without take ${k}`).toEqual(fresh(left));
    }
    walker.learn([...all]);
    expect(shape(walker)).toEqual(whole);
    // and a list of new discs for the same feet is right too, whoever makes it
    walker.learn(all.map((d) => ({ ...d })));
    expect(shape(walker)).toEqual(whole);
  });

  test('the arch way restored, and forty other thinnings, patch to the outline made afresh', () => {
    // a restore takes a whole chain of neighbours at once: the case where the leaving feet are each other's neighbours
    const arch = new Set(trunkDiscsOf(blockFeet({ ...blocks, lines: blocks.lines.filter((l) => l.until?.split('#')[0] === 'core/arch-way') }), 1, 1).map((d) => `${d.x},${d.y},${d.r}`));
    expect(arch.size).toBeGreaterThan(50);
    const lists = [all.filter((d) => !arch.has(`${d.x},${d.y},${d.r}`)), ...Array.from({ length: 40 }, (_, i) => all.filter((_d, j) => (j * 7919 + i * 13) % 101 >= 8))];
    expect(lists[0]!.length).toBeLessThan(all.length);
    const walker = new Walker();
    walker.learn(all);
    const whole = shape(walker);
    for (const [i, left] of lists.entries()) {
      walker.learn(left);
      expect(shape(walker), `list ${i}`).toEqual(fresh(left));
      walker.learn([...all]);
      expect(shape(walker), `back from list ${i}`).toEqual(whole);
    }
  }, 120_000);

  test('the painted land lists the same disc for a foot that stays through a restore, which is what lets the outline be patched', () => {
    const list = landDiscs(1, 1);
    const plate = [scene, () => scene.feet] as const;
    const before = new Set(list(blocks, plate));
    const after = list(standingBlocks(blocks, blocks.lines.flatMap((l) => l.until ?? [])), plate);
    expect(after.length).toBeGreaterThan(0);
    expect(after.length).toBeLessThan(before.size);
    expect(after.filter((d) => !before.has(d))).toEqual([]);
  });

  test('takes two feet on one spot, one going and coming back', () => {
    const a = { x: 500, y: 500, r: 9 };
    const b = { x: 520, y: 500, r: 9 };
    const walker = new Walker();
    walker.learn([a, { ...a }, b]);
    walker.learn([a, b]);
    walker.learn([a, { ...a }, b]);
    walker.learn([a, b]);
    expect(shape(walker)).toEqual(fresh([a, b]));
    walker.learn([b]);
    expect(shape(walker)).toEqual(fresh([b]));
  });
});
