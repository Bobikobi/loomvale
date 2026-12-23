/**
 * The loose stones are redrawn the moment the kernel accepts an act on one (lift, set down), not on the world's 250 ms timer.
 * Before: after A on a stone the loose stone stayed on the ground for up to 250 ms beside the lift clip's own stone (two stones),
 * and a stone set down appeared up to 250 ms after the hands let go (no stone at all). The real kernel answers the act and the
 * real StoneLayer draws; only Phaser's images are stand-ins. No renderer.
 */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { type Action, type Bundle, type PublicState, type State, type Tile, newState, step, stoneSpots } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { ARMS_STONE_KIND, HAND_STONE_KIND } from '../src/stone-art';
import { app } from '../src/app';
import { StoneLayer } from '../src/scenes/stones';
import { WorldScene } from '../src/scenes/world';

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
vi.mock('../src/kitart', async (original) => {
  const real = await original<typeof import('../src/kitart')>();
  const image = (): Record<string, unknown> => {
    const i: Record<string, unknown> = { alive: true };
    for (const m of ['setOrigin', 'setDepth', 'setScale', 'setPosition', 'setVisible', 'setAlpha']) i[m] = () => i;
    i.destroy = () => { i.alive = false; };
    return i;
  };
  return { ...real, kitImage: () => image(), baseOf: () => 1 };
});

let base: Bundle;
const ui = app.ui;
afterEach(() => {
  (app as { ui: unknown }).ui = ui;
});
beforeAll(() => {
  base = loadBundle();
});

/** A started player standing on `at`, with a point of might so a large stone can be lifted. */
function standing(at: Tile): State {
  const r = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  const state = { ...r.state, player: { ...r.state.player, at: [at[0], at[1]] as Tile } };
  state.player.attrs = { ...state.player.attrs, might: 1 };
  return state;
}

/** The scene's `liftStone` and `setDownStone` over the real kernel and the real stone layer; the act's answer comes as a promise, as the session's does. */
function scene(at: Tile) {
  const faceFrame = vi.fn();
  const session = {
    state: standing(at) as PublicState,
    tick: 0,
    pos: at,
    facing: 'down',
    act: async (a: Action) => {
      const r = step(base, session.state as State, a, session.tick);
      if (r.ok) session.state = r.state;
      return r;
    },
  };
  const layer = new StoneLayer({} as never, base, 0);
  const world = Object.assign(Object.create(WorldScene.prototype) as Pick<WorldScene, 'liftStone' | 'setDownStone'>, {
    b: base, session, stones: layer, room: null, falling: false, hop: null, hopAsked: false, lifting: false,
    canControl: () => true, playClip: vi.fn(), faceFrame, body: { moving: false },
    time: { delayedCall: vi.fn() },
  });
  layer.refresh(session.state, session.tick);
  /** the loose stones the layer draws on `at` right now */
  const drawn = (): number => {
    const shown = (layer as unknown as { shown: Map<string, { images: { alive: boolean }[] }> }).shown.get(`${at[0]},${at[1]}`);
    return shown ? shown.images.filter((i) => i.alive).length : 0;
  };
  /** what the game's next frames run before the 250 ms timer: a promise tick, no timer */
  const settle = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));
  return { world, session, drawn, settle, faceFrame };
}

describe('the stone layer follows an accepted act at once', () => {
  test('a spot\'s stone is not drawn on its tile on the frame after A lifted it', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND) ?? stoneSpots(base)[0]!;
    const at: Tile = [spot.x, spot.y];
    const { world, drawn, settle } = scene(at);
    expect(drawn(), 'before A the spot\'s stone lies there').toBeGreaterThan(0);
    world.liftStone(HAND_STONE_KIND);
    await settle();
    expect(drawn(), 'the frame after the lift is accepted').toBe(0);
  });

  test('a large stone set down is drawn on its tile on the frame after the hands let go', async () => {
    const at: Tile = [20, 15];
    const { world, session, drawn, settle, faceFrame } = scene(at);
    const lift = await session.act({ t: 'lift', kind: ARMS_STONE_KIND, at });
    expect(lift.ok, lift.ok ? '' : lift.error).toBe(true);
    (world as unknown as { stones: StoneLayer }).stones.refresh(session.state, session.tick);
    expect(drawn(), 'in the hands, none on the ground').toBe(0);
    session.tick += 100_000; // the lift's own time is over
    const toasts: string[] = [];
    (app as { ui: unknown }).ui = { toast: (t: string) => toasts.push(t) };
    world.setDownStone();
    await settle();
    expect(toasts, 'the set-down is accepted').toEqual([]);
    expect(drawn(), 'the frame after the set-down is accepted').toBeGreaterThan(0);
    expect(faceFrame, 'the figure leaves the carry pose on the same frame the stone lies (else two stones: one on the ground, one over her head)').toHaveBeenCalled();
  });
});
