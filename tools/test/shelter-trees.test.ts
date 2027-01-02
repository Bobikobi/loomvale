/**
 * The trees an animal shelters at from the rain (tools/src/shelter-trees.ts, public #2009): read from the shapes of the drawing, so an animal is under leaves and seen there.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ShelterFile, WildGround } from '../../game/src/painted-wild';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { type Cover, pieceCover, setCovers, standingPieces } from '../src/node-crowns';
import { openPaintedScene } from '../src/painted-store';
import { HIDDEN, SHELTER, crownOf, hiddenAt, offRoof, roofSeats, shelterIssues, shelterTrees } from '../src/shelter-trees';
import { goneNumbers } from '../src/valley-overlap';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';

/** The trunk of a tree whose animal stands on the point of land tile (4, 4), scene (288, 320), without a step aside. */
const TRUNK = [288, 308, 6] as const;
/** A tree round a trunk: leaves `half` px to each side of it, from 28 to 108 px over its foot, and a trunk 8 px wide. */
const tree = ([tx, ty]: readonly [number, number, number], half = 48, who = 'oak #1'): Cover => {
  const [x, y] = [tx - half, ty - 108];
  return { who, x, y, w: 2 * half, h: 110, foot: ty + 1, opaque: (px, py) => ((px - half) / half) ** 2 + ((py - 40) / 40) ** 2 <= 1 || (Math.abs(px - half) <= 4 && py >= 40) };
};
const bush = (x: number, foot: number, w = 60, h = 60): Cover => ({ who: 'bush #2', x: x - w / 2, y: foot - h, w, h, foot, opaque: () => true });
/** A land of 10 by 10 open tiles, its `closed` ones shut. */
const land = (feet: WildGround['feet'], closed: readonly string[] = []): WildGround =>
  ({ cell: 64, cols: 10, rows: 10, feet, cells: Array.from({ length: 10 }, (_, y) => Array.from({ length: 10 }, (_, x) => (closed.includes(`${x},${y}`) ? '#' : '.')).join('')) });
const read = (pieces: Cover[], covers: Cover[] = [], trunks: WildGround['feet'] = [TRUNK], closed: readonly string[] = []) => shelterTrees(land(trunks, closed), pieces, [...pieces, ...covers]);

describe('a tree to shelter at', () => {
  it('has its animal before the trunk, on the tile nearest that point, and its bird in the middle of the leaves', () => {
    const [found, ...more] = read([tree(TRUNK)]);
    expect(more).toEqual([]);
    expect(found).toMatchObject({ cell: [4, 4], stand: [288, 320], foot: 310, piece: 'oak #1' });
    // the shape is read in steps of 4 px
    expect(Math.abs(found!.crown[0] - 288)).toBeLessThanOrEqual(4);
    expect(Math.abs(found!.crown[1] - 240)).toBeLessThanOrEqual(8);
  });

  it('is an oak or a pine with a crown wide enough, and the foot of a stone face is no trunk', () => {
    expect(read([tree(TRUNK, 48, 'pine #1')])).toHaveLength(1);
    expect(read([tree(TRUNK, 48, 'bush #1')])).toEqual([]);
    expect(read([tree(TRUNK, 20)])).toEqual([]);
    expect(read([tree(TRUNK)], [], [[TRUNK[0], TRUNK[1], 0.5]])).toEqual([]);
  });

  it('never has its animal on a tile the land shuts', () => {
    // the trunk stands in the middle of its tile, so no other tile is near enough
    expect(read([tree(TRUNK)], [], [TRUNK], ['4,4'])).toEqual([]);
    expect(read([tree(TRUNK)], [], [TRUNK], ['5,4', '4,5'])).toHaveLength(1);
  });

  it('is read by its leaves and not by the box of its piece: a clump gives one tree for each trunk and none for the grass between them', () => {
    const [left, right] = [tree(TRUNK, 40), tree([TRUNK[0] + 192, TRUNK[1], 6], 40)];
    const clump: Cover = { who: 'oak #7', x: left.x, y: left.y, w: right.x + right.w - left.x, h: left.h, foot: left.foot, opaque: (x, y) => (x < left.w ? left.opaque(x, y) : x >= 192 && right.opaque(x - 192, y)) };
    const found = read([clump], [], [TRUNK, [TRUNK[0] + 192, TRUNK[1], 6], [TRUNK[0] + 96, TRUNK[1], 6]]);
    expect(found.map((t) => t.cell)).toEqual([[4, 4], [7, 4]]);
    expect(Math.abs(found[0]!.crown[0] - 288)).toBeLessThanOrEqual(4);
    expect(Math.abs(found[1]!.crown[0] - 480)).toBeLessThanOrEqual(4);
  });

  it('is left out when a thing before it hides the animal, and an animal with half a step to the side to be seen takes it', () => {
    expect(read([tree(TRUNK)], [bush(288, 350)])).toEqual([]);
    const [aside] = read([tree(TRUNK)], [bush(270, 350, 40)]);
    expect(aside!.stand[0]).toBeGreaterThan(288);
    // the same bush behind it hides nothing
    expect(read([tree(TRUNK)], [bush(288, 312)])[0]!.stand).toEqual([288, 320]);
  });

  it('gives one tree a tile', () => {
    const near = [TRUNK[0] + 20, TRUNK[1] + 2, 6] as const;
    expect(read([tree(TRUNK), tree(near, 48, 'oak #3')], [], [near, TRUNK]).filter((t) => t.cell[0] === 4 && t.cell[1] === 4)).toHaveLength(1);
  });

  it('has whole leaves round the middle of its crown, so no bird goes in where there is none', () => {
    const holed = tree(TRUNK);
    const crown = crownOf({ ...holed, opaque: (x, y) => holed.opaque(x, y) && !(Math.abs(x - 48) < 6 && Math.abs(y - 40) < 6) }, [TRUNK[0], TRUNK[1]]);
    expect(crown === undefined || Math.abs(crown.at[1] - 240) > 10).toBe(true);
  });
});

describe('the valley', () => {
  const bundle = runCheck().assembled.bundle!;
  const json = <T>(file: string): T => JSON.parse(readFileSync(join(REPO_ROOT, file), 'utf8')) as T;
  const kept = json<ShelterFile>(SHELTER);
  const { pieces } = json<{ pieces: Parameters<typeof pieceCover>[0][] }>('game/painted/valley-v1.crowns.json');
  const shapes = standingPieces(pieces).map(pieceCover);
  const roots: string[] = [];
  afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
  /** a repository of the files the check reads, with the shelter file changed */
  const repoWith = (change: (f: ShelterFile) => ShelterFile): string => {
    const root = mkdtempSync(join(tmpdir(), 'shelter-'));
    roots.push(root);
    for (const f of ['game/painted', 'content/kit']) {
      mkdirSync(join(root, dirname(f)), { recursive: true });
      cpSync(join(REPO_ROOT, f), join(root, f), { recursive: true });
    }
    writeFileSync(join(root, SHELTER), JSON.stringify(change(kept)));
    return root;
  };

  it('keeps the file the tool makes from the drawing of today', async () => {
    const scene = JSON.parse(Buffer.from(await openPaintedScene('valley-v1')('scene.json')).toString()) as WildGround;
    expect(shelterTrees(scene, shapes, [...shapes, ...setCovers(bundle)])).toEqual(kept.trees);
    expect(kept.trees.length).toBeGreaterThan(30);
    expect(roofSeats(shapes)).toEqual(kept.roofs);
    // a roof drawn at a row lower than its house's one foot does not lie over the bird's feet (28.12)
    expect(kept.roofs!.find((r) => r.piece === 'house #162')!.foot).toBe(622);
    expect(new Set(kept.roofs!.map((r) => r.cell.join())).size).toBe(kept.roofs!.length);
  });

  it('has every seat on a roof of the drawing, and refuses one on the grass that is cut out with a cottage', async () => {
    const plate = openPaintedScene('valley-v1');
    expect(await offRoof(plate)).toEqual([]);
    // where a bird stood in the air beside the roof (27.12), and the chimney of the same cottage
    for (const [x, y] of [[80, 28], [64, 20]] as const) expect(await offRoof(plate, [['house #359', x, y]])).toHaveLength(1);
  });

  it('never sends an animal under a tree that was taken out', () => {
    const gone = goneNumbers(REPO_ROOT);
    expect(gone.size).toBeGreaterThan(0);
    expect(kept.trees.filter((t) => gone.has(Number(t.piece.split('#')[1])))).toEqual([]);
  });

  it('passes as it stands', () => expect(shelterIssues(bundle)).toEqual([]));

  it('fails when a prop is set before a sheltering animal, and names the tree and what hides it', () => {
    // the tallest prop of the map, set with its foot one tile below the animal's: it stands lower on the screen, before the animal
    const tall = setCovers(bundle).filter((c) => c.who.startsWith('prop ') && c.w >= 48).sort((a, z) => z.h - a.h)[0]!;
    const prop = bundle.map.props.find((p) => tall.who.endsWith(`(${p.x},${p.y})`))!;
    const hit = kept.trees.find((t) => hiddenAt(t.stand, shapes).share < 0.1)!;
    const [x, y] = [hit.cell[0] + 1 - Math.floor((prop.w ?? 1) / 2), hit.cell[1] + 3 + PAINTED_TOP_ROWS - (prop.h ?? 1)];
    const issues = shelterIssues({ ...bundle, map: { ...bundle.map, props: [...bundle.map.props, { ...prop, id: 'core/set-before', x, y }] } });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toMatchObject({ level: 'error', file: SHELTER });
    expect(issues.some((i) => i.where === `tree:${hit.cell[0] + 1},${hit.cell[1] + 1 + PAINTED_TOP_ROWS}` && i.message.includes('core/set-before'))).toBe(true);
    expect(HIDDEN).toBeLessThan(0.5);
  });

  it('fails when the trees were read from another drawing', () => {
    const issues = shelterIssues(bundle, repoWith((f) => ({ ...f, from: { ...f.from, 'scene.json': '0' } })));
    expect(issues.map((i) => i.where)).toEqual(['from']);
    expect(issues[0]!.message).toContain('pnpm painted:shelter');
  });

  it('fails when the seats on the roofs are not the ones the tool gives, or are missing', () => {
    for (const roofs of [kept.roofs!.slice(1), undefined]) expect(shelterIssues(bundle, repoWith((f) => ({ ...f, roofs }))).map((i) => i.where)).toEqual(['roofs']);
  });
});
