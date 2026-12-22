import { describe, expect, it } from 'vitest';
import { HeightScratch, MARGIN, type StandingPiece, TILE, groundLines, heightTile } from '../src/mist-heights';

const solid = (x: number, y: number, w: number, h: number, more: Partial<StandingPiece> = {}): StandingPiece => ({ x, y, w, h, foot: y + h, plant: true, tall: h >= 80, alpha: new Uint8Array(w * h).fill(255), ...more });
const at = (t: Uint8Array | undefined, x: number, y: number): number => t![y * TILE + x]!;

describe('how high a tree stands out of the mist', () => {
  it('a crown cut from its trunk stands on the trunk\'s foot, a plant beside it on its own', () => {
    const crown = { x: 0, y: 0, w: 60, h: 80 };
    const trunk = { x: 5, y: 60, w: 60, h: 100 };
    const bush = { x: 300, y: 100, w: 30, h: 20 };
    expect(groundLines([crown, trunk, bush])).toEqual([{ foot: 160, tall: true }, { foot: 160, tall: true }, { foot: 120, tall: false }]);
  });

  it('a row of trees that only stand near one another keeps a ground each', () => {
    const rows = [0, 1, 2].map((k) => ({ x: k * 70, y: k * 30, w: 60, h: 100 }));
    expect(groundLines(rows).map((g) => g.foot)).toEqual([100, 130, 160]);
  });

  it('gives a tall tree its height over its foot, the ground and a lone bush none', () => {
    const t = heightTile([solid(60, 30, 40, 120), solid(140, 60, 20, 20)], 0, 0, new HeightScratch());
    expect(at(t, 80, 30)).toBeCloseTo(120, -1);
    expect(at(t, 80, 140)).toBeLessThan(12);
    expect(at(t, 10, 80)).toBe(0);
    expect(at(t, 150, 65)).toBe(0);
  });

  it('is undefined where no tall tree reaches, so an empty tile costs no upload', () => {
    expect(heightTile([solid(50, 50, 20, 20)], 0, 0, new HeightScratch())).toBeUndefined();
    expect(heightTile([solid(TILE + MARGIN + 1, 0, 40, 120)], 0, 0, new HeightScratch())).toBeUndefined();
  });

  it('what stands before a tree covers it: a house keeps the plain mist, and a house behind does not', () => {
    const tree = solid(60, 30, 40, 120);
    const front = solid(50, 60, 60, 100, { plant: false, tall: false });
    const s = new HeightScratch();
    expect(at(heightTile([front, tree], 0, 0, s), 80, 100)).toBe(0);
    expect(at(heightTile([front, tree], 0, 0, s), 80, 40)).toBeGreaterThan(60);
    const behind = solid(50, 20, 60, 100, { plant: false, tall: false });
    expect(at(heightTile([tree, behind], 0, 0, s), 80, 100)).toBeGreaterThan(30);
  });

  it('two tiles meet with no step between them, and two trees that touch read one eased ground', () => {
    const tree = solid(TILE - 20, 20, 40, 120);
    const s = new HeightScratch();
    const a = heightTile([tree], 0, 0, s)!;
    const b = heightTile([tree], TILE, 0, s)!;
    for (let y = 20; y < 140; y++) expect(Math.abs(at(a, TILE - 1, y) - at(b, 0, y))).toBeLessThan(3);
    const pair = heightTile([solid(40, 30, 40, 100), solid(80, 60, 40, 100)], 0, 0, s)!;
    for (let x = 66; x < 94; x++) expect(Math.abs(at(pair, x, 90) - at(pair, x + 1, 90))).toBeLessThan(6);
  });
});
