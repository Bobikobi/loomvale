import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { type Bundle, type Tile, gaitStepMs, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { FELL_NEARER, FELL_TREE, workStand } from '../src/clips';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { ART_PX, type Open, Walker, canEnter } from '../src/walking';
import { LIFT_SHIFT, liftShift, walkToSpot } from '../src/work-walk';

const base = loadBundle();
const started = step(base, newState(base, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
const OAK = 'core/oak-trees';
const TREE: Tile = [3, 2];
const FRAME = 1000 / 60;
/** art px a game px */
const PX = ART_PX / 16;

function read(ref: string) {
  const info = base.sprites[ref]!;
  const [, creator, , ...file] = info.url.split('/');
  const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const frame = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
  return footOf(frame, info.w, info.h, 4 / info.density);
}

/** One oak on open grass with its own ground, and a body in the middle of the tile beside it. */
function rig(side: 1 | -1) {
  const id = `${OAK}#1`;
  const b: Bundle = {
    ...base, npcs: {}, restores: {}, instances: { [id]: { kind: 'resource', source: OAK, x: TREE[0], y: TREE[1] } },
    map: { ...base.map, width: 7, height: 5, levels: undefined, ground: Array<string>(5).fill('.......'), props: [], slots: [] },
  };
  const s = { state, tick: 0, pos: [TREE[0] + side, TREE[1]] as Tile, facing: 'left' as const };
  const walkable = makeWalkable(b, true);
  const nodeAt = new Map([[TREE.join(','), id]]);
  const open: Open = (x, y, from) => canEnter(b, walkable, nodeAt, s, x, y, from, true);
  const body = new Walker();
  body.place(s.pos);
  return { body, open, discs: kitFeetOf(b, read)(s), pace: gaitStepMs(b, state, 'walk') };
}

/** Where the body stands from the middle of the tree's tile, game px. */
const from = (body: Walker): [number, number] => [body.x / PX - (TREE[0] + 0.5) * 16, body.y / PX - (TREE[1] + 0.5) * 16];

describe('the walk to the tree', () => {
  for (const race of Object.keys(FELL_NEARER)) for (const side of [1, -1] as const) {
    test(`${race} from the ${side === 1 ? 'right' : 'left'}: from anywhere in its tile it stands within the lift's shift, at the walk's pace, and leaves the tile never`, () => {
      const facing = side === 1 ? 'left' : 'right';
      const rows: { from: string; way: number; left: number; ms: number; step: number }[] = [];
      for (const dx of [-7, -3, 0, 4, 7.5]) for (const dy of [-7.5, -4, 0, 4, 7.5]) {
        const { body, open, discs, pace } = rig(side);
        body.x += dx * PX;
        body.y += dy * PX;
        const way = workStand(FELL_TREE, race, facing, from(body));
        const spot = [body.x + way[0] * PX, body.y + way[1] * PX] as const;
        let [ms, most, stands] = [0, 0, false];
        while (!stands && ms < 3000) {
          const [x, y] = [body.x, body.y];
          stands = walkToSpot(body, spot, FRAME, pace, open, discs).stands;
          most = Math.max(most, Math.hypot(body.x - x, body.y - y));
          ms += FRAME;
          expect(body.tile()).toEqual([TREE[0] + side, TREE[1]]);
        }
        expect(stands).toBe(true);
        expect(body.moving).toBe(false);
        expect(most).toBeLessThanOrEqual((ART_PX * FRAME) / pace + 1e-6);
        rows.push({ from: `${dx},${dy}`, way: Math.hypot(...way), left: Math.hypot(...workStand(FELL_TREE, race, facing, from(body))), ms, step: most });
      }
      expect(rows.filter((r) => r.left > LIFT_SHIFT)).toEqual([]);
    });
  }
});

test('the frame in which it stands moves the feet less than one art px, at 60 and at 30 pictures a second', () => {
  for (const race of Object.keys(FELL_NEARER)) for (const side of [1, -1] as const) for (const ms of [FRAME, 2 * FRAME]) for (const [dx, dy] of [[-7, -7.5], [0, 0], [4, 4], [7.5, 7.5]] as const) {
    const { body, open, discs, pace } = rig(side);
    body.x += dx * PX;
    body.y += dy * PX;
    const way = workStand(FELL_TREE, race, side === 1 ? 'left' : 'right', from(body));
    const spot = [body.x + way[0] * PX, body.y + way[1] * PX] as const;
    let [stands, last, frames] = [false, 0, 0];
    while (!stands && frames++ < 200) {
      const [x, y] = [body.x, body.y];
      stands = walkToSpot(body, spot, ms, pace, open, discs).stands;
      last = Math.hypot(body.x - x, body.y - y);
    }
    expect(stands).toBe(true);
    expect(last).toBeLessThan(1);
  }
});

test('a walk the ground stopped early leaves no more than the lift\'s shift to the drawing', () => {
  expect(liftShift([1, -1.5])).toEqual([1, -1.5]);
  const [x, y] = liftShift([6, -8]);
  expect(Math.hypot(x, y)).toBeCloseTo(LIFT_SHIFT);
  expect(x / y).toBeCloseTo(6 / -8);
});
