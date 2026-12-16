/** The depth-write guard (game/src/depth-guard.ts): a write of the held value queues no sort, a real change does, and a Phaser bump sends the next builder back to the engine's source. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUARDED_FOR, guardDepth } from '../src/depth-guard';

/** A class shaped like Phaser's Depth mixin: a `_depth` and an accessor that queues a sort on its list. */
function fakeClass() {
  const queued = { n: 0 };
  class Thing {
    _depth = 0;
    displayList = { queueDepthSort: () => queued.n++ };
  }
  Object.defineProperty(Thing.prototype, 'depth', {
    get(this: Thing) {
      return this._depth;
    },
    set(this: Thing, value: number) {
      this.displayList.queueDepthSort();
      this._depth = value;
    },
    configurable: true,
  });
  return { Thing, queued };
}

describe('the depth-write guard', () => {
  it('queues no sort for the value already held, and one for a change', () => {
    const { Thing, queued } = fakeClass();
    const guard = guardDepth(GUARDED_FOR, [Thing]);
    const t = new Thing();
    (t as unknown as { depth: number }).depth = 0;
    expect(queued.n).toBe(0);
    (t as unknown as { depth: number }).depth = 5;
    (t as unknown as { depth: number }).depth = 5;
    expect(queued.n).toBe(1);
    expect(t._depth).toBe(5);
    expect(guard).toMatchObject({ patched: 1, writes: 3, skipped: 2 });
  });

  it('leaves Phaser alone when off, for another version, or when patched twice', () => {
    const a = fakeClass();
    guardDepth(GUARDED_FOR, [a.Thing], true);
    const off = new a.Thing();
    (off as unknown as { depth: number }).depth = 0;
    expect(a.queued.n).toBe(1);
    const b = fakeClass();
    expect(guardDepth('4.3.0', [b.Thing]).patched).toBe(0);
    const c = fakeClass();
    guardDepth(GUARDED_FOR, [c.Thing]);
    expect(guardDepth(GUARDED_FOR, [c.Thing]).patched).toBe(0);
  });

  it('is written for the Phaser the repo runs, and that Phaser still queues in the setter and sorts stably', () => {
    const phaser = createRequire(import.meta.url).resolve('phaser/package.json');
    const root = dirname(phaser);
    expect(JSON.parse(readFileSync(phaser, 'utf8')).version).toBe(GUARDED_FOR);
    const depth = readFileSync(join(root, 'src/gameobjects/components/Depth.js'), 'utf8');
    expect(depth).toMatch(/set: function \(value\)[\s\S]*queueDepthSort\(\);[\s\S]*this\._depth = value;/);
    const list = readFileSync(join(root, 'src/gameobjects/DisplayList.js'), 'utf8');
    expect(list).toMatch(/StableSort\(this\.list, this\.sortByDepth\)/);
    expect(list).toMatch(/addChildCallback[\s\S]*queueDepthSort/);
  });
});
