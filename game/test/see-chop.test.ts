import { describe, expect, test } from 'vitest';

import { FELL_TREE, crownOver } from '../src/clips';
import { CHOP_ROUND, ChopOpening, chopHalf, chopRound } from '../src/see-chop';
import { windowLeft, windowReach } from '../src/see-waist';

const FIG_H = 52;
const STEP = 0.2;
const oak = (key = 'oak') => ({ active: true, texture: { key } });

describe('the opening in the oak that is being felled', () => {
  test('opens in even steps, stays whole while the work names the tree, and closes the same way', () => {
    const c = new ChopOpening<ReturnType<typeof oak>>();
    const tree = oak();
    const seen: number[] = [];
    for (let i = 0; i < 100; i++) { expect(c.step(tree, STEP)).toBeUndefined(); seen.push(c.k); }
    expect(seen.slice(0, 4).map((k) => Math.round(k * 10))).toEqual([2, 4, 6, 8]);
    expect(seen.slice(5).every((k) => k === 1)).toBe(true);
    const gone = Array.from({ length: 8 }, () => c.step(undefined, STEP)).filter(Boolean);
    expect(gone).toEqual([tree]);
    expect(c.tree).toBeUndefined();
  });
  test('a tree that fell, or left the scene, gives its mask back at once; so does the one before when another is felled', () => {
    for (const end of [(t: ReturnType<typeof oak>) => { t.texture.key = 'stump'; }, (t: ReturnType<typeof oak>) => { t.active = false; }]) {
      const c = new ChopOpening<ReturnType<typeof oak>>();
      const tree = oak();
      c.step(tree, 1);
      end(tree);
      expect(c.step(undefined, STEP)).toBe(tree);
      expect(c.tree).toBeUndefined();
      expect(c.step(undefined, STEP)).toBeUndefined();
    }
    const c = new ChopOpening<ReturnType<typeof oak>>();
    const [a, b] = [oak(), oak()];
    c.step(a, 1);
    expect(c.step(b, STEP)).toBe(a);
    expect([c.tree, c.k]).toEqual([b, STEP]);
  });
  test('nothing is open, and nothing to take off, while no tree is felled', () => {
    const c = new ChopOpening<ReturnType<typeof oak>>();
    expect(c.step(undefined, STEP)).toBeUndefined();
    expect(c.tree).toBeUndefined();
  });
  test('its round fits its picture at every size of a body, and falls off without a step', () => {
    for (const k of [0.7, 0.96, 1.03, 1.8]) {
      const edge = 8.5;
      const rows = Math.ceil(chopHalf(FIG_H, k) + edge);
      expect(chopRound(0, -rows - 1, FIG_H, k, edge)).toBe(0);
      expect(chopRound(Math.ceil(CHOP_ROUND.r * k + edge), -(CHOP_ROUND.up - FIG_H / 2) * k, FIG_H, k, edge)).toBe(0);
      expect(chopRound(0, -(CHOP_ROUND.up - FIG_H / 2) * k, FIG_H, k, edge)).toBe(1);
      for (let y = -rows; y < rows; y++) expect(Math.abs(chopRound(3, y, FIG_H, k, edge) - chopRound(3, y + 1, FIG_H, k, edge))).toBeLessThanOrEqual(1 / edge + 1e-9);
    }
  });
  test('it is the whole window, not the one that ends at the waist', () => {
    expect(windowLeft('chop', 0.02)).toBe(1);
    expect(windowReach('chop', FIG_H, 60)).toBe(60);
  });
  test('only an oak, and only where its crown stands before the figure', () => {
    for (const race of ['core/elf', 'core/human', 'core/skeleton']) {
      expect(crownOver(FELL_TREE, race, 'down')).toBe(true);
      expect(crownOver(FELL_TREE, race, 'up')).toBe(false);
      expect(crownOver('core/base-kit:props/log_fallen', race, 'down')).toBe(false);
      expect(crownOver(undefined, race, 'down')).toBe(false);
    }
  });
});
