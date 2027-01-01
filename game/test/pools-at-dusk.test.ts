import { NIGHT_LOOK } from '../src/look';
import { type Tile, heldTorch, isNight, isSafe, isTownTile, stepRuleFor, walkableFor } from '@game/kernel';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { FIRE_FULL } from '../src/fire-rise';
import { nightAt, poolHour } from '../src/light';
import type { GameSession } from '../src/session-surface';
import { MomentLight } from '../src/moment-light';
import { PaintedMount } from '../src/painted';
import { WorldScene } from '../src/scenes/world';
import { Session } from '../src/session';

const made = vi.hoisted(() => [] as { lights: { kind: string }[] }[]);
vi.mock('phaser', () => {
  const BlendModes = { ADD: 1, NORMAL: 0 };
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : k === 'BlendModes' ? BlendModes : any), apply: () => any });
  return new Proxy({ default: any, BlendModes } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/painted-pool', async (real) => ({
  ...(await real<object>()),
  PaintedPool: class {
    lights: { kind: string }[] = [];
    ahead: { kind: string; share?: number }[][] = [];
    prepare(_view: unknown, lights: { kind: string }[]): boolean { this.ahead.push([...lights]); return this.ahead.length > 2; }
    constructor() { made.push(this); }
    update(_view: unknown, lights: { kind: string }[]): void { this.lights = [...lights]; }
  },
}));

/** What the copies over the pool show: the picture each stands for. */
const shown = vi.hoisted(() => new Set<object>());
vi.mock('../src/flame-over', () => ({
  FlameOver: class {
    private of: object | undefined;
    show(spr: object): void { shown.add((this.of = spr)); }
    hide(): void { if (this.of) shown.delete(this.of); }
  },
}));

const bundle = loadBundle();
const day = bundle.params.day_length_ms;
/** The first tick of a minute of the day (minuteOfDay, turned round; tick 0 is noon). */
const tickOf = (minute: number): number => (Math.ceil((minute * day) / 1440) + Math.floor(day / 2)) % day;

/** The scene as a fresh page has it in the town: one lamp in view, only the fixed lights; `at` runs its light's step at a minute of the day. */
function town() {
  const w = Object.create(WorldScene.prototype) as Record<string, unknown> & { placeNightPools(s: unknown): void };
  const view = { x: 0, y: 0, width: 480, height: 270, right: 480, bottom: 270 };
  Object.assign(w, {
    b: bundle, falling: false, player: { x: 200, y: 150 }, body: { x: 0, y: 0 }, digs: new Map(),
    lamps: [{ x: 210, y: 150, head: 30 }], windows: [], fires: new Map(), campArt: new Map(), campRises: new Map(), campGlows: new Map(), campLights: new Map(), risingFires: new Set(), bowls: [], cameras: { main: { worldView: view, zoom: 4 } }, time: { now: 0 },
    poolCasters: vi.fn(() => []), townCasters: () => [], momentGlow: new MomentLight(),
  });
  const at = (minute: number): void => {
    w['night'] = nightAt(minute);
    w.placeNightPools({ tick: tickOf(minute), pos: [0, 0], state: { player: { camp: [], race: 'core/human' } } });
  };
  return { w, at };
}

beforeEach(() => {
  made.length = 0;
  shown.clear();
  vi.stubGlobal('window', { location: { search: '' } });
  app.painted = {
    standingSole: (p: { x: number; y: number }) => [p.x, p.y], hold: new Set<string>(['norim']), windowLamps: () => [], houseSeed: () => 1, houseDawn: () => 390, groundLight: () => undefined, noonLight: () => undefined, lampTop: () => undefined, lampsOnLight: () => undefined, standing: () => undefined, bodyLight: () => undefined,
  } as never;
});
afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
});

test('rest cards check texture readiness again for the same facing and look', () => {
  const { w } = town();
  const world = w as unknown as WorldScene;
  const state = { player: { race: 'core/human', look: 0 } };
  const session = { state, facing: 'down' } as unknown as GameSession;
  const ready = new Set<string>();
  w.textures = { exists: (key: string) => ready.has(key) };
  expect(world.restStand(session)).toBeUndefined();
  ready.add('core/base-kit:chars/human_hit_front');
  const base = world.restStand(session);
  expect(base?.key).toBe('core/base-kit:chars/human_hit_front');
  expect(world.restStand(session)).toBe(base);
  ready.add('core/base-kit:chars/human_idle_front');
  expect(world.restStand(session)?.key).toBe('core/base-kit:chars/human_idle_front');
  session.facing = 'up';
  expect(world.restStand(session)).toBeUndefined();
});

test('painted casters test the reach of their drop before making a view', () => {
  const near = { visible: true, alpha: 1, texture: { key: 'near' }, depth: 1 };
  const far = { ...near, depth: 2 };
  const castlessOf = vi.fn(() => ({}));
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    hold: new Set(), origin: [0, 0], sprites: [near, far],
    scene: { width: 12000, height: 4096 },
    spriteObj: [{ i: 0, x0: 0, y0: 0, w: 16, h: 16, fy: 16 }, { i: 1, x0: 10000, y0: 0, w: 16, h: 16, fy: 16 }],
    dropOf: () => 300, castlessOf,
  }) as PaintedMount;
  const view = { x: -1, y: -1, right: 3000, bottom: 600 } as Phaser.Geom.Rectangle;
  expect(mount.pieceCasters(view, [{ x: 1, y: 300, kind: 'torch' }], 4).map((p) => p.spr)).toEqual([near]);
  expect(castlessOf.mock.calls).toHaveLength(1);
});

test('a fresh page at 22:30 in town shows the fixed lamp’s pool', () => {
  const { w, at } = town();
  at(1350);
  expect(w['pool']).toBeDefined();
  expect(made[0]!.lights.map((l) => l.kind)).toEqual(['lamp']);
  // the page's holds reach them as they did
  expect(w['pool']).toMatchObject({ noRim: true, noContact: false });
});

test('the pools are made once, at the first dusk, and none by day', () => {
  const { at } = town();
  for (const m of [450, 720, 989]) at(m);
  expect(made).toHaveLength(0);
  for (const m of [990, 1020, 1200, 1439, 0, 300, 449, 720, 1350]) at(m);
  expect(made).toHaveLength(1);
});

test('from 16:30 to 17:00 the lamps in reach are made ahead at the strength they come on with, laid by none, and the finished work rests', () => {
  const { at } = town();
  for (let i = 0; i < 40; i++) at(1000);
  const pool = made[0] as unknown as { lights: unknown[]; ahead: { kind: string; share?: number }[][] };
  expect(pool.lights).toEqual([]);
  expect(pool.ahead[0]!.map((l) => [l.kind, l.share])).toEqual([['lamp', 0.5]]);
  // three frames to the end of the work, then one look each 16 frames
  expect(pool.ahead).toHaveLength(5);
  for (const m of [1020, 1200, 60, 450, 900]) at(m);
  expect(pool.ahead).toHaveLength(5);
});

test('the pool is available at every minute of the night', () => {
  for (let m = 0; m < 1440; m++) if (nightAt(m) > 0 || isNight(bundle, tickOf(m))) expect(poolHour(m), `minute ${m}`).toBe(true);
});

test('the day after a night gathers no bodies for the pools', () => {
  const { w, at } = town();
  at(1350);
  expect(w['poolCasters']).toHaveBeenCalledTimes(1);
  at(720);
  expect(w['poolCasters']).toHaveBeenCalledTimes(1);
  expect(made[0]!.lights).toEqual([]);
});

function townExit(session: Session): [Tile, Tile] {
  const open = walkableFor(bundle, true);
  const step = stepRuleFor(bundle);
  for (let y = 0; y < bundle.map.height; y++) {
    for (let x = 0; x < bundle.map.width; x++) {
      if (!isTownTile(bundle, [x, y]) || !open(x, y, session.state.player)) continue;
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const outside: Tile = [x + dx, y + dy];
        if (open(...outside, session.state.player) && step(x, y, ...outside) && !isSafe(bundle, session.state, outside, session.tick)) {
          return [[x, y], outside];
        }
      }
    }
  }
  throw new Error('No walkable step out of town');
}

test.each([
  ['core/human', undefined],
  ['core/elf', 0.129 * NIGHT_LOOK.halo],
  ['core/skeleton', undefined],
] as const)('%s walks out of town after dark with no hand light and only the race’s own glow', (race, glow) => {
  const { w } = town();
  const session = Session.fresh(bundle, 0);
  expect(session.act({ t: 'start', race, name: '' }).ok).toBe(true);
  session.tick = tickOf(0);
  expect(isNight(bundle, session.tick)).toBe(true);
  const [inside, outside] = townExit(session);
  expect(session.act({ t: 'move', at: inside }).ok).toBe(true);
  session.pos = inside;
  w.session = session;
  w.night = nightAt(0);
  w.placeNightPools(session);
  const own = race === 'core/elf' ? ['elf'] : [];
  expect(made[0]!.lights.map((light) => light.kind)).toEqual([...own, 'lamp']);

  session.tick += 2_000;
  session.report(outside);
  expect(session.state.player.at).toEqual(outside);
  session.pos = outside;
  expect(isSafe(bundle, session.state, session.pos, session.tick)).toBe(false);
  w.lamps = []; // the town lamp is out of view
  w.placeNightPools(session);
  expect(heldTorch(bundle, session.state)).toBeUndefined();
  expect((w as unknown as WorldScene).torchLit).toBe(false);
  expect(made[0]!.lights.map((light) => light.kind)).toEqual(own);

  const halo = {
    setTint: vi.fn().mockReturnThis(), setBlendMode: vi.fn().mockReturnThis(), setAlpha: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(), setPosition: vi.fn().mockReturnThis(), setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
  };
  const haloCut = {
    setTexture: vi.fn().mockReturnThis(), setFlipX: vi.fn().mockReturnThis(), setOrigin: vi.fn().mockReturnThis(),
    setPosition: vi.fn().mockReturnThis(), setScale: vi.fn().mockReturnThis(),
  };
  const player = { x: 200, y: 150, visible: true, texture: { key: race }, frame: { name: '0' }, scaleX: 1, scaleY: 1 };
  const mount = Object.assign(Object.create(PaintedMount.prototype) as { stepHalo(): void }, {
    world: { player, textures: { exists: () => true } }, session, halo, haloCut, seeAmount: 0,
    lit: { amb: [0.17, 0.19, 0.4], sun: [0, 0, 0], elev: 0 },
    soleOf: () => [player.x, player.y], figScale: () => 1,
  });
  mount.stepHalo();
  if (glow !== undefined) {
    expect(halo.setBlendMode).toHaveBeenCalledWith(1);
    expect(halo.setAlpha).toHaveBeenCalledWith(expect.closeTo(glow, 6));
    expect(halo.setVisible).toHaveBeenCalledWith(true);
  } else if (race === 'core/skeleton') {
    expect(halo.setBlendMode).toHaveBeenCalledWith(0);
    expect(halo.setTint).toHaveBeenCalledWith(0);
  } else {
    expect(halo.setVisible).toHaveBeenCalledWith(false);
  }
});

test('a full fire lights the ground while the camp-fire loop stands in for its own sprite, at the same place and share', () => {
  const { w, at } = town();
  const fire = (visible: boolean, pvOn: boolean) => ({ spr: { visible, x: 100, y: 120 }, pvOn, stage: 'full', stageRise: { shown: FIRE_FULL, pieces: 0 } });
  const lit = (f: object): unknown[] => {
    w['fires'] = new Map([['core/a-fire', f]]);
    at(1350);
    return made[0]!.lights.filter((l) => l.kind === 'fire');
  };
  const own = lit(fire(true, false));
  expect(own).toHaveLength(1);
  expect(lit(fire(false, true))).toEqual(own);
  expect(lit(fire(false, false))).toEqual([]);
  const fading = { ...fire(true, true), stage: 'out', stageRise: { shown: { glow: 0.09 }, pieces: 0 } };
  expect(lit(fading)).toEqual([expect.objectContaining({ share: 0.2, wood: 0.2 })]);
  expect(lit({ ...fading, pvOn: false })).toEqual([]);
});

test('the marker of a camp fire not built is no body of the night: its copy shows it over the pools, and it is a plain picture by day; a built ring is a body', () => {
  const [id] = Object.entries(bundle.camps).find(([, c]) => c.slot === 'fire' && c.upgrades === undefined)!;
  const { w, at } = town();
  const spr = { x: 219, y: 223, depth: 0, alpha: 0.3, visible: true, getBounds: () => ({}), setVisible(v: boolean) { this.visible = v; return this; }, setDepth(d: number) { this.depth = d; return this; } };
  const seen: boolean[] = [];
  const casts = vi.fn((s: { visible: boolean }, _night: boolean) => (seen.push(s.visible), false));
  const campLit = new Set<string>();
  Object.assign(w, { campArt: new Map([[id, spr]]), ringFires: new Map(), campLit, flamesOver: new WeakMap(), flameCount: 0, bowls: [], coversOf: () => [], beginCovers() {}, endCovers() {}, fireCasts: casts, lampPosts: [], ensureOwnFire() {}, fireSide: [] });
  Object.assign(app.painted!, { baseMode: 'table' });
  const frame = (minute: number): void => {
    at(minute);
    const scene = w as unknown as { refreshFires(s: unknown): void; flamesOverPool(): void };
    scene.refreshFires({ tick: tickOf(minute), state: { player: { camp: [...campLit] } } });
    scene.flamesOverPool();
  };
  frame(1350);
  expect([shown.has(spr), spr.visible, spr.depth]).toEqual([true, false, 223]);
  expect(casts).toHaveBeenLastCalledWith(spr, false);
  // its own row by day, the copy gone
  frame(720);
  expect([shown.has(spr), spr.visible]).toEqual([false, true]);
  // built by night, from under the copy: a body the pools light at once, no copy
  frame(1350);
  expect(spr.visible).toBe(false);
  campLit.add(id);
  frame(1350);
  expect([shown.has(spr), spr.visible]).toEqual([false, true]);
  expect(casts).toHaveBeenLastCalledWith(spr, true);
  expect(seen.at(-1), 'shown when the pool is asked to take it').toBe(true);
  // a built ring is a body for as long as a fire lights the ground, not from the night's strength at 19:18: at 18:30 the pool lifted its grey stones as ground, to white
  for (const [minute, body] of [[720, false], [990, false], [991, true], [1110, true], [1170, true], [449, true], [450, false]] as const) {
    frame(minute);
    expect(casts, `at ${minute}`).toHaveBeenLastCalledWith(spr, body);
  }
});

test('a camp fire in the painted ring is no body of the night: the empty ring has no flame, and the burning loop stands over the pools as a copy, only in view', () => {
  const [id] = Object.entries(bundle.camps).find(([, c]) => c.slot === 'fire' && c.upgrades === undefined)!;
  const { w, at } = town();
  const pic = (x = 219, y = 223) => ({
    x, y, depth: 0, alpha: 0, visible: true, scaleX: 1, scaleY: 1, originX: 0.5, originY: 0.7, displayWidth: 10, displayHeight: 14, getBounds: () => ({}),
    texture: { key: 'fx-pvfx-campfire' },
    setVisible(v: boolean) { this.visible = v; return this; }, setDepth(d: number) { this.depth = d; return this; }, setPosition() { return this; }, setLighting() { return this; }, setAlpha(a: number) { this.alpha = a; return this; },
    setOrigin() { return this; }, setCrop() { return this; }, setRotation() { return this; }, setFrame() { return this; }, setScale(s: number) { this.scaleX = this.scaleY = s; return this; },
  });
  const kit = pic();
  const mark = pic();
  const ring = { spr: mark, logsUnder: 221.73, baseDepth: 223, phase: 0, fit: 1, flameBox: { setTo() {} } } as { spr: typeof mark; flameBox: object; pv?: ReturnType<typeof pic>; logs?: ReturnType<typeof pic> };
  const casts = vi.fn((_s: object, _night: boolean) => false);
  const campLit = new Set<string>();
  Object.assign(w, { campArt: new Map([[id, kit]]), ringFires: new Map([[id, ring]]), campLit, flamesOver: new WeakMap(), flameCount: 0, coversOf: () => [], beginCovers() {}, endCovers() {}, fireCasts: casts, lampPosts: [], ensureOwnFire() {}, fireSide: [], effects: { scale: 1, make: () => pic(), campfireSheet: () => 'fx-pvfx-campfire' } });
  Object.assign(app.painted!, { baseMode: 'table' });
  const frame = (minute: number): void => {
    at(minute);
    const scene = w as unknown as { refreshFires(s: unknown): void; flamesOverPool(): void };
    scene.refreshFires({ state: { player: { camp: [...campLit] } } });
    scene.flamesOverPool();
  };
  frame(1350);
  expect([shown.has(mark), ring.pv?.visible ?? false, ring.logs?.visible ?? false, shown.has(kit)]).toEqual([false, false, false, false]);
  expect(casts).toHaveBeenLastCalledWith(kit, false);
  // built: the pools are never asked to take the kit's fire, whose stones nobody sees
  campLit.add(id);
  frame(1350);
  expect(casts).toHaveBeenLastCalledWith(kit, false);
  expect([shown.has(mark), shown.has(ring.pv!), ring.pv!.depth]).toEqual([false, true, 223]);
  // the logs lie under the ring's stones, the flame before them
  expect(ring.logs!.depth).toBe(221.73);
  frame(720);
  expect([shown.has(ring.pv!), ring.pv!.visible]).toEqual([false, true]);
  // out of view the copy goes too
  mark.x = kit.x = 9000;
  frame(1350);
  expect(shown.has(ring.pv!)).toBe(false);
});

/** The painting's own pieces a lamp reaches, as the scene hands them to the pool: a front, a post (the split calls a lamp post, a log and a low wall `rock`), a crown and a bush. */
test('a house front, a stall and a post of the painting take the lamp whole; a painted crown and a bush take it as a living body does', () => {
  const kinds = ['house', 'stall', 'rock', 'snag', 'oak', 'pine', 'bush', 'dead-tree', 'fir', 'tree', 'fern'];
  const land = Object.create(PaintedMount.prototype) as Record<string, unknown>;
  Object.assign(land, { spriteObj: kinds.map((kind) => ({ kind })) });
  const built = kinds.filter((_, i) => PaintedMount.prototype.pieceIsBuilt.call(land as never, i));
  expect(built).toEqual(['house', 'stall', 'rock', 'snag']);
  const painted = {
    hold: new Set<string>(), pieceMaps: () => ({}), pieceHasWindows: () => false, pieceIsLamp: () => false, pieceIsHeap: (i: number) => kinds[i] === 'rock', pieceIsBuilt: (i: number) => built.includes(kinds[i]!), pieceIsRooted: (i: number) => PaintedMount.prototype.pieceIsRooted.call(land as never, i),
    pieceCasters: () => kinds.map((_, i) => ({ spr: { depth: i }, i, view: { bx: 200, by: 140, bw: 20, bh: 20 }, coverFrom: 0, drop: 0 })),
  };
  app.painted = painted as never;
  const { w } = town();
  Object.assign(w, { steadyCovers: () => [], coversOf: () => [], plateCoverBox: { setTo() {} } });
  const plate: { key: string; built?: boolean; heap?: boolean; roots?: boolean }[] = [];
  (w as unknown as { plateCasters(l: unknown, out: unknown[]): void }).plateCasters([{ x: 210, y: 150, kind: 'lamp', share: 1 }], plate);
  expect(plate.filter((c) => c.built).map((c) => kinds[Number(c.key.split('#')[1])])).toEqual(['house', 'stall', 'rock', 'snag']);
  // only the trees throw their shadow from an oval foot (#1978)
  expect(plate.filter((c) => c.roots).map((c) => kinds[Number(c.key.split('#')[1])])).toEqual(['oak', 'pine', 'dead-tree', 'fir', 'tree']);
  // a heap of the block lines reaches the pool as one (her-shadow.ts herSuns)
  expect(plate.filter((c) => c.heap).map((c) => kinds[Number(c.key.split('#')[1])])).toEqual(['rock']);
  expect(plate).toHaveLength(kinds.length);
});
