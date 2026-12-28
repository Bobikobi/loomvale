/**
 * The animals as they are drawn when it rains (public #2009), the game's own layer (scenes/wildlife.ts) over the kernel's world: a bird is seen all the way into the crown, is out of sight in it, and is
 * seen from the crown on when it comes out. A deer and a hare stand at their place before the trunk. No picture blinks in or out over open ground, and none jumps.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type PublicState, type WildAnimal, SHELTER_RAIN, newState, step, tagAt } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
import { app } from '../src/app';
import { offTheGround } from '../src/idle-air';
import type { Crown } from '../src/painted-wild';
import { WildLife } from '../src/scenes/wildlife';

let b: Bundle;
let state: PublicState;
beforeAll(() => {
  b = loadBundle();
  app.bundle = b;
  const r = step(b, newState(b, 930), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r.ok) throw new Error(r.error);
  state = r.state as unknown as PublicState;
});

const T = 16;

class Spr {
  texture: { key: string };
  at: [number, number] = [0, 0];
  depth = 0;
  visible = false;
  scaleX = 1;
  scaleY = 1;
  private readonly data: Record<string, unknown> = {};
  constructor(key: string) { this.texture = { key }; }
  getData(k: string) { return this.data[k]; }
  setData(k: string, v: unknown) { this.data[k] = v; return this; }
  setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; }
  setTexture(k: string) { this.texture = { key: k }; return this; }
  setOrigin() { return this; }
  setFrame() { return this; }
  setFlipX() { return this; }
  setDepth(d: number) { this.depth = d; return this; }
  setPosition(x: number, y: number) { this.at = [x, y]; return this; }
  setVisible(v: boolean) { this.visible = v; return this; }
}

/** A crown over every second grove tile: a third of a tile aside, a tile and a half up. */
function crowns(): Map<number, Crown> {
  const out = new Map<number, Crown>();
  const { width, height } = b.map;
  for (let i = 0; i < width * height; i += 2) {
    const [x, y] = [i % width, Math.floor(i / width)];
    if (tagAt(b.map, x, y) === 'grove') out.set(i, { x: x + 0.8, y: y - 0.5, foot: y + 1.2, lean: [0.3, 0.2] });
  }
  return out;
}

const T0 = 1_100_000;
const FRAME = 50;
const RAIN = [10_000, 90_000] as const;

describe('the drawn animals in the rain', () => {
  test('a bird is seen into its crown and out of it, and no picture jumps', () => {
    const over = crowns();
    const scene = { textures: { exists: () => true }, cameras: { main: { zoom: 3 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } };
    const wild = new WildLife(scene as never, b, () => undefined, true, undefined, undefined, undefined, over);
    const drawn = (wild as unknown as { drawn: Map<number, { spr: Spr }> }).drawn;
    const here = { ...state, player: { ...state.player, at: [20, 14] as [number, number] } };
    const crownOf = (tile: readonly number[]) => over.get(tile[1]! * b.map.width + tile[0]!)!;
    const inCrown = (spr: Spr, tile: readonly number[]) => {
      const c = crownOf(tile);
      return Math.hypot(spr.at[0] / T - c.x, spr.at[1] / T - c.y);
    };
    const was = new Map<number, { at: [number, number]; seen: boolean; perch?: readonly number[] }>();
    let [went, came, quickest] = [0, 0, 0];
    for (let ms = 0; ms < 150_000; ms += FRAME) {
      wild.update(here, { face: [0, 1], gait: 'still', asleep: true, rain: ms >= RAIN[0] && ms < RAIN[1] ? SHELTER_RAIN : 0 }, T0 + ms, ms);
      for (const a of wild.state.animals as WildAnimal[]) {
        if (a.kind !== 'core/crow' && a.kind !== 'core/sparrow') continue;
        const spr = drawn.get(a.spot)?.spr;
        const before = was.get(a.spot);
        const seen = !!spr?.visible;
        const perch = a.c.state === 'ROOST' && a.c.under ? a.c.at : undefined;
        expect(seen && !!perch, 'nothing is drawn of a bird in a crown').toBe(false);
        if (before?.seen && perch && !before.perch) {
          went++;
          expect(inCrown({ at: before.at } as Spr, perch), `spot ${a.spot} goes in`).toBeLessThan(0.75);
          expect(spr!.depth).toBeLessThan(crownOf(perch).foot * T);
        }
        if (before?.perch && seen) {
          came++;
          expect(inCrown(spr!, before.perch), `spot ${a.spot} comes out`).toBeLessThan(0.75);
        }
        if (before?.seen && seen) {
          const moved = Math.hypot(spr!.at[0] - before.at[0], spr!.at[1] - before.at[1]) / T;
          quickest = Math.max(quickest, moved);
          expect(moved, `spot ${a.spot} at ${ms} ms`).toBeLessThan(0.75);
        }
        was.set(a.spot, { at: seen ? [...spr!.at] : before?.at ?? [0, 0], seen, ...(perch ? { perch: [...perch] } : {}) });
      }
    }
    expect(went).toBeGreaterThan(2);
    expect(came).toBe(went);
    expect(quickest).toBeGreaterThan(0.1);
  });

  test('one that was in its crown before she came is seen from the crown on when the rain is over', () => {
    const over = crowns();
    const scene = { textures: { exists: () => true }, cameras: { main: { zoom: 3 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } };
    const wild = new WildLife(scene as never, b, () => undefined, true, undefined, undefined, undefined, over);
    const drawn = (wild as unknown as { drawn: Map<number, { spr: Spr }> }).drawn;
    const here = { ...state, player: { ...state.player, at: [20, 14] as [number, number] } };
    const perches = new Map<number, readonly number[]>();
    let came = 0;
    for (let ms = 0; ms < 50_000; ms += FRAME) {
      wild.update(here, { face: [0, 1], gait: 'still', asleep: true, rain: ms < 5_000 ? SHELTER_RAIN : 0 }, T0 + ms, ms);
      for (const a of wild.state.animals as WildAnimal[]) {
        if (a.c.state === 'ROOST' && a.c.under) {
          perches.set(a.spot, [...a.c.at]);
          expect(drawn.has(a.spot)).toBe(false);
        } else if (perches.has(a.spot) && drawn.get(a.spot)?.spr.visible) {
          const c = over.get(perches.get(a.spot)![1]! * b.map.width + perches.get(a.spot)![0]!)!;
          const { at } = drawn.get(a.spot)!.spr;
          expect(Math.hypot(at[0] / T - c.x, at[1] / T - c.y)).toBeLessThan(0.75);
          perches.delete(a.spot);
          came++;
        }
      }
    }
    expect(came).toBeGreaterThan(2);
    expect(perches.size).toBe(0);
  });

  test('a deer and a hare stand at their place before the trunk while they shelter and on their tile\'s own point after it, with no jump between', () => {
    const scene = { textures: { exists: () => true }, cameras: { main: { zoom: 3 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } };
    const wild = new WildLife(scene as never, b, () => undefined, true, undefined, undefined, undefined, crowns());
    const drawn = (wild as unknown as { drawn: Map<number, { body?: { at: [number, number] }; aim?: [number, number]; lean?: [number, number] }> }).drawn;
    const here = { ...state, player: { ...state.player, at: [20, 14] as [number, number] } };
    const was = new Map<number, [number, number]>();
    const [under, after] = [new Set<number>(), new Set<number>()];
    for (let ms = 0; ms < 200_000; ms += FRAME) {
      wild.update(here, { face: [0, 1], gait: 'still', asleep: true, rain: ms >= RAIN[0] && ms < RAIN[1] ? SHELTER_RAIN : 0 }, T0 + ms, ms);
      const shown = new Map(wild.shown().map((s) => [s.spot, s.at]));
      for (const a of wild.state.animals as WildAnimal[]) {
        if ((a.kind !== 'core/roe' && a.kind !== 'core/hare') || !shown.has(a.spot)) continue;
        const d = drawn.get(a.spot)!;
        const before = was.get(a.spot);
        // the aim: the body itself is held by its own tests (wild-motion.test.ts)
        if (before) expect(Math.hypot(d.aim![0] - before[0], d.aim![1] - before[1]), `spot ${a.spot} at ${ms} ms`).toBeLessThan(0.75);
        was.set(a.spot, [...d.aim!]);
        const home = a.c.cover && a.c.cover[0] === a.c.at[0] && a.c.cover[1] === a.c.at[1];
        if (home && ms > RAIN[1] - 5_000 && ms < RAIN[1] && a.c.state !== 'WANDER') {
          under.add(a.spot);
          expect(d.lean).toEqual([0.3, 0.2]);
          expect(shown.get(a.spot)![0]).toBeCloseTo(a.c.at[0] + 0.3, 1);
        }
        if (!a.c.cover && ms > RAIN[1] + 40_000 && under.has(a.spot)) {
          after.add(a.spot);
          expect(d.lean).toEqual([0, 0]);
        }
      }
    }
    expect(under.size).toBeGreaterThan(2);
    expect(after.size).toBe(under.size);
  });

  test('it asks for the weather of now when it wakes and after a night slept through, and never from one frame to the next', () => {
    const wild = new WildLife({ textures: { exists: () => true }, cameras: { main: { zoom: 3 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } } as never, b, () => undefined, true, undefined, undefined, undefined, crowns());
    const go = (ms: number, rain: number) => wild.update(state, { face: [0, 1], gait: 'still', asleep: false, rain }, T0 + ms, ms);
    expect([wild.behind(0), wild.behind(T0)]).toEqual([true, true]);
    for (let ms = 0; ms < 3000; ms += FRAME) {
      go(ms, SHELTER_RAIN);
      expect(wild.behind(T0 + ms + FRAME)).toBe(false);
    }
    expect((wild.state.animals as WildAnimal[]).some((a) => a.c.cover)).toBe(true);
    // she slept, the rain is over: the step that settles them is told so, and none is left at a tree
    expect(wild.behind(T0 + 400_000)).toBe(true);
    go(400_000, 0);
    expect((wild.state.animals as WildAnimal[]).filter((a) => a.stepped && a.c.cover)).toEqual([]);
    wild.reset();
    expect(wild.behind(T0 + 400_100)).toBe(true);
  });
});

describe('a bird on a roof', () => {
  test('is seen all the way up, stands on the ridge before the house, and comes down with no jump', () => {
    // two seats of the town, a third of a tile aside and a tile and a quarter over their tile's foot
    const seat = (x: number, y: number): [number, Crown] => [y * b.map.width + x, { x: x + 0.2, y: y - 0.25, foot: y + 0.55 }];
    const roofs = new Map([seat(13, 9), seat(14, 9)]);
    const scene = { textures: { exists: () => true }, cameras: { main: { zoom: 3 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } };
    const wild = new WildLife(scene as never, b, () => undefined, true, undefined, undefined, undefined, undefined, roofs);
    const drawn = (wild as unknown as { drawn: Map<number, { spr: Spr; flight?: unknown; ease?: unknown; roof?: unknown }> }).drawn;
    const here = { ...state, player: { ...state.player, at: [20, 14] as [number, number] } };
    const was = new Map<number, { at: [number, number]; sat: boolean }>();
    let [sat, left] = [0, 0];
    for (let ms = 0; ms < 600_000; ms += FRAME) {
      wild.update(here, { face: [0, 1], gait: 'still', asleep: true, rain: 0 }, T0 + ms, ms);
      for (const a of wild.state.animals as WildAnimal[]) {
        if (a.kind !== 'core/crow' && a.kind !== 'core/sparrow') continue;
        const d = drawn.get(a.spot);
        if (!d?.spr.visible) { was.delete(a.spot); continue; }
        const before = was.get(a.spot);
        if (before) expect(Math.hypot(d.spr.at[0] - before.at[0], d.spr.at[1] - before.at[1]) / T, `spot ${a.spot} at ${ms} ms`).toBeLessThan(0.75);
        const sits = !!a.c.roof && !a.c.way?.length && !d.flight && !d.ease;
        if (sits) {
          const r = roofs.get(a.c.at[1] * b.map.width + a.c.at[0])!;
          expect(Math.abs(d.spr.at[1] / T - r.y)).toBeLessThan(0.1);
          expect(d.spr.depth).toBeGreaterThan(r.foot * T);
          // the grass under the drawn roof does not hide its feet, and does again once it is down
          expect(offTheGround.has(d.spr)).toBe(true);
          if (!before?.sat) sat++;
        } else if (before?.sat && !a.c.roof) left++;
        if (!a.c.roof && !d.flight && !d.roof) expect(offTheGround.has(d.spr)).toBe(false);
        was.set(a.spot, { at: [...d.spr.at], sat: sits });
      }
    }
    expect(sat).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(0);
  });
});
