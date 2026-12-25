/**
 * A running jump clears the valley's streams with the water's drawn edge in the way (painted-blocks.ts, `flat`): the edge stops a sole on a walk and is flown over in a jump, as the
 * water it is drawn round is. Every stream one tile wide is tried from both banks, so there is a way back from each.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

import { flightRule, gaitStepMs, isGap, makeWalkable, newState, step } from '@game/kernel';
import { type FlightGround, planFlight } from '../src/flight';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, segmentFree, trunkDiscsOf } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

const HERE = dirname(fileURLToPath(import.meta.url));
const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const scene = JSON.parse(readFileSync(join(HERE, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
const O = 1; // one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)
/** the land's own list, as the scene has it: the water's edge is marked flat in it */
const land: Disc[] = landDiscs(O, O)(blocks, [scene, () => scene.feet]);
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, O);
const rings = closedRings(blocks);
/** painted.ts `inBlock` */
const inBlock = (x: number, y: number): boolean =>
  rings.some((ring) => insidePolygon(x - O * ART_PX, y + FOOT_DRAWN - O * ART_PX, ring)) || lineFeet.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);

const base = loadBundle();
const begun = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!begun.ok) throw new Error(begun.error);
const { state } = begun;
const feet = makeWalkable(base, true);
const tiles = makeWalkable(base);
const under = (x: number, y: number) => feet(x, y, state.player);
const stands = (x: number, y: number) => tiles(x, y, state.player);
const s = { pos: [0, 0] as [number, number], tick: 0, state };
const walk: Open = (x, y, from) => canEnter(base, feet, new Map(), s, x, y, from, true);
const rule = flightRule(base, under);
const speed = ART_PX / gaitStepMs(base, state, 'run');
const air = base.params.jump.air_ms;
/** how far she must be able to walk on from the far bank, some way */
const ROOM = 40;

interface Bank { bank: string; tried: number; over: number; stuck: number }

/** Every bank of a stream one tile wide, with the running presses from its near tile, those that land beyond the water, and those that leave her nowhere to walk. */
function banks(discs: readonly Disc[]): Bank[] {
  const found: Bank[] = [];
  for (let y = 1; y < base.map.height - 1; y++) for (let x = 1; x < base.map.width - 1; x++) {
    if (!stands(x, y)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!isGap(base, x + dx, y + dy) || !stands(x + 2 * dx, y + 2 * dy) || !rule([x, y], [x + 2 * dx, y + 2 * dy]).ok) continue;
      const near = discs.filter((d) => Math.abs(d.x - (x + 0.5) * ART_PX) < 5 * ART_PX && Math.abs(d.y - (y + 0.5) * ART_PX) < 5 * ART_PX);
      const ground: FlightGround = { rule, air: (tx, ty) => under(tx, ty) || isGap(base, tx, ty), walk, land: stands, shut: inBlock, discs: near };
      const bank: Bank = { bank: `${x},${y} by ${dx},${dy}`, tried: 0, over: 0, stuck: 0 };
      for (let ox = 4; ox < ART_PX; ox += 8) for (let oy = 4; oy < ART_PX; oy += 8) {
        const from = [x * ART_PX + ox, y * ART_PX + oy] as const;
        if (!boxFree(from[0], from[1], walk, near) || inBlock(from[0], from[1])) continue;
        bank.tried++;
        const f = planFlight(ground, from, [dx, dy], speed, air);
        if (!f || (f.tile[0] - x) * dx + (f.tile[1] - y) * dy < 2) continue;
        bank.over++;
        const on = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([wx, wy]) => segmentFree(f.to, [f.to[0] + wx! * ROOM, f.to[1] + wy! * ROOM], walk, near));
        if (!on) bank.stuck++;
      }
      found.push(bank);
    }
  }
  return found;
}

test('every stream one tile wide is cleared at a run from both banks, and she can walk on from where she lands', () => {
  const now = banks(land);
  // the edge as a wall, as a flight took it before: some banks could not be left at all
  const walled = banks(land.map(({ flat: _, ...d }) => d));
  const told = now.map((b, i) => `${b.bank}: ${b.tried} tried, ${walled[i]!.over} over before, ${b.over} now, ${b.stuck} stuck`);
  expect(now.filter((b) => b.over === 0 || b.stuck > 0).map((b) => b.bank), told.join('\n')).toEqual([]);
  expect(now.length).toBe(10);
  expect(walled.filter((b) => b.over === 0).length, told.join('\n')).toBe(-1);
});
