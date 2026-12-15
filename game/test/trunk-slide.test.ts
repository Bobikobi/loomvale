import { describe, expect, test } from 'vitest';

import { STEP_MS } from '../src/config';
import { FIGURE_ART_H } from '../src/contact';
import { ART_PX, BODY_BOX, type Disc, type Open, Walker, boxFree, walkRoundPiece } from '../src/walking';

type Point = readonly [number, number];

// Calculate the expectation independently of the resolver.
const footRadius = FIGURE_ART_H / 8;
const trunk = { x: 320, y: 320, r: 9 };
const expanded = trunk.r + footRadius;
const clear: Open = () => true;
const clocks = [[16], [16, 17, 18, 15]];
const orientations = [1, -1];
const msFor = (reach: number) => reach * STEP_MS / ART_PX;

function at(x: number, y: number): Walker {
  const walker = new Walker();
  walker.x = x;
  walker.y = y;
  return walker;
}

function probe(b: number): string {
  return `inset from authored edge ${trunk.r - b} px, from expanded edge ${expanded - b} px`;
}

const clearance = (walker: Walker, disc: Disc) => Math.hypot(walker.x - disc.x, walker.y - disc.y) - disc.r - footRadius;

describe('swept round-foot contact', () => {
  test.each(orientations.flatMap((side) => [1, 2, 3, 4, 5, 6].map((k) => ({ side, k }))))('the authored edge, $k px in, side $side', ({ side, k }) => {
    const b = trunk.r - k;
    const contactX = trunk.x - Math.sqrt(expanded ** 2 - b ** 2);
    const y = trunk.y + side * b;
    const walker = at(286, y);
    while (walker.x < contactX - 6) {
      const x = walker.x;
      walker.frame([1, 0], msFor(3), STEP_MS, clear, [trunk]);
      expect(walker.x, probe(b)).toBeCloseTo(x + 3, 8);
      expect(walker.y).toBe(y);
    }
    const reach = contactX - walker.x + 2;
    walker.frame([1, 0], msFor(reach), STEP_MS, clear, [trunk]);
    const glancing = k <= 4;
    const expectedForward = glancing ? 2 * (b / expanded) ** 2 : 0;
    const expectedSide = glancing ? 2 * (b / expanded) * Math.sqrt(1 - (b / expanded) ** 2) : 2;
    expect(walker.x, probe(b)).toBeCloseTo(contactX + expectedForward, 8);
    expect(walker.y, probe(b)).toBeCloseTo(y + side * expectedSide, 8);
    for (const clock of clocks) {
      const held = at(286, y);
      for (let i = 0; i < 100 && held.x < 350; i++) {
        held.frame([1, 0], clock[i % clock.length]!, STEP_MS, clear, [trunk]);
        expect(held.moving, probe(b)).toBe(true);
        expect(clearance(held, trunk)).toBeGreaterThanOrEqual(-1e-6);
      }
      expect(held.x).toBeGreaterThanOrEqual(350);
    }
  });

  test.each([1, 2, 3, 4, 5, 6])('an approach %i px inside the expanded edge slides', (k) => {
    const b = expanded - k;
    const contactX = trunk.x - Math.sqrt(expanded ** 2 - b ** 2);
    const y = trunk.y - b;
    const walker = at(contactX - 1, y);
    walker.frame([1, 0], msFor(3), STEP_MS, clear, [trunk]);
    expect(walker.x, probe(b)).toBeCloseTo(contactX + 2 * (b / expanded) ** 2, 8);
    expect(walker.y, probe(b)).toBeLessThan(y);
  });

  test('a true head-on hit spends only the budget after contact on its clockwise detour', () => {
    const walker = at(trunk.x - expanded - 1, trunk.y);
    walker.frame([1, 0], msFor(4), STEP_MS, clear, [trunk]);
    expect(walker.x).toBeCloseTo(trunk.x - expanded, 8);
    expect(walker.y).toBeCloseTo(trunk.y + 3, 8);
    expect(walker.walked).toBeCloseTo(4, 8);
  });

  test.each([{ gap: 20, pass: true }, { gap: 2 * footRadius - 2, pass: false }])('two trunks leave a $gap px gap', ({ gap, pass }) => {
    const half = trunk.r + gap / 2;
    const discs = [{ ...trunk, x: trunk.x - half }, { ...trunk, x: trunk.x + half }];
    for (const x of [320, 323]) for (const clock of clocks) {
      const north = at(x, 365);
      const reverse = at(x, 365);
      for (let i = 0; i < 80 && north.y > 298; i++) {
        const ms = clock[i % clock.length]!;
        expect(north.frame([0, -1], ms, STEP_MS, clear, discs)).toEqual(reverse.frame([0, -1], ms, STEP_MS, clear, [...discs].reverse()));
        expect([north.x, north.y]).toEqual([reverse.x, reverse.y]);
        for (const disc of discs) expect(clearance(north, disc)).toBeGreaterThanOrEqual(-1e-6);
        if (pass) expect(north.moving).toBe(true);
      }
      if (pass) {
        expect(north.y).toBeLessThan(300);
        expect(north.x).toBeGreaterThanOrEqual(320 - half + expanded - 1e-6);
        expect(north.x).toBeLessThanOrEqual(320 + half - expanded + 1e-6);
      } else {
        expect(north.y).toBeGreaterThan(320);
        expect(north.moving).toBe(false);
      }
    }
  });

  const face = Array.from({ length: 97 }, (_, i) => ({ x: 272 + i, y: 320, r: 0.5 }));
  test.each([1, 10])('a 2 px normal probe reaches a face with %i px disc spacing and stops there', (spacing) => {
    const chain = face.filter(({ x }) => (x - 320) % spacing === 0);
    for (const discs of [chain, [...chain].reverse()]) {
      const walker = at(320, 310);
      walker.frame([0, 1], msFor(2), STEP_MS, clear, discs);
      expect(walker.x).toBe(320);
      expect(walker.y).toBeCloseTo(320 - face[0]!.r - footRadius, 8);
    }
  });

  test('a diagonal drive follows the exposed face without going through its seams', () => {
    for (const discs of [face, [...face].reverse()]) for (const clock of clocks) {
      const walker = at(320, 310);
      for (let i = 0; i < 30 && walker.x < 355; i++) {
        walker.frame([1, 1], clock[i % clock.length]!, STEP_MS, clear, discs);
        expect(walker.y).toBeLessThan(312);
        for (const disc of discs) expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
      }
      expect(walker.x).toBeGreaterThanOrEqual(355);
    }
  });

  test('a thin disc catches a swept chord whose ends are both clear', () => {
    const disc = { x: 320, y: 320, r: 0.5 };
    const y = disc.y - (disc.r + footRadius - 0.25);
    const walker = at(316, y);
    expect(clearance(walker, disc)).toBeGreaterThan(0);
    expect(clearance(at(324, y), disc)).toBeGreaterThan(0);
    walker.frame([1, 0], msFor(8), STEP_MS, clear, [disc]);
    expect(walker.y).toBeLessThan(y);
    expect(walker.x).toBeLessThan(324);
  });

  test('a chain beside a refused tile edge still has a legal along-face tangent', () => {
    const wall: Open = (_x, y) => y >= 5;
    const discs = face.map((disc) => ({ ...disc, y: disc.y + 18 }));
    const walker = at(320, 328);
    for (let i = 0; i < 32 && walker.x < 355; i++) {
      walker.frame([1, 1], 16, STEP_MS, wall, discs);
      expect(boxFree(walker.x, walker.y, wall, discs)).toBe(true);
    }
    expect(walker.x).toBeGreaterThanOrEqual(355);
  });

  test('a spawn overlap can escape without deepening it or entering a second disc', () => {
    const second = { ...trunk, x: trunk.x + expanded + 3 };
    const walker = at(trunk.x + 1, trunk.y);
    const before = clearance(walker, trunk);
    walker.frame([-1, 0], msFor(8), STEP_MS, clear, [trunk, second]);
    expect(clearance(walker, trunk)).toBeGreaterThanOrEqual(before);
    expect(clearance(walker, second)).toBeGreaterThanOrEqual(-1e-6);
    for (let i = 0; i < 24; i++) walker.frame([0, -1], 16, STEP_MS, clear, [trunk, second]);
    expect(clearance(walker, trunk)).toBeGreaterThan(0);
  });

  test.each([{ startY: 317, side: [4, 5] }, { startY: 315, side: [5, 4] }])('reports the centre crossing order, preferring X at a tie from y=$startY', ({ startY, side }) => {
    const walker = at(315, startY);
    expect(walker.frame([1, 1], msFor(7 * Math.SQRT2), STEP_MS, clear, [{ ...trunk, x: 500 }])).toEqual([side, [5, 5]]);
  });

  test('a tangent is clipped at a refused tile corner and reports only accepted crossings', () => {
    const wall: Open = (x, y) => x !== 5 || y !== 4;
    const disc = { x: 316, y: 320, r: 9 };
    const walker = at(305, 320 - Math.sqrt(expanded ** 2 - 11 ** 2));
    expect(boxFree(walker.x, walker.y, wall, [])).toBe(true);
    const start: Point = [walker.x, walker.y];
    const path: Point[] = [start];
    walkRoundPiece(start, [8, 0], wall, [disc], (p) => path.push(p));
    expect(path).toHaveLength(3);
    let walked = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1]!;
      const [endX, endY] = path[i]!;
      const dx = endX - x;
      const dy = endY - y;
      walked += Math.hypot(dx, dy);
      const nearest = Math.max(0, Math.min(1, ((disc.x - x) * dx + (disc.y - y) * dy) / (dx * dx + dy * dy)));
      expect(Math.hypot(x + dx * nearest - disc.x, y + dy * nearest - disc.y)).toBeGreaterThanOrEqual(expanded - 1e-6);
    }
    expect(walked).toBeLessThanOrEqual(8);
    const reports = walker.frame([1, 0], msFor(8), STEP_MS, wall, [disc]);
    expect(walker.walked).toBeCloseTo(walked, 8);
    expect(walker.x).toBe(5 * ART_PX - BODY_BOX.w / 2);
    expect(walker.y).toBeLessThan(disc.y - Math.sqrt(expanded ** 2 - 11 ** 2));
    expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
    expect(reports).toEqual([]);
  });
});
