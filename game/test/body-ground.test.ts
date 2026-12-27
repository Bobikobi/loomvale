/**
 * The ground her body walks on that the map calls shut (body-ground.ts): she is told on an open tile beside it, the kernel takes every such report, and nothing new is crossed.
 */
import { type Bundle, hazardsOf, isGap, makeWalkable, newState, step, stepRuleFor, walkDistance } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { spendWalk } from '../../server/src/api';
import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import blocks from '../painted/valley-v1.blocks.json';
import named from '../src/body-ground.json';
import { planFlight } from '../src/flight';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, type Open, Walker } from '../src/walking';

const b: Bundle = loadBundle();
const walkable = makeWalkable(b, true);
const ground = bodyGroundOf(b, walkable);
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const down = started.state;
const whole = { ...down, player: { ...down.player, restored: ['core/old-bridge'] } };
const landOf = (view: typeof down): Open => (x, y) => walkable(x, y, view.player);
const all = Array.from({ length: b.map.width * b.map.height }, (_, i): [number, number] => [i % b.map.width, Math.floor(i / b.map.width)]);
/** the drawn lines of the land as they stand with the bridge mended */
const lines = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks as unknown as BlocksFile, whole.player.restored));
const cuts: readonly (readonly number[])[] = named.cut;
/** the dens of the beasts that are out at night alone */
const dens = hazardsOf(b).filter((h) => ground.den(h.rect.x, h.rect.y)).map((h) => `${h.rect.x},${h.rect.y}`);
/** the tiles told on a named one: some lie open in the map with no way onto them */
const told = named.told.map(([x, y]) => `${x},${y}`);
/** water her box leans over from another bank or from the deck: the drawn lines alone keep her middle off it */
const leant = new Set(named.lean.flatMap(([x, y, tx, ty]) => [`${x},${y}`, `${tx},${ty}`]));
const isCut = (tx: number, ty: number): boolean => cuts.some(([x, y]) => x === tx && y === ty);
const taken = all.filter(([x, y]) => ground.beside(x, y));
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

describe('the ground her body walks on that the map calls shut', () => {
  test('is water by the map or a tile named for it, shut to the kernel, with open tiles beside it on one side of what is drawn', () => {
    const names = [...[...named.tiles, ...cuts].map((t) => t.join(',')), ...dens];
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((t) => !taken.some((at) => at.join(',') === t)), 'a named tile that is open or has no open tile at its side: take it off').toEqual([]);
    expect(taken.length).toBeGreaterThan(names.length + 25);
    for (const [x, y] of taken) {
      expect(isGap(b, x, y) || names.includes(`${x},${y}`), `${x},${y}`).toBe(true);
      if (!told.includes(`${x},${y}`)) expect(walkable(x, y, whole.player), `${x},${y}`).toBe(false);
      for (const [hx, hy] of ground.beside(x, y)!) {
        // two for a tile that lies behind another named one, or that `told` names
        expect(Math.max(Math.abs(hx - x), Math.abs(hy - y)), `${x},${y}`).toBeLessThanOrEqual(isGap(b, x, y) && !told.includes(`${x},${y}`) ? 1 : 2);
        expect(walkable(hx, hy, down.player), `${x},${y}: ${hx},${hy} is open`).toBe(true);
      }
    }
  });

  test('a step into it is a step back out of it', () => {
    const land = landOf(whole);
    let steps = 0;
    for (const at of taken) for (const [dx, dy] of AROUND) {
      const to: [number, number] = [at[0] + dx, at[1] + dy];
      const goes = ground.open(land, to[0], to[1], at);
      expect(ground.open(land, at[0], at[1], to), `${at} and ${to}`).toBe(goes);
      if (goes) steps++;
    }
    expect(steps).toBeGreaterThan(200);
  });

  test('a walk held any way over it tells the kernel open tiles alone, each within the reach of one report and paid for by the time walked', () => {
    const rule = stepRuleFor(b);
    const land: Open = (x, y, from) => walkable(x, y, down.player) && (Math.abs(x - from[0]) + Math.abs(y - from[1]) !== 1 || rule(from[0], from[1], x, y));
    const open: Open = (x, y, from) => ground.open(land, x, y, from);
    let seed = 7;
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let told = 0;
    // from the tile itself with nothing drawn to hold her, the cut tiles shut; and to each cut tile from the open tiles at its sides, held by the land's drawn lines
    const from = taken.flatMap(([tx, ty]) => {
      const ring = ground.beside(tx, ty)!;
      if (!isCut(tx, ty) && !leant.has(`${tx},${ty}`)) return [{ at: [tx, ty] as const, pos: ring[0]!, held: undefined }];
      return ring.filter(([x, y]) => isCut(tx, ty) ? x === tx || y === ty : true).map((t) => ({ at: t, pos: t, held: lines }));
    });
    for (const { at: [tx, ty], pos: first, held } of from) {
      const way: Open = held ? open : (x, y, at) => !isCut(x, y) && !leant.has(`${x},${y}`) && open(x, y, at);
      const w = new Walker();
      [w.x, w.y] = [tx * 64 + 32, ty * 64 + 32];
      let pos = first;
      // the server's own count of a walk's time, from a full purse as after a stand
      let [tick, movedAt] = [0, 0];
      let purse: NonNullable<ReturnType<typeof spendWalk>> = { at: 0, creditMs: b.params.move_reach_max * LIGHT_STEP_MS, leg: null };
      for (let leg = 0; leg < 60; leg++) {
        const [dx, dy] = AROUND[roll(AROUND.length)]!;
        for (let f = 0; f < 24; f++) {
          const was = w.tile();
          tick += 1000 / 60;
          const entered = w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, way, held);
          const on = w.tile();
          // the scene's own rule (world.ts): off this ground each tile entered is told as it is
          const tiles = [was, ...entered].some((t) => ground.beside(...t)) ? ground.told(w.x, w.y, pos) : entered;
          for (const to of tiles) {
            expect(walkDistance(b, down, [...pos], [...to], 2), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}: told ${pos} then ${to}`).toBeDefined();
            const at = Math.round(tick);
            const paid = spendWalk(b, { ...down, player: { ...down.player, at: [...pos], movedAt } }, [...pos], [...to], at, purse.at, purse.creditMs, purse.leg);
            expect(paid, `told ${pos} then ${to}: more way than the time walked pays for`).toBeDefined();
            purse = paid!;
            movedAt = at;
            pos = to;
            told++;
          }
          const ring = ground.beside(...on);
          expect(ring ? leant.has(`${on}`) || ring.some((t) => t[0] === pos[0] && t[1] === pos[1]) : on[0] === pos[0] && on[1] === pos[1], `body on ${on}, told on ${pos}`).toBe(true);
        }
      }
    }
    expect(told).toBeGreaterThan(500);
  });

  test('is not entered from the bridge, nor the bridge from it, but for her box leaning at the north parapet, and the water at its sides is ground of the bank', () => {
    const land = landOf(whole);
    const slot = b.map.slots.find((s) => s.id === 'core/old-bridge')!;
    const deck = all.filter(([x, y]) => x >= slot.x && x < slot.x + slot.w && y >= slot.y && y < slot.y + slot.h);
    expect(deck.filter(([x, y]) => walkable(x, y, whole.player)).length).toBe(4);
    // the slot's south-east tile lies under the wall, on the bank's sand, and is the bank's
    expect(ground.beside(9, 12)).toEqual([[10, 13]]);
    for (const [x, y] of deck) if (!ground.beside(x, y)) for (const [dx, dy] of AROUND) {
      // but for the sides her box leans over at the north parapet: its line keeps her middle on the deck (the held walks over the bridge, painted-shore.test.ts)
      const leans = named.lean.some(([ax, ay, bx, by]) => [`${ax},${ay}>${bx},${by}`, `${bx},${by}>${ax},${ay}`].includes(`${x},${y}>${x + dx},${y + dy}`));
      if (ground.beside(x + dx, y + dy)) expect(ground.open(land, x + dx, y + dy, [x, y]), `${x},${y} to ${x + dx},${y + dy}`).toBe(leans);
      if (ground.beside(x + dx, y + dy)) expect(ground.open(land, x, y, [x + dx, y + dy]), `${x + dx},${y + dy} to ${x},${y}`).toBe(leans);
    }
    for (const [x, y] of [[7, 10], [9, 10], [7, 13], [9, 13]] as const) expect(ground.beside(x, y), `${x},${y}`).toBeDefined();
  });

  test('every other tile is judged as before', () => {
    const land = landOf(down);
    for (const [x, y] of all) if (!ground.beside(x, y)) for (const [dx, dy] of [[0, 0], ...AROUND]) {
      const from: [number, number] = [x + dx!, y + dy!];
      if (!ground.beside(...from)) expect(ground.open(land, x, y, from)).toBe(land(x, y, from));
    }
  });

  test('a jump from it is asked of the kernel from the tile she is told on', () => {
    const asked: string[] = [];
    planFlight({
      tile: [10, 9],
      rule: (from, to) => { asked.push(`${from}>${to}`); return { ok: false, why: '' }; },
      air: () => true, walk: () => true, land: () => true, shut: () => false, discs: [],
    }, [9 * 64 + 40, 9 * 64 + 32], [1, 0], 0.17, 400);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.startsWith('10,9>'))).toBe(true);
  });

  // read with names of the test's own: the shut rows north of the square, and a tile of the town wall
  const read = (names: { tiles?: number[][]; cut?: number[][] }): ReturnType<typeof bodyGroundOf> => bodyGroundOf(b, walkable, { tiles: [], cut: [], wet: [], ...names });

  test('a named tile with no open tile at its side takes those of the named tile next to it, and no tile a step further in does', () => {
    const two = read({ tiles: [[20, 5], [20, 6], [20, 7]] });
    expect(two.beside(20, 7)?.length).toBeGreaterThan(0);
    expect(two.beside(20, 6)).toEqual(two.beside(20, 7));
    expect(two.beside(20, 5)).toBeUndefined();
    expect(read({ tiles: [[20, 6]] }).beside(20, 6), 'nothing next to it is named').toBeUndefined();
    const land = landOf(down);
    expect(two.open(land, 20, 6, [20, 7])).toBe(true);
    expect(two.open(land, 20, 7, [20, 6])).toBe(true);
    expect(two.open(land, 19, 6, [20, 6]), 'the shut tile beside it').toBe(false);
  });

  test('a tile a wall cuts is stood on from both sides, she is told on the side she came from, and never on the other', () => {
    const at: [number, number] = [20, 10];
    const both = read({ cut: [at] });
    const ring = both.beside(...at)!;
    expect([ring.some(([, y]) => y < 10), ring.some(([, y]) => y > 10)]).toEqual([true, true]);
    expect(read({ tiles: [at] }).beside(...at)!.length, 'named without the wall it belongs to one side').toBeLessThan(ring.length);
    // the same place, told by the side she is on
    const middle: [number, number] = [20 * 64 + 32, 10 * 64 + 32];
    expect(both.told(...middle, [20, 9])).toEqual([]);
    expect(both.told(...middle, [20, 11])).toEqual([]);
    expect(both.told(...middle, [21, 9]).map(([, y]) => y)).toEqual([9]);
    expect(both.told(...middle, [21, 12]).at(-1)![1]).toBe(11);

    const open: Open = (x, y, from) => both.open(landOf(down), x, y, from);
    const wall: Disc[] = Array.from({ length: 200 }, (_, i) => ({ x: 14 * 64 + i * 4, y: middle[1], r: 4 }));
    let seed = 7;
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (const [start, side] of [[[20, 9], -1], [[20, 11], 1]] as const) {
      const w = new Walker();
      let pos: readonly [number, number] = start;
      [w.x, w.y] = [start[0] * 64 + 32, start[1] * 64 + 32];
      let on = 0;
      for (let leg = 0; leg < 400; leg++) {
        // back to the start when she has gone far along the wall
        if (Math.abs(w.x - middle[0]) > 96 || Math.abs(w.y - middle[1]) > 96) { [w.x, w.y] = [start[0] * 64 + 32, start[1] * 64 + 32]; pos = start; }
        const [dx, dy] = leg % 2 ? [roll(3) - 1, -side] : AROUND[roll(AROUND.length)]!;
        for (let f = 0; f < 24; f++) {
          const from = w.tile();
          const entered = w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, open, wall);
          for (const to of [from, ...entered].some((t) => both.beside(...t)) ? both.told(w.x, w.y, pos) : entered) pos = to;
          if (w.tile().join(',') !== at.join(',')) continue;
          on++;
          expect(Math.sign(w.y - middle[1]), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}`).toBe(side);
          expect(Math.sign(pos[1] - 10), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}, told ${pos}`).toBe(side);
        }
      }
      expect(on, 'the walk stood on the tile').toBeGreaterThan(200);
    }
  });
});
