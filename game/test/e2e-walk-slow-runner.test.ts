/**
 * The walk helper of the browser tests (`game/e2e/walk.ts`) on a runner that renders in software: its frames come further apart than the
 * helper's 200 ms patience, and one step is often drawn in a single frame. Both reds of develop on 05.12 came from reading such a runner
 * as a fault: a held step judged stuck before its first frame, and one drawn pose judged as legs that never lifted.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '../e2e/cdp';
import { BEFORE_PELLS_DOOR, CROSS_TWO_POSES_PX, FreeWalk, legsFault, legsInconclusive, legsNote } from '../e2e/walk';

const KEY: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/**
 * A page that draws a frame every `frameMs` and walks the held keys only on a frame, `stride` art px of it; `shut` refuses a place, `cell` is the side
 * of a tile there.
 */
function slowPage(frameMs: number, start: readonly [number, number], shut: (x: number, y: number) => boolean = () => false, stride = 24, cell = 64) {
  const t0 = Date.now();
  const held = new Set<string>();
  const pressed: string[] = [];
  let [x, y] = start;
  let drawn = 0;
  let want: [number, number] = [-1, -1];
  let done = false;
  const draw = () => {
    for (const due = Math.floor((Date.now() - t0) / frameMs); drawn < due; drawn++) {
      const [dx, dy] = [...held].reduce(([a, b], k) => [a + KEY[k]![0], b + KEY[k]![1]], [0, 0]);
      const length = Math.hypot(dx, dy);
      if (done || length === 0) continue;
      const nx = x + (dx / length) * stride;
      const ny = y + (dy / length) * stride;
      if (!shut(nx, y)) x = nx;
      if (!shut(x, ny)) y = ny;
      done = Math.floor(x / cell) === want[0] && Math.floor(y / cell) === want[1];
    }
  };
  const page = {
    async eval(expr: string) {
      draw();
      const until = /__walk\.until\(\[(\d+), (\d+)\]/.exec(expr);
      if (until) [want, done] = [[Number(until[1]), Number(until[2])], false];
      if (expr === 'window.__walk.now()') return { feet: [x, y], tile: [Math.floor(x / cell), Math.floor(y / cell)], cell, stop: false, why: {}, drawn };
      if (expr === 'window.__walk.done()') return done;
      return undefined;
    },
    async key(code: string, type: 'keyDown' | 'keyUp') {
      draw();
      if (type === 'keyUp') held.delete(code);
      else {
        held.add(code);
        pressed.push(code);
      }
    },
  };
  return { page: page as unknown as Page, pressed, held: () => held.size, tile: () => [Math.floor(x / cell), Math.floor(y / cell)] };
}

async function walkTo(world: ReturnType<typeof slowPage>, tile: readonly [number, number]) {
  const walk = new FreeWalk(world.page, false).holdTo(tile, 'the tile above');
  await vi.advanceTimersByTimeAsync(9000);
  await walk;
}

describe('a held step on a slow runner', () => {
  afterEach(() => vi.useRealTimers());

  it('pushes only the way it was asked while the first frame is still on its way', async () => {
    vi.useFakeTimers();
    // the feet right of the tile's middle (352), and a frame every 300 ms
    const world = slowPage(300, [366, 480]);
    await walkTo(world, [5, 6]);
    expect(world.pressed).toEqual(['ArrowUp']);
    expect(world.tile()).toEqual([5, 6]);
  });

  it('still steers round the bark when drawn frames pass and the feet do not move', async () => {
    vi.useFakeTimers();
    // a trunk's corner: no way up while the feet are right of 356
    const world = slowPage(300, [366, 480], (x, y) => y < 480 && x > 356);
    await walkTo(world, [5, 6]);
    expect(world.pressed).toContain('ArrowLeft');
    expect(world.tile()).toEqual([5, 6]);
  });

  it('walks up from the door of a house whose tiles are half the valley\'s, and not back out of it', async () => {
    vi.useFakeTimers();
    // Pell's way in, 3,10, at 32 art px a tile: read at 64, the tile above lies below the feet
    const world = slowPage(300, [3 * 32 + 16, 10 * 32 + 16], () => false, 24, 32);
    await walkTo(world, [3, 9]);
    expect(world.pressed).toEqual(['ArrowUp']);
    expect(world.tile()).toEqual([3, 9]);
  });
});

describe('the walk back to the door of Pell\'s shop on a phone', () => {
  afterEach(() => vi.useRealTimers());

  /** Pell's floor at 32 art px a cell, a thumb on the stick, and a page that answers a call on its next drawn frame: whether a walk from `from`, in the cell before the counter, to `tile` takes her out. */
  async function walksOut(frameMs: number, from: readonly [number, number], tile: readonly [number, number]): Promise<{ out: boolean; there: boolean }> {
    vi.useFakeTimers();
    const C = 32;
    let [x, y] = from;
    let stick: [number, number] = [0, 0];
    let want: readonly [number, number] | undefined;
    let done = false;
    let out = false;
    let drawn = 0;
    const waiting: (() => void)[] = [];
    const at = () => [Math.floor(x / C), Math.floor(y / C)] as [number, number];
    const frames = setInterval(() => {
      drawn++;
      const length = Math.hypot(...stick);
      if (length > 0 && !out) {
        const reach = Math.min(C, 0.176 * frameMs) / length;
        x = Math.max(0, x + stick[0] * reach);
        y = Math.min(11 * C - 1, Math.max(8 * C, y + stick[1] * reach));
        // the room's own rule: on the way in with the stick down, she leaves
        if (stick[1] > 0 && at().join() === '3,10') out = true;
      }
      if (want && at().join() === want.join()) {
        want = undefined;
        done = true;
        stick = [0, 0];
      }
      for (const answer of waiting.splice(0)) answer();
    }, frameMs);
    const drawnNext = () => new Promise<void>((ok) => waiting.push(ok));
    const page = {
      async eval(expr: string) {
        await drawnNext();
        if (expr.includes('__walk.until(')) [want, done] = [tile, false];
        if (expr === 'window.__walk.now()') return { feet: [x, y], tile: at(), cell: C, stop: false, why: {}, drawn };
        if (expr === 'window.__walk.done()') return done;
        if (expr.includes('innerHeight')) return { x: 170, y: 200 };
        return undefined;
      },
      async send(_: string, { touchPoints: [p] }: { touchPoints: { x: number; y: number }[] }) {
        await drawnNext();
        stick = p ? [Math.round((p.x - 170) / 40), Math.round((p.y - 200) / 40)] : [0, 0];
      },
    } as unknown as Page;
    const walked = new FreeWalk(page, true).holdTo(tile, 'the door').then(() => true, () => false);
    await vi.advanceTimersByTimeAsync(15_000);
    clearInterval(frames);
    return { out, there: (await walked) && !out };
  }

  it('ends on the runner two cells over the way in at any frame time; steered to the cell just over it, a push that lands late takes her out', async () => {
    const over: string[] = [];
    // the middle of the cell, and its near corner, where a walk up from the door lets go
    for (const from of [[176, 272], [162, 285], [162, 262]] as const) for (let ms = 20; ms <= 400; ms += 20) {
      if ((await walksOut(ms, from, [3, 9])).out) over.push(`${from.join()} at ${ms} ms`);
      expect(await walksOut(ms, from, BEFORE_PELLS_DOOR), `from ${from.join()}, ${ms} ms a frame`).toEqual({ out: false, there: true });
    }
    expect(over.length).toBeGreaterThan(0);
  });
});

describe('a drawn wall across the step', () => {
  afterEach(() => vi.useRealTimers());

  /** Row 7 is shut from tile -1 to 11, so the tile under the feet's own is a long way round; the body walks 6 px every 40 ms (150 px/s) and slides along the wall while a key is held. */
  function walledPage() {
    const shutTile = (x: number, y: number) => y === 7 && x >= -1 && x <= 11;
    const world = slowPage(40, [352, 430], (x, y) => [-14, 13].some((dx) => [-8, 7].some((dy) => shutTile(Math.floor((x + dx) / 64), Math.floor((y + dy) / 64)))), 6);
    const seenHeld: number[] = [];
    const page = world.page as unknown as { eval(expr: string): Promise<unknown> };
    const plain = page.eval.bind(page);
    page.eval = async (expr) => {
      if (!expr.includes('kitFeet')) return plain(expr);
      seenHeld.push(world.held());
      const { feet } = (await plain('window.__walk.now()')) as { feet: [number, number] };
      const open: Record<string, boolean> = {};
      // the page answers for the tiles it is asked about, so many round the feet
      const n = Number(/y = ty - (\d+)/.exec(expr)![1]);
      const [tx, ty] = [Math.floor(feet[0] / 64), Math.floor(feet[1] / 64)];
      for (let y = ty - n; y <= ty + n; y++) for (let x = tx - n; x <= tx + n; x++) open[`${x},${y}`] = !shutTile(x, y);
      return { f: feet, open, discs: [] };
    };
    return { world, seenHeld };
  }

  it('is walked round by a held walk, with nothing held while the way is searched: the body slid along the wall meanwhile (the painted nightlies of 22.12.2026)', async () => {
    vi.useFakeTimers();
    const { world, seenHeld } = walledPage();
    const settled = new FreeWalk(world.page, false).holdTo([5, 8], 'the tile below the wall').then(() => undefined, (e: Error) => e);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await settled).toBeUndefined();
    expect(world.tile()).toEqual([5, 8]);
    expect(seenHeld).toEqual([0]);
  });

  it('is told to the planner of a road within a few seconds, not walked round', async () => {
    vi.useFakeTimers();
    const { world, seenHeld } = walledPage();
    const step = new FreeWalk(world.page, false).holdStep([5, 8], 'the tile below the wall');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await step).toBe(false);
    expect(world.tile()).toEqual([5, 6]);
    expect(world.held()).toBe(0);
    expect(seenHeld).toEqual([0]);
  });
});

describe('the legs over the four walks', () => {
  const walks = (...poses: number[][]) => (['left', 'right', 'up', 'down'] as const).map((dir, i) => ({ dir, poses: poses[i]! }));

  it('takes pose 1 drawn alone for a walking pose: no sheet of today rests on it', () => {
    expect(legsFault(walks([3], [0], [7], [1]))).toBeUndefined();
  });

  it('fails walks that only ever drew one pose', () => {
    expect(legsFault(walks([1], [1], [1], [1]))).toBe('the legs never changed over the four walks: every frame drawn was 1');
  });

  it('fails a walk that drew four frames of one pose', () => {
    expect(legsFault(walks([3], [0], [2, 2, 2, 2], [5]))).toBe('stepping up never lifted a leg: frame 2 in 4 drawn');
  });

  describe('judged by the ground of one walk, not by the count of frames or the wall time (CI 19.12: "frame 1 in 4 drawn" on a slow runner)', () => {
    const grounds = (up: { poses: number[]; px: number }[]) => [
      { dir: 'left' as const, poses: [3], px: 40 }, { dir: 'right' as const, poses: [0], px: 40 },
      ...up.map((u) => ({ dir: 'up' as const, ...u })), { dir: 'down' as const, poses: [5], px: 40 },
    ];

    it('does not judge four frames of one pose drawn over little ground, however long they took', () => {
      expect(legsInconclusive({ dir: 'up', poses: [1, 1, 1, 1], px: CROSS_TWO_POSES_PX - 1 })).toBe(true);
      // wall time is not in the walk at all: much time with little ground is the same walk
      expect(legsFault(grounds([{ poses: [1, 1, 1, 1], px: 8 }, { poses: [2, 3], px: 20 }]))).toBeUndefined();
    });

    it('fails a leg that never lifts over the ground of two poses in one walk', () => {
      expect(legsFault(grounds([{ poses: [1, 1, 1, 1], px: CROSS_TWO_POSES_PX }]))).toBe(`stepping up never lifted a leg: frame 1 in 4 drawn over ${CROSS_TWO_POSES_PX.toFixed(1)} px`);
      expect(legsFault(grounds([{ poses: [2, 2, 2, 2, 2, 2], px: 64 }]))).toContain('never lifted a leg');
      expect(legsInconclusive({ dir: 'up', poses: [1, 1, 1, 1], px: 64 })).toBe(false);
    });

    it('does not add short walks up: three walks of one pose over 12 px each are no fault and one line', () => {
      const three = [0, 1, 2].map(() => ({ poses: [1, 1, 1, 1], px: 12 }));
      expect(legsFault(grounds(three))).toBeUndefined();
      expect(legsNote(grounds(three))).toBe('legs: inconclusive (not a fault): up 4 frame(s) over 12.0 px, 4 frame(s) over 12.0 px, 4 frame(s) over 12.0 px; two poses need 30 px in one walk');
    });

    it('CI 20.12: one frame a step, no ground, five walks a direction is no fault and one line', () => {
      const walks = (['left', 'right', 'up', 'down'] as const).flatMap((dir) => [0, 1, 2, 3, 4].map(() => ({ dir, poses: [3], px: 0 })));
      expect(legsFault(walks)).toBeUndefined();
      expect(legsNote(walks)?.split('\n')).toHaveLength(1);
      expect(legsNote(walks)).toContain('left 1 frame(s) over 0.0 px, 1 frame(s) over 0.0 px');
      // the same single frame in every direction but with four frames drawn in all is a leg that never changed
      expect(legsFault([{ dir: 'left', poses: [3, 3], px: 0 }, { dir: 'right', poses: [3, 3], px: 0 }, { dir: 'up', poses: [3], px: 0 }, { dir: 'down', poses: [3], px: 0 }])).toContain('never changed');
    });

    it('is not inconclusive when two poses were drawn, however short the walk', () => {
      expect(legsInconclusive({ dir: 'up', poses: [1, 2], px: 4 })).toBe(false);
    });
  });
});
