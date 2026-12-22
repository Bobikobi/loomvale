/** What A offers of all that lies near her: a thing on any tile within a step comes before the card of who made the place (22.12: a trowel lay unoffered behind "Look at the Quiet glade"). */
import { expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const b = loadBundle();
const glade = b.map.slots.find((slot) => slot.id === 'core/west-glade')!;

/** What is offered in the middle of the glade, facing up, with a thing on `find`. */
function offered(find?: [number, number]): string | undefined {
  const pos: [number, number] = [glade.x + 1, glade.y + 2];
  const world = Object.assign(Object.create(WorldScene.prototype) as { target(s: object): { label: string } | undefined }, {
    b, targetAt: (_s: object, x: number, y: number) => (find && x === pos[0] + find[0] && y === pos[1] + find[1] ? { label: 'Pick up', run() {}, tile: [x, y] } : undefined), kindleTarget: () => undefined,
  });
  return world.target({ pos, facing: 'up', tick: 0, state: { player: { bag: {}, quests: {}, restored: [], visited: [] }, nodes: {} } })?.label;
}

test.each([[[0, -1]], [[0, 0]], [[0, 1]], [[-1, 0]], [[1, 0]]] as [[number, number]][])('a thing at %j from her is offered, not the card', (find) => {
  expect(offered(find)).toBe('Pick up');
});

test('with nothing near, the card of the place is offered', () => {
  expect(offered()).toBe(`Look at the ${glade.label}`);
});
