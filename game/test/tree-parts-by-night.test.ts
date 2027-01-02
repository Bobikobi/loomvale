/**
 * By a torch a tree is one body: leaves the painting's cut made a piece of their own (the trees file's `parts`) take the light of the crown round them. At the lake (tile 12,18) piece 240, the
 * top left leaves of oak 288, has the kind 'rock': lit as a built thing it took twice the oak's light, and from its own last row, 82 art px nearer the torch: a bright yellow patch with a hard edge.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { joinTrees, parseTrees } from '../src/painted-fall';
import { parsePieces } from '../src/painted-pieces';
import { type LightRows, lightRows, parseStands } from '../src/painted-stand';
import { type CasterLight, type CasterRaster, lightBody, oneLevel, pieceLevel, rasterCaster, type ReadyLight, readyLights } from '../src/pool-casters';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

interface Piece { i: number; kind: string; x0: number; y0: number; w: number; h: number; fx: number; fy: number }
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(`../painted/${name}`, import.meta.url), 'utf8'));
// the land's pieces, as its crowns file keeps them: 'oak #288', x, y, w, h, foot row
const objects = (read('valley-v1.crowns.json') as { pieces: [string, number, number, number, number, number, string][] }).pieces.map(([who, x0, y0, w, h, fy]): Piece => {
  const [kind, i] = who.split(' #') as [string, string];
  return { i: Number(i), kind, x0, y0, w, h, fx: x0 + Math.floor(w / 2), fy };
});
const ids = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!;
const trees = [...joinTrees(parseTrees(read('valley-v1.trees.json'), 'valley-v1'), ids, objects).values()];

const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
  hold: new Set(), scene: { objects }, spriteObj: objects, pictureIds: ids, stands: parseStands(read('valley-v1.stand.json'), 'valley-v1'), rowsOf: new Map(),
  treeByPiece: new Map(trees.flatMap((t) => t.parts.map((o) => [o.i, t]))),
}) as unknown as { lightRowsOf(i: number): LightRows | undefined; pieceIsBuilt(i: number): boolean };

/** The rows of the land piece `i`'s pixels are lit from, each once. */
const feet = (i: number): number[] => {
  const k = objects.findIndex((o) => o.i === i);
  const rows = mount.lightRowsOf(k);
  return rows ? [...new Set([...rows.d].map((d) => objects[k]!.fy + d))] : [objects[k]!.fy];
};

/** The share of the pool's level the whole body takes: 0.5 for a plant, 1 for a built thing (light.ts CASTER_LIGHT). */
const meanShare = (r: CasterRaster, ready: readonly ReadyLight[], built: boolean): number => {
  const { share, levels } = lightBody(r, ready, undefined, 1, built);
  let [s, l] = [0, 0];
  for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) [s, l] = [s + share[k]!, l + levels[k]!];
  return s / l;
};

/** What piece `i` takes of a torch (land px): the pool's level at the land's pixel (x, y), and the share of it its whole body takes. */
const lit = (i: number, torch: { x: number; y: number }, x: number, y: number): { level: number; mean: number } => {
  const k = objects.findIndex((q) => q.i === i);
  const o = objects[k]!;
  const normal = Uint8ClampedArray.from({ length: o.w * o.h * 4 }, (_, n) => [127, 127, 255, 255][n % 4]!);
  const maps = { aw: o.w, ah: o.h, nw: o.w, nh: o.h, full: true, alpha: new Uint8Array(o.w * o.h).fill(255), normal, rows: mount.lightRowsOf(k) };
  const r = rasterCaster({ bx: o.x0, by: o.y0, bw: o.w, bh: o.h, cutX: 0, cutY: 0, cutW: o.w, cutH: o.h, flipX: false, footY: o.fy }, maps as never, 1, 0, 0);
  const ready = readyLights(r, [{ ...torch, R: 200 } as CasterLight]);
  return { level: lightBody(r, ready).levels[(y - r.y) * r.w + x - r.x]!, mean: meanShare(r, ready, mount.pieceIsBuilt(k)) };
};

describe('a tree of several pieces under a torch', () => {
  test('the leaves at the lake are lit from their oak: one foot row, and one light where the two meet', () => {
    expect(feet(288)).toEqual([848]);
    expect(feet(240)).toEqual([848]);
    for (const torch of [{ x: 736, y: 760 }, { x: 690, y: 800 }, { x: 760, y: 840 }]) {
      const [leaves, oak] = [lit(240, torch, 715, 760), lit(288, torch, 715, 760)];
      expect(oak.level).toBeGreaterThan(0);
      expect(leaves.level).toBeCloseTo(oak.level, 5);
      expect(leaves.mean).toBeCloseTo(oak.mean, 5);
    }
  });

  // while she walks, a piece that waits for its turn keeps the texture it has, turned by the light over it: leaves left out of that would lag behind their crown
  test('the leaves turn with a moving torch as their oak does, by the light over the oak\'s foot row', () => {
    const [o, rows] = [objects.find((q) => q.i === 240)!, mount.lightRowsOf(objects.findIndex((q) => q.i === 240))!];
    expect(rows.whole).toBe(82);
    expect(oneLevel({ rows })).toBe(true);
    const box = { x0: o.x0, x1: o.x0 + o.w, y0: o.y0, y1: o.y0 + o.h };
    const torch = [{ x: 736, y: 800, R: 200 } as CasterLight];
    expect(pieceLevel({ ...box, foot: o.fy, rows }, false, torch, [1])).toEqual(pieceLevel({ ...box, foot: 848 }, false, torch, [1]));
    // a house with a yard before it stands on more rows than one
    const yard = lightRows({ parts: [{ box: [0, 0, 3, 3], ground: 9 }] }, 5, 8, 8)!;
    expect(yard.whole).toBeUndefined();
    expect(oneLevel({ rows: yard })).toBe(false);
  });

  // a felled tree grows again small, its parts drawn at that size about the trunk's foot: at four tenths the leaves hang 33 art px over it, not 82
  test('the leaves of a tree that grows again are lit from its foot at the size it has', () => {
    const k = objects.findIndex((q) => q.i === 240);
    const full = { rows: mount.lightRowsOf(k)! };
    const grown = new Map<unknown, { size: number }>();
    const land = Object.assign(Object.create(mount as object) as object, { pieceMapsOf: new Map([[k, full]]), alteredTrees: grown }) as unknown as { pieceMaps(i: number, budget: { left: number }): { rows: LightRows } };
    const now = (): LightRows => land.pieceMaps(k, { left: 0 }).rows;
    expect(now()).toBe(full.rows);
    const tree = trees.find((t) => t.parts.some((o) => o.i === 240))!;
    grown.set(tree, { size: 0.4 });
    const small = now();
    expect([small.whole, small.all.g1, new Set(small.d)]).toEqual([33, 33, new Set([33])]);
    // kept while the row stays, and the full rows again once the tree is whole
    expect(now()).toBe(small);
    grown.clear();
    expect(now()).toBe(full.rows);
  });

  test('so are the leaves of the two other trees the trees file joins', () => {
    expect([feet(133), feet(227)]).toEqual([[565], [781]]);
  });

  test('a root that ends where its tree does, and a piece of no tree, keep their own foot row', () => {
    expect(feet(245)).toEqual([780]);
    expect(trees.some((t) => t.parts.some((o) => o.i === 2))).toBe(false);
    expect(feet(2)).toEqual([52]);
  });

  test('every part of a joined tree is the tree by night, no built thing; a stone of no tree is one', () => {
    const built = (i: number): boolean => mount.pieceIsBuilt(objects.findIndex((o) => o.i === i));
    expect([133, 227, 240, 245, 288].map(built)).toEqual([false, false, false, false, false]);
    expect(built(2)).toBe(true);
  });
});
