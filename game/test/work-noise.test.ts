/**
 * The work of the valley scene and the animals (public #2009): a blow of the axe or the pick reaches them as a blow, the trunk as it lands and the rock as it splits reach them as a crash,
 * and digging and picking reach them not at all. The scene's own methods run; only the display objects are stand-ins.
 */
import { type Bundle, resourceKind, resourceOf } from '@game/kernel';
import { beforeAll, expect, test, vi } from 'vitest';
import { sound } from '../src/audio';
import { T } from '../src/config';
import { WorldScene } from '../src/scenes/world';
import { FALL_HIT } from '../src/tree-fall';
import { type Mind, newMind } from '../src/townsfolk';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

interface Tween { duration: number; onComplete?: () => void }
interface Scene {
  blow(w: { node: string; kind: string; facing: string }, progress: number): void;
  breakStone(at: { x: number; y: number }): void;
  fall(ghost: object, dir: string, id: string): void;
}

/** A picture the fall moves: it takes every call and answers with itself. */
const picture = (): object => {
  const own: Record<string, unknown> = { x: 0, y: 0, scaleX: 1, scaleY: 1, texture: { key: 'tree' }, frame: { name: 0, width: 64 }, getData: () => 1 };
  const one: object = new Proxy(own, { get: (o, key) => (key in o ? o[key as string] : typeof key === 'string' && /^(set|once|destroy)/.test(key) ? () => one : 0) });
  return one;
};

/** Somebody of the town as the scene keeps them, their feet at the foot of a tile. */
interface Person { mind: Mind; x: number; y: number; walking: boolean; img: { visible: boolean } }

function scene(alive: Person[] = [], talkingTo?: string): { w: Scene; heard: unknown[][]; tweens: Tween[] } {
  const heard: unknown[][] = [];
  const tweens: Tween[] = [];
  const w = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session: { tick: 4_000 }, player: { x: 0, y: 0 }, nodes: new Map(), digs: new Map(), scale: { width: 1920 },
    wild: { blow: (...a: unknown[]) => heard.push(['blow', ...a]), noise: (...a: unknown[]) => heard.push(['crash', ...a]) },
    tweens: {
      add: (t: Tween) => tweens.push(t), killTweensOf: vi.fn(),
      // a standing tree goes over on a clock of its own: its end here is the moment the trunk lands
      addCounter: (t: Tween & { onUpdate: (at: { getValue: () => number }) => void }) => {
        t.onUpdate({ getValue: () => FALL_HIT - 1 });
        tweens.push({ duration: t.duration, onComplete: () => t.onUpdate({ getValue: () => FALL_HIT }) });
      },
    },
    add: { sprite: picture }, noCast: new Set(), scatterBoughs: () => undefined,
    worldToPage: () => ({ x: 0, y: 0 }), burst: vi.fn(), shakeCamera: vi.fn(), alive, talkingTo, time: { now: 10_000 },
  }) as unknown as Scene;
  return { w, heard, tweens };
}

/** The first thing of the map that is worked this way, and its tile. */
function worked(kind: string): { id: string; tile: [number, number] } {
  const [id, i] = Object.entries(b.instances).find(([n, o]) => o.kind === 'resource' && resourceKind(resourceOf(b, n)!) === kind)!;
  return { id, tile: [i.x, i.y] };
}

test.each([['fell', true], ['mine', true], ['pick', false]] as const)('a blow of the kind %s is heard by the animals: %s', (kind, loud) => {
  const { id, tile } = worked(kind);
  const { w, heard } = scene();
  w.blow({ node: id, kind, facing: 'left' }, 0.2);
  expect(heard).toEqual(loud ? [['blow', tile, 4_000]] : []);
});

test('a trowel in the ground is not heard', () => {
  const { w, heard } = scene();
  w.blow({ node: worked('fell').id, kind: 'dig', facing: 'left' }, 0.2);
  expect(heard).toEqual([]);
});

test.each(['left', 'up'])('a trunk felled facing %s is heard when it lands, not when it starts to go', (dir) => {
  const { id, tile } = worked('fell');
  const { w, heard, tweens } = scene();
  w.fall([picture()], dir, id);
  expect(heard).toEqual([]);
  tweens[0]!.onComplete!();
  expect(heard).toEqual([['crash', tile, 4_000]]);
});

/** a lying log: worked with the axe as a tree is, but it never grew up from a sapling */
const LYING = 'core/fallen-logs';

test.each(['left', 'right', 'up', 'down'])('a tree felled facing %s breaks at the start and its hit sounds on the frame the trunk lands; a lying log only cracks and drops', (dir) => {
  const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
  const of = (tree: boolean) => Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && (tree ? b.resources[i.source]!.growth !== undefined : i.source === LYING))![0];
  for (const [id, start, hit] of [[of(true), 'treebreak', 'treehit'], [of(false), 'branch', 'log-drop']] as const) {
    sfx.mockClear();
    const { w, tweens } = scene();
    w.fall([picture()], dir, id);
    expect(sfx.mock.calls.map(([made]) => made)).toEqual([start]);
    // the landing is the end of the fall's own tween, and the hit is in the same call as its dust and its shake
    expect(tweens).toHaveLength(1);
    tweens[0]!.onComplete!();
    expect(sfx.mock.calls.map(([made]) => made)).toEqual([start, hit]);
  }
  sfx.mockRestore();
});

test('a rock is heard as it splits', () => {
  const { tile } = worked('mine');
  const { w, heard } = scene();
  w.breakStone({ x: tile[0], y: tile[1] });
  expect(heard).toEqual([['crash', tile, 4_000]]);
});

test('a tree and a rock that come down are told to whoever stands near, with the side they came from; a lying log is not', () => {
  const beside = (id: string, over: Partial<Person> = {}): Person => {
    const { x, y } = b.instances[id]!;
    return { mind: newMind('maru', 0), x: (x - 2 + 0.5) * T, y: (y + 1) * T, walking: false, img: { visible: true }, ...over };
  };
  const fell = (id: string, person: Person, talkingTo?: string): unknown => {
    const { w, tweens } = scene([person], talkingTo);
    w.fall([picture()], 'left', id);
    expect(person.mind.fall, 'not before it lands').toBeUndefined();
    tweens[0]!.onComplete!();
    return person.mind.fall?.noise;
  };
  const of = (tree: boolean) => Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && (tree ? b.resources[i.source]!.growth !== undefined : i.source === LYING))![0];
  const tree = of(true);
  const east = { at: 10_000, dx: 2, dy: 0 };
  expect(fell(tree, beside(tree))).toEqual(east);
  expect(fell(tree, beside(tree, { walking: true }))).toBeUndefined();
  expect(fell(tree, beside(tree, { img: { visible: false } }))).toBeUndefined();
  expect(fell(tree, beside(tree), 'maru')).toBeUndefined();
  const log = of(false);
  expect(fell(log, beside(log))).toBeUndefined();

  const rock = worked('mine').id;
  const person = beside(rock);
  scene([person]).w.breakStone(b.instances[rock]!);
  expect(person.mind.fall?.noise).toEqual(east);
});
