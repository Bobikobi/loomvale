/**
 * The loose list (speed-sweep item 4): the scene's add and remove events keep the set of objects that are not the painting's pieces, which hideAir and
 * stepStrips walk in place of the whole display list. Held here with a fake scene: a piece is never listed, a loose object is listed once added and
 * not once removed, an actor that changes its sheet is still listed, a write the events missed is found by the count and rebuilt, and `check` names a stale or a missing one.
 */
import { EventEmitter } from 'node:events';
import { describe, expect, test } from 'vitest';

import { LOOSE_STATS, LooseList } from '../src/loose-list';

const PIECE = /^painted:(objects|walls)/;

function fakeWorld() {
  const ev = new EventEmitter();
  const list: unknown[] = [];
  const world = {
    events: { on: (e: string, f: (...a: never[]) => void) => ev.on(e, f as never), off: (e: string, f: (...a: never[]) => void) => ev.off(e, f as never) },
    children: { list },
  };
  const add = (o: unknown): unknown => {
    list.push(o);
    ev.emit('addedtoscene', o);
    return o;
  };
  const remove = (o: unknown): void => {
    list.splice(list.indexOf(o), 1);
    ev.emit('removedfromscene', o);
  };
  return { world, list, add, remove, ev };
}
const spr = (key: string) => ({ texture: { key } });
const items = (l: LooseList): unknown[] => [...l.items()];

describe('LooseList', () => {
  test('lists what the scene held at the start, and not the painting\'s pieces', () => {
    const { world, list } = fakeWorld();
    const actor = spr('char/woman');
    const veil = { type: 'Container' };
    list.push(spr('painted:objects:1'), actor, spr('painted:walls:2'), veil);
    const l = new LooseList(world, (k) => PIECE.test(k));
    expect(items(l)).toEqual([actor, veil]);
  });

  test('follows the add and the remove events', () => {
    const { world, add, remove } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    const a = add(spr('fx-spark'));
    const p = add(spr('painted:objects:9'));
    const b = add(spr('props/rock'));
    expect(items(l)).toEqual([a, b]);
    remove(a);
    remove(p);
    expect(items(l)).toEqual([b]);
    expect(l.check()).toBe(0);
  });

  test('an actor that changes its sheet stays listed and is read by its key of the moment', () => {
    const { world, add } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    const a = add(spr('char/woman')) as { texture: { key: string } };
    a.texture.key = 'fx-puff';
    expect(items(l)).toEqual([a]);
  });

  test('an object added under a placeholder key is dropped once its key is a piece\'s', () => {
    const { world, add } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    const p = add(spr('__DEFAULT')) as { texture: { key: string } };
    const a = add(spr('props/rock'));
    expect(items(l)).toEqual([p, a]);
    p.texture.key = 'painted:objects@1,2';
    for (let i = 0; i < 40; i++) items(l);
    expect(items(l)).toEqual([a]);
    expect(l.check()).toBe(0);
  });

  test('a write the events missed is found by the count and the set is made again', () => {
    const { world, list, add } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    add(spr('props/rock'));
    const before = LOOSE_STATS.resyncs;
    const sneaked = spr('char/dog');
    list.push(sneaked);
    expect(items(l)).toContain(sneaked);
    expect(LOOSE_STATS.resyncs).toBe(before + 1);
    expect(l.check()).toBe(0);
  });

  test('check names a missing and a stale object', () => {
    const { world, list, add } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    const a = add(spr('props/rock'));
    // swapped without an event: same count, so only check can see it
    list[list.indexOf(a)] = spr('char/dog');
    const bad0 = LOOSE_STATS.mismatch;
    expect(l.check()).toBe(2);
    expect(LOOSE_STATS.mismatch).toBe(bad0 + 2);
  });

  test('detach stops listening', () => {
    const { world, ev } = fakeWorld();
    const l = new LooseList(world, (k) => PIECE.test(k));
    expect(ev.listenerCount('addedtoscene') + ev.listenerCount('removedfromscene')).toBe(2);
    l.detach();
    expect(ev.listenerCount('addedtoscene') + ev.listenerCount('removedfromscene')).toBe(0);
  });
});
