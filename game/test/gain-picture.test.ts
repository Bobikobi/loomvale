/**
 * One unit of work gives one float (public #1917): the item's picture that rises over the player's head is for what no work gave. The scene's `celebrate` alone, on a
 * stand-in scene, with the real float layer beside it.
 */
import type { GameEvent } from '@game/kernel';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GainFloatLayer } from '../src/gain-float';
import * as kitart from '../src/kitart';
import { WorldScene } from '../src/scenes/world';
import { loadBundle } from '../../tools/test/helpers/world';
import { MiniElement, MiniNode } from './helpers/mini-dom';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('../src/kitart', async (original) => ({ ...(await original<typeof kitart>()), kitImage: vi.fn() }));

const over: string[] = [];
beforeEach(() => {
  over.length = 0;
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('document', { createElement: () => new MiniElement(), createTextNode: (text: string) => new MiniNode(text) });
  vi.mocked(kitart.kitImage).mockImplementation(((_scene: unknown, _x: number, _y: number, ref: string) => {
    over.push(ref);
    return { y: 0, setDepth() { return this; } };
  }) as never);
});
afterEach(() => { vi.unstubAllGlobals(); });

test('a unit of work floats from the thing worked and shows nothing over the head; a gain that no work gave shows its picture there', () => {
  const b = loadBundle();
  const gains = new GainFloatLayer(b, new MiniElement() as unknown as HTMLElement, () => ({ x: 0, y: 0 }));
  const scene = Object.assign(Object.create(WorldScene.prototype), { b, gains, falling: true, player: { x: 0, y: 0 }, tweens: { add: () => undefined } }) as { celebrate(e: GameEvent[]): void };
  // the scene's own order: the floats first, then the pictures
  const told = (events: GameEvent[]) => { gains.play(events, 0); scene.celebrate(events); };
  gains.begin({ x: 1, y: 1, lift: 1 });
  told([{ e: 'gain', item: 'core/log', qty: 1 }]);
  expect(gains.active).toBe(true);
  expect(over).toEqual([]);
  told([{ e: 'gain', item: 'core/log', qty: 1 }]);
  expect(over).toEqual([b.items['core/log']!.sprite]);
});
