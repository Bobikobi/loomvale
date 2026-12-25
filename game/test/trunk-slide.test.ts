import { describe, expect, test } from 'vitest';

import { STEP_MS } from '../src/config';
import { FIGURE_ART_H } from '../src/contact';
import { ART_PX, BODY_BOX, type Disc, type Open, Walker, boxFree, walkRoundPiece } from '../src/walking';

type Point = readonly [number, number];

// Calculate the expectation independently of the resolver.
const footRadius = FIGURE_ART_H / 8;
// A face disc (r 0.5) is met by the old 28 x 16 box, not by the round foot: the sole bar of the painted faces was drawn for it.
const boxHalf = [BODY_BOX.w / 2, BODY_BOX.h / 2] as const;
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

const clearance = (walker: Walker, disc: Disc) => disc.r === 0.5
  ? Math.max(Math.abs(walker.x - disc.x) - boxHalf[0] - disc.r, Math.abs(walker.y - disc.y) - boxHalf[1] - disc.r)
  : Math.hypot(walker.x - disc.x, walker.y - disc.y) - disc.r - footRadius;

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
    const expectedSide = glancing ? 2 * (b / expanded) * Math.sqrt(1 - (b / expanded) ** 2) : 1; // head-on: half of what is left goes across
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
    expect(walker.y).toBeCloseTo(trunk.y + 1.5, 8);
    expect(walker.walked).toBeCloseTo(2.5, 8);
  });

  test('no frame crosses the held way faster than half the pace: head-on at a foot, and eased past a tile corner', () => {
    const most = (walker: Walker, open: Open, discs: readonly Disc[]) => {
      let across = 0;
      for (let i = 0; i < 200; i++) {
        const y = walker.y;
        walker.frame([1, 0], msFor(3), STEP_MS, open, discs);
        across = Math.max(across, Math.abs(walker.y - y));
      }
      return across;
    };
    const headOn = at(286, trunk.y);
    expect(most(headOn, clear, [trunk])).toBeLessThanOrEqual(1.51);
    expect(headOn.x).toBeGreaterThan(350);
    // the box laps a blocked tile of the row above, and a foot stands somewhere in the land
    const eased = at(370, 5 * ART_PX + 2);
    expect(most(eased, (x, y) => !(x === 6 && y === 4), [trunk])).toBeLessThanOrEqual(1.51);
    expect(eased.y).toBeGreaterThanOrEqual(5 * ART_PX + 8);
    expect(eased.x).toBeGreaterThan(450);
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
      const walker = at(320, 320 - face[0]!.r - boxHalf[1] - 1);
      walker.frame([0, 1], msFor(2), STEP_MS, clear, discs);
      expect(walker.x).toBe(320);
      expect(walker.y).toBeCloseTo(320 - face[0]!.r - boxHalf[1], 8);
    }
  });

  test('a diagonal drive follows the exposed face without going through its seams', () => {
    for (const discs of [face, [...face].reverse()]) for (const clock of clocks) {
      const walker = at(320, 320 - 0.5 - boxHalf[1] - 1);
      for (let i = 0; i < 30 && walker.x < 355; i++) {
        walker.frame([1, 1], clock[i % clock.length]!, STEP_MS, clear, discs);
        expect(walker.y).toBeLessThan(320 - 0.5 - boxHalf[1] + 1);
        for (const disc of discs) expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
      }
      expect(walker.x).toBeGreaterThanOrEqual(355);
    }
  });

  // A chain's discs each tilt their own normal off the wall's; a drive near the wall's normal slid on a smooth wall but stalled in the dents (SDK review of #1406).
  const chainDrives = [5, 10, 16, 25].flatMap((spacing) => [5, 10, 20, 35].map((lean) => ({ spacing, lean })));
  const driveAlong = ({ spacing, lean }: { spacing: number; lean: number }): void => {
    const chain = Array.from({ length: 41 }, (_, i) => ({ x: 120 + i * spacing, y: 320, r: 0.5 }));
    const input: [number, number] = [Math.sin((lean * Math.PI) / 180), Math.cos((lean * Math.PI) / 180)];
    for (const discs of [chain, [...chain].reverse()]) for (const clock of clocks) {
      const walker = at(140, 300);
      let back = 0;
      let last = 0;
      for (let i = 0; i < 400 && walker.x < 140 + 60; i++) {
        walker.frame(input, clock[i % clock.length]!, STEP_MS, clear, discs);
        for (const disc of discs) expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
        if (walker.x < last - 1e-6) back++;
        last = walker.x;
      }
      expect(walker.x).toBeGreaterThanOrEqual(140 + 60);
      expect(back).toBe(0);
    }
  };
  // Held back (DECISIONS 2026-12-16, face shove): a lean of 10 degrees, or of 5 on a chain of 10 px spacing or more, still turns back a frame at a dent, as develop's slip does.
  const dented = ({ spacing, lean }: { spacing: number; lean: number }): boolean => lean === 10 || (lean === 5 && spacing >= 10);
  test.each(chainDrives.filter((d) => !dented(d)))('a drive $lean degrees off the normal slides along a face of $spacing px disc spacing without trembling', driveAlong);
  test.skip.each(chainDrives.filter(dented))('a drive $lean degrees off the normal slides along a face of $spacing px disc spacing without trembling', driveAlong);

  // Still skipped (DECISIONS 2026-12-16, face shove): develop's face code slips the body sideways past a thin disc when a head-on push-out gains nothing, by design (a hard wall there cut 156 terrace walks short, bar 11), so a head-on hold does not stand still.
  test.skip('a head-on hold on a face of 10 px disc spacing stands still and never shifts sideways', () => {
    const chain = Array.from({ length: 41 }, (_, i) => ({ x: 120 + i * 10, y: 320, r: 0.5 }));
    for (const x of [300, 305, 310]) {
      const walker = at(x, 300);
      for (let i = 0; i < 120; i++) {
        walker.frame([0, 1], 16, STEP_MS, clear, chain);
        expect(Math.abs(walker.x - x)).toBeLessThan(0.5);
      }
    }
  });

  // Develop-parity fixtures for the faces (the hard-wall fixtures above are skipped): a chain of faces is met as develop meets it, and the round foot's trunks keep their clearance beside it.
  test.each(chainDrives)('a drive $lean degrees off the normal along a face of $spacing px disc spacing never overlaps the box and turns back at most twice (develop: 2)', ({ spacing, lean }) => {
    const chain = Array.from({ length: 41 }, (_, i) => ({ x: 120 + i * spacing, y: 320, r: 0.5 }));
    const input: [number, number] = [Math.sin((lean * Math.PI) / 180), Math.cos((lean * Math.PI) / 180)];
    for (const discs of [chain, [...chain].reverse()]) for (const clock of clocks) {
      const walker = at(140, 300);
      let back = 0;
      let last = 0;
      for (let i = 0; i < 400 && walker.x < 140 + 60; i++) {
        walker.frame(input, clock[i % clock.length]!, STEP_MS, clear, discs);
        for (const disc of discs) expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
        if (walker.x < last - 1e-6) back++;
        last = walker.x;
      }
      expect(back).toBeLessThanOrEqual(2);
    }
  });

  test('a shove or push-out beside a face never ends on a trunk foot', () => {
    const beside = { x: 360, y: 322, r: 9 };
    const faces = Array.from({ length: 21 }, (_, i) => ({ x: 300 + i * 6, y: 326, r: 0.5 }));
    for (const discs of [[beside, ...faces], [...faces, beside]]) for (const deg of [0, 20, 45, 70, 90, 110, 135, 160, 180]) for (const x of [326, 340, 352, 372, 380]) for (const y of [296, 308]) {
      if (Math.hypot(x - beside.x, y - beside.y) < beside.r + footRadius + 0.5) continue;
      const walker = at(x, y);
      const input: [number, number] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      for (let i = 0; i < 90; i++) {
        walker.frame(input, 16, STEP_MS, clear, discs);
        expect(clearance(walker, beside), `from ${x},${y} at ${deg} degrees, frame ${i}`).toBeGreaterThanOrEqual(-1e-6);
      }
    }
  });

  test('a foot held into the corner of two chain pieces stands there and never alternates between them', () => {
    // Two joined discs 12 px apart beside a third at a bend: each alone would send her on along the other.
    const discs = [{ x: 439, y: 316, r: 0.5 }, { x: 442, y: 328, r: 0.5 }, { x: 432, y: 309, r: 0.5 }];
    for (const deg of [350, 0, 10]) {
      const walker = at(404, 312);
      const input: [number, number] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      let last: [number, number] = [0, 0];
      let back = 0;
      for (let i = 0; i < 120; i++) {
        const [x, y] = [walker.x, walker.y];
        walker.frame(input, 1000 / 30, STEP_MS, clear, discs);
        const move: [number, number] = [walker.x - x, walker.y - y];
        if (i > 30 && move[0] * last[0] + move[1] * last[1] < -0.01) back++;
        if (Math.hypot(...move) > 0.05) last = move;
        for (const disc of discs) expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
      }
      expect(back).toBeLessThanOrEqual(2);
    }
  });

  test('a diagonal drive into the end of a chain goes round its last disc', () => {
    const chain = Array.from({ length: 11 }, (_, i) => ({ x: 320 + i * 8, y: 320, r: 0.5 }));
    const walker = at(335, 295);
    for (let i = 0; i < 120; i++) walker.frame([-1, 1], 16, STEP_MS, clear, chain);
    expect(walker.x).toBeLessThan(320);
    expect(walker.y).toBeGreaterThan(330);
  });

  test('a thin disc catches a swept chord whose ends are both clear', () => {
    const disc = { x: 320, y: 320, r: 1 };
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
    // the foot's radius moves where the tile wall meets the circle (8.375 stopped there; 6.25 goes on up the wall), so the count is a floor, not a fixture
    expect(path.length).toBeGreaterThanOrEqual(3);
    let walked = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1]!;
      const [endX, endY] = path[i]!;
      const dx = endX - x;
      const dy = endY - y;
      if (dx === 0 && dy === 0) continue;
      walked += Math.hypot(dx, dy);
      const nearest = Math.max(0, Math.min(1, ((disc.x - x) * dx + (disc.y - y) * dy) / (dx * dx + dy * dy)));
      expect(Math.hypot(x + dx * nearest - disc.x, y + dy * nearest - disc.y)).toBeGreaterThanOrEqual(expanded - 1e-6);
    }
    expect(walked).toBeLessThanOrEqual(8);
    // the walker itself does not stop at that corner: the trunk's lower side is open, so she takes it, never into the refused tile and never inside the trunk
    const reports = walker.frame([1, 0], msFor(8), STEP_MS, wall, [disc]);
    // the way down there is mostly across the held way, and half of the frame's 8 px at most goes across (walking.ts ACROSS): after it she is part way round
    expect(walker.walked).toBeGreaterThan(4.5);
    expect(walker.y - start[1]).toBeLessThanOrEqual(4);
    expect(walker.x).toBeCloseTo(302.351, 2);
    expect(walker.y).toBeCloseTo(313.198, 2);
    expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
    expect(reports).toEqual([]);
    for (let i = 0; i < 120; i++) {
      walker.frame([1, 0], 1000 / 60, STEP_MS, wall, [disc]);
      expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
    }
    expect(walker.x).toBeGreaterThan(500);
  });

  test('with both sides of the trunk shut she rises along the tangent to the corner and stands', () => {
    const wall: Open = (x, y) => x !== 5 || (y !== 4 && y !== 5);
    const disc = { x: 316, y: 320, r: 9 };
    const walker = at(305, 320 - Math.sqrt(expanded ** 2 - 11 ** 2));
    const reports = walker.frame([1, 0], msFor(8), STEP_MS, wall, [disc]);
    for (let i = 0; i < 120; i++) walker.frame([1, 0], 1000 / 60, STEP_MS, wall, [disc]);
    expect(walker.x).toBe(5 * ART_PX - BODY_BOX.w / 2);
    expect(walker.y).toBeCloseTo(308.396, 2);
    expect(clearance(walker, disc)).toBeGreaterThanOrEqual(-1e-6);
    expect(reports).toEqual([]);
  });
});
