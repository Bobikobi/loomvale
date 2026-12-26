/** The glade's three fig trees stand in the way (`solid`): what that shuts, and what it must not. */
import { describe, expect, it } from 'vitest';
import { adaptState, type Bundle, newState, near, step, type Tile } from '@game/kernel';
import { walkBitmap } from '../src/reach';
import { walkFrom } from '../src/balance/reckon';
import { loadBundle } from './helpers/world';

const b = loadBundle();
const FIG = 'ceosisrael/glade-figs';
const open: Bundle = { ...b, resources: { ...b.resources, [FIG]: { ...b.resources[FIG]!, solid: false } } };
const trees = Object.values(b.instances).filter((i) => i.source === FIG).map((i): Tile => [i.x, i.y]);
const { width } = b.map;
const reached = (world: Bundle, from: Tile): Set<number> => new Set([...walkFrom(world, walkBitmap(world), from)].flatMap((d, i) => (d >= 0 ? [i] : [])));
const wakes: Tile[] = [[b.map.spawn.x, b.map.spawn.y], ...Object.values(b.pockets).map((p): Tile => [p.wake.x, p.wake.y])];

/** Empty ground between two of the trees, the oak at 1,18 and the wood's edge: a body slips in past the trunks' round feet, a rule that counts whole tiles does not. */
const NOOK: Tile = [1, 17];
const shut = [...trees, NOOK];

describe('the fig trees of the west glade', () => {
  it('are three, and stand in the way ready or picked', () => {
    expect(trees).toEqual([[1, 16], [2, 17], [4, 17]]);
    expect(b.resources[FIG]!.solid).toBe(true);
  });
  it('shut their own three tiles and one empty nook, from every place a character wakes', () => {
    for (const from of wakes) {
      const now = reached(b, from);
      const lost = [...reached(open, from)].filter((i) => !now.has(i)).map((i) => [i % width, Math.floor(i / width)]);
      expect(lost, `from ${from}`).toEqual([[1, 16], NOOK, [2, 17], [4, 17]]);
    }
  });
  it('are each picked from open ground the player can walk to', () => {
    const now = reached(b, wakes[0]!);
    for (const [x, y] of trees) {
      const stands = [...now].map((i): Tile => [i % width, Math.floor(i / width)]).filter((t) => near(t, { x, y, w: 1, h: 1 }));
      expect(stands.length, `beside ${x},${y}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('hold no other thing of the world on their tiles or in the nook', () => {
    const on = (x: number, y: number): boolean => shut.some(([u, v]) => u === x && v === y);
    expect(Object.values(b.instances).filter((i) => i.source !== FIG && on(i.x, i.y))).toEqual([]);
    expect((b.map.stones?.spots ?? []).filter((s) => on(s.x, s.y))).toEqual([]);
    expect(b.map.props.filter((p) => shut.some(([x, y]) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h))).toEqual([]);
    expect(wakes.filter(([x, y]) => on(x, y))).toEqual([]);
  });
  it('leave the loose stone of the nook on open ground beside them, as every save had it', () => {
    const SPOT = 2;
    expect(b.map.stones!.spots[SPOT]).toEqual({ x: 2, y: 19, kind: 'core/stone' });
    for (const from of wakes) expect(reached(b, from).has(19 * width + 2), `from ${from}`).toBe(true);
    const free = [[2, 18], [1, 19], [3, 19], [2, 20]].filter(([x, y]) => reached(b, wakes[0]!).has(y! * width + x!));
    expect(free.length).toBeGreaterThanOrEqual(2);
    // its nearest copy lies 5 tiles south, at 2,24
    const closer = b.map.stones!.spots.filter((o, i) => i !== SPOT && o.kind === 'core/stone' && (o.x - 2) ** 2 + (o.y - 19) ** 2 < 25);
    expect(closer).toEqual([]);
    const started = step(open, newState(open, 3), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const lift = (state: typeof started.state, at: Tile) => {
      const there = structuredClone(state);
      there.player.at = [...at];
      there.player.bag = {};
      delete there.player.layout;
      return step(b, there, { t: 'lift', kind: 'core/stone', at }, 0);
    };
    // untouched: it lies at its new place, and only there
    const whole = adaptState(b, started.state)!;
    const up = lift(whole, [2, 19]);
    expect(up.ok ? '' : up.error).toBe('');
    expect(lift(whole, [1, 17]).ok).toBe(false);
    // carried away before: it does not come back, and what was carried stays in the bag
    const taken = structuredClone(started.state);
    taken.player.stones = { ...(taken.player.stones ?? { placed: {}, returns: [] }), taken: { [SPOT]: true } };
    taken.player.bag['core/stone'] = 1;
    const kept = adaptState(b, taken)!;
    expect(kept.player.stones!.taken[SPOT]).toBe(true);
    expect(kept.player.bag['core/stone']).toBe(1);
    expect(lift(kept, [2, 19]).ok).toBe(false);
    expect(lift(kept, [1, 17]).ok).toBe(false);
  });
  it('let go of a character saved on one of those tiles when it was open ground', () => {
    const started = step(open, newState(open, 3), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    for (const at of shut) {
      const saved = structuredClone(started.state);
      saved.player.at = [...at];
      // the load sets them down beside the tree, or a step past it from the nook
      const state = adaptState(b, saved)!;
      const [x, y] = state.player.at;
      expect(Math.abs(x - at[0]) + Math.abs(y - at[1]), `set down from ${at}`).toBeLessThanOrEqual(2);
      expect(reached(b, wakes[0]!).has(y * width + x)).toBe(true);
      const off = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(([dx, dy]) => step(b, state, { t: 'move', at: [x + dx, y + dy] }, b.params.walk_step_ms * 4, { validateTravel: true }));
      expect(off.some((r) => r.ok), `off ${at}`).toBe(true);
    }
  });
});
