/**
 * Work begun out of a walk shows its clip: every action a key starts that holds her, pressed on the move and answered at once or late. The scene's own `walk`, `playClip` and `drawClip` with its own
 * clip player, 60 frames a second; the kernel's answer (she is busy for so long) is given, the ground is open.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, BURNING_BRANCH, newState, resourceKind, step, treasureKind } from '@game/kernel';

import { app } from '../src/app';
import { sound } from '../src/audio';
import { ClipPlayer, VERB_OF_AUTO } from '../src/clips';
import { StoneLayer } from '../src/scenes/stones';
import { WorldScene } from '../src/scenes/world';
import type { UI } from '../src/ui/ui';
import * as charge from '../src/throw-charge';
import { SpeedRamp } from '../src/walkfeel';
import { TurnPace, Walker } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('../src/throw-charge', async (original) => { const real = await original<typeof charge>(); return { ...real, preyOf: vi.fn(real.preyOf) }; });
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
vi.mock('../src/sound', async (original) => ({ ...await original<object>(), sound: new Proxy({}, { get: () => () => undefined }) }));

const FRAME = 1000 / 60;
let b: Bundle;
beforeAll(() => { b = loadBundle(); });
beforeEach(() => {
  vi.stubGlobal('window', { location: { search: '' } });
  app.ui = { toast: (text: string) => { throw new Error(text); }, blocking: false } as unknown as UI;
  app.painted = undefined as unknown as typeof app.painted;
});

function hold(way: readonly [number, number], gait: 'run' | 'walk'): void {
  const direction = () => (way[0] > 0 ? 'right' : null);
  app.controls = { mode: 'standard', vector: () => way, direction, gait: () => gait, ask: () => ({ dir: way, share: way[0] || way[1] ? 1 : 0, gait }) } as unknown as typeof app.controls;
}

interface Scene {
  body: Walker;
  hopBusy: number;
  session: { state: { player: { busyUntil: number } }; tick: number; replies: { at: number; give(): void }[] };
  time: { now: number };
  figure: ClipPlayer;
  walk(s: unknown, ms: number): void;
  drawClip(now: number): void;
  playClip(verb: string, lasts: number): boolean;
  liftStone(kind: string): void;
  startWork(node: string): Promise<void>;
  throwNow(aim: readonly [number, number], kind: string, power: number): void;
}

const node = (work: string): string => Object.entries(b.instances).find(([, i]) => VERB_OF_AUTO[i.kind === 'resource' ? resourceKind(b.resources[i.source]!) : treasureKind(b.treasures[i.source]!)] === work)![0];
/** Every action a key starts that holds her and has a clip, and the sheet it plays. */
const WORK: Record<string, { press(w: Scene): unknown; sheet: RegExp }> = {
  'the lift of a large stone': { press: (w) => w.liftStone('core/large-stone'), sheet: /_lift_/ },
  'a throw': { press: (w) => w.throwNow([14, 12], 'core/stone', 500), sheet: /_throw_/ },
  'a large stone pushed off': { press: (w) => w.throwNow([14, 12], 'core/large-stone', 500), sheet: /_push_/ },
  'a gather': { press: (w) => w.startWork(node('pickup')), sheet: /_pickup_/ },
  'a chop': { press: (w) => w.startWork(node('fell')), sheet: /_fell_/ },
  'a rock broken': { press: (w) => w.startWork(node('quarry')), sheet: /_quarry_/ },
  'a dig': { press: (w) => w.startWork(node('dig')), sheet: /_dig_/ },
  'a line cast': { press: (w) => w.startWork(node('fish')), sheet: /_fish_/ },
};
/** How long the answer takes: at once on this machine, 150 ms late with an account. */
const ANSWERS = { 'at once': 0, '150 ms late': 150 } as const;

function rig(drawn: string[], late: number): Scene {
  const started = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const session = {
    bundle: b, pos: [12, 12] as [number, number], facing: 'right', tick: 0, paused: false, waiting: false,
    state: started.state,
    get busy() { return this.tick < this.state.player.busyUntil; },
    replies: [] as { at: number; give(): void }[],
    act(action: Action) {
      if (late === 0) return this.answer(action);
      // as the account's session does: the player waits for the answer, and only then is she busy
      this.waiting = true;
      return new Promise((done) => this.replies.push({ at: this.tick + late, give: () => { this.waiting = false; done(this.answer(action)); } }));
    },
    answer(action: Action) {
      const ms = 1200;
      this.state = { ...this.state, player: { ...this.state.player, busyUntil: this.tick + ms } };
      const events: object[] = [{ e: 'busy', verb: action.t, ms }];
      if (action.t === 'throw') events.push({ e: 'stone_thrown', kind: action.kind, from: [12, 12], ms: 300 });
      return { ok: true, state: this.state, events };
    },
    report: () => undefined,
  };
  const body = new Walker();
  body.place([12, 12]);
  const nothing = () => undefined;
  return Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, body, doors: new Map(), ramp: new SpeedRamp(), turnPace: new TurnPace(), time: { now: 0, delayedCall: nothing }, held: new Set(), releases: [], figure: new ClipPlayer(), textures: { exists: () => true },
    room: undefined, wakeHeld: undefined, entering: false, peek: { active: false }, falling: false, hop: null, hopAsked: false, auto: null, fellAfterHop: null, lift: 0, lockedTold: '', look: 'right',
    canWalk: () => true, gameStanding: () => [], stoneLayer: () => ({ takeInHand: nothing, hold: nothing }), stones: { takeInHand: nothing, hold: nothing },
    puffAt: nothing, dustAt: nothing, playMoment: nothing, arrive: nothing, drawBody: nothing, redrawStones: nothing,
    showPlayer: (key: string) => { drawn.push(key); }, faceFrame: () => { drawn.push('standing'); }, walkFrame: () => { drawn.push('walking'); }, workFrame: () => { drawn.push('arm'); },
  }) as unknown as Scene;
}

describe('a stone comes down', () => {
  const down = { 'on the ground': [[13, 12], []], 'in the water': [null, []], 'on a hare': [null, [{ e: 'take_prey' }]] } as const;
  test.each([['core/stone', 'on the ground', 'stone-ground'], ['core/stone', 'in the water', 'stoneplop'], ['core/large-stone', 'in the water', 'boulderplop'], ['core/stone', 'on a hare', 'stone-ground']] as const)('%s %s: %s alone', async (kind, where, heard) => {
    const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
    const [at, more] = down[where];
    const rings: unknown[] = [];
    let touch: ((tile: [number, number], sank: boolean) => void) | undefined;
    const w = Object.assign(rig([], 0), {
      playClip: () => false, player: { x: 0, y: 0 }, cameras: { main: { worldView: { contains: () => true } } }, splashAt: (tile: unknown) => rings.push(tile),
      stoneLayer: () => ({ hold: () => ({}), holdUntil: () => undefined, letGo: () => undefined, fly: (_e: unknown, _now: number, onTouch: typeof touch) => { touch = onTouch; } }),
    });
    Object.assign(w.session, { act: () => ({ ok: true, events: [{ e: 'stone_thrown', kind, from: [12, 12], touch: [13, 12], at, ms: 300 }, ...more] }) });
    if (more.length > 0) vi.mocked(charge.preyOf).mockReturnValueOnce({ prey: 0, stands: [13, 12] });
    w.throwNow([14, 12], kind, 500);
    await vi.waitFor(() => expect(touch).toBeDefined());
    touch!([13, 12], at === null);
    expect(sfx.mock.calls.map(([id]) => id)).toEqual([heard]);
    expect(rings).toHaveLength(at === null && more.length === 0 ? 1 : 0);
    sfx.mockRestore();
  });
});

describe('work pressed on the move shows its clip', () => {
  const moves = [['walk', 'held'], ['walk', 'let go'], ['run', 'held'], ['run', 'let go'], ['stand', 'let go']] as const;
  const cases = Object.keys(WORK).flatMap((what) => moves.flatMap(([gait, key]) => (Object.keys(ANSWERS) as (keyof typeof ANSWERS)[]).map((answer) => [what, gait, key, answer] as const)));
  test.each(cases)('%s from a %s, the key %s, answered %s', async (what, gait, key, answer) => {
    const drawn: string[] = [];
    const w = rig(drawn, ANSWERS[answer]);
    const frame = async (): Promise<string | undefined> => {
      w.time.now += FRAME;
      w.session.tick = Math.round(w.time.now);
      for (const r of w.session.replies.splice(0)) {
        if (r.at <= w.session.tick) r.give();
        else w.session.replies.push(r);
      }
      for (let i = 0; i < 5; i++) await Promise.resolve();
      drawn.length = 0;
      w.walk(w.session, FRAME);
      w.drawClip(w.time.now);
      return drawn.at(-1);
    };
    hold([gait === 'stand' ? 0 : 1, 0], gait === 'run' ? 'run' : 'walk');
    for (let i = 0; i < 30; i++) await frame();
    expect(w.body.moving, 'on the move before it').toBe(gait !== 'stand');
    if (key === 'let go') hold([0, 0], 'walk');
    void WORK[what]!.press(w);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    while (w.session.replies.length > 0) await frame();
    for (let i = 1; i <= 6; i++) {
      expect(await frame(), `frame ${i} after the answer`).toMatch(WORK[what]!.sheet);
      expect(w.figure.active, 'the clip is under way').toBe(true);
    }
    expect(w.body.moving, 'she stands at it').toBe(false);
  });

  /** What one hand takes from the ground in passing: the kernel gives no busy time for it, and the body does nothing. */
  const TAKEN: Record<string, (w: Scene) => unknown> = {
    'a small stone': (w) => w.liftStone('core/stone'),
    'a find': (w) => w.startWork(Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && !b.treasures[i.source]!.tool)![0]),
  };
  const passing = Object.keys(TAKEN).flatMap((what) => (['walk', 'run'] as const).flatMap((gait) => (Object.keys(ANSWERS) as (keyof typeof ANSWERS)[]).map((answer) => [what, gait, answer] as const)));
  test.each(passing)('%s taken from a %s, answered %s: every frame is a walked one and the way goes on as if nothing was taken', async (what, gait, answer) => {
    const way = async (take: boolean): Promise<{ xs: number[]; drawn: string[] }> => {
      const drawn: string[] = [];
      const w = rig(drawn, ANSWERS[answer]);
      Object.assign(w, { stoneLayer: () => ({ pictureAt: () => undefined }), digs: new Map(), torchComing: false });
      Object.assign(w.session, { answer(this: { state: unknown }) { return { ok: true, state: this.state, events: [] }; } });
      // the account's session says of such an act that her feet go on
      Object.defineProperty(w.session, 'taking', { get(this: { waiting: boolean }) { return this.waiting; } });
      const xs: number[] = [];
      hold([1, 0], gait);
      for (let i = 0; i < 60; i++) {
        w.time.now += FRAME;
        w.session.tick = Math.round(w.time.now);
        for (const r of w.session.replies.splice(0)) {
          if (r.at <= w.session.tick) r.give();
          else w.session.replies.push(r);
        }
        if (take && i === 30) void TAKEN[what]!(w);
        for (let k = 0; k < 5; k++) await Promise.resolve();
        w.walk(w.session, FRAME);
        w.drawClip(w.time.now);
        xs.push(w.body.x);
      }
      return { xs, drawn: drawn.slice(-29) };
    };
    const [plain, taken] = [await way(false), await way(true)];
    expect(taken.xs).toEqual(plain.xs);
    expect(taken.xs.at(-1)!).toBeGreaterThan(taken.xs[30]!);
    expect(new Set(taken.drawn)).toEqual(new Set(['walking']));
  });

  test('a find whose act fails on the way is not held: the state draws it again', async () => {
    const w = rig([], 0) as unknown as { held: Set<string>; session: object; startWork(id: string): Promise<void> };
    Object.assign(w, { stoneLayer: () => ({ pictureAt: () => undefined }), digs: new Map(), torchComing: false });
    Object.assign(w.session, { act: () => Promise.reject(new Error('the line broke')) });
    const id = Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && !b.treasures[i.source]!.tool)![0];
    const work = w.startWork(id);
    expect(w.held.has(id)).toBe(true);
    await expect(work).rejects.toThrow('the line broke');
    expect(w.held.size).toBe(0);
  });

  test('what is left of a jump she has landed from does not hold her: the walk takes the place of its landing', () => {
    const drawn: string[] = [];
    const w = rig(drawn, 0);
    w.session.state.player.busyUntil = 1000;
    w.hopBusy = 1000;
    expect(w.playClip('land', 300)).toBe(true);
    w.drawClip(w.time.now);
    expect(drawn.at(-1)).toMatch(/_land_/);
    hold([1, 0], 'run');
    for (let i = 0; i < 3; i++) {
      w.time.now += FRAME;
      w.session.tick = Math.round(w.time.now);
      w.walk(w.session, FRAME);
      w.drawClip(w.time.now);
    }
    expect(w.body.moving).toBe(true);
    expect(w.figure.active, 'the landing is over').toBe(false);
    expect(drawn.at(-1)).toBe('walking');
  });
});

test.each(['throwing hand', 'flight'])('a branch in the %s loses its flame and light at the deadline', (where) => {
  const until = 50_000;
  const image = { x: 0, y: 0, rotation: 0, depth: 0, alpha: 1 };
  const torch = { image, torch: true, until };
  const layer = Object.assign(Object.create(StoneLayer.prototype) as { inAir(tick: number): readonly unknown[] }, {
    inHand: where === 'throwing hand' ? { ...torch, laid: true, footY: 0 } : undefined,
    taking: [],
    flying: where === 'flight' ? [{ ...torch, shadow: { y: 0 }, throwEv: { kind: BURNING_BRANCH } }] : [],
  });
  expect(layer.inAir(until - 1)).toHaveLength(1);
  expect(layer.inAir(until)).toHaveLength(0);
});
