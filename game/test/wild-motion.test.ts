import { describe, expect, it } from 'vitest';
import { CARDS, LEAN_PACE, LEASH, WALK_TILES_PER_S, chase, leanOn, moving, restAt, viewDir, walkCap, type Chaser, type MotionCard } from '../src/wild-motion';

const FRAME_MS = 1000 / 60;

/** The kernel's interpolated place along a polyline of tile waypoints at `v` tiles a second, after `t` s; stays on the end. */
function along(way: readonly (readonly [number, number])[], v: number, t: number): [number, number] {
  let left = v * t;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]!;
    const b = way[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len) return [a[0] + ((b[0] - a[0]) * left) / len, a[1] + ((b[1] - a[1]) * left) / len];
    left -= len;
  }
  const end = way[way.length - 1]!;
  return [end[0], end[1]];
}

interface Report {
  leash: number;
  turnPerFrame: number;
  dSpeedUp: number;
  dSpeedDown: number;
  minRadius: number;
  final: Chaser;
  endGap: number;
}

function run(card: MotionCard, way: readonly (readonly [number, number])[], v: number, seconds = 6): Report {
  let s: Chaser | undefined;
  let leash = 0;
  let turn = 0;
  let up = 0;
  let down = 0;
  let minRadius = Infinity;
  let prev: Chaser | undefined;
  const n = Math.round((seconds * 1000) / FRAME_MS);
  for (let i = 0; i <= n; i++) {
    const target = along(way, v, (i * FRAME_MS) / 1000);
    s = chase(s, target, i === 0 ? 0 : FRAME_MS, card, v);
    leash = Math.max(leash, Math.hypot(s.at[0] - target[0], s.at[1] - target[1]));
    if (prev) {
      let dh = Math.abs(s.heading - prev.heading);
      if (dh > Math.PI) dh = 2 * Math.PI - dh;
      turn = Math.max(turn, dh);
      const ds = (s.speed - prev.speed) / (FRAME_MS / 1000);
      if (ds > 0) up = Math.max(up, ds);
      else down = Math.max(down, -ds);
      if (dh > 1e-4 && prev.speed > 0.4 && s.targetSpeed > 0.1) minRadius = Math.min(minRadius, (prev.speed * (FRAME_MS / 1000)) / dh);
    }
    prev = s;
  }
  const end = way[way.length - 1]!;
  return { leash, turnPerFrame: turn, dSpeedUp: up, dSpeedDown: down, minRadius, final: s!, endGap: Math.hypot(s!.at[0] - end[0], s!.at[1] - end[1]) };
}

const LCORNER: [number, number][] = [[0, 0], [5, 0], [5, 5]];
const BACK: [number, number][] = [[0, 0], [4, 0], [0, 0]];

describe('the wild motion chaser', () => {
  it("the roe's card sits in the game-feel bands at their gentlest end (manager, 16.12): ramp up 150-300 ms, ramp down 200-350 ms, turn 180-360 deg/s", () => {
    const roe = CARDS['core/roe']!;
    expect(roe.rampUpMs).toBe(300);
    expect(roe.rampDownMs).toBe(350);
    expect(roe.turnDegPerS).toBeGreaterThanOrEqual(180);
    expect(roe.turnDegPerS).toBeLessThanOrEqual(360);
  });
  for (const kind of Object.keys(CARDS)) {
    const card = CARDS[kind]!;
    const v = WALK_TILES_PER_S;
    describe(kind, () => {
      it('stays within the leash on an L-corner and on a reversal', () => {
        expect(run(card, LCORNER, v).leash).toBeLessThanOrEqual(LEASH + 1e-9);
        expect(run(card, BACK, v).leash).toBeLessThanOrEqual(LEASH + 1e-9);
      });
      it('turns no faster than the card, frame by frame', () => {
        const most = ((card.turnDegPerS * Math.PI) / 180) * (FRAME_MS / 1000);
        expect(run(card, LCORNER, v).turnPerFrame).toBeLessThanOrEqual(most + 1e-9);
        expect(run(card, BACK, v).turnPerFrame).toBeLessThanOrEqual(most + 1e-9);
      });
      it('changes speed no faster than the ramp', () => {
        const r = run(card, LCORNER, v);
        expect(r.dSpeedUp).toBeLessThanOrEqual(v / (card.rampUpMs / 1000) + 1e-6);
        expect(r.dSpeedDown).toBeLessThanOrEqual(v / (card.rampDownMs / 1000) + 1e-6);
      });
      it('ends at rest on the kernel place', () => {
        const r = run(card, LCORNER, v, 10);
        expect(r.endGap).toBeLessThan(0.02);
        expect(moving(r.final)).toBe(false);
      });
    });
  }

  it('rounds the corner, no tighter than the card', () => {
    const r = run(CARDS['core/roe']!, LCORNER, WALK_TILES_PER_S);
    expect(Number.isFinite(r.minRadius)).toBe(true);
    // no corner tighter than the card's radius while it moves (a 5% allowance for the speed changing within the frame)
    expect(r.minRadius).toBeGreaterThanOrEqual(CARDS['core/roe']!.radius * 0.95);
  });

  it('places the body on a jump of more than a tile, and on a long gap', () => {
    const card = CARDS['core/hare']!;
    let s = chase(undefined, [0, 0], 0, card);
    s = chase(s, [3, 0], FRAME_MS, card);
    expect(s.at).toEqual([3, 0]);
    expect(s.speed).toBe(0);
    s = chase(s, [3.05, 0], 400, card);
    expect(s.at).toEqual([3.05, 0]);
  });

  it('keeps a standing body standing', () => {
    const card = CARDS['core/sparrow']!;
    let s: Chaser = restAt([2, 2]);
    for (let i = 0; i < 120; i++) s = chase(s, [2, 2], FRAME_MS, card);
    expect(s.at).toEqual([2, 2]);
    expect(moving(s)).toBe(false);
  });
});

describe('the view of a heading', () => {
  it('follows the axis it points along and holds near a diagonal', () => {
    expect(viewDir(0)).toBe('right');
    expect(viewDir(Math.PI)).toBe('left');
    expect(viewDir(Math.PI / 2)).toBe('down');
    expect(viewDir(-Math.PI / 2)).toBe('up');
    // 45.5 degrees: the side it held keeps it, 44 degrees on the other side of the diagonal keeps the other
    expect(viewDir(0.79, 'right')).toBe('right');
    expect(viewDir(0.79, 'down')).toBe('down');
  });
  it('a reversal sweeps through the front or back view, never straight from one side to the other', () => {
    const seen: string[] = [];
    let last: ReturnType<typeof viewDir> | undefined;
    for (let a = 0; a <= 180; a += 5) {
      last = viewDir((a * Math.PI) / 180, last);
      if (seen[seen.length - 1] !== last) seen.push(last);
    }
    expect(seen).toEqual(['right', 'down', 'left']);
  });
});

describe('a body closes a lag without a surge', () => {
  // the kernel's speed steps from a one-tile think (1.25 tiles/s) to a two-tile think (2.5); the drawn body may run at most 20% over the new speed
  const step = (kind: string): number => {
    const card = CARDS[kind]!;
    let s: Chaser = restAt([0, 0]);
    let x = 0;
    let peak = 0;
    for (let ms = 0; ms < 6000; ms += 1000 / 30) {
      x += ((ms < 2000 ? 1.25 : 2.5) * 1000) / 30 / 1000;
      s = chase(s, [x, 0], 1000 / 30, card);
      if (ms > 2000) peak = Math.max(peak, s.speed);
    }
    return peak;
  };
  it.each(['core/roe', 'core/hare', 'core/wolf'])('%s never runs more than 20 percent over a target that steps from 1.25 to 2.5 tiles/s', (kind) => {
    expect(step(kind)).toBeLessThanOrEqual(2.5 * 1.2);
  });
  it('the roe, which lags most, still reaches the new speed', () => {
    const card = CARDS['core/roe']!;
    let s: Chaser = restAt([0, 0]);
    let x = 0;
    for (let ms = 0; ms < 8000; ms += 1000 / 30) {
      x += ((ms < 2000 ? 1.25 : 2.5) * 1000) / 30 / 1000;
      s = chase(s, [x, 0], 1000 / 30, card);
    }
    expect(s.speed).toBeGreaterThan(2.4);
    expect(Math.hypot(s.at[0] - x, s.at[1])).toBeLessThanOrEqual(LEASH);
  });
});

describe("a walk is never drawn faster than the kind's paws hold the ground", () => {
  // a two-tile think: 2 tiles in 800 ms = 2.5 tiles/s, whatever the walk step (the kernel moves whole tiles a think)
  const leg = (kind: string, seconds: number, cap: number | undefined) => {
    const card = CARDS[kind]!;
    let s: Chaser = restAt([0, 0]);
    let x = 0;
    let peak = 0;
    let lag = 0;
    for (let ms = 0; ms < seconds * 1000; ms += 1000 / 30) {
      x += 2.5 / 30;
      s = chase(s, [x, 0], 1000 / 30, card, undefined, cap);
      peak = Math.max(peak, s.speed);
      lag = Math.max(lag, Math.hypot(x - s.at[0], s.at[1]));
    }
    return { peak, lag };
  };

  it('the cap is the paw step times the pose cap over a tile: the roe 2.5 tiles/s (the two-tile think of the kernel), the wolf 2.93, a kind with no planted step none', () => {
    expect(walkCap('core/roe')).toBeCloseTo(160 / 64, 6);
    expect(walkCap('core/wolf')).toBeCloseTo(187.5 / 64, 6);
    expect(walkCap('core/hare')).toBeUndefined();
    expect(walkCap('core/sparrow')).toBeUndefined();
  });

  it.each(['core/roe', 'core/wolf'])('%s draws no faster than its cap on a two-tile think, and never strays past the leash', (kind) => {
    const cap = walkCap(kind)!;
    const { peak, lag } = leg(kind, 6, cap);
    expect(peak).toBeLessThanOrEqual(cap + 1e-9);
    expect(lag).toBeLessThanOrEqual(LEASH + 1e-9);
  });

  it("the roe's cap is the kernel's two-tile think, so on a long leg the leash is never reached and the body is never pinned to the kernel: its paws hold the ground the whole leg", () => {
    const card = CARDS['core/roe']!;
    const cap = walkCap('core/roe')!;
    expect(cap).toBeGreaterThanOrEqual(2.5 - 1e-9);
    let s: Chaser = restAt([0, 0]);
    let x = 0;
    let prev = 0;
    let worst = 0;
    for (let ms = 0; ms < 8000; ms += 1000 / 30) {
      x += 2.5 / 30;
      s = chase(s, [x, 0], 1000 / 30, card, undefined, cap);
      const drawn = (s.at[0] - prev) * 30;
      prev = s.at[0];
      worst = Math.max(worst, x - s.at[0]);
      expect(drawn).toBeLessThanOrEqual(cap + 1e-6);
    }
    expect(worst).toBeLessThan(LEASH - 0.02);
  });

  it('with no cap the same body runs at the target speed (a run is not held to the paws)', () => {
    expect(leg('core/roe', 6, undefined).peak).toBeGreaterThan(walkCap('core/roe')! + 0.1);
  });
});

describe('a body shifts to its place before the trunk', () => {
  it('goes there at its own slow pace, stands on it, and comes back the same way; one first shown stands there at once', () => {
    const lean = [-0.3, 0.4] as const;
    expect(leanOn(undefined, lean, 0)).toEqual([-0.3, 0.4]);
    let at: [number, number] = [0, 0];
    let ms = 0;
    for (; Math.hypot(lean[0] - at[0], lean[1] - at[1]) > 0; ms += 20) {
      const next = leanOn(at, lean, 20);
      expect(Math.hypot(next[0] - at[0], next[1] - at[1])).toBeLessThanOrEqual((LEAN_PACE * 20) / 1000 + 1e-9);
      at = next;
      expect(ms).toBeLessThan(2000);
    }
    expect(at).toEqual([-0.3, 0.4]);
    expect(ms).toBeGreaterThanOrEqual(500 / LEAN_PACE - 20);
    expect(leanOn(at, [0, 0], 5000)).toEqual([0, 0]);
    expect(leanOn(at, [0, 0], 0)).toEqual(at);
    expect(LEAN_PACE).toBeLessThan(WALK_TILES_PER_S / 2);
  });
});
