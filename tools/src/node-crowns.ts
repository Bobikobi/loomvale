/**
 * `pnpm check` refuses a node or a find of the valley whose drawing stands behind a painted crown (public #1553): the player walks up to a tree and never sees
 * the mushrooms, the herb or the log there is to gather.
 *
 * A node is behind a crown when the middle of its drawing lies in the picture box of a painted tree or bush whose foot is lower on the screen, so the
 * tree is drawn after it. The boxes are the plate's own trees and bushes and every tree set over it (the woods and the kit's). A box is
 * taken whole, its clear corners too: the rule asks for a little more room than the eye does. A node a reaction makes appear is held to it as well,
 * unless its reaction can never hold where it hangs. A node drawn taller than a tile (an oak) shows over what stands before it and is left alone.
 * A find (picked up by hand or dug) lies on the ground, under every tree whatever its foot, and is held to the same rule; the ones the box names and
 * the eye sees are listed in `SEEN_FINDS`.
 *
 * The plate's scene is a store file CI's check does not fetch, so its crowns are kept beside its manifest (`valley-v1.crowns.json`), named by the
 * scene's checksum: a new scene without new crowns fails here. `pnpm painted:crowns` writes the file from the scene.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appearSlots, tagAt, type Bundle } from '@game/kernel';
import { artHeightOf } from './kit/object-sizes';
import { REPO_ROOT, type Issue } from './load';
import { openPaintedScene } from './painted-store';
import { CELL, SCENE, footOf, treeBoxes, type MapProp, type MapSlot, type WoodsData } from './valley-overlap';

const CROWNS = `game/painted/${SCENE}.crowns.json`;
const WOODS = `game/painted/${SCENE}.woods.json`;
const KINDS = new Set(['oak', 'pine', 'snag', 'bush']);

/** A painted tree or bush: its name, its picture box in scene px (left, top, width, height) and the row its foot stands on. */
export type Crown = readonly [who: string, x: number, y: number, w: number, h: number, foot: number];

export interface CrownsFile {
  format: 1;
  scene: string;
  /** the checksum of the scene.json the crowns were read from */
  scene_sha256: string;
  crowns: Crown[];
}

interface PlateObject { i: number; kind: string; x0: number; y0: number; w: number; h: number; fy: number }

export const plateCrowns = (objects: readonly PlateObject[]): Crown[] =>
  objects.filter((o) => KINDS.has(o.kind)).map((o) => [`${o.kind} #${o.i}`, o.x0, o.y0, o.w, o.h, o.fy]);

/** The trees set over the plate: the woods, the map's own kit trees and the oaks planted on slots of one tile. */
export const setCrowns = (woods: WoodsData, props: MapProp[], slots: MapSlot[]): Crown[] =>
  treeBoxes({ cells: [], objects: [] }, woods, props, slots).map((t) => [t.who, t.x, t.y, t.w, t.h, t.y + t.h]);

/** A gatherable thing on a map tile, drawn `art` px tall from the tile's bottom edge; `lies` when it is a find, drawn on the ground under every tree. */
export interface Standing { id: string; x: number; y: number; art: number; lies?: true }

/**
 * Finds the box test names and the eye sees: looked at in the plate at its own size, with the share of the drawing a crown really covers.
 * Each holds for the one tile it was looked at on: a find that moves is judged by the box again.
 */
export const SEEN_FINDS: Readonly<Record<string, readonly [x: number, y: number, hiddenPct: number]>> = {
  'core/ruins-hall#0': [27, 16, 7],
  'core/ruins-hall#2': [28, 16, 8],
  'core/ruins-hall#3': [27, 17, 0],
  'core/lantern-foot#0': [29, 15, 28],
};

/** The crown drawn over the middle of the thing, if there is one. */
export function crownOver(n: Standing, crowns: readonly Crown[]): Crown | undefined {
  if (n.art > CELL) return undefined;
  const [x, foot] = footOf(n.x, n.y);
  const y = foot - n.art / 2;
  return crowns.find(([, cx, cy, w, h, f]) => (n.lies || f + 1 >= foot) && x > cx && x < cx + w && y > cy && y < cy + h);
}

/** Every node of the map that can be gathered and every find, the nodes a reaction makes appear too. Fishing spots lie on the water and are not drawn as a thing. */
export function standingNodes(b: Bundle): Standing[] {
  // an item lying on the ground has no height of its own here: a quarter of a tile
  const art = (sprite: string): number => artHeightOf(sprite.slice(sprite.indexOf(':') + 1)) ?? CELL / 4;
  const out: Standing[] = [];
  for (const [id, n] of Object.entries(b.instances)) {
    const r = n.kind === 'resource' ? b.resources[n.source] : undefined;
    if (r && !r.place.water) out.push({ id, x: n.x, y: n.y, art: art(r.sprite) });
    // a find picked up by hand lies about the middle of its tile, a dug one is a mound at the tile's foot (game/src/scenes/world.ts, buildNodes)
    const t = n.kind === 'treasure' ? b.treasures[n.source] : undefined;
    if (t) out.push({ id, x: n.x, y: n.y, art: t.tool ? CELL / 2 : CELL, lies: true });
  }
  for (const a of appearSlots(b).values()) {
    const on = a.reaction.when.on_tag;
    if (on !== undefined && tagAt(b.map, a.parent.x, a.parent.y) !== on) continue;
    out.push({ id: a.id, x: a.x, y: a.y, art: art(a.def.sprite) });
  }
  return out;
}

export function nodeCrownIssues(b: Bundle, repo = REPO_ROOT): Issue[] {
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(repo, file), 'utf8')) as T;
  // a repository with no painted valley (a test's) has no crowns to stand behind
  if (!existsSync(join(repo, 'game', 'painted', `${SCENE}.json`))) return [];
  for (const file of [CROWNS, WOODS]) {
    if (!existsSync(join(repo, file))) return [{ file, where: 'file', level: 'error', message: 'is missing, and the check of nodes behind crowns reads it ("pnpm painted:crowns" writes the crowns)' }];
  }
  const kept = read<CrownsFile>(CROWNS);
  const scene = read<{ files: { path: string; sha256: string }[] }>(`game/painted/${SCENE}.json`).files.find((f) => f.path === 'scene.json');
  if (kept.scene_sha256 !== scene?.sha256) {
    return [{ file: CROWNS, where: 'scene_sha256', level: 'error', message: 'the crowns were read from another scene.json than the manifest names: run "pnpm painted:crowns"' }];
  }
  const crowns = [...kept.crowns, ...setCrowns(read<WoodsData>(WOODS), b.map.props, b.map.slots)];
  return standingNodes(b).flatMap((n): Issue[] => {
    const over = crownOver(n, crowns);
    if (!over) return [];
    const seen = SEEN_FINDS[n.id];
    if (seen && seen[0] === n.x && seen[1] === n.y) return [];
    return [{
      file: 'content/core/map.json', where: `node.crown:${n.id}`, level: 'error',
      message: `${n.id} (tile ${n.x},${n.y}) stands behind the painted ${over[0]}, which hides it in the valley: move its slot to a tile no crown covers`,
    }];
  });
}

/** Writes the crowns of the scene the manifest names; the scene comes from beside the page, the cache or the store. */
export async function writeCrowns(repo = REPO_ROOT): Promise<number> {
  const manifest = JSON.parse(readFileSync(join(repo, 'game', 'painted', `${SCENE}.json`), 'utf8')) as { files: { path: string; sha256: string }[] };
  const scene = JSON.parse((await openPaintedScene(SCENE)('scene.json')).toString()) as { objects: PlateObject[] };
  const crowns = plateCrowns(scene.objects);
  const head = { format: 1, scene: SCENE, scene_sha256: manifest.files.find((f) => f.path === 'scene.json')!.sha256 };
  writeFileSync(join(repo, CROWNS), `${JSON.stringify(head, null, 1).slice(0, -2)},\n "crowns": [\n${crowns.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n ]\n}\n`);
  return crowns.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`${CROWNS}: ${await writeCrowns()} crowns`);
}
