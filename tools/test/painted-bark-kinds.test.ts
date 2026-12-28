// Tree kinds on a painted land (painted-bark.json): each kind's mean trunk sits apart from every other kind's by KIND_GAP_MIN, kit kinds and the plate's own alike, and a kit kind stands inside
// the wood ramp. The numbers come from the kit's own pictures through the same recolour the game runs, so a change to a kind's signature, a ramp or a plan that closes a gap fails here.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import barkData from '../../game/src/painted-bark.json';
import { ITEM_PLANS, KIND_GAP_MIN, VARIANTS, kindGap, kindOf, labOf, rampBounds, readBarkSet, recolour, shiftTrunk, trunkMean, trunkShift, type RawBarkSet } from '../../game/src/painted-bark-core';

const ROOT = join(import.meta.dirname, '..', '..');
const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);

type M = { L: number; hue: number; C: number };

// The oak's two bounds, by name (DECISIONS 2026-12-12, "the oak's trunk was measured with the crown's specks in it"): the picked look puts its trunk 7.15 from the dead tree and 11.56 from the
// plate oak. Every other pair keeps KIND_GAP_MIN, and every other kit kind stays within MATCH_MAX of its plate kind.
const MATCH_MAX = 10;
const OAK_TO_DEAD_MIN = 7;
const OAK_TO_PLATE_OAK_MAX = 12;

/** the mean trunk of every kit piece of a kind, over the nine variants and the kind alone */
function measure(piece: string): { all: M[]; base: ReturnType<typeof recolour> } {
  const file = ['core', 'ceosisrael'].map((kit) => join(ROOT, 'content', 'kit', kit, ITEM_PLANS.has(piece) ? 'items' : 'props', `${piece}.png`)).find((f) => existsSync(f))!;
  const png = PNG.sync.read(readFileSync(file));
  const base = recolour(new Uint8ClampedArray(png.data), png.width, png.height, piece, set);
  const kind = kindOf(set, piece)!;
  const all: M[] = [];
  for (let v = 0; v < VARIANTS.length; v++) all.push(trunkMean(shiftTrunk(base, trunkShift(kind, v), set.ramps.wood), base.trunk)!);
  return { all, base };
}

describe('tree kinds of the valley', () => {
  const pieces = Object.keys(set.pieces).filter((p) => set.kinds[set.pieces[p]!]!.spread > 0 || p === 'tree_oak' || p === 'dead_tree');
  const byKind = new Map<string, M>();
  for (const p of pieces) {
    const k = set.pieces[p]!;
    const { all } = measure(p);
    if (all[0] && !byKind.has(k)) byKind.set(k, all[0]);
  }

  it('measures a trunk for every kit kind with a tree', () => {
    expect([...byKind.keys()].sort()).toEqual(['dead', 'fig', 'oak', 'young']);
  });

  it('every kind\'s mean trunk is at least KIND_GAP_MIN from every other kind\'s, the plate\'s own kinds included (a kit kind and the plate kind it matches excepted)', () => {
    const plate = set.plate!;
    const all: [string, M, string | undefined][] = [...byKind.entries()].map(([k, m]) => [k, m, set.kinds[k]!.plate]);
    for (const [k, m] of Object.entries(plate)) all.push([`plate ${k}`, m, undefined]);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, ma, pa] = all[i]!;
        const [b, mb, pb] = all[j]!;
        if (b === `plate ${pa}` || a === `plate ${pb}`) continue;
        const oakAndDead = [a, b].sort().join() === 'dead,oak';
        expect(kindGap(ma, mb), `${a} / ${b}`).toBeGreaterThanOrEqual(oakAndDead ? OAK_TO_DEAD_MIN : KIND_GAP_MIN);
      }
    }
  });

  it('a kit kind that matches a plate kind stays near it', () => {
    for (const [k, m] of byKind) {
      const pk = set.kinds[k]!.plate;
      if (pk) expect(kindGap(m, set.plate![pk]!), `${k} / plate ${pk}`).toBeLessThanOrEqual(k === 'oak' ? OAK_TO_PLATE_OAK_MAX : MATCH_MAX);
    }
  });

  it('every variant of every kit piece stays inside the wood ramp\'s lightness reach, and one kind\'s nine trunks span no more than 9 L*', () => {
    const reach = rampBounds(set.ramps.wood);
    for (const p of Object.keys(set.pieces)) {
      const { all } = measure(p);
      if (!all[0]) continue;
      const Ls = all.map((m) => m.L);
      for (const L of Ls) {
        expect(L).toBeGreaterThanOrEqual(reach.L[0]);
        expect(L).toBeLessThanOrEqual(reach.L[1]);
      }
      expect(Math.max(...Ls) - Math.min(...Ls)).toBeLessThanOrEqual(9);
    }
    expect(labOf(0, 0, 0)[0]).toBe(0);
  });
});
