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

describe('the fig trees of the west glade', () => {
  it('are three, and stand in the way ready or picked', () => {
    expect(trees).toEqual([[1, 11], [2, 12], [4, 12]]);
    expect(b.resources[FIG]!.solid).toBe(true);
  });
  it('shut their own three tiles and no other, from every place a character wakes', () => {
    for (const from of wakes) {
      const now = reached(b, from);
      const lost = [...reached(open, from)].filter((i) => !now.has(i)).map((i) => [i % width, Math.floor(i / width)]);
      expect(lost, `from ${from}`).toEqual(trees);
    }
  });
  it('are each picked from open ground the player can walk to', () => {
    const now = reached(b, wakes[0]!);
    for (const [x, y] of trees) {
      const stands = [...now].map((i): Tile => [i % width, Math.floor(i / width)]).filter((t) => near(t, { x, y, w: 1, h: 1 }));
      expect(stands.length, `beside ${x},${y}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('hold no other thing of the world on their tiles', () => {
    const on = (x: number, y: number): boolean => trees.some(([u, v]) => u === x && v === y);
    expect(Object.values(b.instances).filter((i) => i.source !== FIG && on(i.x, i.y))).toEqual([]);
    expect((b.map.stones?.spots ?? []).filter((s) => on(s.x, s.y))).toEqual([]);
    expect(b.map.props.filter((p) => trees.some(([x, y]) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h))).toEqual([]);
    expect(wakes.filter(([x, y]) => on(x, y))).toEqual([]);
  });
  it('let go of a character saved on one of the tiles when it was open ground', () => {
    const started = step(open, newState(open, 3), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    for (const at of trees) {
      const saved = structuredClone(started.state);
      saved.player.at = [...at];
      const state = adaptState(b, saved)!;
      expect(state.player.at).toEqual(at);
      const off = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(([dx, dy]) => step(b, state, { t: 'move', at: [at[0] + dx, at[1] + dy] }, b.params.walk_step_ms * 4, { validateTravel: true }));
      expect(off.filter((r) => r.ok).length, `off ${at}`).toBeGreaterThanOrEqual(3);
    }
  });
});
