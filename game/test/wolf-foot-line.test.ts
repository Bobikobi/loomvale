/**
 * Where the wolf stands when it bites from beside the figure: on the row of their drawn soles, so the jaws shut at the shoulder. Their ground point stands about
 * 3 world units over the soles (kitart.ts feetBelow), and a wolf on the point's row shut its jaws at their head.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import type { Bundle } from '@game/kernel';

import { BITE_FRAMES, SNAP, leapLift, standRow } from '../src/bite-plan';
import { biteStand, type ClipSprite } from '../src/clips';
import { BODY_ART_PX, bottomRow, feetBelowAnchor, topRow } from '../src/contact';
import { BESIDE_LAG, FEET_TIE, besideDepth, figureDepth } from '../src/prop-depth';
import { WorldScene } from '../src/scenes/world';
import { CONTENT_DIR } from '../../tools/src/load.js';
import { readPng } from '../../tools/src/pngcache.js';
import { loadBundle } from '../../tools/test/helpers/world';

/** the wolf's drawn size: 4 art px a world unit, at the figure's share of the native size */
const SCALE = 0.25 * BODY_ART_PX;
const feet = vi.hoisted(() => ({ below: 0 }));

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), feetBelow: () => feet.below, baseOf: (o: { base: number }) => o.base }));

const T = 16;
/** the wolf bite's sheet: the ground row, and the middle of the open mouth in the two frames the jaws shut between */
const GROUND = 91;
const MOUTH = (60.75 + 64) / 2;

let b: Bundle;
beforeAll(() => { b = loadBundle(); });

/** A figure's sheet: how far their soles are drawn under their ground point and how tall they stand, world units. */
function figure(name: string): { below: number; tall: number } {
  const { w, h, density, clip } = b.sprites[`core/base-kit:chars/${name}`] as ClipSprite & { density: number };
  const png = readPng(join(CONTENT_DIR, 'kit/core/chars', `${name}.png`));
  const at = (_: number, x: number, y: number): number => png.data[(y * png.width + x) * 4 + 3]!;
  const unit = (clip!.fit_permille ?? 1000) / 1000 / density;
  const bottom = bottomRow(0, w, h, at);
  return { below: feetBelowAnchor(bottom, clip!.anchor[1]) * unit, tall: (bottom + 1 - topRow(0, w, h, at)) * unit * BODY_ART_PX };
}

/** The hold-back of a hunting wolf whose feet are `dx`, `dy` from a player at `px`, `py`, and whether it bites from beside them. */
function back(px: number, py: number, dx: number, dy: number): { push: [number, number]; beside: boolean } {
  const art: { beside?: boolean } = {};
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, { player: { x: px, y: py }, b, game: { loop: { delta: 5000 } } }) as unknown as { wolves: {
    biteBack(h: object, hunting: boolean, fx: number, fy: number, heading: readonly [number, number]): [number, number];
  } };
  const push = scene.wolves.biteBack({ art, creature: 'core/wolf', spr: { base: SCALE } }, true, px + dx, py + dy, [Math.sign(-dx), 0]);
  return { push, beside: art.beside === true };
}

describe('the wolf beside the figure stands on the row of their soles', () => {
  test.each(['human_idle_left', 'human_idle_front', 'human_hit_left'])('%s: the jaws shut between 50 and 62% of their height, from either side and wherever they stand', (name) => {
    const { below } = figure(name);
    // the height of the side view: from the front the same body is drawn a few rows shorter
    const { tall } = figure('human_idle_left');
    feet.below = below;
    // the soles are where the game's own reading has them
    expect(below).toBeGreaterThan(3);
    expect(below).toBeLessThan(3.5);
    const over = (GROUND - MOUTH) * SCALE + leapLift(BITE_FRAMES.contact);
    // on the ground point's row, as it stood until now, they shut at the head
    expect((over + below) / tall).toBeGreaterThan(0.8);
    for (const at of [200, 200.25, 200.5, 200.75]) {
      for (const [dx, dy] of [[T, 0], [-T, 0], [T, 5.5], [-T, -7]] as const) {
        const { push, beside } = back(300, at, dx, dy);
        expect(beside).toBe(true);
        const row = standRow(at + dy + push[1], beside);
        const share = (over + at + below - row) / tall;
        expect(share, `${at} ${dx},${dy}`).toBeGreaterThan(0.5);
        expect(share, `${at} ${dx},${dy}`).toBeLessThan(0.62);
        // and the figure is drawn over it, as before, at every place they can stand
        expect(row, `${at} ${dx},${dy}`).toBeLessThan(figureDepth(at, below, Infinity));
      }
    }
  });

  test('above and below them nothing moves: the snap rests where it did, on a whole unit', () => {
    feet.below = 3.2;
    for (const dy of [-T, T]) {
      const { push, beside } = back(300, 200, 0, dy);
      expect(beside).toBe(false);
      expect(push).toEqual(biteStand(0, dy, T / 2 + 2 + SNAP.px, T + SNAP.rest, T, [0, 0]));
      feet.below = 0;
      expect(back(300, 200, 0, dy).push).toEqual(push);
      feet.below = 3.2;
    }
    expect(standRow(219.6, false)).toBe(220);
  });

  test('a hunt that ends in the leap leaves it where it stood, under them, until the leap is over', () => {
    feet.below = 3.2;
    const art: { beside?: boolean; bite?: object; back?: [number, number] } = { bite: {} };
    const scene = Object.assign(Object.create(WorldScene.prototype) as object, { player: { x: 300, y: 200 }, b, game: { loop: { delta: 33 } } }) as unknown as { wolves: {
      biteBack(h: object, hunting: boolean, fx: number, fy: number, heading: readonly [number, number]): [number, number];
    } };
    const wolf = { art, creature: 'core/wolf', spr: { base: SCALE } };
    const at = (hunting: boolean, fx: number, fy: number): [number, number] => {
      const [x, y] = scene.wolves.biteBack(wolf, hunting, fx, fy, [-1, 0]);
      return [fx + x, fy + y];
    };
    let stood = at(true, 300 + T, 200);
    for (let i = 0; i < 30; i++) stood = at(true, 300 + T, 200);
    expect(stood[1]).toBeCloseTo(203.2, 9);
    // the bite felled them: the wolf's own place turns for home, a row lower each frame
    for (let i = 1; i < 10; i++) {
      const [x, y] = at(false, 300 + T, 200 + i);
      expect(x).toBeCloseTo(stood[0], 9);
      expect(y).toBeCloseTo(stood[1], 9);
      expect(art.beside).toBe(true);
    }
    delete art.bite;
    const home = at(false, 300 + T, 210);
    // and it eases home from there, with no jump
    expect(Math.hypot(home[0] - stood[0], home[1] - stood[1])).toBeLessThan(2.5);
  });

  test('after the leap it stays under them wherever they stand, until it is off them', () => {
    feet.below = 3.2;
    for (const y of [200, 200.25, 200.5, 200.75]) {
      const art: { beside?: boolean; bite?: object } = { bite: {} };
      const scene = Object.assign(Object.create(WorldScene.prototype) as object, { player: { x: 300, y }, b, game: { loop: { delta: 33 } } }) as unknown as { wolves: {
        biteBack(h: object, hunting: boolean, fx: number, fy: number, heading: readonly [number, number]): [number, number];
      } };
      const wolf = { art, creature: 'core/wolf', spr: { base: SCALE } };
      const soles = y + feet.below;
      const depth = figureDepth(y, feet.below, Infinity);
      for (let i = 0; i < 30; i++) scene.wolves.biteBack(wolf, true, 300 + T, 200, [-1, 0]);
      delete art.bite;
      // it stands there a second after the hunt, its own place on their row
      for (let i = 0; i < 30; i++) {
        const row = standRow(200 + scene.wolves.biteBack(wolf, false, 300 + T, 200, [-1, 0])[1], art.beside === true);
        expect(art.beside).toBe(true);
        expect(besideDepth(row, soles, depth), `${y} frame ${i}`).toBeLessThan(depth);
      }
      // over two tiles off (a last few hundredths of its hold-back still ease out), or well in front of them, it is any beast again
      scene.wolves.biteBack(wolf, false, 300 + 2 * T + 1, 200, [1, 0]);
      expect(art.beside).toBe(false);
      art.beside = true;
      scene.wolves.biteBack(wolf, false, 300 + T, soles + BESIDE_LAG + 1, [1, 0]);
      expect(art.beside).toBe(false);
    }
  });

  test('it lies under them while they walk past it, under a trunk that holds their row back, and with its dust; a wolf further forward keeps its row', () => {
    const soles = 203.2;
    // the wolf's place is a frame old: they went north a run's step at 30 frames a second
    expect(besideDepth(soles + 2.2, soles, soles + FEET_TIE)).toBeLessThan(soles + FEET_TIE);
    // a trunk before them holds them under their own soles
    expect(besideDepth(soles, soles, 200.25)).toBeLessThan(200.25);
    expect(besideDepth(soles + 0.5, soles, soles + FEET_TIE)).toBeLessThan(soles + FEET_TIE);
    expect(besideDepth(soles + BESIDE_LAG + 1, soles, soles + FEET_TIE)).toBe(soles + BESIDE_LAG + 1);
    // behind them it keeps its row, so it still sorts against what stands there
    expect(besideDepth(soles - 4, soles, soles + FEET_TIE)).toBe(soles - 4);
  });

  test('the scene sorts the wolf again each time it sorts the player', () => {
    feet.below = 3.2;
    let depth = 0;
    const player = { y: 200, depth: 203.45, setDepth: (d: number) => { player.depth = d; return player; } };
    const wolf = { art: { beside: true, foot: { x: 0, y: 204 } }, spr: { setDepth: (d: number) => { depth = d; } } };
    const scene = Object.assign(Object.create(WorldScene.prototype) as object, { player, body: { x: 0, y: 768 }, kitFeet: () => [], hop: null }) as unknown as { wolves: object; sortPlayer(): void };
    Object.assign(scene.wolves, { besideWolf: wolf });
    scene.sortPlayer();
    expect(player.depth).toBeCloseTo(200 + 3.2 + FEET_TIE, 9);
    expect(depth).toBeLessThan(player.depth);
    expect(depth).toBeGreaterThan(200);
    // the dust of its landing too, while it lasts
    let puff = 999;
    Object.assign(scene.wolves, { besideDust: { active: true, setDepth: (d: number) => { puff = d; } }, dustRow: 204 });
    player.y = 199;
    scene.sortPlayer();
    expect(puff).toBeLessThan(player.depth);
    Object.assign(scene.wolves, { besideDust: { active: false, setDepth: () => { throw new Error('a dust that is gone'); } } });
    scene.sortPlayer();
  });
});
