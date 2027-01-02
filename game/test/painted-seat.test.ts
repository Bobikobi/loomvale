import { describe, expect, it } from 'vitest';
import pieces from '../painted/valley-v1.pieces.json';
import heights from '../painted/valley-v1.heights.json';
import { footprintOfSeat, makeSeat, seatMaterial, tintSeat, type SeatGround, type SeatPose } from '../src/painted-seat';

const ground = (material: ReturnType<SeatGround['material']>): SeatGround => ({
  material: () => material,
  rgb: () => [180, 136, 100],
});

const rock: SeatPose = { id: 'rock', kind: 'rock', x: 22, y: 30, w: 8, h: 8, rest: 'round' };
const alpha = (x: number, y: number) => x > 0 && x < 7 && y > 0 && y < 7 ? 255 : 0;

describe('painted ground seats', () => {
  it.each([
    ['215', 'e10ce596eb80'],
    ['227', '4485316644fb'],
    ['240', 'fb2f02aae101'],
  ] as const)('leaves the west-bank crown %s in the air even with a painted foot line', (index, id) => {
    expect(pieces.pieces[index]).toBe(id);
    const footLine = heights.pieces[id].foot_line as [number, number][][];
    const lastRow = Math.max(...footLine.flat().map(([, y]) => y));
    expect(footprintOfSeat({ ...rock, id: 'grounded', w: 64, h: lastRow + 1, footLine }, () => 255).length).toBeGreaterThan(0);
    expect(footprintOfSeat({ ...rock, id, w: 64, h: lastRow + 1, footLine }, () => 255)).toEqual([]);
  });

  it('reads materials under individual columns, with heather treated as grass', () => {
    expect(seatMaterial('s', true, [222, 180, 110])).toBe('paving');
    expect(seatMaterial('e', false, [222, 180, 110])).toBe('sand');
    expect(seatMaterial('g', true, [150, 140, 75])).toBe('grass');
    expect(seatMaterial('g', false, [150, 140, 75])).toBe('earth');
    expect(seatMaterial('s', false, [150, 140, 75], true)).toBe('grass');
    const mixed: SeatGround = { ...ground('earth'), material: (x) => x % 2 ? 'grass' : 'earth' };
    const seat = makeSeat(rock, footprintOfSeat(rock, alpha), mixed)!;
    const art = new Uint8ClampedArray(rock.w * rock.h * 4).fill(255);
    tintSeat(art, rock.w, 0, 0, seat);
    for (const c of seat.columns) {
      const p = (c.row * rock.w + c.column) * 4;
      expect(art[p] === 255).toBe(c.material === 'grass');
      expect(art[p + 3]).toBe(255);
    }
  });

  it('keeps grass to its joint and bounds every change by 18 art pixels', () => {
    const feet = footprintOfSeat(rock, alpha);
    for (const material of ['grass', 'earth', 'sand', 'paving'] as const) {
      const s = makeSeat(rock, feet, ground(material))!;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const k = y * s.w + x;
        if (s.shade[k]) expect(feet.some(([fx, fy]) => Math.hypot(x + s.x - rock.x - fx, y + s.y - rock.y - fy) <= 18)).toBe(true);
        if (material === 'grass') expect(s.soil[k]).toBe(0);
      }
      for (const [x, y] of feet) {
        const immediatelyBelow = (rock.y + y + 1 - s.y) * s.w + rock.x + x - s.x;
        expect(s.shade[immediatelyBelow]).toBeGreaterThanOrEqual(25);
      }
    }
  });
});
