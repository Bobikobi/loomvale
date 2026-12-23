/**
 * The size of every object placed on a painted land, held to the figure (the rule and the rows: kit/object-sizes.ts). An error, never a warning (the manager, 19.12: a final rule goes into code).
 * Placed: the map's props, the plants and trees of the nodes with every stage they pass through, what a reaction makes appear, the dig spots, what a camp and a restore put up, the burning look of a fire, and the cover the
 * plan names for a region. Left out: what is not a drawn object of its own - people and creatures (their sheets have their own rules), items (a find on the ground is capped by GROUND_FIND),
 * ground tiles, the 16 px stand-ins, and markers with no ink (kit/scale.ts INKLESS).
 */
import type { Bundle } from '@game/kernel';
import { DIG_SPOT_SPRITE } from '../../game/src/config';
import { drawingsOf, emptiesOf, familyOf } from '../../game/src/nodedrawing';
import type { Issue } from './load';
import { INKLESS } from './kit/scale';
import { OBJECT_SIZES, sizeProblem, type ObjectSize } from './kit/object-sizes';

/** the burning look every fire prop takes (world.ts FIRE_LIT_SPRITE) */
const FIRE_LIT = 'core/base-kit:props/campfire_lit';
const pathOf = (ref: string): string => ref.slice(ref.indexOf(':') + 1);

/** Every prop sprite placed on the map, with the content id that places it first. */
export function placedProps(b: Bundle): Map<string, string> {
  const out = new Map<string, string>();
  const add = (ref: string | undefined, by: string): void => {
    if (ref === undefined || out.has(ref)) return;
    const path = pathOf(ref);
    const s = b.sprites[ref];
    if (!path.startsWith('props/') || INKLESS.includes(path) || !s || s.density !== 4) return;
    out.set(ref, by);
  };
  for (const p of b.map.props) {
    add(p.sprite, p.id ?? b.map.id);
    if (p.fire) add(FIRE_LIT, p.id ?? b.map.id);
  }
  for (const r of b.map.plan?.regions ?? []) for (const ref of Object.keys(r.cover ?? {})) add(ref, b.map.id);
  for (const i of Object.values(b.instances)) {
    if (i.kind !== 'resource') {
      add(DIG_SPOT_SPRITE, i.source);
      continue;
    }
    const r = b.resources[i.source];
    for (const ref of [...(r ? [...drawingsOf(r), ...emptiesOf(r)] : []), ...(r?.growth ?? [])]) add(ref, i.source);
  }
  for (const r of Object.values(b.reactions)) if ('appear' in r.then) for (const v of ['', '_b', '_c', '_d']) add(r.then.appear.sprite + v, r.id); // with the drawn variants it is dealt in (plantlook.ts appearPictures)
  for (const c of Object.values(b.camps)) add(c.sprite, c.id);
  for (const r of Object.values(b.restores)) for (const ref of [r.before, r.after]) add(ref, r.id);
  return out;
}

export function checkObjectSizes(b: Bundle, origin: Readonly<Record<string, string>>, table: Readonly<Record<string, ObjectSize>> = OBJECT_SIZES): Issue[] {
  const issues: Issue[] = [];
  for (const [ref, by] of placedProps(b)) {
    const message = sizeProblem(pathOf(familyOf(b, ref)), table);
    if (message) issues.push({ file: origin[by] ?? 'content/core/map.json', where: `art.size.${ref}`, message: `${ref} ${message}`, level: 'error' });
  }
  return issues;
}
