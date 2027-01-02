/**
 * What `pnpm check` says about two standing trees drawn on one footprint in the painted valley, and about a prop that stands on water: a `!`
 * line (a warning, never an error) per finding, from DATA and not from a screen (the manager's ruling of 2026-12-07, after a dead tree was
 * seen drawn over a green tree's trunk below the town wall: `dead_tree` 18,13 one tile under the oak slot `core/lone-oak-8` 18,12).
 *
 * Read: the scene's object index (`objects`: the plate's baked oaks, pines and snags, with their picture boxes, and `cells`, '~' water),
 * the woods (`game/painted/valley-v1.woods.json`) and the map (`content/core/map.json`: tree props, and the single-tile oak slots, where the
 * game plants an oak). The valley's map has reserved rows above one solid ring tile, so a thing on map tile (x, y) stands on scene tile
 * (x - 1, y - 1 - PAINTED_TOP_ROWS), its foot on the tile's bottom edge (64 scene px a tile).
 *
 * Every tree has a picture box (a kit tree is a square, `KIT_BOX`; a baked or woods tree has its own). Two trees overlap when the shared
 * part of the boxes is `SHARE` or more of the smaller box. Two trees of the baked plate are one picture and are not compared with each other.
 * Not covered, said so the silence is not read as clean: a prop on a path (the paths live in the plate's pixels, the scene has no path
 * cells), and a thing that is neither a tree nor on water.
 * The scene is a store file (`game/painted/valley-v1.json` lists it): it is read from `game/public/painted/` or the verified cache, and when
 * neither holds it the check says nothing.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BlocksFile } from '../../game/src/painted-blocks';
import { PAINTED_TOP_ROWS } from '../../game/src/map-shift';
import type { Issue } from './load';

export const SCENE = 'valley-v1';
export const CELL = 64;
/** the share of the smaller picture box two trees may not cover together (the dead tree under lone-oak-8 covers 0.45; the pair that stands together by design, 0.20) */
export const SHARE = 0.4;
/** a kit tree's picture box in scene px: a dead tree is drawn 29 px square in the world, an oak or a sapling 32 */
export const KIT_BOX: Record<string, number> = { dead_tree: 116, tree_oak: 128, young_tree: 128, sapling: 64 };

export interface Box {
  who: string;
  x: number;
  y: number;
  w: number;
  h: number;
  src: 'plate' | 'woods' | 'kit';
  file: string;
  dead?: boolean;
}

export interface MapProp {
  id?: string;
  sprite: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export interface MapSlot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneData {
  cells: string[];
  objects: { i: number; kind: string; x0: number; y0: number; w: number; h: number }[];
}

export interface WoodsData {
  trees: { id: string; x: number; y: number; w: number; h: number; fx?: number }[];
}

const MAP = 'content/core/map.json';
const nameOf = (p: MapProp): string => p.sprite.split('/').pop()!;

/** A thing's foot in scene px: centred over its width, on the bottom edge of its tile row. */
export function footOf(x: number, y: number, w = 1, h = 1): [number, number] {
  return [(x - 1) * CELL + (w * CELL) / 2, (y - 1 - PAINTED_TOP_ROWS + h) * CELL];
}

export function treeBoxes(scene: SceneData, woods: WoodsData, props: MapProp[], slots: MapSlot[]): Box[] {
  const out: Box[] = [];
  for (const o of scene.objects) {
    if (o.kind === 'oak' || o.kind === 'pine' || o.kind === 'snag') {
      out.push({ who: `plate ${o.kind} #${o.i}`, x: o.x0, y: o.y0, w: o.w, h: o.h, src: 'plate', file: 'game/painted/valley-v1.json', dead: o.kind === 'snag' });
    }
  }
  for (const t of woods.trees) {
    out.push({ who: `woods tree ${t.id}`, x: t.x - (t.fx ?? t.w / 2), y: t.y - t.h, w: t.w, h: t.h, src: 'woods', file: 'game/painted/valley-v1.woods.json' });
  }
  const kit = (who: string, x: number, y: number, w: number, h: number, side: number, dead = false): void => {
    const [fx, fy] = footOf(x, y, w, h);
    out.push({ who, x: fx - side / 2, y: fy - side, w: side, h: side, src: 'kit', file: MAP, dead });
  };
  for (const p of props) {
    const side = KIT_BOX[nameOf(p)];
    if (side) kit(`${p.id ?? nameOf(p)} (${nameOf(p)} ${p.x},${p.y})`, p.x, p.y, p.w ?? 1, p.h ?? 1, side, nameOf(p) === 'dead_tree');
  }
  // an oak slot of one tile is where the game plants an oak (the camp's oaks are a scattered area and are not placed here)
  for (const s of slots) if (/\/lone-oak-/.test(s.id) && s.w === 1 && s.h === 1) kit(`${s.id} (oak slot ${s.x},${s.y})`, s.x, s.y, 1, 1, KIT_BOX.tree_oak!);
  return out;
}

/**
 * Which pairs are compared. A forest is trees among trees, so an oak slot or a woods tree among baked forest trees is not a fault: a pair counts when
 * both are kit trees (a map's own two trees), or when one is a dead tree (a dead tree among living ones, or two dead ones, is the fault the eye
 * caught). Two trees of the baked plate are one picture and are never compared.
 */
const dead = (x: Box): boolean => x.dead === true;
const counts = (a: Box, b: Box): boolean => !(a.src === 'plate' && b.src === 'plate') && ((a.src === 'kit' && b.src === 'kit') || dead(a) || dead(b));

const share = (a: Box, b: Box): number => {
  const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ix > 0 && iy > 0 ? (ix * iy) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

export function overlapIssues(scene: SceneData, woods: WoodsData, props: MapProp[], slots: MapSlot[] = []): Issue[] {
  const issues: Issue[] = [];
  const boxes = treeBoxes(scene, woods, props, slots);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (!counts(a, b)) continue;
      const f = share(a, b);
      if (f < SHARE) continue;
      const kitSide = a.src === 'kit' ? a : b.src === 'kit' ? b : null;
      issues.push({
        file: kitSide ? MAP : a.file,
        where: `valley.overlap:${a.who}|${b.who}`,
        level: 'warning',
        message: `two standing trees on one footprint: ${a.who} and ${b.who} share ${Math.round(f * 100)}% of the smaller picture: move or remove one (a kit tree moves in the map, a baked or woods tree cannot move without a redraw). A warning, not a failure.`,
      });
    }
  }
  for (const p of props) {
    const [x, y] = footOf(p.x, p.y, p.w ?? 1, p.h ?? 1);
    if (scene.cells[Math.floor((y - 1) / CELL)]?.[Math.floor(x / CELL)] === '~') {
      issues.push({
        file: MAP,
        where: `valley.overlap:${p.id ?? nameOf(p)} ${p.x},${p.y}|water`,
        level: 'warning',
        message: `${p.id ?? nameOf(p)} (${nameOf(p)} ${p.x},${p.y}) stands on a water cell of the painted valley: move it onto land. A warning, not a failure.`,
      });
    }
  }
  return issues;
}

interface ManifestLite {
  files: { path: string; sha256: string }[];
}

/** The scene file's text: in place beside the page, or in the verified cache; null when neither holds it. */
function readSceneText(repo: string): string | null {
  const placed = join(repo, 'game', 'public', 'painted', SCENE, 'scene.json');
  if (existsSync(placed)) return readFileSync(placed, 'utf8');
  try {
    const m = JSON.parse(readFileSync(join(repo, 'game', 'painted', `${SCENE}.json`), 'utf8')) as ManifestLite;
    const f = m.files.find((x) => x.path === 'scene.json');
    const cached = f ? join(repo, 'tools', '.cache', 'painted', f.sha256) : '';
    return cached && existsSync(cached) ? readFileSync(cached, 'utf8') : null;
  } catch {
    return null;
  }
}

/** The numbers of the plate's pieces that were taken out of the land for good (blocks.json `gone`): nothing is hidden by them, nobody shelters at them. */
export function goneNumbers(repo: string): Set<number> {
  const at = (name: string): string => join(repo, 'game', 'painted', `${SCENE}.${name}.json`);
  if (!existsSync(at('blocks')) || !existsSync(at('pieces'))) return new Set();
  const gone = new Set((JSON.parse(readFileSync(at('blocks'), 'utf8')) as BlocksFile).gone?.pieces);
  const { pieces } = JSON.parse(readFileSync(at('pieces'), 'utf8')) as { pieces: Record<string, string> };
  return new Set(Object.entries(pieces).flatMap(([i, id]) => (gone.has(id) ? [Number(i)] : [])));
}

/** The check's own entry: reads the files, or says nothing when the scene is not on this machine. */
export function valleyOverlapIssues(repo: string): Issue[] {
  const text = readSceneText(repo);
  if (text === null) return [];
  try {
    const gone = goneNumbers(repo);
    const whole = JSON.parse(text) as SceneData;
    const scene = { ...whole, objects: whole.objects.filter((o) => !gone.has(o.i)) };
    const woods = JSON.parse(readFileSync(join(repo, 'game', 'painted', `${SCENE}.woods.json`), 'utf8')) as WoodsData;
    const map = JSON.parse(readFileSync(join(repo, 'content', 'core', 'map.json'), 'utf8')) as { map: { props: MapProp[]; slots: MapSlot[] } };
    return overlapIssues(scene, woods, map.map.props, map.map.slots);
  } catch {
    return [];
  }
}
