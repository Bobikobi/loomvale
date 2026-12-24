/** What A offers of all that lies near her: a thing on any tile within a step comes before the card of who made the place (22.12: a trowel lay unoffered behind "Look at the Quiet glade"). */
import type { PublicState } from '@game/kernel';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { World3D } from '../src/play3d/world3d';
import { WorldScene } from '../src/scenes/world';
import { forgetLocks, nodeLock } from '../src/text';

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
  return world.target({ pos, facing: 'up', tick: 0, state: { player: { bag: {}, worn: {}, quests: {}, restored: [], visited: [] }, nodes: {} } })?.label;
}

test.each([[[0, -1]], [[0, 0]], [[0, 1]], [[-1, 0]], [[1, 0]]] as [[number, number]][])('a thing at %j from her is offered, not the card', (find) => {
  expect(offered(find)).toBe('Pick up');
});

test('with nothing near, the card of the place is offered', () => {
  expect(offered()).toBe(`Look at the ${glade.label}`);
});

describe.each([['the pixel door', WorldScene], ['the 3D door', World3D]] as const)('a node above her level, in %s', (_name, door) => {
  const MUSHROOM = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === 'core/forest-mushrooms')![0];
  const BERRY = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === 'core/berry-bushes')![0];
  const LOCKED = 'Forest mushroom: Foraging level 2';
  const school = b.verbs.gather;
  const enough = b.professions[school]!.xp_levels[0]! * 1000;
  beforeEach(forgetLocks);

  /** What is offered at 10,10, facing up, with these nodes round her; a fire is always there to be built. */
  function offers(near: [string, [number, number]][], xp = 0): string | undefined {
    const pos: [number, number] = [10, 10];
    const world = Object.assign(Object.create(door.prototype) as { target(s: object): { label: string } | undefined }, {
      b, stoneTarget() {}, ready: () => true, doors: new Map(), npcAt: new Map(), tops: new Map(), signs: new Map(), notes: new Map(), searches: new Map(), fireAt: new Map(), litBy: new Map(),
      empty: [], named: [], creditAt: () => undefined, nodeAt: new Map(near.map(([id, [x, y]]) => [`${pos[0] + x},${pos[1] + y}`, id])),
      kindleTarget: () => ({ label: 'Build a fire', run() {}, tile: pos }),
    });
    const player = { bag: {}, worn: {}, quests: {}, camp: [], restored: Object.keys(b.restores), visited: [], xp: { [school]: xp }, own: null };
    return world.target({ pos, facing: 'up', tick: 0, state: { player, nodes: {}, wild: {} } })?.label;
  }

  test('says the level before the press, and stands before the fire', () => {
    expect(offers([[MUSHROOM, [0, -1]]])).toBe(LOCKED);
  });

  test('gives way to a thing she can take on any tile in reach', () => {
    for (const at of [[0, 0], [0, 1], [-1, 0], [1, 0]] as [number, number][]) expect(offers([[MUSHROOM, [0, -1]], [BERRY, at]])).toBe('Gather Redberry');
    expect(offers([[MUSHROOM, [0, -1]], [BERRY, [2, 0]]])).toBe(LOCKED); // two tiles off is out of reach, as before
  });

  test('is gathered as any other once she has the level', () => {
    expect(offers([[MUSHROOM, [0, -1]]], enough - 1)).toBe(LOCKED);
    expect(offers([[MUSHROOM, [0, -1]], [BERRY, [1, 0]]], enough)).toBe('Gather Forest mushroom');
  });
});

test('the level is worked out again only when her xp moves', () => {
  forgetLocks();
  const school = b.verbs.gather;
  let asked = 0;
  const counted = { ...b, professions: new Proxy(b.professions, { get: (t, k: string) => { asked++; return t[k]; } }) };
  const at = (xp: number) => nodeLock(counted, { player: { xp: { [school]: xp } } } as unknown as PublicState, b.resources['core/forest-mushrooms']!);
  at(0);
  const once = asked;
  for (let i = 0; i < 100; i++) at(0);
  expect(asked).toBe(once);
  at(1);
  expect(asked).toBeGreaterThan(once);
});
