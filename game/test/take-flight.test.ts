/** The short flight of a thing taken in passing, in numbers, and which acts are such a taking (take-flight.ts). */
import { beforeAll, describe, expect, test } from 'vitest';
import type { Action, Bundle } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { handOver, TAKE_MS, takeAlpha, takeRise, takeShare, takenInPassing } from '../src/take-flight';

let b: Bundle;
beforeAll(() => { b = loadBundle(); });

describe('the flight', () => {
  test('lasts 120 to 160 ms, shorter than a running step takes a tile', () => {
    expect(TAKE_MS).toBeGreaterThanOrEqual(120);
    expect(TAKE_MS).toBeLessThanOrEqual(160);
  });

  test('leaves from where the thing lies, never turns back, ends at the hand and is a curve between', () => {
    const at = Array.from({ length: 21 }, (_, i) => i / 20);
    expect([takeShare(-1), takeShare(0), takeShare(1), takeShare(2)]).toEqual([0, 0, 1, 1]);
    for (let i = 1; i < at.length; i++) expect(takeShare(at[i]!)).toBeGreaterThan(takeShare(at[i - 1]!));
    expect([takeRise(0), takeRise(0.5), takeRise(1)]).toEqual([0, 1, 0]);
    expect([takeAlpha(0), takeAlpha(0.7), takeAlpha(1)]).toEqual([1, 1, 0]);
  });

  test('the hand is measured from her drawn soles, which lie under the point she stands by', () => {
    // a body of 160 whose soles are 42 under the point: the hand is at her hip, not at her face
    expect(handOver({ over: 118, tall: 160 })).toBeCloseTo(28.4, 1);
    // a sheet that stands on the point itself
    expect(handOver({ over: 160, tall: 160 })).toBeCloseTo(70.4, 1);
  });
});

describe('what is taken in passing', () => {
  const spot = (tool: boolean): string => Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && !!b.treasures[i.source]!.tool === tool)![0];
  const herb = (): string => Object.entries(b.instances).find(([, i]) => i.kind === 'resource')![0];
  test.each<[string, boolean, () => Action]>([
    ['a pile put down, or a torch', true, () => ({ t: 'pickup', item: 'core/axe', at: [1, 1] })],
    ['a thing of a fallen pack', true, () => ({ t: 'takepackitem', pack: 1, index: 0, at: [1, 1] })],
    ['a small stone', true, () => ({ t: 'lift', kind: 'core/stone', at: [1, 1] })],
    ['a large stone', false, () => ({ t: 'lift', kind: 'core/large-stone', at: [1, 1] })],
    ['a find in the grass', true, () => ({ t: 'dig', spot: spot(false), at: [1, 1] })],
    ['a spot to dig', false, () => ({ t: 'dig', spot: spot(true), at: [1, 1] })],
    ['a herb, a tree, a rock', false, () => ({ t: 'gather', node: herb(), at: [1, 1] })],
    ['a stone set down', false, () => ({ t: 'setdown', at: [1, 1] })],
  ])('%s: %s', (_what, passing, action) => {
    expect(takenInPassing(b, action())).toBe(passing);
  });
});
