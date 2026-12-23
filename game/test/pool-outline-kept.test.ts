/**
 * A body keeps its outline while only what stands in front of it moves (speed sweep): its raster, its shadows and its contact are made from its own frame, bounds and feet, so a cover that
 * passes lays none of them again. The proof is the whole pool run over a walk: what it stamps on each frame is what a new pool, that kept nothing, stamps for that frame alone.
 */
import { describe, expect, it, vi } from 'vitest';
import { casterSlots, keyHead } from '../src/pool-casters';
import { rig } from './helpers/pool-rig';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

describe('a body whose covers moved keeps its outline', () => {
  it('stamps on every frame of a walk what a pool that kept nothing stamps', () => {
    const walk = rig();
    for (let i = 0; i < 40; i++) {
      const kept = walk.frame(i);
      if (!i) continue;
      expect(kept.length).toBeGreaterThan(6);
      // the new pool's first drawing only makes the lights' boxes (no shadow is cast into a box that is not there yet), and a steady piece waits its turn (STEADY_FILLS): drawn until all is in
      const fresh = rig();
      for (let k = 0; k < 4; k++) fresh.frame(i, true);
      const alone = fresh.frame(i, true);
      expect(kept, `frame ${i}`).toEqual(alone);
    }
    expect(walk.pool.counters.rasterSaved).toBeGreaterThan(20);
  });

  it('lays each kept outline again under the proof switch, and finds it the same', () => {
    const { pool, frame } = rig();
    pool.verifyKeep = true;
    for (let i = 0; i < 40; i++) frame(i);
    expect(pool.counters.rasterChecked).toBeGreaterThan(20);
    expect(pool.counters).toMatchObject({ rasterWrong: 0, contactWrong: 0, coverWrong: 0, liveCoverWrong: 0, shapeWrong: 0 });
  });

  it('keeps its texture when its covers change, and never takes one that is in use', () => {
    const held: string[] = [];
    expect(casterSlots(['tree+her@1', 'rock', 'tree2'], held)).toEqual([0, 1, 2]);
    expect(casterSlots(['rock', 'hare', 'tree2+her@2', 'tree+her@2'], held)).toEqual([1, 3, 2, 0]);
    expect(casterSlots(['tree', 'tree+her@3'], held)).toEqual([0, 1]);
    expect(keyHead('tree,1,2+her@1+hare')).toBe('tree,1,2');
  });
});
