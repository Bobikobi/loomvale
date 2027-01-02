/** Run with node --import tsx tools/src/fellable-trees-cli.ts [plate-directory] [output-directory]. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';
import { shutTiles, type WildGround } from '../../game/src/painted-wild';
import type { TreePiece } from '../../game/src/painted-fall';
import { proposeFellableTrees, type TreeReview } from './fellable-trees';
import { platePieces } from './node-crowns';

interface Scene extends WildGround {
  id: string;
  width: number;
  height: number;
  objects: TreePiece[];
}

interface MapGround {
  ground: string[];
  levels: string[];
  legend: Record<string, { solid: boolean; tag: string }>;
  props: { x: number; y: number; w?: number; h?: number; solid?: boolean }[];
}

export const BUILT_PLATE = '.scratch/game-dist/painted/valley-v1';
const json = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

export async function readFellableTrees(plate = BUILT_PLATE) {
  const scene = json<Scene>(join(plate, 'scene.json'));
  const ids = json<{ pieces: Record<number, string> }>(`game/painted/${scene.id}.pieces.json`).pieces;
  const builtIds = json<{ pieces: Record<number, string> }>(join(plate, 'pieces.json')).pieces;
  const review = json<Record<string, TreeReview>>(`tools/data/${scene.id}.tree-review.json`);
  const { map } = json<{ map: MapGround }>('content/core/map.json');
  const drawn = await platePieces(async (path) => readFileSync(join(plate, path)));
  const byNumber = new Map(drawn.pieces.map((p) => [p.o.i, p]));
  const pieces = scene.objects.map((object) => {
    const id = ids[object.i];
    const cut = byNumber.get(object.i);
    if (!id || id !== builtIds[object.i] || !cut) throw new Error(`Piece ${object.i} is absent or the built land has a different cut`);
    return { id, object, at: (x: number, y: number) => cut.rgba(x, y)[3]! };
  });

  const offsetX = 1;
  const offsetY = PAINTED_TOP_ROWS + 1;
  const mapTile = (x: number, y: number) => map.legend[map.ground[y + offsetY]?.[x + offsetX] ?? ''];
  const level = (x: number, y: number) => map.levels[y + offsetY]?.[x + offsetX];
  const shut = new Set(shutTiles(scene, 0, 0, scene.cols, scene.rows));
  const offsets = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
  // The main river is the first water run on the western third of the plate. Continue its bank through any dry rows.
  let bank = 0;
  const westBank = scene.cells.map((row) => {
    const water = row.slice(0, Math.floor(scene.cols / 3)).match(/~+/);
    if (water?.index !== undefined) bank = water.index + water[0].length;
    return bank;
  });
  const solidProp = (x: number, y: number) => map.props.some((p) => p.solid &&
    x >= p.x && x < p.x + (p.w ?? 1) && y >= p.y && y < p.y + (p.h ?? 1));
  const standable = (x: number, y: number) => x >= (westBank[y] ?? scene.cols) && x < scene.cols &&
    scene.cells[y]?.[x] === '.' && !shut.has(y * scene.cols + x) && mapTile(x, y)?.solid === false &&
    !solidProp(x + offsetX, y + offsetY);
  const canReach = (x: number, y: number) => standable(x, y) &&
    offsets.some(([dx, dy]) => standable(x + dx, y + dy) && level(x, y) === level(x + dx, y + dy));

  return proposeFellableTrees(pieces, { ...scene, feet: scene.feet ?? [], canReach }, review)
    .map((row) => ({ ...row, x: row.x + offsetX, y: row.y + offsetY }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [plate, out = '.scratch'] = process.argv.slice(2);
  const rows = await readFellableTrees(plate);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'tree-list.json'), JSON.stringify(rows, null, 2) + '\n');
  writeFileSync(join(out, 'shared.json'), JSON.stringify(rows.filter((row) => row.verdict === 'shared'), null, 2) + '\n');
  for (const verdict of ['whole', 'shared', 'unreachable']) {
    console.log(verdict, rows.filter((row) => row.verdict === verdict).length);
  }
}
