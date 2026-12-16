/**
 * Phaser 4.2.1 queues a depth sort of the whole display list on every write of a game object's `depth`, even when the value written is the one it
 * already holds. The valley sets depths each frame from many places (the figure, the lights, the blades, the effects, the pieces' ties), so 45 to 225 sorts
 * were queued a frame in the speed profile (public #1397, mend 3) and the list was sorted again for nothing.
 *
 * A stable sort of a list whose depths did not change leaves the list as it is (the sort is stable: equal depths keep their list order, and a list change
 * queues its own sort in `DisplayList.addChildCallback` and `removeChildCallback`), so skipping a same-value write changes no frame. This wraps the `depth`
 * setter on every game object class's prototype: a write of the value already held returns before it queues anything. It is a patch of an engine's inside,
 * so it is guarded like the render trim (render-trim.ts): only for the Phaser version it was read against (`GUARDED_FOR`, pinned by a test), only where the
 * setter is there, and it can be switched off for an A/B in one page (`guard.on = false`, or `?depthguard=off`).
 */

/** The Phaser version whose Depth component (src/gameobjects/components/Depth.js) and DisplayList this was read against. */
export const GUARDED_FOR = '4.2.1';

/** What the guard counts and answers, read through `window.__game.depthGuard` on the debug door. */
export interface DepthGuard {
  /** off: every write goes straight to Phaser's own setter */
  on: boolean;
  /** how many class prototypes were patched; 0 when the guard said no */
  patched: number;
  /** why nothing was patched, or '' */
  why: string;
  /** depth writes seen since the last `reset`, and the ones skipped because the value was the held one */
  writes: number;
  skipped: number;
}

interface Accessor {
  get?: () => number;
  set?: (this: { _depth: number }, value: number) => void;
  configurable?: boolean;
  enumerable?: boolean;
}

/** A prototype's own `depth` accessor, wrapped once (marked, so a second call changes nothing). */
const WRAPPED = Symbol('depthGuard');

export function guardDepth(version: string, classes: Iterable<unknown>, off = false): DepthGuard {
  const guard: DepthGuard = { on: !off, patched: 0, why: '', writes: 0, skipped: 0 };
  if (version !== GUARDED_FOR) {
    guard.why = `Phaser ${version}, written for ${GUARDED_FOR}`;
    return guard;
  }
  for (const cls of classes) {
    const proto = typeof cls === 'function' ? (cls as { prototype?: object }).prototype : undefined;
    if (!proto || !Object.prototype.hasOwnProperty.call(proto, 'depth')) continue;
    const own = Object.getOwnPropertyDescriptor(proto, 'depth') as Accessor | undefined;
    const real = own?.set;
    if (!own || !real || !own.get || (real as unknown as Record<symbol, boolean>)[WRAPPED]) continue;
    const wrapped = function (this: { _depth: number }, value: number): void {
      guard.writes++;
      if (guard.on && value === this._depth) {
        guard.skipped++;
        return;
      }
      real.call(this, value);
    };
    (wrapped as unknown as Record<symbol, boolean>)[WRAPPED] = true;
    Object.defineProperty(proto, 'depth', { get: own.get, set: wrapped, configurable: own.configurable ?? true, enumerable: own.enumerable ?? false });
    guard.patched++;
  }
  if (guard.patched === 0) guard.why = 'no game object class holds a depth setter';
  return guard;
}

/** The game object classes of a Phaser namespace: every function on `Phaser.GameObjects` (Image, Sprite, Graphics, Container, Text and the rest). */
export function gameObjectClasses(gameObjects: object): unknown[] {
  return Object.values(gameObjects);
}
