/**
 * The bag's small cells (DECISIONS.md, 2026-12-19): the grid is twice as fine in each direction, a thing's footprint is the table below,
 * what stacks is what fits in 2 x 2, and a save from before keeps every thing at its old top left corner, doubled.
 * The table is frozen here on purpose: `OLD` is what content said before 19.12.2026 and is never read from the bundle.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  KERNEL_VERSION,
  type Bundle,
  type LayoutEntry,
  type Size,
  type State,
  BURNING_BRANCH,
  adaptState,
  bagGrid,
  bagLayout,
  cellsUsed,
  itemSize,
  newState,
  reconcile,
  step,
  stacks,
  unplacedCount,
} from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

/** id, the footprint before the halving (old cells), the footprint after (small cells). Branch and roe bone are 2 x 2: a footprint fits inside its old one doubled. */
const TABLE: readonly (readonly [string, string, string])[] = [
  ['core/axe', '1x2', '2x4'],
  ['core/work-hammer', '1x2', '2x4'],
  ['ceosisrael/wayfarers-scarf', '1x1', '2x2'],
  ['core/bandage', '1x1', '2x1'],
  ['core/woven-mat', '1x1', '2x2'],
  ['core/bellberry', '1x1', '2x2'],
  ['core/berry', '1x1', '2x2'],
  ['core/dyed-cord', '1x1', '2x2'],
  ['core/berry-mash', '1x1', '2x2'],
  ['core/branch', '1x1', '2x2'],
  ['core/fishing-rod', '1x3', '2x6'],
  ['core/light-cloak', '2x2', '4x4'],
  ['core/reed-cord', '1x1', '2x1'],
  ['core/roe-sinew', '1x1', '1x2'],
  ['core/sandals', '2x2', '4x4'],
  ['core/snare', '1x1', '2x2'],
  ['core/torch', '1x2', '2x4'],
  ['core/work-boots', '2x2', '4x4'],
  ['core/work-clothes', '2x2', '4x4'],
  ['core/first-aid-kit', '1x1', '2x2'],
  ['core/frame-pack', '2x2', '4x4'],
  ['core/herb', '1x1', '2x2'],
  ['core/herb-pouch', '1x1', '1x2'],
  ['core/moonreed', '1x1', '2x2'],
  ['core/reed', '1x1', '2x2'],
  ['core/sunleaf', '1x1', '2x2'],
  ['core/bellberry-broth', '1x1', '2x2'],
  ['core/herb-stew', '1x1', '2x2'],
  ['core/herb-tea', '1x1', '2x2'],
  ['core/log', '1x2', '2x4'],
  ['core/lucky-charm', '1x1', '1x1'],
  ['core/mushroom', '1x1', '2x2'],
  ['core/grilled-fish', '1x1', '2x2'],
  ['core/hare-meat', '1x1', '2x2'],
  ['core/mushroom-skewer', '1x1', '2x2'],
  ['core/roe-meat', '1x1', '2x2'],
  ['core/wolf-meat', '1x1', '2x2'],
  ['core/maru-coin', '1x1', '1x1'],
  ['core/maru-house-key', '1x1', '1x1'],
  ['core/old-coin', '1x1', '1x1'],
  ['core/remnant-amulet', '1x1', '1x1'],
  ['core/pottery-shard', '1x1', '2x1'],
  ['core/stone-blade', '1x1', '1x2'],
  ['core/whole-bowl', '1x1', '2x2'],
  ['core/reed-hat', '2x2', '4x4'],
  ['core/reed-sandals', '2x2', '4x4'],
  ['core/roe-leather-leggings', '2x2', '4x4'],
  ['core/satchel', '2x2', '4x4'],
  ['core/hare-fur', '1x1', '2x2'],
  ['core/hare-fur-hood', '2x2', '4x4'],
  ['core/hare-hide', '1x1', '2x2'],
  ['core/hare-leather', '1x1', '2x2'],
  ['core/hare-leather-shoes', '2x2', '4x4'],
  ['core/reed-coat-scrap', '1x1', '2x2'],
  ['core/roe-hide', '1x1', '2x2'],
  ['core/roe-leather', '1x1', '2x2'],
  ['core/roe-leather-jerkin', '2x2', '4x4'],
  ['core/sinew-thread', '1x1', '1x1'],
  ['core/stew-scrap', '1x1', '2x2'],
  ['core/wolf-hide', '1x1', '2x2'],
  ['core/hammerstone', '1x2', '2x4'],
  ['core/hare-bone', '1x1', '1x2'],
  ['core/river-fish', '1x1', '2x2'],
  ['core/roe-bone', '1x1', '2x2'],
  ['core/stone', '1x2', '2x4'],
  ['core/stone-flakes', '1x1', '2x1'],
  ['core/wolf-fang', '1x1', '1x1'],
  ['core/stone-idol', '1x1', '2x2'],
  ['core/flint-trowel', '1x2', '2x4'],
  ['core/knapped-pick', '1x3', '2x6'],
  ['core/rust-pick', '1x3', '2x6'],
  ['core/stone-trowel', '1x2', '2x4'],
  ['core/trowel', '1x2', '2x4'],
  ['core/walking-staff', '1x3', '2x6'],
  ['core/woven-reed-coat', '2x2', '4x4'],
];
const EXTRA_OLD_DEFAULT = ['ceosisrael/sunleaf-mushrooms', 'ceosisrael/travellers-cap', 'ceosisrael/fig', 'ceosisrael/dried-herbs'];

/** The list pins core's bag items and the creator items it already names. A burning branch never enters the bag. */
const listed = new Set([...TABLE.map((r) => r[0]), ...EXTRA_OLD_DEFAULT]);
const pinned = (id: string): boolean => (id.startsWith('core/') && id !== BURNING_BRANCH) || listed.has(id);

const dims = (t: string): Size => t.split('x').map(Number) as unknown as Size;

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

describe('the footprint table', () => {
  test('every item of the table has its new footprint, and the four extension items with none read 2 x 2', () => {
    for (const [id, , now] of TABLE) expect(`${id} ${itemSize(b, id).join('x')}`).toBe(`${id} ${now}`);
    for (const id of EXTRA_OLD_DEFAULT) expect(b.items[id]!.size).toBeUndefined();
    for (const id of EXTRA_OLD_DEFAULT) expect(itemSize(b, id)).toEqual([2, 2]);
    expect(Object.keys(b.items).filter(pinned).sort()).toEqual([...listed].sort());
  });

  test('a thing\'s new footprint fits inside its old one doubled, so an old layout converts with no re-placing', () => {
    for (const [id, old, now] of TABLE) {
      const [ow, oh] = dims(old);
      const [nw, nh] = dims(now);
      expect(nw <= 2 * ow && nh <= 2 * oh, `${id}: ${now} in ${old} doubled`).toBe(true);
    }
  });

  test('what stacks is what stacked: the items that were 1 x 1 and no others', () => {
    const before = new Set([...TABLE.filter((r) => r[1] === '1x1').map((r) => r[0]), ...EXTRA_OLD_DEFAULT]);
    const after = new Set(Object.keys(b.items).filter((id) => pinned(id) && stacks(itemSize(b, id))));
    expect([...after].sort()).toEqual([...before].sort());
    expect(before.size).toBe(53);
  });

  test('the bags: bare 8 x 6, satchel 12 x 8, frame pack 12 x 12, the human two columns wider in any bag, a chest two rows', () => {
    const s = started('core/elf');
    expect(bagGrid(b, s)).toEqual([8, 6]);
    s.player.worn.back = 'core/satchel';
    expect(bagGrid(b, s)).toEqual([12, 8]);
    s.player.worn.back = 'core/frame-pack';
    expect(bagGrid(b, s)).toEqual([12, 12]);
    const h = started('core/human');
    expect(bagGrid(b, h)).toEqual([8, 6]);
    h.player.worn.back = 'core/satchel';
    expect(bagGrid(b, h)).toEqual([14, 8]);
    h.player.camp = ['core/storage-chest'];
    expect(bagGrid(b, h)).toEqual([14, 10]);
  });
});

function started(race: string): State {
  const r = step(b, newState(b, 1), { t: 'start', race, name: 'Carrier' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.worn = {};
  r.state.player.looks = {};
  r.state.player.bag = {};
  delete r.state.player.layout;
  return r.state;
}

// ---------------------------------------------------------------- old saves

/** The rules of before the halving, kept here so a bag of the old kind can be made: first free spot of a random order, a 1 x 1 stack up to ten. */
function oldBag(grid: Size, rnd: () => number): LayoutEntry[] {
  const oldSize = (id: string): Size => dims(TABLE.find((r) => r[0] === id)?.[1] ?? '1x1');
  const ids = TABLE.map((r) => r[0]).filter((id) => b.items[id]!.tool === undefined);
  const taken = new Uint8Array(grid[0] * grid[1]);
  const free = (x: number, y: number, s: Size): boolean => {
    if (x + s[0] > grid[0] || y + s[1] > grid[1]) return false;
    for (let j = y; j < y + s[1]; j++) for (let i = x; i < x + s[0]; i++) if (taken[j * grid[0] + i]) return false;
    return true;
  };
  const layout: LayoutEntry[] = [];
  // a full bag: keep drawing things until twelve draws in a row fit nowhere
  for (let misses = 0; misses < 12; ) {
    const id = ids[Math.floor(rnd() * ids.length)]!;
    const s = oldSize(id);
    const spots: [number, number][] = [];
    for (let y = 0; y < grid[1]; y++) for (let x = 0; x < grid[0]; x++) if (free(x, y, s)) spots.push([x, y]);
    if (spots.length === 0) {
      misses++;
      continue;
    }
    const [x, y] = spots[Math.floor(rnd() * spots.length)]!;
    for (let j = y; j < y + s[1]; j++) for (let i = x; i < x + s[0]; i++) taken[j * grid[0] + i] = 1;
    layout.push({ item: id, at: [x, y], n: s[0] === 1 && s[1] === 1 ? 1 + Math.floor(rnd() * 10) : 1 });
  }
  return layout;
}

/** A small seeded generator, so a failing bag can be played again. */
function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

const counts = (layout: readonly LayoutEntry[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const e of layout) out[e.item] = (out[e.item] ?? 0) + e.n;
  return out;
};

describe('an old save, doubled', () => {
  const kinds: { back: string | undefined; human: boolean; chest: boolean; old: Size }[] = [];
  for (const back of [undefined, 'core/satchel', 'core/frame-pack'] as const)
    for (const human of [false, true])
      for (const chest of [false, true]) {
        const base: Size = back === undefined ? [4, 3] : back === 'core/satchel' ? [6, 4] : [6, 6];
        kinds.push({ back, human, chest, old: [base[0] + (human && back !== undefined ? 1 : 0), base[1] + (chest ? 1 : 0)] });
      }

  test.each(kinds.map((k) => [`${k.back ?? 'bare'}${k.human ? ', human' : ''}${k.chest ? ', chest' : ''}`, k] as const))(
    'random full bags (%s): every thing keeps its old top left corner doubled, nothing is re-placed and every unit has a spot',
    (_name, k) => {
      const rnd = lcg(k.old[0] * 131 + k.old[1] * 7 + (k.back?.length ?? 0));
      for (let round = 0; round < 60; round++) {
        const old = oldBag(k.old, rnd);
        const bag = counts(old);
        const s = started(k.human ? 'core/human' : 'core/elf');
        s.player.bag = { ...bag };
        if (k.back) {
          s.player.bag[k.back] = (s.player.bag[k.back] ?? 0) + 1;
          s.player.worn.back = k.back;
        }
        if (k.chest) s.player.camp = ['core/storage-chest'];
        s.player.layout = old;
        s.kernel = '0.52.0';
        s.content = 'an-older-world';
        const grid = bagGrid(b, s);
        expect(grid).toEqual([k.old[0] * 2, k.old[1] * 2]);

        const adapted = adaptState(b, s)!;
        const doubled: LayoutEntry[] = old.map((e) => ({ item: e.item, at: [e.at[0] * 2, e.at[1] * 2], n: e.n }));
        // the layout is the old one, doubled, to the byte: nothing was re-placed
        expect(adapted.player.layout).toEqual(doubled);
        // and the bag's own reading of it keeps every entry and leaves no unit without a spot
        const read = reconcile({ grid, stack: b.params.place_stack, sizeOf: (id) => itemSize(b, id), loose: bag, layout: doubled });
        expect(read.layout).toEqual(doubled);
        expect(unplacedCount(read)).toBe(0);
        expect(bagLayout(b, adapted).unplaced).toEqual({});
        expect(cellsUsed(read.layout, (id) => itemSize(b, id))).toBeLessThanOrEqual(grid[0] * grid[1]);
      }
    },
  );

  test('a save is converted once: the second load of the same save finds the version moved and leaves the layout as it is', () => {
    const s = started('core/elf');
    s.player.bag = { 'core/axe': 1, 'core/berry': 7, 'core/log': 2 };
    s.player.layout = [
      { item: 'core/axe', at: [0, 0], n: 1 },
      { item: 'core/berry', at: [1, 0], n: 7 },
      { item: 'core/log', at: [3, 0], n: 1 },
    ];
    s.kernel = '0.52.0';
    s.content = 'an-older-world';
    const once = adaptState(b, s)!;
    expect(once.kernel).toBe(KERNEL_VERSION);
    expect(once.player.layout!.map((e) => e.at)).toEqual([[0, 0], [2, 0], [6, 0]]);
    // the same content moves again (a later release): the state is already at the new version
    once.content = 'an-even-older-world';
    const twice = adaptState(b, once)!;
    expect(twice.player.layout).toEqual(once.player.layout);
    // and a save with no layout (from before the grid) gets none invented: the bag lays itself out
    delete s.player.layout;
    s.kernel = '0.40.0';
    s.content = 'an-older-world';
    expect(adaptState(b, s)!.player.layout).toBeUndefined();
  });
});
