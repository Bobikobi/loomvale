/**
 * The leg of the frame walk and the speed recorder (`game/e2e/valley-walk.ts`) reads the ground her body has. 8,7 is shut on the map and she stands on a part of it: read by the map's
 * rule alone the search had no first step from there, and the setup walk to the town square ended "no-route" (feet 541.8,480.0, the nights of 25.12 and 28.12).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, it, vi } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { GROUND, type Ground, openOn } from '../e2e/valley-walk';
import { type BodyGround, bodyGroundOf } from '../src/body-ground';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { ART_PX, type Disc, boxRoute, canEnter } from '../src/walking';
import { valley, valleyLand } from './helpers/valley-jumps';

// the frame walk starts its browser when it loads, unless this is set before the import (vi.hoisted runs first)
vi.hoisted(() => void (process.env.E2E_NO_MAIN = '1'));

const whole: Bundle = valley;
const feet = new Map<string, Foot | undefined>();
function footIn(ref: string): Foot | undefined {
  if (!feet.has(ref)) {
    const info = whole.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    feet.set(ref, footOf(frame, info.w, info.h, 4 / info.density));
  }
  return feet.get(ref);
}

const started = step(whole, newState(whole, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
const walkable = makeWalkable(whole, true);
const ground = bodyGroundOf(whole, walkable);
const nodeAt = new Map(Object.entries(whole.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => [`${i.x},${i.y}`, id] as [string, string]));
const land = valleyLand();
const lines = new Set<Disc>();
for (let y = 0; y < whole.map.height; y += 3) for (let x = 0; x < whole.map.width; x += 3) for (const d of land.near((x + 0.5) * ART_PX, (y + 0.5) * ART_PX)) lines.add(d);
const FOOTED: readonly string[] = JSON.parse(readFileSync(join(CONTENT_DIR, '../game/painted/valley-v1.rests.json'), 'utf8')).feet;
const discs = [...lines, ...kitFeetOf(whole, footIn, {}, FOOTED)({ state, tick: 0, pos: [0, 0] } as never)];

/** The ground as the page hands it to a leg, with the game's body ground or, as it was read before, without one. */
function read(bodyGround: BodyGround | undefined): Ground {
  const session = { state, tick: 0, pos: [7, 8] };
  const open = (x: number, y: number, from?: readonly [number, number]): boolean => canEnter(whole, walkable, nodeAt, session as never, x, y, from, true);
  const page = { __game: { bundle: whole, session, world: { room: null, bodyGround, kitFeet: () => discs } } };
  return JSON.parse(JSON.stringify(runInNewContext(GROUND, { window: page, __e2e: { open } }))) as Ground;
}

/** The route a leg searches, at the leg's own grid. */
const routeOn = (world: Ground, from: [number, number], to: [number, number]) => boxRoute(from, { tile: to }, openOn(world), world.discs.map(([x, y, r]) => ({ x, y, r })), 8);

describe('a leg from a tile the map shuts and her body stands on', () => {
  it('finds the way from 541.8,480.0 to the town square', () => {
    expect(routeOn(read(ground), [541.8, 480], [18, 8])).toBeDefined();
  });

  it('finds none by the map\'s rule alone: the case can fail', () => {
    expect(routeOn(read(undefined), [541.8, 480], [18, 8])).toBeUndefined();
  });

  it('still finds the way from the opening\'s grass, by either reading', () => {
    for (const g of [ground, undefined]) expect(routeOn(read(g), [3.5 * ART_PX, 8.5 * ART_PX], [18, 8])).toBeDefined();
  });
});
