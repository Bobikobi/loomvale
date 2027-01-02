/**
 * `pnpm painted:shelter` writes the trees of the painted valley an animal shelters at from the rain (public #2009): `game/painted/valley-v1.shelter.json`.
 *
 * The map's grove is whole fields, and the painting stands a tree here and there on it, so where the leaves are is read from the drawing: the shapes of its pieces
 * (`valley-v1.crowns.json`, node-crowns.ts) round each trunk of the land (`feet` in its scene). A piece's box is no crown: a clump's box holds the open grass between its trees.
 *
 * A tree is one to shelter at when its crown is `wide`, a bird goes in among whole leaves (`LEAF`), and an animal at its foot stands before the trunk with leaves over its back
 * and is seen: under `HIDDEN` of it lies behind something drawn later, for a deer's body and for a hare's, which a bush hides sooner. What is drawn later is everything the check
 * of hidden nodes knows: the plate's pieces, the woods, the map's props and the standing nodes. The point it stands at is the one nearest its tile's own, at most `LEAN` of a tile
 * from it, so the game draws it there and the kernel's tile stays true. One animal a tile, one tile a tree.
 *
 * It writes the places on its roofs a bird sits at on a dry day beside them (`ROOFS`, chosen by eye on the ridges the plate shows whole: a house whose roof the plate's top edge cuts has none).
 *
 * `pnpm check` holds every row to the drawing of today: a prop set before a sheltering animal, or a new plate, asks for the file again.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Bundle } from '@game/kernel';
import type { BlocksFile } from '../../game/src/painted-blocks';
import type { WoodsData } from '../../game/src/painted-woods';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';
import { type Stands, groundAt } from '../../game/src/painted-stand';
import { type RoofSeat, type ShelterFile, type ShelterTree, type WildGround, shutTiles } from '../../game/src/painted-wild';
import { LEASH } from '../../game/src/wild-motion';
import { REPO_ROOT, type Issue } from './load';
import { type Cover, type CrownsFile, pieceCover, platePieces, setCovers, standingPieces, type Piece } from './node-crowns';
import { openPaintedScene } from './painted-store';
import { CELL, SCENE } from './valley-overlap';

export const SHELTER = `game/painted/${SCENE}.shelter.json`;
const CROWNS = `game/painted/${SCENE}.crowns.json`;
/** each piece's id by its number, and the ground rows of the pieces drawn by their parts */
const PIECES = `game/painted/${SCENE}.pieces.json`;
const WOODS = `game/painted/${SCENE}.woods.json`;
const BLOCKS = `game/painted/${SCENE}.blocks.json`;
const STAND = `game/painted/${SCENE}.stand.json`;
const CROWNED = /^(?:oak|pine|woods tree) /;
/** The feet of the painting's stone faces are kept with the trunks', by this radius (painted-wild.ts shutTiles). */
const FACE = 0.5;
/** A crown at least this wide, scene px: a deer is 40 long. No crown is read wider than `REACH` to a side of its trunk, where a clump's next tree begins. */
const WIDE = 48;
const REACH = 60;
/** The whole leaves round the middle of the crown, to each side: a bird is some 20 px. */
const LEAF = 10;
/** Where it may stand: to a side of the trunk, and before its foot (down the screen), up to half the crown's own half width, as far as the leaves reach over the ground seen from here. */
const ASIDE = 14;
const BEFORE = [8, 28] as const;
/** The farthest it stands from its tile's own point, in tiles: what the drawn body may stray from the kernel's place at all. */
const LEAN = LEASH;
/** A deer's back and head are under `OVER` px; the leaves are looked for in the band above, over the middle of its body, and fill at least `LEAVES` of it. */
const OVER = [56, 80] as const;
const LEAVES = 0.6;
/** The most of a body that may lie behind something. */
export const HIDDEN = 0.25;
/** A deer's body and a hare's, scene px. */
const BODIES = [[40, 56], [18, 20]] as const;

type Point = readonly [number, number];

/** The seats, by the drawn piece: in the piece's own px, clear of its chimney. A bird's feet are drawn 3 px over it (the pictures of the game, 27.12), so it lies that far under the top edge of the roof. */
const ROOFS: readonly (readonly [piece: string, x: number, y: number])[] = [
  ['house #67', 55, 53],
  ['house #85', 18, 3], ['house #85', 62, 3],
  ['house #162', 57, 12],
  ['house #359', 68, 37],
  ['house #403', 90, 20],
];

/** The share of the points of a box over a foot that `is` says yes to. */
function share(at: Point, half: number, from: number, to: number, step: number, is: (x: number, y: number) => boolean): number {
  let n = 0;
  let yes = 0;
  for (let y = from; y <= to; y += step) for (let x = -half; x <= half; x += step) { n++; if (is(at[0] + x, at[1] - y)) yes++; }
  return yes / n;
}

const on = (c: Cover, x: number, y: number): boolean => x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h && c.opaque(x - c.x, y - c.y);

/** How much of the more hidden of the two bodies lies behind something drawn later, when it stands at `at`, and what covers it. */
export function hiddenAt(at: Point, covers: readonly Cover[]): { share: number; by: string[] } {
  const near = covers.filter((c) => c.foot > at[1] && c.x < at[0] + 20 && c.x + c.w > at[0] - 20 && c.y < at[1] && c.y + c.h > at[1] - 56);
  const by = new Set<string>();
  const parts = BODIES.map(([w, h]) => share(at, w / 2, 2, h, 2, (x, y) => { const c = near.find((q) => on(q, x, y)); if (c) by.add(c.who); return !!c; }));
  return { share: Math.max(...parts), by: [...by] };
}

/** The middle of the crown over a trunk, among whole leaves, and its half width there: the widest reading of the piece's shape on the trunk's own column. Undefined for none wide enough. */
export function crownOf(tree: Cover, trunk: Point): { at: Point; half: number } | undefined {
  let best: { at: Point; half: number } | undefined;
  for (let up = 32; trunk[1] - up >= tree.y; up += 4) {
    const y = trunk[1] - up;
    if (!on(tree, trunk[0], y)) continue;
    const side = (dir: number): number => { let n = 0; while (n + 4 <= REACH && on(tree, trunk[0] + dir * (n + 4), y)) n += 4; return n; };
    const [l, r] = [side(-1), side(1)];
    const at: Point = [Math.round(trunk[0] + (r - l) / 2), y];
    if (l + r < WIDE || (best && l + r <= 2 * best.half)) continue;
    if (share(at, LEAF, -LEAF, LEAF, 5, (x, v) => on(tree, x, v)) === 1) best = { at, half: (l + r) / 2 };
  }
  return best;
}

/** The trees to shelter at, by their tile, row by row. `land` is the painted scene with its trunks, `pieces` its shapes, `covers` everything that can stand before an animal. */
export function shelterTrees(land: WildGround, pieces: readonly Cover[], covers: readonly Cover[]): ShelterTree[] {
  const { cols, rows } = land;
  // where the land lets nobody stand, no animal stands under a tree
  const shut = new Set(shutTiles(land, 0, 0, cols, rows));
  const trees = pieces.filter((p) => CROWNED.test(p.who));
  const found: { tree: ShelterTree; lean: number }[] = [];
  for (const [tx, ty, r] of land.feet ?? []) {
    if (r === FACE) continue;
    // the foot of the piece may lie a little under its trunk's
    const tree = trees.filter((p) => tx >= p.x && tx < p.x + p.w && ty >= p.y && ty <= p.foot + 4 && on(p, tx, ty - 6)).sort((a, b) => a.foot - b.foot)[0];
    const crown = tree && crownOf(tree, [tx, ty]);
    if (!tree || !crown) continue;
    const deep = Math.min(BEFORE[1], Math.max(12, crown.half / 2));
    let best: { at: Point; cell: Point; lean: number } | undefined;
    for (let dy = BEFORE[0]; dy <= deep; dy += 2) {
      for (let dx = -ASIDE; dx <= ASIDE; dx += 2) {
        const at: Point = [Math.round(tx) + dx, Math.round(ty) + dy];
        const cell: Point = [Math.floor(at[0] / CELL), Math.round(at[1] / CELL) - 1];
        if (cell[0] < 0 || cell[1] < 0 || cell[0] >= cols || cell[1] >= rows || shut.has(cell[1] * cols + cell[0])) continue;
        const lean = Math.hypot(at[0] / CELL - cell[0] - 0.5, at[1] / CELL - cell[1] - 1);
        if (lean > LEAN || (best && lean >= best.lean)) continue;
        if (share(at, 16, OVER[0], OVER[1], 4, (x, y) => on(tree, x, y)) < LEAVES || hiddenAt(at, covers).share > HIDDEN) continue;
        best = { at, cell, lean };
      }
    }
    if (best) found.push({ tree: { cell: best.cell, stand: best.at, crown: crown.at, foot: tree.foot + 1, piece: tree.who }, lean: best.lean });
  }
  // one a tile: the one that stands nearest the tile's own point
  const out = new Map<number, ShelterTree>();
  for (const { tree } of found.sort((a, b) => a.lean - b.lean || a.tree.stand[0] - b.tree.stand[0])) {
    const i = tree.cell[1] * cols + tree.cell[0];
    if (!out.has(i)) out.set(i, tree);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

/** What an animal of the valley may shelter at, and what may hide it there: the plate's trees that still stand and the new trees of the woods, each with its trunk. */
export function valleyShelter(land: WildGround, kept: readonly Piece[], b: Bundle, repo = REPO_ROOT): ShelterTree[] {
  const pieces = standingPieces(kept, repo).map(pieceCover);
  const set = setCovers(b, repo);
  const fresh = read<WoodsData>(repo, WOODS).trees.filter((t) => t.kind === 'props/new_tree');
  const named = new Set(fresh.map((t) => `woods tree ${t.id}`));
  const { feet: out } = read<BlocksFile>(repo, BLOCKS).gone ?? { feet: [] };
  const feet = (land.feet ?? []).filter(([x, y]) => !out.some(([gx, gy]) => gx === x && gy === y));
  return shelterTrees({ ...land, feet: [...feet, ...fresh.map((t): [number, number, number] => [t.x, t.y - 1, t.r])] }, [...pieces, ...set.filter((c) => named.has(c.who))], [...pieces, ...set]);
}

/**
 * The roof seats of the drawing. The tile is the one under the point on the house's front row, so a bird comes down on it from the side it is seen from. A house of the stand file is drawn by its
 * parts, each at its own ground row: where the part under the bird stands lower than the house's one foot row, the bird is drawn by that row, or the roof lies over its feet (house #162, 28.12).
 */
export function roofSeats(pieces: readonly Cover[], repo = REPO_ROOT): RoofSeat[] {
  const ids = read<{ pieces: Record<string, string> }>(repo, PIECES).pieces;
  const stands = read<Stands>(repo, STAND).pieces;
  return ROOFS.map(([who, x, y]) => {
    const house = pieces.find((p) => p.who === who);
    if (!house || !on(house, house.x + x, house.y + y + 4)) throw new Error(`${who} has no roof under (${x}, ${y}): the drawing changed, choose the seats of ROOFS again`);
    const top: Point = [house.x + x, house.y + y];
    const stand = stands[ids[who.split('#')[1]!]!];
    let foot = house.foot;
    for (let py = y - 14; py <= y + 4; py++) for (let px = x - 8; px <= x + 8; px++) foot = Math.max(foot, house.y + (groundAt(stand, house.foot - house.y, px, py) ?? 0));
    return { cell: [Math.floor(top[0] / CELL), Math.round(house.foot / CELL) - 1], top, foot: foot + 1, piece: who };
  });
}

/**
 * The seats a bird would not stand on a roof at, read from the drawing's own colours. The shape of a piece does not tell: a cottage is cut out with the grass and the leaves round it, and a bird
 * stood in the air beside its roof on them. Under the feet nearly every pixel is drawn, and is no green: the roofs are of clay, wood and slate, all of them redder than green (0 to 2% green under a
 * good seat, 84% under the one in the air).
 */
export async function offRoof(read: ReturnType<typeof openPaintedScene>, seats: typeof ROOFS = ROOFS): Promise<string[]> {
  const { pieces } = await platePieces(read);
  return seats.flatMap(([who, x, y]) => {
    const house = pieces.find((p) => p.who === who);
    let [all, roof] = [0, 0];
    for (let py = y; py < y + 7; py++) for (let px = x - 4; px <= x + 4; px++) {
      all++;
      if (!house || px < 0 || py < 0 || px >= house.o.w || py >= house.o.h) continue;
      const [r, g, , a] = house.rgba(px, py);
      if (a! >= 128 && r! > g!) roof++;
    }
    return roof >= 0.9 * all ? [] : [`${who} (${x}, ${y}): ${Math.round((100 * roof) / all)}% roof under the feet`];
  });
}

const read = <T>(repo: string, file: string): T => JSON.parse(readFileSync(join(repo, file), 'utf8')) as T;

/** The map's tile of a tree: the land lies below the reserved rows, as `footOf` has it. */
const tileOf = (t: ShelterTree): string => `${t.cell[0] + 1},${t.cell[1] + 1 + PAINTED_TOP_ROWS}`;

/** Every row of the file stands as it was read: from the shapes of today, before the props and nodes of today. */
export function shelterIssues(b: Bundle, repo = REPO_ROOT): Issue[] {
  // a repository with no painted valley (a test's) has no trees to shelter at
  if (!existsSync(join(repo, CROWNS))) return [];
  const again = 'run "pnpm painted:shelter"';
  if (!existsSync(join(repo, SHELTER))) return [{ file: SHELTER, where: 'file', level: 'error', message: `is missing, and with no list of trees no animal shelters from the rain: ${again}` }];
  const kept = read<ShelterFile>(repo, SHELTER);
  const shapes = read<CrownsFile>(repo, CROWNS);
  if (JSON.stringify(kept.from) !== JSON.stringify(shapes.from)) return [{ file: SHELTER, where: 'from', level: 'error', message: `the trees were read from another drawing than ${CROWNS}: ${again}` }];
  const covers = [...standingPieces(shapes.pieces, repo).map(pieceCover), ...setCovers(b, repo)];
  let seats: RoofSeat[];
  try {
    seats = roofSeats(standingPieces(shapes.pieces, repo).map(pieceCover), repo);
  } catch (e) {
    return [{ file: SHELTER, where: 'roofs', level: 'error', message: (e as Error).message }];
  }
  if (JSON.stringify(kept.roofs) !== JSON.stringify(seats)) return [{ file: SHELTER, where: 'roofs', level: 'error', message: `the seats on the roofs are not the ones of ROOFS (tools/src/shelter-trees.ts): ${again}` }];
  const roofs = seats.flatMap((r): Issue[] => {
    // a bird up there is drawn with its house: only what stands before the house can hide it
    const { share: part, by } = hiddenAt(r.top, covers.filter((c) => c.foot > r.foot));
    if (part <= HIDDEN) return [];
    return [{ file: SHELTER, where: `roof:${r.piece}`, level: 'error', message: `a bird on the roof of ${r.piece} is ${Math.round(100 * part)}% hidden by ${by.join(', ')}: move the thing, or choose the seat again in ROOFS (tools/src/shelter-trees.ts)` }];
  });
  return roofs.concat(kept.trees.flatMap((t): Issue[] => {
    const { share: part, by } = hiddenAt(t.stand, covers);
    if (part <= HIDDEN) return [];
    return [{ file: SHELTER, where: `tree:${tileOf(t)}`, level: 'error', message: `an animal that shelters at ${t.piece} (tile ${tileOf(t)}) is ${Math.round(100 * part)}% hidden by ${by.join(', ')}: ${again}, which leaves the tree out` }];
  }));
}

export async function writeShelter(repo = REPO_ROOT): Promise<number> {
  const plate = openPaintedScene(SCENE);
  const off = await offRoof(plate);
  if (off.length > 0) throw new Error(`a bird would stand beside the roof at ${off.join('; ')}: choose the seat again in ROOFS`);
  const scene = JSON.parse(Buffer.from(await plate('scene.json')).toString()) as WildGround;
  // asked for here alone: the check reads this file
  const { runCheck } = await import('./check');
  const bundle = runCheck().assembled.bundle;
  if (!bundle) throw new Error('the content does not assemble: run "pnpm check"');
  const shapes = read<CrownsFile>(repo, CROWNS);
  const pieces = standingPieces(shapes.pieces, repo).map(pieceCover);
  const trees = valleyShelter(scene, shapes.pieces, bundle, repo);
  const head = { format: 1, scene: SCENE, from: shapes.from };
  writeFileSync(join(repo, SHELTER), `${JSON.stringify(head, null, 1).slice(0, -2)},\n "trees": [\n${trees.map((t) => `  ${JSON.stringify(t)}`).join(',\n')}\n ],\n "roofs": [\n${roofSeats(pieces, repo).map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}\n`);
  return trees.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // never awaited up here: the check it asks for reads this file too, and the two would wait for each other
  void writeShelter().then((n) => console.log(`${SHELTER}: ${n} trees`));
}
