import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { BLOW_GAIN } from '../src/audio/heard';
import { RICH } from '../src/config';
import { RoomScene } from '../src/scenes/room';
import { WorldScene } from '../src/scenes/world';
import { FISH_REEL_MS } from '../src/fishing';
import { StepAway, swingsFor, WIND_UP } from '../src/work';

// Run the scene methods with their actual logic and only the display objects replaced.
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

const originalLight = RICH.light;
afterEach(() => {
  RICH.light = originalLight;
  vi.restoreAllMocks();
});

test('a house door sounds once per entry and once per exit', () => {
  const sfx = vi.spyOn(sound, 'sfx');
  RICH.light = false;
  app.ui = { setPrompt: vi.fn() } as unknown as typeof app.ui;
  const world = Object.assign(Object.create(WorldScene.prototype) as { enter(id: string): void }, {
    session: {},
    b: { npcs: { house: { sprite: 'core/base-kit:chars/house', home: { door: [1, 2] } } }, items: {}, sprites: {} },
    rings: { hide: vi.fn() },
    scene: { launch: vi.fn(), get: vi.fn(() => ({})) },
    cameras: { main: { setVisible: vi.fn() } },
    labels: { style: {} },
    playerFrame: () => ({ key: 'walk' }),
    textures: { exists: () => true },
  });
  world.enter('house');
  world.enter('house');
  expect(world.scene.launch).toHaveBeenCalledTimes(1);
  expect(sfx.mock.calls).toEqual([['latch']]);

  const onLeave = vi.fn();
  const room = Object.assign(Object.create(RoomScene.prototype), { scene: { stop: vi.fn() }, onLeave }) as RoomScene;
  room.leave();
  room.leave();
  expect(onLeave).toHaveBeenCalledTimes(1);
  expect(sfx.mock.calls).toEqual([['latch'], ['latch']]);
});

test.each(['build', 'restore', 'craft'])('the %s busy pose asks for the appropriate sounds at each beat', (verb) => {
  const sfx = vi.spyOn(sound, 'sfx');
  const world = Object.assign(Object.create(WorldScene.prototype) as {
    startBusy(verb: string, ms: number, tick: number): void;
    drawBusy(s: { tick: number; busy: boolean }): void;
  }, {
    player: { x: 0, y: 0 },
    bar: { clear: vi.fn(), fillStyle: () => ({ fillRect: vi.fn() }) },
    faceFrame: vi.fn(),
    stepAway: new StepAway(),
  });
  app.controls = { vector: () => [0, 0] } as unknown as typeof app.controls;
  const ms = 2000;
  const { count, period } = swingsFor(ms);
  world.startBusy(verb, ms, 100);
  const hammer = verb === 'craft' ? 0 : 1;
  for (let swing = 0; swing < count; swing += 1) {
    const strike = 100 + Math.ceil((swing + WIND_UP) * period);
    world.drawBusy({ tick: strike - 1, busy: true });
    expect(sfx).toHaveBeenCalledTimes(swing * hammer);
    world.drawBusy({ tick: strike, busy: true });
    world.drawBusy({ tick: strike + 1, busy: true });
    expect(sfx).toHaveBeenCalledTimes((swing + 1) * hammer);
  }
  world.drawBusy({ tick: 100 + ms, busy: false });
  expect(sfx.mock.calls).toEqual(Array.from({ length: count * hammer }, () => ['hammer', { gain: BLOW_GAIN.hammer }]));
});

test('a bite sounds once as the float dips, before the plop, and again on a new cast', async () => {
  const sfx = vi.spyOn(sound, 'sfx');
  app.controls = { direction: () => null } as unknown as typeof app.controls;
  app.ui = { blocking: false } as typeof app.ui;
  const s = { tick: 0, paused: false, act: vi.fn(() => ({ ok: true, events: [{ e: 'busy', ms: 3000 }] })) };
  const world = Object.assign(Object.create(WorldScene.prototype) as { workTick(session: typeof s): void }, {
    auto: { kind: 'fish', node: 'pool', start: 0, ms: 3000, unit: 0, hits: 0 },
    b: { instances: { pool: { x: 1, y: 1 } } },
    time: { now: 0 },
    fishing: { phase: vi.fn() },
    gains: { begin: vi.fn() },
    gainAt: vi.fn(),
    ready: () => true,
    playMoment: vi.fn(),
    workFrame: vi.fn(),
    playClip: vi.fn(),
  });
  s.tick = 3000 - FISH_REEL_MS - 1;
  world.workTick(s);
  expect(sfx).not.toHaveBeenCalled();
  s.tick += 1;
  world.workTick(s);
  expect(world.fishing.phase).toHaveBeenLastCalledWith('pool', 'reel', 0);
  s.tick += 1;
  world.workTick(s);
  expect(sfx.mock.calls).toEqual([['tug']]);
  s.tick = 3000;
  world.workTick(s);
  await vi.waitFor(() => expect(world.fishing.phase).toHaveBeenLastCalledWith('pool', 'cast', 0));
  expect(sfx.mock.calls).toEqual([['tug'], ['plop', { gain: 0.8 }]]);
  s.tick += 3000 - FISH_REEL_MS;
  world.workTick(s);
  expect(sfx).toHaveBeenLastCalledWith('tug');
  expect(sfx).toHaveBeenCalledTimes(3);
});
