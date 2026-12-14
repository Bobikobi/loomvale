/**
 * The tile the opening shows the four walks on is never a resource node's home or beside one (develop's red run 49314759833: the
 * keystone struck free at 7,7 lay open when the tile was picked and regrew, 10 s later, under the walk to it).
 */
import { describe, expect, it } from 'vitest';
import { openGroundScript } from '../e2e/open-ground';

interface Fake {
  map: { width: number; height: number };
  instances: Record<string, { kind: string; x: number; y: number }>;
  /** tiles the ground itself closes */
  shut: Set<string>;
  /** the node ids that lie gathered: their tile is open now */
  gathered: Set<string>;
}

/** Runs the page expression against a small world: `canWalk` is the world's rule, a ready node closes its tile, a gathered one does not. */
function pick(w: Fake, from: readonly [number, number]): [number, number] | null {
  const game = {
    world: {
      canWalk: (_s: unknown, x: number, y: number) => {
        if (w.shut.has(`${x},${y}`)) return false;
        return !Object.entries(w.instances).some(([id, i]) => i.kind === 'resource' && i.x === x && i.y === y && !w.gathered.has(id));
      },
    },
    session: {},
    bundle: { map: w.map, instances: w.instances },
  };
  return new Function('__game', `return ${openGroundScript(from)}`)(game) as [number, number] | null;
}

const base = (): Fake => ({
  map: { width: 14, height: 14 },
  instances: { 'core/keystone#0': { kind: 'resource', x: 7, y: 7 }, 'core/west-bank': { kind: 'area', x: 3, y: 3 } },
  shut: new Set(),
  gathered: new Set(['core/keystone#0']),
});

describe('the opening picks open ground that no regrowing node can close', () => {
  it('does not pick the home of a gathered node standing open, nor a tile beside it', () => {
    const w = base();
    const at = pick(w, [7, 7]);
    expect(at).not.toBeNull();
    const [x, y] = at!;
    // 7,7 lies open now; picked, it was closed again by the respawn while she walked to it
    expect(Math.abs(x - 7) + Math.abs(y - 7)).toBeGreaterThan(1);
  });

  it('still picks the nearest open tile when no node is near', () => {
    const w = base();
    expect(pick(w, [2, 10])).toEqual([2, 10]);
  });

  it('keeps the old rule too: a tile with a closed neighbour is not picked', () => {
    const w = base();
    w.shut.add('2,10');
    const at = pick(w, [2, 10]);
    expect(at).not.toEqual([2, 10]);
    expect(at).not.toEqual([2, 11]);
  });

  it('is null when there is no such ground', () => {
    const w = base();
    w.map = { width: 3, height: 3 };
    w.instances = {};
    w.shut.add('1,0');
    expect(pick(w, [1, 1])).toBeNull();
  });
});
