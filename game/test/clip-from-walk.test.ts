/**
 * Work begun out of a walk shows its clip: a lift, a throw, a gather and a chop, each pressed on the move. The scene's own `walk`, `playClip` and `drawClip` with its own
 * clip player, 60 frames a second; the kernel's answer (she is busy for so long) is given, the ground is open.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, newState, step } from '@game/kernel';

import { app } from '../src/app';
import { ClipPlayer } from '../src/clips';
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
  session: { tick: number };
  time: { now: number };
  figure: ClipPlayer;
  walk(s: unknown, ms: number): void;
  drawClip(now: number): void;
  liftStone(kind: string): void;
  startWork(node: string): Promise<void>;
  throwNow(aim: readonly [number, number], kind: string, power: number): void;
}

const node = (source: string): string => Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === source)![0];
/** What is pressed, and the clip it plays. */
const WORK: Record<string, { press(w: Scene): unknown; sheet: RegExp }> = {
  'the lift of a large stone': { press: (w) => w.liftStone('core/large-stone'), sheet: /_lift_/ },
  'a small stone picked up': { press: (w) => w.liftStone('core/stone'), sheet: /_pickup_/ },
  'a throw': { press: (w) => w.throwNow([14, 12], 'core/stone', 500), sheet: /_throw_/ },
};

function rig(drawn: string[]): Scene {
  const started = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const session = {
    bundle: b, pos: [12, 12] as [number, number], facing: 'right', tick: 0, paused: false, waiting: false,
    state: started.state,
    get busy() { return this.tick < this.state.player.busyUntil; },
    act(action: Action) {
      const ms = 1200;
      this.state = { ...this.state, player: { ...this.state.player, busyUntil: this.tick + ms } };
      const events: object[] = [{ e: 'busy', verb: action.t, ms }];
      if (action.t === 'throw') events.push({ e: 'stone_thrown', kind: 'core/stone', from: [12, 12], ms: 300 });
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

describe('work pressed on the move shows its clip', () => {
  const cases = ['the lift of a large stone', 'a small stone picked up', 'a throw', 'a gather', 'a chop'].flatMap((what) => (['walk', 'run', 'stand'] as const).flatMap((gait) => (gait === 'stand' ? ['let go'] as const : ['held', 'let go'] as const).map((key) => [what, gait, key] as const)));
  test.each(cases)('%s from a %s, the key %s', async (what, gait, key) => {
    const drawn: string[] = [];
    const w = rig(drawn);
    const frame = (): string | undefined => {
      drawn.length = 0;
      w.time.now += FRAME;
      w.session.tick = Math.round(w.time.now);
      w.walk(w.session, FRAME);
      w.drawClip(w.time.now);
      return drawn.at(-1);
    };
    hold([gait === 'stand' ? 0 : 1, 0], gait === 'run' ? 'run' : 'walk');
    for (let i = 0; i < 30; i++) frame();
    expect(w.body.moving, 'on the move before it').toBe(gait !== 'stand');
    if (key === 'let go') hold([0, 0], 'walk');
    const does = what === 'a gather' ? { press: (x: Scene) => x.startWork(node('core/berry-bushes')), sheet: /_pickup_/ } : what === 'a chop' ? { press: (x: Scene) => x.startWork(node('core/oak-trees')), sheet: /_fell_/ } : WORK[what]!;
    void does.press(w);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const seen = [1, 2, 3, 4, 5, 6].map(frame);
    expect(w.body.moving, 'she stands at it').toBe(false);
    expect(w.figure.active, 'the clip is under way').toBe(true);
    for (const sheet of seen) expect(sheet).toMatch(does.sheet);
  });
});
