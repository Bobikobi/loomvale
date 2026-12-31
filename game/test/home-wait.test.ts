/**
 * The valley scene at 20:00 and at 05:00, for a character with a house and no walk drawn (Maru until his walk sheets are in): in view they stay where they are, out of view they change place, and
 * the talk follows where they are drawn, not the hour (home-hours.ts, public #1521). The scene's own methods run; only the display objects are stand-ins.
 */
import { type Bundle, minuteOfDay, newState } from '@game/kernel';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { WorldScene } from '../src/scenes/world';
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

const MARU = 'core/elder';
const TILE = '14,2';
let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});
beforeEach(() => {
  app.ui = { boxed: false } as unknown as typeof app.ui;
});

/** The first tick of an hour of the second day (tick 0 is noon). */
function tickAt(hour: number): number {
  const day = b.params.day_length_ms;
  let t = day + Math.round((((hour + 12) % 24) / 24) * day);
  while (minuteOfDay(b, t) < hour * 60) t++;
  return t;
}

interface Scene {
  homes: { inside: boolean; img: { visible: boolean }; left: { visible: boolean } }[];
  npcAt: Map<string, string>;
  room: unknown;
  session: { tick: number };
  tendHomes(delta: number): void;
  settleHome(id: string): boolean;
  outside(): void;
}

/** The scene a moment before `hour`, looked at once, with his place in the view or out of it. */
function before(hour: number, view: { seen: boolean }, tick = tickAt(hour) - 1000): { w: Scene; pass: (ms: number) => void } {
  const state = newState(b, 1);
  state.player.bag['core/maru-house-key'] = 1;
  const sprite = () => ({ visible: true, setVisible(v: boolean) { this.visible = v; return this; }, setPosition() { return this; }, setDepth() { return this; } });
  const img = sprite();
  const camera = { worldView: { contains: () => view.seen }, setVisible: vi.fn(), resetFX: vi.fn(), fadeIn: vi.fn() };
  const w = Object.assign(Object.create(WorldScene.prototype) as Scene, {
    b,
    session: { started: true, state, tick, pos: [14, 3], facing: 'up' },
    homes: [{ id: MARU, img, alive: undefined, tile: TILE, x: 928, y: 192, door: b.npcs[MARU]!.home!.door, left: sprite().setVisible(false), inside: false, walk: undefined, stopped: undefined, cameIn: -Infinity, shuts: 0 }],
    homesMinute: -1, homesTick: undefined, homeDoor: undefined, room: undefined, entering: false,
    npcAt: new Map([[TILE, MARU]]), people: [img], fireSide: [], player: { x: 0, y: 0 },
    cameras: { main: camera }, labels: { style: {} }, placePlayer: vi.fn(), faceFrame: vi.fn(),
  }) as unknown as Scene;
  w.tendHomes(16);
  return { w, pass: (ms) => { for (let gone = 0; gone < ms; gone += 500) { w.session.tick += 500; w.tendHomes(16); } } };
}

test.each([[20, false], [5, true]] as const)('at %i:00, in view, nothing is seen to change; out of view he changes place, and the talk goes with him', (hour, home) => {
  const view = { seen: true };
  const { w, pass } = before(hour, view);
  const h = w.homes[0]!;
  const drawn = (inside: boolean): void => {
    expect(h.inside).toBe(inside);
    expect([h.img.visible, h.left.visible]).toEqual([!inside, inside]);
    expect(w.npcAt.get(TILE)).toBe(inside ? undefined : MARU);
  };
  // his place at the start, by the hour before
  drawn(home);
  pass(20_000);
  drawn(home);
  view.seen = false;
  pass(1500);
  drawn(!home);
});

test('she goes in while he still waits outside: he is in his room, and the valley has him home', () => {
  const { w, pass } = before(20, { seen: true });
  pass(5000);
  expect(w.homes[0]!.inside).toBe(false);
  expect(w.settleHome(MARU)).toBe(true);
  expect(w.homes[0]!.inside).toBe(true);
});

test('a short visit indoors over 05:00: he stands at his place as she steps out, in view or not', () => {
  const { w, pass } = before(5, { seen: true });
  w.room = {};
  pass(1500);
  expect(w.homes[0]!.inside).toBe(true);
  w.outside();
  w.tendHomes(16);
  expect(w.homes[0]!.inside).toBe(false);
});

test.each([[20, 'in', undefined], [5, 'out', undefined], [12, 'in', 35], [17, 'out', 306]] as const)(
  'in the %i:00 hour he walks %s: one latch, and the window lights after the door or goes dark before it', (hour, way, rainMinute) => {
  const latches: number[] = [];
  const lit: [number, number | undefined][] = [];
  const day = b.params.day_length_ms;
  const tick = rainMinute === undefined ? undefined : 2 * day + Math.ceil(rainMinute * day / 1440) - 1000;
  const { w } = before(hour, { seen: true }, tick);
  const h = w.homes[0]! as unknown as { alive: unknown; walk?: { walked: number; wait: number }; inside: boolean };
  h.alive = { spec: { person: 'maru' }, prefix: '', shown: {} };
  Object.assign(w, { sheetsOf: () => ({ has: () => true, frames: () => 6 }) });
  vi.spyOn(sound, 'sfx').mockImplementation((id) => void (id === 'latch' && latches.push(w.session.tick)));
  app.painted = { lightHome: (_door: unknown, share: number | undefined) => void lit.push([w.session.tick, share]) } as unknown as typeof app.painted;
  let walkedAt = 0;
  for (let i = 0; i < 600; i++) {
    w.session.tick += 16;
    if (h.walk) {
      walkedAt ||= w.session.tick;
      h.walk.walked = 999; // the way itself is wayAt's test
    }
    w.tendHomes(16);
  }
  app.painted = undefined;
  expect(h.inside).toBe(way === 'in');
  expect(latches).toHaveLength(1);
  const [latch] = latches as [number];
  if (way === 'in') {
    const first = lit.find(([, share]) => share! > 0)![0];
    expect(latch).toBeGreaterThan(walkedAt);
    expect(first).toBeGreaterThan(latch);
    expect(first - latch).toBeLessThan(2000);
    expect(lit.at(-1)![1]).toBe(1);
  } else {
    const dark = lit.find(([, share]) => share === 0)![0];
    expect(dark).toBeLessThanOrEqual(latch);
    expect(lit.at(-1)![1]).toBe(0);
  }
});

test('a box left open over 05:00: the window goes dark under it, and he leaves a dark house', () => {
  const { w } = before(5, { seen: true });
  const lit: (number | undefined)[] = [];
  app.painted = { lightHome: (_door: unknown, share: number | undefined) => void lit.push(share) } as unknown as typeof app.painted;
  app.ui = { boxed: true } as unknown as typeof app.ui;
  for (let i = 0; i < 40; i++) {
    w.session.tick += 100;
    w.tendHomes(100);
  }
  app.painted = undefined;
  expect(w.homes[0]!.inside).toBe(true);
  expect(lit.at(-1)).toBe(0);
});

test.each([20, 5])('at %i:00, out of her view: he changes place with one latch, and a jump of the clock brings none', (hour) => {
  for (const jump of [false, true]) {
    const { w, pass } = before(hour, { seen: false });
    let latches = 0;
    const lit: (number | undefined)[] = [];
    vi.spyOn(sound, 'sfx').mockImplementation((id) => void (id === 'latch' && latches++));
    app.painted = { lightHome: (_door: unknown, share: number | undefined) => void lit.push(share) } as unknown as typeof app.painted;
    if (jump) w.session.tick += 60_000;
    pass(10_000);
    app.painted = undefined;
    expect(w.homes[0]!.inside).toBe(hour === 20);
    expect(latches).toBe(jump ? 0 : 1);
    // in the evening the lamp takes its moment after the door; over a jump it burns already
    if (hour === 20) expect(lit.find((v) => v !== undefined && v > 0)).toBeCloseTo(jump ? 1 : 1 / 3);
    expect(lit.at(-1)).toBe(hour === 20 ? 1 : 0);
  }
});

test('the room and valley agree through the whole rainy day and Maru rides out its falling rain', () => {
  const day = b.params.day_length_ms;
  const { w } = before(12, { seen: false }, 2 * day);
  const changes: [number, boolean][] = [];
  let previous = false;
  for (let minute = 0; minute < 1440; minute++) {
    w.session.tick = 2 * day + Math.ceil(minute * day / 1440);
    w.tendHomes(16);
    const inside = w.homes[0]!.inside;
    w.session.tick += Math.floor(day / 2880);
    expect(w.settleHome(MARU), `weather day minute ${minute}`).toBe(inside);
    if (inside !== previous) changes.push([minute, inside]);
    previous = inside;
  }
  expect(changes).toEqual([[35, true], [306, false], [480, true], [1020, false]]);
});
