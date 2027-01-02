/**
 * The trees of the painting that can be felled (a resource with `painted`): every node has its line in the land's trees file, every line its node, and every line's pieces are ones the land
 * holds. A node whose painted tree was taken out stands in `redrawn` in place of a line. A node with no line would stand as the kit's oak on top of a painted one; a line with no node is a tree that never falls; a piece's id can change when the land is cut again.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Bundle } from '@game/kernel';
import { parseTrees, tileKey, type TreesFile } from '../../game/src/painted-fall';
import { REPO_ROOT, type Issue } from './load';
import { SCENE } from './valley-overlap';

const TREES = `game/painted/${SCENE}.trees.json`;
const PIECES = `game/painted/${SCENE}.pieces.json`;

export function fallIssues(b: Pick<Bundle, 'instances' | 'resources'>, file: TreesFile | undefined, pieces: ReadonlySet<string>): Issue[] {
  const nodes = Object.entries(b.instances).filter(([, i]) => i.kind === 'resource' && b.resources[i.source]?.painted);
  if (!nodes.length && !file) return [];
  const err = (where: string, message: string): Issue => ({ file: TREES, where, message, level: 'error' });
  if (!file) return [err('trees', `is missing or not one the game reads, and ${nodes.length} nodes are trees of the painting`)];
  const issues: Issue[] = [];
  const open = new Map(nodes.map(([id, i]) => [tileKey(i.x, i.y), id]));
  const seen = new Set<string>();
  file.trees.forEach((t, k) => {
    const where = `trees.${k}`;
    if (!open.delete(tileKey(t.x, t.y))) issues.push(err(where, `no painted node stands on ${t.x},${t.y}, or an earlier line has it: this tree would never fall`));
    for (const id of [t.piece, ...(t.parts ?? [])]) {
      if (!pieces.has(id)) issues.push(err(where, `the land has no piece ${id} (${PIECES}): name the tree's pieces as the land is cut now`));
      if (seen.has(id)) issues.push(err(where, `piece ${id} is named already: a piece belongs to one tree, once`));
      seen.add(id);
    }
  });
  for (const t of file.redrawn ?? []) if (!open.delete(tileKey(t.x, t.y))) issues.push(err('redrawn', `no painted node stands on ${t.x},${t.y}, or a line of the trees has it`));
  for (const [at, id] of open) issues.push(err('trees', `node ${id} on ${at} is a tree of the painting and has no line here: the kit's oak would stand on the painted one`));
  return issues;
}

export function checkPaintedFalls(b: Bundle, repo = REPO_ROOT): Issue[] {
  const read = (path: string): unknown => (existsSync(join(repo, path)) ? JSON.parse(readFileSync(join(repo, path), 'utf8')) : undefined);
  const pieces = (read(PIECES) as { pieces: Record<string, string> } | undefined)?.pieces ?? {};
  return fallIssues(b, parseTrees(read(TREES), SCENE), new Set(Object.values(pieces)));
}
