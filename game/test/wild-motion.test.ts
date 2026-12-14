import { describe, expect, it } from 'vitest';
import { CARDS, LEASH, WALK_TILES_PER_S, chase, moving, restAt, viewDir, type Chaser, type MotionCard } from '../src/wild-motion';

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
  for (const kind of Object.keys(CARDS)) {
    const card = CARDS[kind]!;
    const v = kind === 'core/hare' || kind === 'core/roe' || kind === 'core/wolf' ? WALK_TILES_PER_S : WALK_TILES_PER_S;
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
