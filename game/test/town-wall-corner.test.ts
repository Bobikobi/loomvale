/**
 * The town wall's west corner, where the ground outside (12,8) and inside (13,8) once lay side by side, one level apart: no step went up or down there, and a jump did. The map shuts 13,8 and
 * the wall's own line runs through it, so the ground on both sides is still stood on and nothing goes from one to the other. 14,7, before the notice board, is open in its place: Maru's
 * door is come to by it. (DECISIONS 2026-12-27.)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Tile, adaptState, flightRule, jumpRule, makeWalkable, newState, step, stepRuleFor, walkDistance } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Open, Walker, boxFree, canEnter } from '../src/walking';

const b: Bundle = loadBundle();
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
const walkable = makeWalkable(b, true);
const open = (x: number, y: number): boolean => walkable(x, y, state.player);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
const ground = bodyGroundOf(b, walkable);
const walk: Open = (x, y, from) => ground.open(land, x, y, from);
const blocks = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks, state.player.restored));
/** the wall's line, in world art px where a body's own point stands on it */
const wall = blocks.lines.find((l) => l.id === 'town-wall-west')!.pts.map(([x, y]): [number, number] => [x + 64, y + 64 * (1 + PAINTED_TOP_ROWS) - 32]);
const turn = (p: readonly number[], q: readonly number[], r: readonly number[]): number => Math.sign((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!));
/** whether the way from p to q goes over the wall */
const over = (p: readonly number[], q: readonly number[]): boolean =>
  wall.slice(1).some((to, i) => turn(p, q, wall[i]!) !== turn(p, q, to) && turn(wall[i]!, to, p) !== turn(wall[i]!, to, q));

const OUT: readonly Tile[] = [[11, 6], [12, 6], [11, 7], [11, 8], [12, 8], [11, 9], [12, 9], [11, 10]];
const IN: readonly Tile[] = [[13, 7], [14, 7], [15, 7], [14, 8], [15, 8], [15, 9], [16, 9]];
const has = (all: readonly Tile[], t: readonly number[]): boolean => all.some(([x, y]) => x === t[0] && y === t[1]);

describe('the town wall at its west corner', () => {
  test('a new player comes to Maru and to the square by the ways and the lengths they always had', () => {
    const wake: Tile = [6, 12];
    expect(walkDistance(b, state, wake, [11, 7], 60)).toBe(10);
    expect(walkDistance(b, state, wake, [12, 8], 60)).toBe(10);
    expect(walkDistance(b, state, wake, [17, 7], 60)).toBe(20);
    expect(walkDistance(b, state, wake, [13, 7], 60), 'his door, round by the stair').toBe(22);
  });

  test('Maru answers from the tile before him, and not from two away', () => {
    const asked = (quest: string, at: Tile): string => {
      const r = step(b, { ...state, player: { ...state.player, at } }, { t: 'accept', quest, at }, 0);
      return r.ok ? '' : r.error;
    };
    const his = Object.values(b.quests).filter((q) => q.giver === 'core/elder').map((q) => q.id);
    const far = his.filter((id) => /far|closer/.test(asked(id, [12, 9])));
    expect(far.length, his.map((id) => asked(id, [12, 9])).join(' / ')).toBeGreaterThan(0);
    for (const id of far) expect(asked(id, [12, 8]), id).not.toMatch(/far|closer/);
  });

  test('his door is walked to by 14,8, 14,7 and 13,7, by tiles and by held keys', () => {
    expect(walkDistance(b, state, [14, 8], [13, 7], 2)).toBe(2);
    expect(open(13, 8)).toBe(false);
    const w = new Walker();
    [w.x, w.y] = [15.5 * ART_PX, 7.5 * ART_PX];
    const hold = (way: readonly [-1 | 0 | 1, -1 | 0 | 1], done: () => boolean): void => {
      for (let f = 0; f < 240 && !done(); f++) w.frame(way, 1000 / 60, LIGHT_STEP_MS, walk, discs);
      expect(done(), `${way} is stopped at ${w.x.toFixed(1)},${w.y.toFixed(1)}`).toBe(true);
    };
    // past the shed, which fills 14,8 up to its wall
    hold([-1, 0], () => w.x < 13.5 * ART_PX);
    // as far up as the shut row lets her box: the threshold of the door in 13,6
    hold([0, -1], () => w.y < 7 * ART_PX + 16);
  });

  test('a game saved on the tile that is shut now opens inside the wall', () => {
    const saved = { ...structuredClone(state), content: 'older', frame: b.map.frame };
    saved.player.at = [13, 8];
    const at = adaptState(b, saved).player.at;
    expect(has([[13, 7], [14, 7], [14, 8]], at), `opens on ${at}`).toBe(true);
    // and one saved before Maru stays where it is
    saved.player.at = [12, 8];
    expect(adaptState(b, saved).player.at).toEqual([12, 8]);
  });

  test('no step, no jump and no flight of the kernel goes from one side to the other', () => {
    const [steps, jumps, flights] = [stepRuleFor(b), jumpRule(b), flightRule(b, open)];
    for (const side of [OUT, IN]) for (const t of side) expect(open(t[0], t[1]) || (t[0] === 12 && t[1] === 7), `${t} is open`).toBe(true);
    for (const o of OUT) for (const i of IN) for (const [from, to] of [[o, i], [i, o]] as const) {
      if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) === 1) expect(steps(from[0], from[1], to[0], to[1]), `step ${from} to ${to}`).toBe(false);
      expect(jumps(from, to).ok, `jump ${from} to ${to}`).toBe(false);
      expect(flights(from, to).ok, `flight ${from} to ${to}`).toBe(false);
    }
  });

  test('her body walks and jumps on both sides of the wall and never crosses it, at any pace', () => {
    let seed = 11;
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const flights = flightRule(b, open);
    const air: FlightGround['air'] = (x, y) => open(x, y) || ground.beside(x, y) !== undefined;
    let [jumped, onCut, pressed] = [0, 0, 0];
    const crossed: string[] = [];
    for (const side of [OUT, IN]) for (const start of side) for (const stepMs of [LIGHT_STEP_MS, LIGHT_STEP_MS * 2.5]) {
      const w = new Walker();
      let told: Tile = start;
      const middle = [(start[0] + 0.5) * ART_PX, (start[1] + 0.5) * ART_PX] as const;
      if (!boxFree(middle[0], middle[1], walk, discs)) continue;
      [w.x, w.y] = middle;
      for (let leg = 0; leg < 120; leg++) {
        // most legs lead at the wall
        const way: [-1 | 0 | 1, -1 | 0 | 1] = roll(3) > 0 ? [side === OUT ? 1 : -1, ([-1, 0, 1] as const)[roll(3)]!] : [([-1, 0, 1] as const)[roll(3)]!, ([-1, 0, 1] as const)[roll(3)]!];
        for (let f = 0; f < 10 + roll(30); f++) {
          const at = [w.x, w.y] as const;
          w.frame(way, 1000 / 60, stepMs, walk, discs);
          if (over(at, [w.x, w.y])) crossed.push(`walked over at ${w.x.toFixed()},${w.y.toFixed()}`);
          for (const t of ground.told(w.x, w.y, told)) told = t;
          const on: Tile = [Math.floor(w.x / ART_PX), Math.floor(w.y / ART_PX)];
          if (on[0] === 13 && on[1] === 8) onCut++;
        }
      }
    }
    // every place on a grid, pressed the eight ways out of a walk and a run and the four ways from standing: none is taken, each landing is judged
    for (let x = 11 * ART_PX; x < 17 * ART_PX; x += 6) for (let y = 6 * ART_PX; y < 11 * ART_PX; y += 6) {
      if (!boxFree(x, y, walk, discs)) continue;
      const on: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
      for (const told of ground.beside(on[0], on[1]) ?? [on]) for (const dx of [-1, 0, 1] as const) for (const dy of [-1, 0, 1] as const) {
        const far = Math.hypot(dx, dy);
        // of a tile the wall runs through, the tiles told on her own side
        if (!far || over([x, y], [(told[0] + 0.5) * ART_PX, (told[1] + 0.5) * ART_PX])) continue;
        const g: FlightGround = { tile: told, rule: flights, air, walk, land: open, shut: () => false, discs };
        const landed: (readonly [number, number] | undefined)[] = [LIGHT_STEP_MS, LIGHT_STEP_MS / 1.8].map((ms) => planFlight(g, [x, y], [dx / far, dy / far], ART_PX / ms, b.params.jump.air_ms)?.to);
        const hop: Tile = [told[0] + dx, told[1] + dy];
        if (far === 1 && open(hop[0], hop[1]) && jumpRule(b)(told, hop).ok) landed.push(hopLanding(g, [x, y], [dx, dy], hop));
        pressed++;
        for (const to of landed) if (to) {
          jumped++;
          if (over([x, y], to)) crossed.push(`jumped over from ${x},${y} (told on ${told}) to ${to.map((n) => n.toFixed())}`);
        }
      }
    }
    console.log(`${pressed} jumps pressed, ${jumped} landings, ${onCut} frames on the tile the wall runs through`);
    expect(crossed.slice(0, 12), `${crossed.length} crossings`).toEqual([]);
    expect(jumped).toBeGreaterThan(500);
    expect(onCut).toBeGreaterThan(50);
  });
});
