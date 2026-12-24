/**
 * The walk helper of the browser tests (`game/e2e/walk.ts`) on a runner that renders in software: its frames come further apart than the
 * helper's 200 ms patience, and one step is often drawn in a single frame. Both reds of develop on 05.12 came from reading such a runner
 * as a fault: a held step judged stuck before its first frame, and one drawn pose judged as legs that never lifted.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '../e2e/cdp';
import { CROSS_TWO_POSES_PX, FreeWalk, legsFault, legsInconclusive, legsNote } from '../e2e/walk';

const KEY: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** A page that draws a frame every `frameMs` and walks the held keys only on a frame, 24 art px of it; `shut` refuses a place, `cell` is the side of a tile there. */
function slowPage(frameMs: number, start: readonly [number, number], shut: (x: number, y: number) => boolean = () => false, cell = 64) {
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
      const nx = x + (dx / length) * 24;
      const ny = y + (dy / length) * 24;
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
  return { page: page as unknown as Page, pressed, tile: () => [Math.floor(x / cell), Math.floor(y / cell)] };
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
    const world = slowPage(300, [3 * 32 + 16, 10 * 32 + 16], () => false, 32);
    await walkTo(world, [3, 9]);
    expect(world.pressed).toEqual(['ArrowUp']);
    expect(world.tile()).toEqual([3, 9]);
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
