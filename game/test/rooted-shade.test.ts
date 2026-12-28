import { expect, test } from 'vitest';

import { ROOTED } from '../src/painted-wind';
import { rootedKit } from '../src/tree-seat-core';

// The oval foot of a night shadow is for trees on spread roots alone (#1978): under a straight front it let lit ground in at the corners, on every night in the town.

test('trees of the painting and of the kit start their night shadow from an oval foot', () => {
  for (const k of ['oak', 'pine', 'fir', 'tree', 'dead-tree']) expect(ROOTED.has(k), k).toBe(true);
  for (const k of ['tree_oak', 'dead_tree', 'young_tree']) expect(rootedKit(`core/base-kit:props/${k}`), k).toBe(true);
});

test('what has a straight foot, a post, a person or an animal keeps the whole foot', () => {
  for (const k of ['house', 'hut', 'stall', 'crate', 'barrel', 'sign', 'pillar', 'ruin', 'arch', 'well', 'totem', 'planter', 'rock', 'terrace', 'bush', 'snag']) expect(ROOTED.has(k), k).toBe(false);
  for (const k of ['props/lantern_post', 'props/sign_town', 'props/broken_statue', 'props/stump', 'chars/elder', 'chars/trader']) expect(rootedKit(`core/base-kit:${k}`), k).toBe(false);
});
