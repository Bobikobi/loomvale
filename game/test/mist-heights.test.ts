import { describe, expect, it } from 'vitest';
import { HeightScratch, MARGIN, type StandingPiece, TILE, groundLines, cutColumns, heightSteps, heightTile, partedAt } from '../src/mist-heights';
import { CUT_CROWNS, partedCrown } from '../src/painted-stand';

const solid = (x: number, y: number, w: number, h: number, more: Partial<StandingPiece> = {}): StandingPiece => ({ x, y, w, h, foot: y + h, plant: true, tall: h >= 80, alpha: new Uint8Array(w * h).fill(255), ...more });
const scratch = new HeightScratch();
/** the height at (x, y) of the land, read from the tile that holds it (0 in a tile no tree reaches) */
const at = (pieces: readonly StandingPiece[], x: number, y: number): number => heightTile(pieces, x - (x % TILE), y - (y % TILE), scratch)?.[(y % TILE) * TILE + (x % TILE)] ?? 0;

describe('how high a tree stands out of the mist', () => {
  it('a crown cut from its tree on a level row stands on the tree\'s foot once it is named, and moves nothing else', () => {
    // the lake's oak (pieces 392 over 424) and a tall crown over a tall tree (381 over 405), as the land has them
    const wood = [{ x: 710, y: 1048, w: 101, h: 57 }, { x: 683, y: 1103, w: 95, h: 94 }, { x: 1767, y: 989, w: 106, h: 97 }, { x: 1773, y: 1054, w: 121, h: 88 }];
    const today = groundLines(wood);
    expect(today.map((g) => g.foot)).toEqual([1105, 1197, 1086, 1142]);
    expect(today[0]!.tall).toBe(false);
    expect(groundLines(wood, [1, undefined, 3, undefined])).toEqual([1197, 1197, 1142, 1142].map((foot) => ({ foot, tall: true })));
    expect(groundLines(wood, [1])[2]).toEqual(today[2]);
    // a small part that hangs on a cut crown goes with it to the tree's foot (351 on 381)
    const part = { x: 1790, y: 1010, w: 40, h: 40 };
    expect(groundLines([...wood, part])[4]!.foot).toBe(1086);
    expect(groundLines([...wood, part], [1, undefined, 3])[4]!.foot).toBe(1142);
  });

  it('the mist parts a picture only where the crown runs down its left side: a crown that is a corner of another tree is none', () => {
    expect(partedCrown('a31e8ce5b926', 62)).toEqual({ under: '9d08d6b4f419', x1: 68 });
    expect(partedCrown('ecf026458109', 97)).toEqual({ under: CUT_CROWNS.ecf026458109!.under });
    expect(partedCrown('ea3be4bff697', 186)).toBeUndefined();
    expect(partedCrown('90b2a96f0fb8', 40)).toBeUndefined();
    expect(partedCrown(undefined, 40)).toBeUndefined();
  });

  it('a crown whose picture goes on with another tree is parted at the crown\'s last column, no px lost and none twice', () => {
    const wide = 101, high = 57;
    const alpha = Uint8Array.from({ length: wide * high }, (_, i) => i % 251);
    const crown = partedAt(alpha, wide, 0, 69);
    const beside = partedAt(alpha, wide, 69, 32);
    expect([crown.length, beside.length]).toEqual([69 * high, 32 * high]);
    for (const [x, y] of [[0, 0], [68, 0], [69, 0], [100, 0], [68, 56], [69, 56], [100, 56]] as const)
      expect(x < 69 ? crown[y * 69 + x] : beside[y * 32 + x - 69]).toBe(alpha[y * wide + x]);
  });

  it('the parting of one picture is no cut in the wood: the crown keeps its height up to it and eases out over the tree beside it', () => {
    const crown = { ...solid(10, 10, 40, 57), foot: 160, tall: true }, beside = { ...solid(50, 10, 32, 57), foot: 67, tall: false };
    const cut = [crown, beside], joined = [{ ...crown, joined: 1 as const }, { ...beside, joined: 0 as const }];
    expect(at(cut, 49, 40)).toBeLessThan(20);
    expect(at(joined, 49, 40)).toBe(at(joined, 30, 40));
    // beyond the easing the other tree has its own ground, and nowhere on the way a step of more than a few px
    expect(at(joined, 75, 40)).toBe(0);
    for (let x = 30; x < 75; x++) expect(Math.abs(at(joined, x, 40) - at(joined, x + 1, 40)), `column ${x}`).toBeLessThan(30);
  });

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

  it('the growth on a slice\'s own floor stands on the slice\'s ground where a tree stands behind the slice, and what only touches its top keeps its own', () => {
    // the fern and the bush of the wood by the ruins (pieces 509 and 547 of the valley, 492 behind them), and a thicket that ends just under a slice's top (279 and 329)
    const slice = { x: 1074, y: 1381, w: 91, h: 83 };
    const behind = { x: 1014, y: 1294, w: 124, h: 95 };
    expect(groundLines([{ x: 1073, y: 1368, w: 54, h: 43 }, slice, behind])[0]).toEqual({ foot: 1464, tall: true });
    expect(groundLines([{ x: 1078, y: 1318, w: 54, h: 71 }, slice, behind])[0]!.foot).toBe(1389);
  });

  it('the firs before low growth alone keep their own ground, with no hard arc of mist over them', () => {
    // pieces 311, 320 and 329 at tile 4,14; and a tall tree in front of the slice (421 and 448) is not behind it
    const slice = { x: 146, y: 832, w: 111, h: 85 };
    const firs = [{ x: 186, y: 816, w: 45, h: 57 }, { x: 133, y: 835, w: 60, h: 56 }];
    expect(groundLines([...firs, slice]).slice(0, 2)).toEqual([{ foot: 873, tall: false }, { foot: 891, tall: false }]);
    expect(groundLines([{ x: 1670, y: 1103, w: 18, h: 12 }, { x: 1671, y: 1109, w: 60, h: 86 }, { x: 1631, y: 1172, w: 69, h: 93 }])[0]).toEqual({ foot: 1115, tall: false });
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

  it('a wood\'s slice cut straight through its floor fades to the ground at the cut, and not where the wood goes on', () => {
    // a crown over a floor whose right side is a ruled cut, as piece 547 of the valley's wood (91 x 83 px)
    const slice = solid(30, 40, 91, 83);
    const cutAt = 30 + 91 - 1;
    expect(at([slice], cutAt, 80)).toBeLessThan(4);
    expect(at([slice], cutAt - 14, 80)).toBeGreaterThan(30);
    for (let x = cutAt - 14; x < cutAt; x++) expect(Math.abs(at([slice], x, 80) - at([slice], x + 1, 80))).toBeLessThan(8);
    const next = solid(cutAt + 1, 40, 60, 83);
    expect(at([slice, next], cutAt, 80)).toBeGreaterThan(30);
    // a low bush past the cut does not stand up on the slice's ground
    const bush = solid(cutAt + 1, 70, 20, 30);
    for (let x = cutAt; x < cutAt + 14; x++) expect(at([slice, bush], x, 80)).toBeLessThan(4);
    // at the land's own side the view ends, and the slice stands as it did
    expect(heightTile([slice], TILE, 0, scratch, cutAt + 3)![80 * TILE + cutAt - TILE]).toBeGreaterThan(30);
  });

  it('a low growth cut straight fades too, and takes with it what stands on the same ground', () => {
    // the bush by the ruins' stones (piece 482): 20 rows, before a tall wood whose foot is 14 px further down
    const wood = solid(20, 40, 70, 100);
    for (let y = 0; y < 100; y++) wood.alpha.fill(0, y * 70 + 66 + (y % 4), (y + 1) * 70);
    const bush = solid(80, 106, 20, 20, { tall: false });
    expect(at([wood, bush], 99, 115)).toBeLessThan(4);
    for (let x = 84; x < 99; x++) expect(Math.abs(at([wood, bush], x, 115) - at([wood, bush], x + 1, 115))).toBeLessThan(6);
  });

  it('a tree that begins under a cut goes on from it and starts in no level line', () => {
    // as piece 514 of the valley, whose box begins under the cut of the wood behind it: its first row stood 63 px high beside 9
    const wood = solid(20, 10, 70, 90);
    const front = solid(60, 100, 50, 80);
    for (const x of [78, 82, 86, 89]) for (let y = 92; y < 122; y++) expect(Math.abs(at([wood, front], x, y) - at([wood, front], x, y + 1))).toBeLessThan(8);
    // past the fade it stands at its own height
    expect(at([wood, front], 80, 122)).toBe(at([front], 80, 122));
    // a tree that begins higher than the cut stands before it whole
    const before = solid(60, 30, 50, 150);
    expect(at([wood, before], 89, 70)).toBe(at([before], 89, 70));
  });

  it('low growth past a cut comes back to its height with no step at the fade\'s end', () => {
    // as piece 340 of the valley: the wood beside it stands on a ground far below, so what little of it is eased this far out still counts
    const wood = solid(20, 30, 70, 100, { foot: 500 });
    const low = solid(90, 60, 40, 50, { tall: false });
    for (let x = 90; x < 128; x++) expect(Math.abs(at([wood, low], x, 80) - at([wood, low], x + 1, 80))).toBeLessThan(8);
  });

  it('a cut is an outline that keeps its column, inside the box as well as at its side; a leaning one is none', () => {
    const [w, h] = [40, 100];
    const cutTo = (edge: (y: number) => number): number[] => {
      const alpha = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) alpha.fill(255, y * w, y * w + edge(y) + 1);
      const out = new Int16Array(h);
      cutColumns({ w, h, alpha }, -1, out);
      return [...out];
    };
    // 23 rows at column 37 of 40, as the slice by the ruins; the rows over and under it lean
    const rows = cutTo((y) => (y >= 20 && y < 43 ? 37 : 10 + (y % 7)));
    expect(rows.map((c, y) => (c < 0 ? -1 : y)).filter((y) => y >= 0)).toEqual(Array.from({ length: 23 }, (_, k) => 20 + k));
    expect(new Set(rows.slice(20, 43))).toEqual(new Set([37]));
    expect(cutTo((y) => 10 + (y >> 2)).every((c) => c === -1)).toBe(true);
  });
});
