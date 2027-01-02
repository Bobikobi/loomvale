/** The list of the painting's trees that fall and the nodes on the map say the same (tools/src/painted-falls.ts). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { parseTrees } from '../../game/src/painted-fall';
import { REPO_ROOT } from '../src/load';
import { checkPaintedFalls, fallIssues } from '../src/painted-falls';
import { loadBundle } from './helpers/world';

const read = (name: string): unknown => JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', name), 'utf8'));
const b = loadBundle();
const file = parseTrees(read('valley-v1.trees.json'), 'valley-v1')!;
const pieces = new Set(Object.values((read('valley-v1.pieces.json') as { pieces: Record<string, string> }).pieces));
const said = (trees: typeof file.trees): string[] => fallIssues(b, { ...file, trees }, pieces).map((i) => `${i.where}: ${i.message}`);

describe("the painting's trees that fall", () => {
  it('passes the shipped land', () => {
    expect(checkPaintedFalls(b)).toEqual([]);
  });

  it('refuses a node with no line, and a land with nodes and no file', () => {
    expect(said(file.trees.slice(1))).toEqual([expect.stringContaining(`on ${file.trees[0]!.x},${file.trees[0]!.y} is a tree of the painting and has no line here`)]);
    expect(fallIssues(b, undefined, pieces)).toHaveLength(1);
  });

  it('refuses a line with no node, a piece the land does not hold, and one piece named twice', () => {
    const [first, second] = file.trees as [(typeof file.trees)[0], (typeof file.trees)[0]];
    const spare = [...pieces].find((p) => !file.trees.some((t) => t.piece === p || t.parts?.includes(p)))!;
    const at = file.trees.length;
    expect(said([...file.trees, { x: 1, y: 1, piece: spare }])).toEqual([expect.stringContaining(`trees.${at}: no painted node stands on 1,1`)]);
    expect(said([{ ...first, piece: '000000000000' }, ...file.trees.slice(1)])).toEqual([expect.stringContaining('trees.0: the land has no piece 000000000000')]);
    expect(said([first, { ...second, parts: [first.piece] }, ...file.trees.slice(2)])).toEqual([expect.stringContaining(`trees.1: piece ${first.piece} is named already`)]);
    expect(said([{ ...first, parts: ['000000000000'] }, ...file.trees.slice(1)])).toEqual([expect.stringContaining('trees.0: the land has no piece 000000000000')]);
  });

  it('takes a node drawn again in place of its line, and refuses one that is no node or has a line too', () => {
    const again = (redrawn: { x: number; y: number }[]): string[] => fallIssues(b, { ...file, redrawn }, pieces).map((i) => i.message);
    expect(again(file.redrawn!)).toEqual([]);
    expect(again(file.redrawn!.slice(1))).toEqual([expect.stringContaining('has no line here')]);
    for (const t of [{ x: 1, y: 1 }, file.trees[0]!]) expect(again([...file.redrawn!, { x: t.x, y: t.y }])).toEqual([expect.stringContaining(`no painted node stands on ${t.x},${t.y}`)]);
  });

  it('asks nothing of a world without such trees', () => {
    expect(fallIssues({ instances: {}, resources: {} }, undefined, pieces)).toEqual([]);
  });
});
