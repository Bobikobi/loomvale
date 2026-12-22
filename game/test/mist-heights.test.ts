import { describe, expect, it } from 'vitest';
import { HeightScratch, MARGIN, type StandingPiece, TILE, groundLines, heightSteps, heightTile } from '../src/mist-heights';

const solid = (x: number, y: number, w: number, h: number, more: Partial<StandingPiece> = {}): StandingPiece => ({ x, y, w, h, foot: y + h, plant: true, tall: h >= 80, alpha: new Uint8Array(w * h).fill(255), ...more });
const scratch = new HeightScratch();
/** the height at (x, y) of the land, read from the tile that holds it (0 in a tile no tree reaches) */
const at = (pieces: readonly StandingPiece[], x: number, y: number): number => heightTile(pieces, x - (x % TILE), y - (y % TILE), scratch)?.[(y % TILE) * TILE + (x % TILE)] ?? 0;

describe('how high a tree stands out of the mist', () => {
  it('a part cut from a tree stands on the tree\'s foot, a plant beside it on its own', () => {
    const tree = { x: 5, y: 60, w: 60, h: 100 };
    const leaves = { x: 0, y: 40, w: 50, h: 40 };
    const bush = { x: 300, y: 100, w: 30, h: 20 };
    expect(groundLines([leaves, tree, bush])).toEqual([{ foot: 160, tall: true }, { foot: 160, tall: true }, { foot: 120, tall: false }]);
  });

  it('a wood keeps a ground for each of its trees, however close they stand', () => {
    // four trees of the valley's north wood (scene.json 68, 77, 97, 122): each hung on the next, all four stood on the lowest one's foot
    const wood = [{ x: 2, y: 21, w: 165, h: 144 }, { x: 2, y: 52, w: 123, h: 146 }, { x: 2, y: 161, w: 102, h: 101 }, { x: 2, y: 250, w: 65, h: 117 }];
    expect(groundLines(wood).map((g) => g.foot)).toEqual([165, 198, 262, 367]);
  });

  it('is the same tile made in slices or in one go', () => {
    const tree = [solid(60, 30, 40, 120)];
    const steps = heightSteps(tree, 0, 0, new HeightScratch());
    let slices = 0;
    let r = steps.next();
    while (!r.done) {
      slices++;
      r = steps.next();
    }
    expect(slices).toBeGreaterThan(8);
    expect(r.value).toEqual(heightTile(tree, 0, 0, scratch));
  });

  it('gives a tall tree its height over its foot, the ground and a lone bush none', () => {
    const t = [solid(60, 30, 40, 120), solid(140, 60, 20, 20)];
    expect(at(t, 80, 30)).toBeCloseTo(120, -1);
    expect(at(t, 80, 140)).toBeLessThan(12);
    expect(at(t, 10, 80)).toBe(0);
    expect(at(t, 150, 65)).toBe(0);
  });

  it('is undefined where no tall tree reaches, so an empty tile costs no upload', () => {
    expect(heightTile([solid(50, 50, 20, 20)], 0, 0, scratch)).toBeUndefined();
    expect(heightTile([solid(TILE + MARGIN + 1, 0, 40, 120)], 0, 0, scratch)).toBeUndefined();
  });

  it('what stands before a tree covers it: a house keeps the plain mist, and a house behind does not', () => {
    const tree = solid(60, 30, 40, 120);
    const front = solid(50, 60, 60, 100, { plant: false, tall: false });
    expect(at([front, tree], 80, 100)).toBe(0);
    expect(at([front, tree], 80, 40)).toBeGreaterThan(60);
    const behind = solid(50, 20, 60, 100, { plant: false, tall: false });
    expect(at([tree, behind], 80, 100)).toBeGreaterThan(30);
  });

  it('two tiles meet with no step between them, and two trees that touch read one eased ground', () => {
    const tree = solid(TILE - 20, 20, 40, 120);
    for (let y = 20; y < 140; y++) expect(Math.abs(at([tree], TILE - 1, y) - at([tree], TILE, y))).toBeLessThan(3);
    expect(at([tree], TILE, 30)).toBeGreaterThan(90);
    const pair = [solid(40, 30, 40, 100), solid(80, 60, 40, 100)];
    for (let x = 66; x < 94; x++) expect(Math.abs(at(pair, x, 90) - at(pair, x + 1, 90))).toBeLessThan(6);
  });
});
