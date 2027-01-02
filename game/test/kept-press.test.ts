/**
 * A press a moment early is kept (kept-press.ts): act, jump and throw pressed 100, 200 and 300 ms before the end of a jump, a lift, a throw and a work are each
 * played once when her hands are free, and never through a window, a door, a fall or a waking. The scene's own methods on the real kernel, 60 frames a second.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, type State, makeWalkable, newState, step } from '@game/kernel';

import { app } from '../src/app';
import { T } from '../src/config';
import { GainFloats } from '../src/gain-float';
import { StoneLayer } from '../src/scenes/stones';
import { PackLayer } from '../src/scenes/packs';
import { Piles } from '../src/scenes/piles';
import { WorldScene } from '../src/scenes/world';
import type { UI } from '../src/ui/ui';
import { SpeedRamp } from '../src/walkfeel';
import { TurnPace, Walker } from '../src/walking';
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
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, spriteFit: () => 1, castFactor: new Map() }));
vi.mock('../src/sound', async (original) => ({ ...await original<object>(), sound: new Proxy({}, { get: () => () => undefined }) }));

const FRAME = 1000 / 60;
type Button = 'a' | 'jump' | 'b';
let b: Bundle;
let woke: State;
let way: [number, number] = [0, 0];
let ui: { toast: ReturnType<typeof vi.fn>; blocking: boolean };

beforeAll(() => {
  const base = loadBundle();
  const ground = Array.from({ length: 24 }, () => '.'.repeat(24));
  const map = { ...base.map, width: 24, height: 24, ground, props: [], slots: [], spawn: { x: 0, y: 0 } };
  delete (map as { levels?: unknown }).levels;
  const started = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  woke = started.state;
  b = { ...base, map, instances: {}, npcs: {}, restores: {}, pockets: {} } as Bundle;
});
beforeEach(() => {
  way = [0, 0];
  ui = { toast: vi.fn(), blocking: false };
  app.ui = ui as unknown as UI;
  app.painted = undefined as unknown as typeof app.painted;
  app.controls = { mode: 'old', vector: () => way, gait: () => 'walk', direction: () => null } as unknown as typeof app.controls;
});

/** The scene with her hands and nothing drawn; `played` counts what her hands did. */
function rig() {
  const small = Object.keys(b.items).find((id) => b.items[id]!.tags?.includes('stone')) ?? 'core/stone';
  const T0 = 100_000;
  const session = {
    bundle: b, pos: [12, 12] as [number, number], facing: 'right', tick: T0, paused: false, waiting: false,
    state: { ...woke, tick: T0, player: { ...woke.player, at: [12, 12], bag: { ...woke.player.bag, [small]: 5 } } } as State,
    get busy() { return this.tick < this.state.player.busyUntil; },
    act(action: Action) {
      const r = step(b, this.state, action, this.tick);
      if (r.ok) this.state = r.state;
      if (r.ok && action.t === 'jump') {
        played.jump++;
        played.to = action.at;
      }
      return r;
    },
  };
  const played = { a: 0, jump: 0, b: 0, power: -1, aim: [0, 0] as readonly number[], to: [0, 0] as readonly number[] };
  const body = new Walker();
  body.place([12, 12]);
  const walkable = makeWalkable(b);
  const nothing = () => undefined;
  const proto = WorldScene.prototype as unknown as { keepPress?: unknown };
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, body, walkable, walkGround: walkable, nodeAt: new Map(), doors: new Map(), ramp: new SpeedRamp(), turnPace: new TurnPace(), time: { now: T0 }, room: undefined as unknown, wakeHeld: undefined as number | undefined,
    entering: false, peek: { active: false }, falling: false, hop: null, hopAsked: false, fellAfterHop: null, lift: 0, look: 'right', auto: null as object | null,
    kept: undefined as unknown, puffAt: nothing, dustAt: nothing, playMoment: nothing, arrive: nothing, drawBody: nothing, faceFrame: nothing, playClip: () => false, figureIsClipFigure: () => true, fallDown: nothing,
    target: () => ({ label: 'test', tile: [13, 12], run: () => { played.a++; } }),
    throwNow: (aim: readonly number[], _kind: string, power: number) => { played.b++; played.power = power; played.aim = aim; },
    cameras: { main: { getWorldPoint: (x: number, y: number) => ({ x, y }) } }, packs: undefined as unknown,
  }) as unknown as {
    session: typeof session; time: { now: number }; auto: object | null; room: unknown; falling: boolean; entering: boolean; wakeHeld: number | undefined; kept: unknown; hopFrame(s: unknown, ms: number): void;
    interact(): void; jump(): void; throwPress(): void; throwRelease(): void; throwCancel(): boolean; throwDrag(dx: number, dy: number): void; packs: unknown; keepMousePress?(tile: [number, number]): boolean; keepPress?(x: Button): boolean; playKept?(s: unknown, ms: number): void;
  };
  return {
    world, session, played,
    async init() {
      if (proto.keepPress) world.kept = new (await import('../src/kept-press')).KeptPress();
      else world.kept = { release: nothing };
    },
    /** the page's own way for a button, as ui.ts handles it */
    press(x: Button) {
      if (world.keepPress?.(x)) return;
      if (x === 'a') world.interact();
      else if (x === 'jump') world.jump();
      else world.throwPress();
    },
    async frame() {
      world.time.now += FRAME;
      session.tick = Math.round(world.time.now);
      world.hopFrame(session, FRAME);
      world.playKept?.(session, FRAME);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}
type Rig = ReturnType<typeof rig>;

/** Her hands busy until `ends` ms from now, by the thing itself. */
const BUSY: Record<string, (r: Rig) => number> = {
  jump: (r) => { r.world.jump(); r.played.jump = 0; return b.params.jump.air_ms; },
  lift: (r) => hold(r, b.params.stones.lift_ms),
  throw: (r) => hold(r, 500),
  work: (r) => hold(r, 2000),
};
function hold(r: Rig, ms: number): number {
  r.session.state = { ...r.session.state, player: { ...r.session.state.player, busyUntil: r.session.tick + ms } };
  return ms;
}

async function early(cause: string, button: Button, before: number, between?: (r: Rig) => void): Promise<Rig> {
  const r = rig();
  await r.init();
  const ms = BUSY[cause]!(r);
  await Promise.resolve();
  await Promise.resolve();
  const at = r.world.time.now;
  let pressed = false;
  for (let i = 0; i < 200; i++) {
    if (!pressed && r.world.time.now + FRAME > at + ms - before) {
      r.press(button);
      if (button === 'b') r.world.throwRelease();
      pressed = true;
      between?.(r);
    }
    await r.frame();
  }
  return r;
}

describe('a press a moment early', () => {
  test('100, 200 and 300 ms before the end of a jump, a lift, a throw and a work: 0 lost, 0 played twice', async () => {
    const got = { presses: 0, lost: 0, twice: 0 };
    for (const cause of Object.keys(BUSY)) for (const button of ['a', 'jump', 'b'] as const) for (const before of [100, 200, 300]) {
      const n = (await early(cause, button, before)).played[button];
      got.presses++;
      if (n === 0) got.lost++;
      if (n > 1) got.twice++;
    }
    expect(got).toEqual({ presses: 36, lost: 0, twice: 0 });
  });

  test('a press half a second early is not played', async () => {
    for (const button of ['a', 'jump', 'b'] as const) expect((await early('work', button, 500)).played[button], button).toBe(0);
  });

  test('only the last press is played', async () => {
    const r = await early('lift', 'a', 200, (x) => x.press('jump'));
    expect([r.played.a, r.played.jump]).toEqual([0, 1]);
  });

  test('a direction pressed since wins over an act, not over a jump; one held all along changes nothing', async () => {
    const turn = () => { way = [0, 1]; };
    expect((await early('lift', 'a', 200, turn)).played.a).toBe(0);
    way = [0, 0];
    expect((await early('lift', 'jump', 200, turn)).played.jump).toBe(1);
    way = [1, 0];
    expect((await early('lift', 'a', 200)).played.a).toBe(1);
  });

  test('never through a window, a door, a fall or a waking, even one that is over before her hands are free', async () => {
    const doors: [string, (r: Rig, on: boolean) => void][] = [
      ['window', (_r, on) => { ui.blocking = on; }],
      ['door', (r, on) => { r.world.entering = on; }],
      ['room', (r, on) => { r.world.room = on ? {} : undefined; }],
      ['fall', (r, on) => { r.world.falling = on; }],
      ['waking', (r, on) => { r.world.wakeHeld = on ? 0 : undefined; }],
    ];
    for (const [name, set] of doors) for (const button of ['a', 'jump', 'b'] as const) {
      const r = rig();
      await r.init();
      hold(r, 200);
      r.press(button);
      set(r, true);
      await r.frame();
      set(r, false);
      for (let i = 0; i < 40; i++) await r.frame();
      expect(r.played[button], `${button} through a ${name}`).toBe(0);
    }
  });

  test('a throw let go before her hands are free leaves at the power of its own hold, one still held charges from now', async () => {
    const power = async (heldFrames: number) => {
      const r = rig();
      await r.init();
      hold(r, 250);
      r.press('b');
      for (let i = 0; i < heldFrames; i++) await r.frame();
      r.world.throwRelease();
      for (let i = 0; i < 40; i++) await r.frame();
      expect(r.played.b).toBe(1);
      return r.played.power;
    };
    expect(await power(12)).toBeGreaterThan(await power(1));
    const r = rig();
    await r.init();
    hold(r, 250);
    r.press('b');
    for (let i = 0; i < 20; i++) await r.frame();
    expect(r.played.b).toBe(0);
    r.world.throwRelease();
    expect(r.played.b).toBe(1);
  });

  test('a jump and a throw kept while she turned go the way held now, in the first free frame', async () => {
    const up = () => { way = [0, -1]; };
    expect((await early('lift', 'jump', 200, up)).played.to).toEqual([12, 11]);
    way = [0, 0];
    const r = await early('lift', 'b', 200, up);
    expect(r.played.aim[0]).toBe(12);
    expect(r.played.aim[1]).toBeLessThan(12);
  });

  test('Esc takes a throw back, aimed or still waiting for her hands: no stone leaves when the button rises, and a waiting jump stays', async () => {
    for (const ms of [0, 250]) {
      const r = rig();
      await r.init();
      if (ms) hold(r, ms);
      r.press('b');
      await r.frame();
      expect(r.world.throwCancel(), `hands busy for ${ms} ms`).toBe(true);
      r.world.throwRelease();
      for (let i = 0; i < 40; i++) await r.frame();
      expect(r.played.b).toBe(0);
      expect(r.world.throwCancel(), 'nothing is left to take back').toBe(false);
    }
    const r = rig();
    await r.init();
    hold(r, 100);
    r.press('jump');
    expect(r.world.throwCancel()).toBe(false);
    for (let i = 0; i < 20; i++) await r.frame();
    expect(r.played.jump).toBe(1);
  });

  test('a drag while the throw waits is its aim', async () => {
    const r = rig();
    await r.init();
    hold(r, 250);
    r.press('b');
    r.world.throwDrag(-40, 0);
    r.world.throwRelease();
    for (let i = 0; i < 40; i++) await r.frame();
    expect(r.played.b).toBe(1);
    expect(r.played.aim).toEqual([4, 12]);
  });

  test('a thumb that wobbles on one axis has pressed no new way', async () => {
    let i = 0;
    way = [0.9, 0.36];
    const r = rig();
    await r.init();
    hold(r, 250);
    r.press('a');
    for (; i < 40; i++) {
      way = [0.9, i % 2 ? 0.42 : 0.28];
      await r.frame();
    }
    expect(r.played.a).toBe(1);
  });

  describe('while an account\'s server answers for a thing taken in passing', () => {
    const offer = (label: string, tile: [number, number], r: Rig) => ({ label, tile, run: () => { r.played.a++; } });
    /** The press comes 50 ms into an answer that takes `ms`; `on` is what is offered at the press, `then` what is offered once the answer is here. */
    const answered = async (ms: number, button: Button, on = '', then = on, between?: () => void): Promise<Rig> => {
      const r = rig();
      await r.init();
      const session = r.session as typeof r.session & { taking?: boolean };
      const show = (label: string) => Object.assign(r.world, { target: () => (label === '' ? undefined : offer(label, [13, 12], r)) });
      show(on);
      Object.assign(session, { waiting: true, taking: true });
      for (let i = 0; i < 3; i++) await r.frame();
      r.press(button);
      if (button === 'b') r.world.throwRelease();
      between?.();
      for (let t = 50; t < ms; t += FRAME) await r.frame();
      expect([r.played.a, r.played.jump, r.played.b], 'nothing is sent before the answer').toEqual([0, 0, 0]);
      Object.assign(session, { waiting: false, taking: false });
      show(then);
      for (let i = 0; i < 40; i++) await r.frame();
      return r;
    };

    test('a press on the next thing waits for the answer, quick or slow, and then takes it once', async () => {
      for (const ms of [150, 600, 3000]) expect((await answered(ms, 'a', 'Pick up axe')).played.a, `an answer after ${ms} ms`).toBe(1);
    });

    test('it acts on what it was pressed on, and on nothing that came in its place', async () => {
      expect((await answered(600, 'a', 'Pick up axe', 'Go in')).played.a).toBe(0);
      expect((await answered(600, 'a', 'Pick up axe', '')).played.a).toBe(0);
      // a turn meanwhile does not undo it while the thing is still the one offered
      expect((await answered(600, 'a', 'Pick up axe', 'Pick up axe', () => { way = [0, 1]; })).played.a).toBe(1);
    });

    test('a jump and a throw wait for it too, for no longer than a second', async () => {
      for (const button of ['jump', 'b'] as const) {
        expect((await answered(600, button)).played[button], button).toBe(1);
        way = [0, 0];
        expect((await answered(1600, button)).played[button], `${button}, a late answer`).toBe(0);
      }
    });

    test('the offer stays up; work that holds her, and a window, take it down as before', async () => {
      const r = rig();
      await r.init();
      const shown: string[] = [];
      Object.assign(ui, { setPrompt: (label: string) => shown.push(label) });
      const world = Object.assign(r.world, { prompt: '', drawRings: () => undefined }) as unknown as { updatePrompt(s: unknown): void };
      const look = () => { world.updatePrompt(r.session); return shown.at(-1); };
      expect(look()).toBe('test');
      Object.assign(r.session, { waiting: true, taking: true });
      expect(look()).toBe('test');
      expect(shown).toHaveLength(1);
      Object.assign(r.session, { taking: false });
      expect(look()).toBe('');
      Object.assign(r.session, { taking: true });
      expect(look()).toBe('test');
      ui.blocking = true;
      expect(look()).toBe('');
    });
  });

  test('a click on her own tile or with no stone throws nothing and leaves a waiting jump alone', async () => {
    const clicks: [string, [number, number], (r: Rig) => void][] = [
      ['her own tile', [12, 12], () => undefined],
      ['no stone', [14, 12], (r) => { r.session.state = { ...r.session.state, player: { ...r.session.state.player, bag: {} } }; }],
    ];
    for (const [name, tile, set] of clicks) {
      const r = rig();
      await r.init();
      hold(r, 200);
      set(r);
      r.press('jump');
      expect(r.world.keepMousePress!(tile), name).toBe(false);
      for (let i = 0; i < 40; i++) await r.frame();
      expect([r.played.jump, r.played.b], name).toEqual([1, 0]);
    }
  });
});

describe('taking a lying thing with a pointer', () => {
  async function withFind(distance: number) {
    const r = rig();
    await r.init();
    const x = 12 + distance;
    const y = 12;
    const spot = 'test/find';
    const treasure = { tool: undefined };
    const image = { x: (x + 0.5) * T, y: (y + 0.5) * T, visible: true, alpha: 1, displayWidth: 8, displayHeight: 8, originX: 0.5, originY: 0.5, rotation: 0, depth: 1 };
    const world = Object.assign(r.world, {
      b: { ...b, instances: { [spot]: { x, y, kind: 'treasure', source: spot } }, treasures: { [spot]: treasure } },
      digs: new Map([[spot, image]]), nodeAt: new Map([[`${x},${y}`, spot]]),
    }) as unknown as { mousePress(pointer: unknown): void; pointerRelease(pointer: unknown): void; charge?: unknown; arrive(s: unknown): void };
    const dig = vi.fn();
    Object.assign(ui, { dig });
    const pointer = {
      id: 0, event: new MouseEvent('pointerdown'), x: image.x, y: image.y,
      downX: image.x, downY: image.y, worldX: image.x, worldY: image.y,
      leftButtonDown: () => true, leftButtonReleased: () => true,
    };
    return { ...r, world, pointer, dig, spot, image };
  }

  beforeEach(() => { vi.stubGlobal('MouseEvent', class {}); });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('clicks a find in reach without starting a throw', async () => {
    const { world, pointer, dig, spot } = await withFind(1);
    world.mousePress(pointer);
    expect(world.charge).toBeUndefined();
    world.pointerRelease(pointer);
    expect(dig).toHaveBeenCalledExactlyOnceWith(spot);
  });

  test('keeps a tap on that find while the hands are busy', async () => {
    const r = await withFind(1);
    // The same rig's key offer points elsewhere.
    hold(r as unknown as Rig, 200);
    const tap = { ...r.pointer, event: {} };
    r.world.mousePress(tap);
    r.world.pointerRelease(tap);
    expect(r.dig).not.toHaveBeenCalled();
    for (let i = 0; i < 20; i++) await r.frame();
    expect(r.dig).toHaveBeenCalledExactlyOnceWith(r.spot);
    expect(r.played.a).toBe(0);
  });

  test('a click takes the axe from the pile underfoot through the pickup action', async () => {
    const { world, pointer, session, played } = await withFind(1);
    const item = 'core/axe';
    const ground = { '12,12': { [item]: 1 } };
    const bag = { ...session.state.player.bag };
    delete bag[item];
    session.state = { ...session.state, player: { ...session.state.player, ground, bag } };
    const x = 12.5 * T;
    const y = 12.5 * T;
    const picture = { x, y, visible: true, alpha: 1, displayWidth: 8, displayHeight: 8, originX: 0.5, originY: 0.5, rotation: 0, depth: 1, setAlpha: vi.fn() };
    const landed = vi.fn();
    Object.assign(world, {
      piles: { itemAt: () => item, pictureAt: () => picture },
      stoneLayer: () => ({ take: () => ({ landed, drop: vi.fn() }) }),
      headNow: () => ({ over: 1, tall: 1 }),
    });
    const click = { ...pointer, x, y, downX: x, downY: y };
    world.mousePress(click);
    world.pointerRelease(click);
    await Promise.resolve();
    expect(session.state.player.bag[item]).toBe(1);
    expect(session.state.player.ground?.['12,12']?.[item]).toBeUndefined();
    expect(landed).toHaveBeenCalledOnce();
    expect(played.b).toBe(0);
  });

  test('a small find can be hit outside its drawn frame', async () => {
    const { world, pointer, dig, spot } = await withFind(1);
    pointer.x += T * 0.28;
    pointer.downX = pointer.x;
    world.mousePress(pointer);
    world.pointerRelease(pointer);
    expect(dig).toHaveBeenCalledExactlyOnceWith(spot);

    const image = (world as unknown as { digs: Map<string, { x: number; depth: number }> }).digs.get(spot)!;
    Object.assign(world, { piles: {
      itemAt: () => 'core/axe', pictureAt: () => ({ ...image, x: image.x + T * 0.28, depth: 10 }),
    } });
    // This time the find's box wins even though the other item's padding also covers the point.
    pointer.x = image.x;
    pointer.downX = pointer.x;
    world.mousePress(pointer);
    world.pointerRelease(pointer);
    expect(dig).toHaveBeenCalledTimes(2);
  });

  test('a walking click keeps the pressed find when the camera moves', async () => {
    const { world, pointer, dig, spot } = await withFind(1);
    world.mousePress(pointer);
    Object.assign(world, { cameras: { main: { getWorldPoint: () => ({ x: pointer.x + T, y: pointer.y }) } } });
    world.pointerRelease(pointer);
    expect(dig).toHaveBeenCalledExactlyOnceWith(spot);

    const { world: other, pointer: next, dig: missed, session } = await withFind(1);
    other.mousePress(next);
    other.pointerRelease({ ...next, x: next.x + 13 });
    other.mousePress(next);
    session.pos = [11, 12];
    other.pointerRelease(next);
    expect(missed).not.toHaveBeenCalled();
  });

  test('a kept click takes the stone from its rebuilt pile picture', async () => {
    const r = await withFind(1);
    hold(r as unknown as Rig, 200);
    const kind = 'core/stone';
    const x = 12.5 * T;
    const picture = { ...r.image, x };
    const shown = new Map([['12,12', { kinds: [kind], images: [picture] }]]);
    const stones = Object.assign(Object.create(StoneLayer.prototype) as object, { shown });
    const liftStone = vi.fn();
    Object.assign(r.world, { stones, liftStone });
    const tap = { ...r.pointer, event: {}, x, downX: x };
    r.world.mousePress(tap);
    r.world.pointerRelease(tap);
    const replacement = { ...picture };
    shown.set('12,12', { kinds: [kind], images: [replacement] });
    for (let i = 0; i < 20; i++) await r.frame();
    expect(liftStone.mock.calls[0]?.[0]).toBe(kind);
    expect(liftStone.mock.calls[0]?.[1].image).toBe(replacement);
  });

  test('a mouse click over a find still lays the log in hand', async () => {
    const { world, pointer, dig } = await withFind(1);
    const lay = vi.fn();
    Object.assign(world, { layingFire: { item: 'core/log', turns: 0 }, target: () => ({ placingLog: true, run: lay }) });
    world.mousePress(pointer);
    world.pointerRelease(pointer);
    expect(lay).toHaveBeenCalledOnce();
    expect(dig).not.toHaveBeenCalled();

    const { world: byPack, pointer: overPack, image } = await withFind(1);
    const drop = { pack: 4, index: 0, size: 0.25, x: image.x / T, y: image.y / T };
    const shown = new Map([[4, { at: [12, 12], until: Infinity, drops: new Map([[0, { image, drop }]]) }]]);
    const packs = Object.assign(Object.create(PackLayer.prototype) as object, { shown });
    const takeFromPack = vi.fn();
    Object.assign(byPack, { packs, layingFire: { item: 'core/log', turns: 0 }, takeFromPack });
    byPack.mousePress(overPack);
    byPack.pointerRelease(overPack);
    expect(takeFromPack).toHaveBeenCalledExactlyOnceWith({ t: 'takepackitem', pack: 4, index: 0, at: [12, 12] });
  });

  test('at equal depth the later display-list picture wins', async () => {
    const { world, pointer, dig, image } = await withFind(1);
    const stone = { ...image };
    const displayList = { list: [image, stone], getIndex: (entry: unknown) => displayList.list.indexOf(entry as typeof image) };
    Object.assign(image, { displayList });
    Object.assign(stone, { displayList });
    const shown = new Map([['12,12', { kinds: ['core/stone'], images: [stone] }]]);
    const stones = Object.assign(Object.create(StoneLayer.prototype) as object, { shown });
    const liftStone = vi.fn();
    Object.assign(world, { stones, liftStone });
    world.mousePress(pointer);
    world.pointerRelease(pointer);
    expect(liftStone).toHaveBeenCalledOnce();
    expect(dig).not.toHaveBeenCalled();
  });

  test('clicking a find out of reach still throws', async () => {
    const { world, pointer, dig, played } = await withFind(2);
    world.mousePress(pointer);
    expect(world.charge).toBeDefined();
    world.pointerRelease(pointer);
    expect(played.b).toBe(1);
    expect(dig).not.toHaveBeenCalled();
  });

  test('walking over a find takes nothing', async () => {
    const { world, session, dig } = await withFind(1);
    Object.assign(world, { arrive: WorldScene.prototype['arrive'], inside: new Set(), hinted: new Set(), refreshNodes: () => undefined });
    session.pos = [13, 12];
    world.arrive(session);
    expect(dig).not.toHaveBeenCalled();
    expect(session.state.nodes).toEqual(woke.nodes);
  });
});

test('successive pickup-light frames reuse the gains and the list', () => {
  const { world } = rig();
  const gains = new GainFloats();
  const picture = { setPosition: vi.fn(), setAlpha: vi.fn(), destroy: vi.fn() };
  gains.add(picture, { width: 8, below: 4 }, 0, 0, 16);
  const scene = Object.assign(world, { gains, groundLit: new Map(), pickupAir: [], appendGroundLight: vi.fn() }) as unknown as {
    litPickupPictures(painted: { standingSole(): number[] }): { image: unknown; ground: number; groundX: number }[];
  };
  let x = 3;
  const painted = { standingSole: () => [x, 8] };
  const first = scene.litPickupPictures(painted);
  const body = first[0];
  x = 4;
  const second = scene.litPickupPictures(painted);
  expect(second).toBe(first);
  expect(second[0]).toBe(body);
  expect(body).toMatchObject({ image: picture, groundX: 4, ground: 8 });
});

test('only eligible gear from put-down piles enters the ground halo list', () => {
  const image = (x: number, y: number, key: string) => ({
    x, y, texture: { key }, setData() { return this; }, setOrigin() { return this; },
    setDepth() { return this; }, setScale() { return this; },
  });
  const r = rig();
  const bundle = { ...b, params: { ...b.params, liftables: {} } };
  const piles = new Piles({ add: { image } } as never, bundle, 1, 'fallback');
  r.session.state.player.ground = { '12,12': { 'core/axe': 1 }, '13,12': { 'core/stone': 1 } };
  piles.refresh(r.session.state);
  const frame = vi.fn();
  app.painted = {} as typeof app.painted;
  const world = Object.assign(r.world, { piles, halos: { frame }, digs: new Map(), night: 0 }) as unknown as { placeHalos(s: unknown): void };
  world.placeHalos(r.session);
  expect(frame.mock.calls[0]?.[0]).toEqual([{ image: piles.pictureAt('12,12'), rarity: b.items['core/axe']?.rarity }]);
});
