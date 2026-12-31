/**
 * A root kind: a drawing of a tree that is another one to the pixel, crown and trunk, and stands on other roots. The tree's size is judged on the first drawing alone (scale.ts): a longer root
 * adds rows under the trunk and makes no taller tree. It is lit as the first drawing is, too (normals.ts waitsWithItsTree). What gives it that right is checked: a crown or trunk pixel that is not the first one's is an error.
 */
import type { PNG } from 'pngjs';

/** The kit the root kinds are in, as its sprites' keys begin. */
export const ROOT_KIT = 'core/base-kit:';

/** The first drawing of each root kind, by the kit's sprite name, and how far over the frame's lower edge its roots may differ, sheet px. */
export const ROOT_KINDS: Readonly<Record<string, { first: string; roots: number }>> = Object.fromEntries(
  ['b', 'c', 'd', 'e', 'f', 'g'].map((k) => [`props/tree_oak_${k}`, { first: 'props/tree_oak', roots: 33 }]),
);

/** How many pixels of the crown and trunk differ, clear pixels alike whatever colour lies under them. */
export function crownDiffers(first: Pick<PNG, 'width' | 'height' | 'data'>, kind: Pick<PNG, 'width' | 'height' | 'data'>, roots: number): number {
  if (first.width !== kind.width || first.height !== kind.height) return Infinity;
  let n = 0;
  for (let i = 0; i < first.width * (first.height - roots) * 4; i += 4) {
    const clear = first.data[i + 3] === 0 && kind.data[i + 3] === 0;
    if (!clear && [0, 1, 2, 3].some((c) => first.data[i + c] !== kind.data[i + c])) n++;
  }
  return n;
}

/** What is wrong with a root kind's picture, or undefined. */
export function rootKindProblem(name: string, first: Pick<PNG, 'width' | 'height' | 'data'>, kind: Pick<PNG, 'width' | 'height' | 'data'>): string | undefined {
  const rule = ROOT_KINDS[name];
  if (!rule) return undefined;
  const n = crownDiffers(first, kind, rule.roots);
  if (n === 0) return undefined;
  const what = n === Infinity ? 'its frame is another size' : `${n} pixel(s) of its crown or trunk are not that drawing's`;
  return `${name} is a root kind of ${rule.first} (tools/src/kit/root-kinds.ts) and is measured as it, but ${what}: over its lowest ${rule.roots} rows it must be the same drawing`;
}
