/** What A offers of all that lies near her: a thing on any tile within a step comes before the card of who made the place (22.12: a trowel lay unoffered behind "Look at the Quiet glade"). */
import { campTile, hazardsOf, logsTouch, makeWalkable, newState, predatorAt, windowOpen, type LogLie, type PublicState, type Tile } from '@game/kernel';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { T } from '../src/config';
import { FightOn } from '../src/fight-on';
import { World3D } from '../src/play3d/world3d';
import { WorldScene, type Target } from '../src/scenes/world';
import type { GameSession } from '../src/session-surface';
import { ART_PX } from '../src/walking';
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
    b, targetAt: (_s: object, x: number, y: number) => (find && x === pos[0] + find[0] && y === pos[1] + find[1] ? { label: 'Pick up', run() {}, tile: [x, y] } : undefined),
  });
  return world.target({ pos, facing: 'up', tick: 0, state: { player: { bag: {}, worn: {}, quests: {}, restored: [], visited: [] }, nodes: {} } })?.label;
}

test.each([[[0, -1]], [[0, 0]], [[0, 1]], [[-1, 0]], [[1, 0]]] as [[number, number]][])('a thing at %j from her is offered, not the card', (find) => {
  expect(offered(find)).toBe('Pick up');
});

test('with nothing near, the card of the place is offered', () => {
  expect(offered()).toBe(`Look at the ${glade.label}`);
});

describe('the fire buttons', () => {
  const log = 'core/log';
  const ring = campTile(b, 'fire')!;
  const sides: [Tile, GameSession['facing']][] = [
    [[ring[0] - 1, ring[1]], 'right'], [[ring[0] + 1, ring[1]], 'left'],
    [[ring[0], ring[1] - 1], 'down'], [[ring[0], ring[1] + 1], 'up'],
  ];
  const camp = { restored: [], camp: [] };
  const walk = makeWalkable(b);
  const stand = sides.find(([at]) => walk(at[0], at[1], camp))!;

  function ground(logs: number, { atRing = false, pickup = false, faceAway = false } = {}) {
    const state = newState(b, 1);
    const [pos, faced] = atRing ? stand : ([[7, 6], 'right'] satisfies typeof stand);
    const tile: Tile = atRing ? ring : [8, 6];
    state.player.bag = { [log]: 2 - logs };
    if (logs > 0) state.player.pile = { at: tile, logs: Array<string>(logs).fill(log) };
    const green = '.'.repeat(b.map.width);
    const bundle = atRing ? b : { ...b, instances: {}, npcs: {}, map: { ...b.map, ground: b.map.ground.map(() => green), levels: undefined, props: [], slots: [] } };
    const empty = new Map();
    const facing = faceAway ? (faced === 'up' || faced === 'down' ? 'left' : 'up') : faced;
    const world = Object.assign(Object.create(WorldScene.prototype) as { target(s: object): Target | undefined; firePointer?: readonly [number, number]; startLayingFire(item: string): void }, {
      look: facing, offeredTurns: 0,
      body: { x: (pos[0] + 0.5) * ART_PX, y: (pos[1] + 0.5) * ART_PX },
      fireLogs: { showPrint: vi.fn(), clearPrint: vi.fn() },
      b: bundle, stoneTarget: () => undefined, doors: empty, npcAt: empty, nodeAt: empty, digs: empty, signs: empty,
      notes: empty, searches: empty, fireAt: empty, litBy: empty, empty: [], named: [], creditAt: () => undefined,
      packs: { firstAt: ([x, y]: Tile) => pickup && x === pos[0] && y === pos[1] ? { item: log } : undefined },
    });
    return { world, tile, session: { pos, facing, tick: 0, state, check: () => undefined as string | undefined } };
  }

  function offer(...args: Parameters<typeof ground>): Target | undefined {
    const { world, session } = ground(...args);
    return world.target(session);
  }

  const lieOf = (world: ReturnType<typeof ground>['world']) => (world as unknown as { fireLogs: { showPrint: ReturnType<typeof vi.fn> } }).fireLogs.showPrint.mock.lastCall![4] as LogLie;

  test('turning the offered log keeps the offer one among others: a pickup still comes before it', () => {
    const { world, session } = ground(0);
    const first = world.target(session)!;
    const { turn } = lieOf(world);
    first.turnLog!();
    world.target(session);
    expect(lieOf(world).turn).not.toBe(turn);
    Object.assign(world, { packs: { firstAt: () => ({ item: log }) } });
    expect(world.target(session)?.label).toBe(`Pick up ${b.items[log]!.name}`);
  });

  test('a second log from the bag, laid by the keys from any spot on her tile, touches the first', () => {
    for (const first of [{ x: 7, y: 7, turn: 1 }, { x: 0, y: -8, turn: 7 }]) {
      for (const [dx, dy] of [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]] as const) {
        const { world, session } = ground(1);
        session.state.player.pile!.lie = [first];
        Object.assign(world, { body: { x: (session.pos[0] + dx) * ART_PX, y: (session.pos[1] + dy) * ART_PX } });
        world.startLayingFire(log);
        expect(world.target(session)?.label).toBe('Put here');
        expect(logsTouch(first, lieOf(world))).toBe(true);
      }
    }
  });

  test('a click throws while free ground only offers a log, and lays the log once it is in hand', () => {
    vi.stubGlobal('MouseEvent', class {});
    try {
      const { world, session } = ground(0);
      const point = [8.5 * T, 6.5 * T] as const;
      const throwMousePress = vi.fn();
      const fireAction = vi.fn(() => false);
      Object.assign(world, {
        session, canControl: () => true, packTap: () => undefined, keepMousePress: () => false, throwMousePress,
        cameras: { main: { getWorldPoint: () => ({ x: point[0], y: point[1] }) } }, firePromptPlacing: true,
      });
      const click = () => (world as unknown as { mousePress(pointer: object): void }).mousePress({
        event: new MouseEvent('mousedown'), leftButtonDown: () => true, x: 0, y: 0, worldX: point[0], worldY: point[1],
      });
      const ui = app.ui;
      app.ui = { fireAction, toast: vi.fn() } as unknown as typeof app.ui;
      try {
        expect(world.target(session)?.label).toBe('Put here');
        click();
        expect(throwMousePress).toHaveBeenCalledExactlyOnceWith([8, 6]);
        expect(fireAction).not.toHaveBeenCalled();
        world.startLayingFire(log);
        click();
        expect(throwMousePress).toHaveBeenCalledOnce();
        expect(fireAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ t: 'lay', item: log, tile: [8, 6] }));
      } finally {
        app.ui = ui;
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('a step with the keys takes the aim back from where the pointer was', () => {
    const { world, session } = ground(0);
    world.startLayingFire(log);
    world.target(session);
    const ahead = lieOf(world);
    const { body } = world as unknown as { body: { x: number; y: number } };
    Object.assign(world, { firePointer: [8.9 * T, 7.3 * T], firePointerBody: [body.x, body.y] });
    world.target(session);
    expect(lieOf(world)).not.toEqual(ahead);
    Object.assign(world, { body: { x: body.x, y: body.y + 1 } });
    world.target(session);
    expect(world.firePointer).toBeUndefined();
    expect(lieOf(world).x).toBe(ahead.x);
  });

  test('a nearby pickup comes before a new fire on free ground', () => {
    expect(offer(0)?.label).toBe('Put here');
    expect(offer(0, { pickup: true })?.label).toBe(`Pick up ${b.items[log]!.name}`);
  });

  test('the faced pile comes before a nearby pickup, and looking away returns the pickup', () => {
    expect(offer(1, { pickup: true })?.label).toBe('Put a log');
    expect(offer(2, { pickup: true })?.label).toBe('Light the fire');
    expect(offer(2, { pickup: true, faceAway: true })?.label).toBe(`Pick up ${b.items[log]!.name}`);
  });

  test('the faced camp ring offers both logs and then the light', () => {
    expect(offer(0, { atRing: true, pickup: true })?.label).toBe('Put here');
    expect(offer(1, { atRing: true })?.label).toBe('Put a log');
    expect(offer(2, { atRing: true })?.label).toBe('Light the fire');
  });

  function placement(pos: Tile, facing: GameSession['facing']) {
    const state = newState(b, 1);
    state.player.at = pos;
    state.player.bag[log] = 1;
    const session = { pos, facing, state, check: () => undefined };
    const fireLogs = { showPrint: vi.fn(), clearPrint: vi.fn() };
    const world = Object.assign(Object.create(WorldScene.prototype) as WorldScene, {
      look: facing,
      body: { x: (pos[0] + 0.5) * ART_PX, y: (pos[1] + 0.5) * ART_PX },
      b, session, fireLogs, canControl: () => true, stoneTarget: () => undefined,
      targetAt: () => undefined, creditAt: () => undefined, doors: new Map(), drawRings: () => undefined,
    } as object);
    const scene = world as unknown as { target(s: typeof session): Target | undefined; updatePrompt(s: typeof session): void };
    world.startLayingFire(log);
    fireLogs.clearPrint.mockClear();
    return { world, scene, session, fireLogs };
  }

  test('the prompt and A give the strike priority while holding a log', () => {
    const wolf = hazardsOf(b).find((h) => h.id === 'core/ruins-wolf')!;
    let tick = 0;
    while (!windowOpen(b, wolf, tick)) tick += 60_000;
    const at = predatorAt(b, wolf, tick);
    const { world, scene, session, fireLogs } = placement([at[0], at[1] + 1], 'up');
    session.state.player.race = 'core/human';
    session.state.player.chase = { hazard: wolf.id, since: tick, bites: 0 };
    const fight = new FightOn(b);
    fight.frame(session.state, tick);
    const strike = vi.spyOn(fight, 'strike');
    Object.assign(world, { fightOn: fight });
    const setPrompt = vi.fn();
    const fireAction = vi.fn();
    const ui = app.ui;
    app.ui = { setPrompt, fireAction } as unknown as typeof app.ui;
    try {
      scene.updatePrompt(session);
      expect(setPrompt).toHaveBeenLastCalledWith('Strike', false);
      expect(strike).not.toHaveBeenCalled();
      world.interact();
      expect(strike).toHaveReturnedWith(true);
      expect(fireAction).not.toHaveBeenCalled();
      expect(fireLogs.showPrint).not.toHaveBeenCalled();
      session.facing = 'down';
      scene.updatePrompt(session);
      expect(setPrompt.mock.lastCall?.[0]).toMatch(/^Put here/);
    } finally {
      app.ui = ui;
      fight.dispose();
    }
  });

  test('arming a log at the ring does not let an account spend it after turning away', () => {
    const { scene, session } = placement(stand[0], stand[1]);
    session.state.player.quests['core/first-fire'] = 'active';
    expect(scene.target(session)?.label).toBe('Put here');
    session.facing = stand[1] === 'up' || stand[1] === 'down' ? 'right' : 'down';
    const fireAction = vi.fn();
    const toast = vi.fn();
    const ui = app.ui;
    app.ui = { fireAction, toast } as unknown as typeof app.ui;
    try {
      scene.target(session)?.run();
      expect(toast).toHaveBeenCalled();
      expect(fireAction).not.toHaveBeenCalled();
    } finally {
      app.ui = ui;
    }
  });

  test('walking into a room clears the print and ends placement', () => {
    const { world, scene, session, fireLogs } = placement(stand[0], stand[1]);
    expect(scene.target(session)?.label).toBe('Put here');
    const npc = 'test/room';
    const room = { interact: vi.fn() };
    Object.assign(world, {
      rings: { hide: vi.fn() }, playerFrame: () => ({ key: 'test/frame' }), textures: { exists: () => true },
      cameras: { main: { fadeOut: vi.fn(), once: (_event: string, done: () => void) => done(), setVisible: vi.fn() } },
      labels: { style: {} }, scene: { launch: vi.fn(), get: () => room },
    });
    const ui = app.ui;
    app.ui = { setPrompt: vi.fn() } as unknown as typeof app.ui;
    try {
      (world as unknown as { enter(npc: string): void }).enter(npc);
      expect(world.room).toBe(room);
      expect(fireLogs.clearPrint).toHaveBeenCalledOnce();
      expect(world.cancelLayingFire()).toBe(false);
    } finally {
      app.ui = ui;
    }
  });

  test('the print uses the ring and its painted offset when the placement snaps to the pile', () => {
    const { world, scene, session, fireLogs } = placement([ring[0] - 1, ring[1]], 'down');
    session.state.player.pile = { at: ring, logs: [log] };
    const foot = [12, 8];
    Object.assign(world, { fireRingFoot: (tile: Tile) => tile[0] === ring[0] && tile[1] === ring[1] ? foot : undefined });
    expect(scene.target(session)?.tile).toEqual(ring);
    expect(fireLogs.showPrint).toHaveBeenCalledWith(1, ring, false, foot, undefined);
  });

  test('an account loses placement mode and its print when the selected log leaves the bag', () => {
    const { world, scene, session, fireLogs } = placement(stand[0], stand[1]);
    expect(scene.target(session)?.label).toBe('Put here');
    session.state = { ...session.state, player: { ...session.state.player, bag: {} } };
    expect(scene.target(session)).toBeUndefined();
    expect(fireLogs.clearPrint).toHaveBeenCalledOnce();
    expect(world.cancelLayingFire()).toBe(false);
  });
});

describe.each([['the pixel door', WorldScene], ['the 3D door', World3D]] as const)('a node above her level, in %s', (_name, door) => {
  const MUSHROOM = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === 'core/forest-mushrooms')![0];
  const BERRY = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === 'core/berry-bushes')![0];
  const LOCKED = 'Forest mushroom: Foraging level 2';
  const school = b.verbs.gather;
  const enough = b.professions[school]!.xp_levels[0]! * 1000;
  beforeEach(forgetLocks);

  /** What is offered at 10,10, facing up, with these nodes round her. */
  function offers(near: [string, [number, number]][], xp = 0): string | undefined {
    const pos: [number, number] = [10, 10];
    const world = Object.assign(Object.create(door.prototype) as { target(s: object): { label: string } | undefined }, {
      b, stoneTarget() {}, ready: () => true, doors: new Map(), npcAt: new Map(), tops: new Map(), signs: new Map(), notes: new Map(), searches: new Map(), fireAt: new Map(), litBy: new Map(),
      empty: [], named: [], creditAt: () => undefined, nodeAt: new Map(near.map(([id, [x, y]]) => [`${pos[0] + x},${pos[1] + y}`, id])),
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
