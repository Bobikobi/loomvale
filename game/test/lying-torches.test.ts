/**
 * The client's part of the thrown torch (DECISIONS.md, 2026-11-12): what A offers for it, and that a torch burning on the
 * ground is drawn, gives its light and is gone exactly while the kernel says it burns. Phaser's objects are stand-ins; how it looks is not judged here.
 */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { type Action, type Bundle, type State, type Tile, newState, step } from '@game/kernel';
import { loadBundle, loadPixelBundle } from '../../tools/test/helpers/world';
import type { Light, LightLayer } from '../src/light-layer';
import { LYING_TURN, LyingTorches, TORCH_FLAME_SHEET, TORCH_SHEET, flameFoot } from '../src/scenes/lying-torches';
import { StoneLayer } from '../src/scenes/stones';
import { handAt, handHiddenAt, kitClipFor } from '../src/clips';
import { stoneMotion } from '../src/stone-art';
import { hoopOfferAt, torchTargetAt } from '../src/torch-target';
import { describe as eventText } from '../src/text';

interface Piece { alive: boolean; x: number; y: number; depth?: number; visible: boolean }
const made: Piece[] = [];
vi.mock('../src/kitart', async (original) => {
  const real = await original<typeof import('../src/kitart')>();
  const piece = (_scene: unknown, x: number, y: number) => {
    const o: Record<string, unknown> = { alive: true, visible: true, rotation: 0, x, y, width: 128, height: 128, displayWidth: 32, displayHeight: 32, originX: 0.5, originY: 0.5, scaleX: 0.25, scaleY: 0.25, alpha: 1, flipX: false, texture: { key: 'torch' }, frame: { name: 0 } };
    for (const m of ['setOrigin', 'setRotation', 'setAlpha', 'setFrame', 'setScale', 'setFlipX']) o[m] = () => o;
    o.setPosition = (px: number, py: number) => Object.assign(o, { x: px, y: py });
    o.setDepth = (depth: number) => Object.assign(o, { depth });
    o.setVisible = (visible: boolean) => Object.assign(o, { visible });
    o.destroy = () => { o.alive = false; };
    made.push(o as unknown as Piece);
    return o;
  };
  return { ...real, kitImage: piece, kitSprite: piece, baseOf: () => 0.25 };
});

const TORCH = 'core/torch';
const HEARTH: Tile = [1, 2];
const START: Tile = [2, 2];
let b: Bundle;

/** the real valley, loaded once before the tests: on a busy machine it alone takes seconds */
let valley: ReturnType<typeof loadBundle>;
beforeAll(() => {
  valley = loadBundle();
  const base = loadPixelBundle();
  b = {
    ...base,
    map: {
      ...base.map, width: 12, height: 6, ground: Array.from({ length: 6 }, () => '............'), levels: undefined, slots: [], stones: { spots: [] },
      props: [{ id: 'test/hearth', sprite: 'core/base-kit:props/campfire_unlit', x: HEARTH[0], y: HEARTH[1], w: 1, h: 1, solid: false, fire: true }], spawn: { x: 2, y: 2 },
    },
    instances: {}, npcs: {}, quests: {}, restores: {},
    pockets: Object.fromEntries(Object.entries(base.pockets).map(([id, pocket]) => [id, { ...pocket, wake: { x: 2, y: 2 } }])),
  };
}, 60_000);

function act(s: State, a: Action, tick = Math.max(s.tick, s.player.busyUntil)): State {
  const r = step(b, s, a, tick);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function holding(): State {
  const s = act(newState(b, 7), { t: 'start', race: 'core/human', name: 'Tess' }, 0);
  s.player.bag[TORCH] = 1;
  s.player.bag['core/log'] = 2;
  return act(s, { t: 'wear', item: TORCH, slot: 'hand' });
}

const offer = (s: State, tile: Tile, tick = Math.max(s.tick, s.player.busyUntil)) => torchTargetAt(b, s, tick, s.player.at, tile);

function thrown(): State {
  let s = act(holding(), { t: 'feed', fire: 'test/hearth', item: 'core/log', at: START });
  s = act(s, offer(s, HEARTH)!.action);
  return act(s, { t: 'throw', at: START, aim: [11, 2], kind: TORCH, power: 1000 });
}

describe('what A offers for a torch', () => {
  test('an unlit torch in the hand is lit at a fire that burns, and at no other', () => {
    const cold = holding();
    expect(offer(cold, HEARTH)).toBeUndefined();
    const warm = act(cold, { t: 'feed', fire: 'test/hearth', item: 'core/log', at: START });
    expect(offer(warm, HEARTH)?.label).toBe('Light the torch');
    expect(offer(warm, [3, 2])).toBeUndefined();
    const lit = act(warm, offer(warm, HEARTH)!.action);
    expect(lit.player.torchLit).toBe(TORCH);
    expect(offer(lit, HEARTH)).toBeUndefined();
    expect(offer(act(warm, { t: 'unwear', slot: 'hand' }), HEARTH)).toBeUndefined();
  });

  test('one burning on the ground is picked up from beside it, until it is gone, by an action the kernel takes', () => {
    const s = thrown();
    const torch = s.player.torches![0]!;
    expect(offer(s, torch.at)).toBeUndefined();
    const near = act(s, { t: 'move', at: [torch.at[0] - 1, torch.at[1]] }, s.tick + 10_000);
    expect(offer(near, torch.at)?.label).toBe('Pick up the torch');
    expect(offer(near, near.player.at)).toBeUndefined();
    expect(act(near, offer(near, torch.at)!.action).player.torchLit).toBe(TORCH);
    expect(offer(near, torch.at, torch.until)).toBeUndefined();
  });

  test('the hoop offers the fire actions on the stairs and stays quiet in town', () => {
    const s = holding();
    const at: Tile = [17, 12];
    const hoop = 'core/torch-hoop-south';
    expect(hoopOfferAt(valley, s, s.tick, at)).toEqual({
      label: 'Light the torch', action: { t: 'feed', fire: hoop, item: TORCH, at },
    });
    expect(hoopOfferAt(valley, s, s.tick, [17, 9])).toBeUndefined();
    s.player.torchLit = TORCH;
    expect(hoopOfferAt(valley, s, s.tick, at)).toBeUndefined();
    delete s.player.torchLit;
    delete s.player.worn.hand;
    expect(hoopOfferAt(valley, s, s.tick, at)).toEqual({
      label: 'Take a burning branch', action: { t: 'feed', fire: hoop, item: 'core/burning-branch', at },
    });
  });

  test('its lighting and its going out are said', () => {
    const s = holding();
    expect(eventText(b, s, { e: 'torch_lit', item: TORCH })?.text).toBe('The torch burns.');
    expect(eventText(b, s, { e: 'torch_out', item: TORCH })?.text).toBe('The torch is out.');
  });
});

describe('the torch on the ground', () => {
  function layer() {
    made.length = 0;
    const lights: Light[] = [];
    const light = { add: (l: Light) => { const kept = { ...l, on: true }; lights.push(kept); return kept; } } as unknown as LightLayer;
    const shadows: Omit<Piece, 'visible'>[] = [];
    const ellipse = (x: number, y: number) => {
      const o = { alive: true, x, y, setDepth: (depth: number) => Object.assign(o, { depth }), destroy: () => { o.alive = false; } };
      shadows.push(o);
      return o;
    };
    const scene = { textures: { exists: () => true }, add: { ellipse } } as never;
    return { lights, shadows, torches: new LyingTorches(scene, 1, light, true) };
  }

  test('it is drawn and lights exactly while it burns, and its light is used again for the next one', () => {
    const { lights, shadows, torches } = layer();
    const s = thrown();
    const { at, until } = s.player.torches![0]!;
    torches.frame(s, until - 1, 0, 5, () => true);
    expect(made.filter((o) => o.alive)).toHaveLength(2);
    expect(torches.poolLights()).toEqual([expect.objectContaining({ kind: 'torch' })]);
    const pool = torches.poolLights()[0]!;
    expect([Math.floor(pool.x / 16), Math.floor(pool.y / 16)]).toEqual(at);
    expect(lights[0]).toMatchObject({ kind: 'fire', on: true, ground: false });
    // its shadow lies under the stick, and goes with it
    expect(shadows).toEqual([expect.objectContaining({ alive: true, x: (at[0] + 0.5) * 16 - 0.125, y: (at[1] + 0.5) * 16 + 0.375 })]);
    expect(shadows[0]!.depth!).toBeLessThan(1);
    torches.frame(s, until, 0, 5, () => true);
    expect(made.filter((o) => o.alive)).toHaveLength(0);
    expect(shadows[0]!.alive).toBe(false);
    expect(torches.poolLights()).toEqual([]);
    expect(lights[0]!.on).toBe(false);
    torches.frame(s, until - 1, 0, 5, () => true);
    expect(lights).toHaveLength(1);
    expect(lights[0]!.on).toBe(true);
  });

  test('one still in the air is not on the ground and gives no light there', () => {
    const { torches } = layer();
    const s = thrown();
    torches.frame(s, s.tick, 0, 5, () => false);
    expect(made).toHaveLength(0);
    expect(torches.poolLights()).toEqual([]);
  });

  test('in the hand and in the air it burns: one flame at its head, one light on the ground under it, both gone as it lies down', () => {
    const { lights, torches } = layer();
    const s = thrown();
    const air = { x: 40, y: 20, turn: 0, ground: 36, share: 1, depth: 46 };
    torches.frame(s, s.tick, 0, 5, () => false, [air]);
    // the stick in the air is the stones' own picture (stones.ts); here only its flame is made
    expect(made.filter((o) => o.alive)).toEqual([expect.objectContaining({ x: 40, y: 18.625 })]);
    expect(torches.poolLights()).toEqual([expect.objectContaining({ kind: 'torch', x: 40, y: 36, high: 17.375, share: 1 })]);
    const seed = torches.poolLights()[0]!.seed;
    torches.frame(s, s.tick, 0, 5, () => true, []);
    expect(made.filter((o) => o.alive)).toHaveLength(2);
    expect(torches.poolLights()).toHaveLength(1);
    expect(torches.poolLights()[0]!.seed).toBe(seed);
    expect(lights).toHaveLength(2);
    expect(lights.filter((l) => l.on)).toHaveLength(1);
  });

  test('one that lies there already stays while a second flies to the same tile', () => {
    const { torches } = layer();
    const s = thrown();
    const old = s.player.torches![0]!;
    s.player.torches!.push({ ...old, id: `${old.id}:2`, lit: old.lit + 5, until: old.until + 5 });
    torches.frame(s, s.tick + 5, 0, 5, () => false, [{ x: 40, y: 20, turn: 0, ground: 36, share: 1, depth: 46 }]);
    // the old one's stick and flame, and the flying one's flame, each with its own flicker
    expect(made.filter((o) => o.alive)).toHaveLength(3);
    expect(torches.poolLights().map((l) => l.seed! - 101)).toEqual([old.lit % 97, (old.lit + 5) % 97]);
  });

  test('by day its flame stands at its own ground, so a tree or a figure before it covers it; the night lifts it over the dark', () => {
    const { torches } = layer();
    const s = thrown();
    const row = (s.player.torches![0]!.at[1] + 0.5) * 16;
    const flame = () => made.filter((o) => o.alive).at(-1)!.depth;
    torches.frame(s, s.tick, 0, undefined, () => true);
    expect(flame()).toBe(row);
    torches.frame(s, s.tick, 0, 9501, () => true);
    expect(flame()).toBe(9501);
    // in the hand and in the air: just over its own stick
    torches.frame(s, s.tick, 0, undefined, () => false, [{ x: 40, y: 20, turn: 0, ground: 36, share: 1, depth: 46 }]);
    expect(flame()).toBeCloseTo(46.001);
  });

  test('one that sinks fades with its light', () => {
    const { torches } = layer();
    const s = holding();
    torches.frame(s, s.tick, 0, 5, () => true, [{ x: 40, y: 20, turn: 1, ground: 20, share: 0.4, depth: 30 }]);
    expect(torches.poolLights()[0]).toMatchObject({ share: 0.4 });
    torches.frame(s, s.tick, 0, 5, () => true, []);
    expect(torches.poolLights()).toEqual([]);
  });

  test('its flight ends in the turn it lies in, and the flame stands over the head whichever way it points', () => {
    const flight = stoneMotion({ size: 'small', from: [2, 2], touch: [6, 2], at: [7, 2], ms: 900, restTurn: LYING_TURN });
    expect(Math.cos(flight.at(900).spin - LYING_TURN)).toBeCloseTo(1);
    expect(flameFoot(0, 0, 0, 1)).toEqual({ x: 0, y: -5.5 });
    expect(flameFoot(0, 0, LYING_TURN, 1).x).toBeCloseTo(4);
    expect(flameFoot(0, 0, LYING_TURN, 1).y).toBeCloseTo(-1.5);
  });

  test('the stick and flame are drawn behind an occluded hand, by day and at night', () => {
    const { torches } = layer();
    const s = thrown();
    const stones = new StoneLayer({} as never, b, 1);
    const bodyDepth = 46;
    let missing = 0;
    let wrongDepth = 0;
    let occluded = 0;
    for (const race of ['human', 'elf', 'skeleton']) for (const dir of ['down', 'up', 'left', 'right'] as const) {
      const clip = kitClipFor(b.sprites, 'throw', `core/${race}`, dir)!;
      const release = (clip.hand!.length - 1) * clip.frame_ms;
      stones.takeInHand(TORCH);
      for (let i = 0; i * 1000 / 60 < release; i++) {
        const elapsed = i * 1000 / 60;
        const [x, y] = handAt(clip, elapsed)!;
        const behind = handHiddenAt(clip, elapsed);
        stones.moveInHand(x, y, 36, behind, bodyDepth);
        for (const over of [undefined, 9501]) {
          torches.frame(s, s.tick, elapsed, over, () => false, stones.inAir(s.tick));
          const drawn = made.filter((o) => o.alive);
          missing += Number(drawn.length !== 2 || drawn.some((o) => !o.visible));
          if (behind) {
            occluded++;
            wrongDepth += Number(drawn.some((o) => o.depth! >= bodyDepth));
          }
          expect(torches.poolLights()).toEqual([expect.objectContaining({ kind: 'torch', share: 1 })]);
        }
      }
      stones.letGo();
    }
    expect(occluded).toBeGreaterThan(0);
    expect(missing, 'pictures missing the stick or flame').toBe(0);
    expect(wrongDepth).toBe(0);
  });

  test('its picture and its flame are in the kit', () => {
    for (const sheet of [TORCH_SHEET, TORCH_FLAME_SHEET]) expect(b.sprites[sheet], sheet).toBeDefined();
  });
});

describe('a burning torch taken up in passing', () => {
  test('one torch is drawn from the ground to the hand, and its light never goes out on the way, however late the answer', () => {
    made.length = 0;
    const s = thrown();
    const torch = s.player.torches![0]!;
    const lights: Light[] = [];
    const layer = new LyingTorches({ textures: { exists: () => true }, add: { ellipse: () => shade() } } as never, 1, { add: (l: Light) => { const lit = { ...l, on: true }; lights.push(lit); return lit; } } as unknown as LightLayer, false);
    const stones = new StoneLayer({ add: { ellipse: () => shade() } } as never, b, 1);
    const tick = Math.max(s.tick, s.player.busyUntil) + 10;
    const on = (): number => lights.filter((l) => l.on).length;
    layer.frame(s, tick, 0, undefined, () => true);
    expect(on()).toBe(1);
    const stick = layer.pictureOf(torch.id)!;
    const to = { x: 100, y: 200, depth: 200 };
    let done = 0;
    const flight = stones.take(stick, to, { hand: 9, chin: 20 }, 0, { torch: true, done: () => { done++; } });
    layer.take(torch.id);
    for (const now of [0, 70, 139, 200, 400]) {
      stones.frame(now);
      layer.frame(s, tick, now, undefined, () => true, stones.inAir(tick));
      expect([on(), done], `at ${now}`).toEqual([1, 0]);
    }
    expect((stick as unknown as Piece).alive, 'nothing lies on the ground any more').toBe(false);
    flight.landed();
    stones.frame(416);
    expect(done).toBe(1);
    expect(stones.inAir(tick)).toHaveLength(0);
  });
});

function shade(): object {
  const e: Record<string, unknown> = {};
  for (const m of ['setPosition', 'setAlpha', 'setDepth', 'destroy']) e[m] = () => e;
  return e;
}
