/**
 * "No twin in sight" (docs/STANDARDS.md): one recognisable thing never stands twice within a screen's diagonal at the game's zoom.
 * The count is the same drawing (the one each place wears, nodedrawing.ts `drawingAt`) with the same facing, as an unordered pair, over the natural things the kit draws (trees, bushes, rocks,
 * logs, mushrooms), measured in tiles on the map's own placements. It is a warning (`!`): the kit holds one drawing of most kinds, so the
 * rule is broken until a second drawing of each exists. The numbers match the count taken by hand on the painted valley (PR #1152):
 * within 3 tiles, within 6 tiles and within the diagonal.
 */
import type { Bundle } from '@game/kernel';
import { drawingAt, familyOf } from '../../game/src/nodedrawing';
import { mirroredAt } from '../../game/src/plantlook';
import type { Issue } from './load';

/** The screen's diagonal at the game's zoom 3, in tiles (1920 x 1080 at 64 px a tile, three times: sqrt(30^2 + 16.875^2) / 3 ... 11.5 as counted in #1152). */
export const TWIN_DIAGONAL = 11.5;
export const TWIN_RINGS = [3, 6, TWIN_DIAGONAL] as const;

/** The kit's natural things, by the last part of the sprite ref; a node's further drawing (`sprite_more`) counts by its first one's name. */
export const NATURAL = new Set([
  'tree_oak', 'young_tree', 'sapling', 'stump', 'dead_tree',
  'bush_berry', 'bush_berry_b', 'bush_berry_c', 'bush_empty',
  'rock_mossy', 'rock_small', 'rock_stones', 'log_fallen', 'log_mossy',
  'mushroom_patch', 'mushrooms_small', 'glow_mushrooms',
]);

/** `name` says what the thing is (its node family's name), `drawing` the picture it wears: the two are one for a thing with a single drawing. */
export interface Placed { name: string; drawing: string; x: number; y: number }

export function placedNatural(b: Bundle): Placed[] {
  const out: Placed[] = [];
  const add = (ref: string | undefined, x: number, y: number) => {
    if (ref === undefined) return;
    const name = familyOf(b, ref).split('/').pop()!;
    if (NATURAL.has(name)) out.push({ name, drawing: ref, x, y });
  };
  for (const p of b.map.props) add(p.sprite, p.x, p.y);
  for (const [id, inst] of Object.entries(b.instances)) {
    // the painting draws its own trees, each its own picture: the kit's oak is not seen there
    if (inst.kind === 'resource' && b.resources[inst.source]?.painted) continue;
    add(drawingAt(b, id), inst.x, inst.y);
  }
  return out;
}

/** Pairs of the same drawing facing the same way, counted within each ring (cumulative), and per drawing within the last ring. */
export function twinCount(things: Placed[]): { total: number; rings: number[]; byName: Record<string, number> } {
  const rings = TWIN_RINGS.map(() => 0);
  const byName: Record<string, number> = {};
  for (let i = 0; i < things.length; i++) {
    for (let j = i + 1; j < things.length; j++) {
      const a = things[i]!;
      const c = things[j]!;
      if (a.drawing !== c.drawing || mirroredAt(a.name, a.x, a.y) !== mirroredAt(c.name, c.x, c.y)) continue;
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      TWIN_RINGS.forEach((r, k) => {
        if (d <= r) rings[k]!++;
      });
      if (d <= TWIN_DIAGONAL) byName[a.name] = (byName[a.name] ?? 0) + 1;
    }
  }
  return { total: things.length, rings, byName };
}

export function checkTwins(b: Bundle, origin: Record<string, string>): Issue[] {
  const things = placedNatural(b);
  const { total, rings, byName } = twinCount(things);
  if (rings[2] === 0) return [];
  const names = Object.entries(byName).sort((p, q) => q[1] - p[1]).map(([n, c]) => `${n} ${c}`).join(', ');
  return [{
    file: origin[b.map.id] ?? 'content',
    where: 'map.twins',
    message: `No twin in sight (STANDARDS): of ${total} natural kit things, same drawing and same facing stand ${rings[0]} pairs within 3 tiles, ${rings[1]} within 6, ${rings[2]} within the screen's diagonal (${TWIN_DIAGONAL} tiles): ${names}. Add a second drawing of the kind or place another kind`,
    level: 'warning',
  }];
}
