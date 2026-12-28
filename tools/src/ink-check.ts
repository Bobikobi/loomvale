/**
 * The ink edge, measured. The owner decided on 23.10 (PR #305) that "the outline is the one-pixel ink line
 * #1b1a2e, on every sprite", and that a check which measures ink on the edge follows, so the mix of edges
 * cannot come back. Every density 4 sprite outside `tiles/` (ground is seamless and never outlined) and `creatures/`
 * (animals wear no outline: the owner's pick C of 31.10) must
 * carry ink on at least INK_MIN_SHARE of its edge pixels, else an error names it. The 16 px (density 1)
 * sprites got their outline from the 18.10 rule: they are reported as one summary warning, never failed.
 *
 * The townspeople are held by name (owner's pick, 20.12.2026 20:27, public #1523): every sheet of a townsperson, every pose and
 * view, is a 64 px (density 4) sprite and so is measured above; a townsperson's sheet declared at another density would slip to
 * the 16 px warning, so it is an error. A new townsperson's handle is added to TOWNSFOLK.
 */
import { join } from 'node:path';

import type { Assembled } from './assemble';
import { REPO_ROOT, type Issue } from './load';
import { INK_HEX, inkShareOf, outlineReader } from './kit/ink';
import { edgeProblem, measureEdge, ownEdge, wearsOwnEdge } from './kit/own-edge';
import { derivedOf, readPng } from './pngcache';

/** The least share of a rich sprite's edge pixels that must be ink (decision of 23.10, PR #305). */
export const INK_MIN_SHARE = 0.95;

/** Handles of the town's people: their sheets are `chars/<handle>_<pose>_<view>`. */
export const TOWNSFOLK: readonly string[] = ['maru', 'pell', 'wenna'];
const townsperson = (name: string): boolean => TOWNSFOLK.some((h) => name.startsWith(`chars/${h}_`));

export function checkInk(a: Assembled): Issue[] {
  const issues: Issue[] = [];
  let thin = 0;
  let thinUnder = 0;
  // a copy of content/ made elsewhere (a test world, a trial folder) carries no tools/kit-gen, where a sprite's `source` points
  const inRepo = outlineReader(REPO_ROOT);
  for (const [kitId, kit] of Object.entries(a.kits)) {
    // the repository root, from the kit's folder and its path inside the repository
    const noOutline = outlineReader(kit.dir.endsWith(kit.rel) ? kit.dir.slice(0, kit.dir.length - kit.rel.length) : undefined);
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (name.startsWith('tiles/') || name.startsWith('creatures/')) continue; // ground is seamless; animals wear no outline (pick C, 31.10)
      const asked = noOutline(s.source) ?? inRepo(s.source);
      if (asked === true) continue; // its spec entry asked for no outline: a flame (the owner, 21.12)
      let share: number;
      try {
        const png = readPng(join(kit.dir, s.file));
        const frameHeight = s.cols === undefined ? undefined : s.h;
        share = derivedOf(png, `ink:${s.w},${frameHeight}`, () => inkShareOf(png, s.w, frameHeight));
      } catch {
        continue; // a missing or unreadable PNG is checkKits' error to report
      }
      if (townsperson(name) && s.density !== 4) {
        issues.push({
          file: `${kit.rel}/${s.file}`,
          where: `art.ink.${kitId}:${name}`,
          message: `a townsperson's sheet must be a 64 px (density 4) sprite so the ink edge is measured on it (the owner's pick of 20.12.2026)`,
          level: 'error',
        });
      }
      if (s.density === 4) {
        if (share < INK_MIN_SHARE) {
          issues.push({
            file: `${kit.rel}/${s.file}`,
            where: `art.ink.${kitId}:${name}`,
            message: `only ${(share * 100).toFixed(0)}% of its edge pixels are ink ${INK_HEX}, at least ${INK_MIN_SHARE * 100}% is needed. Run "pnpm kit:ink ${kit.rel}".${asked === null ? ` Its source (${s.source?.spec}, ${s.source?.manifest}) does not lead to its spec entry, so an "outline": false there is not seen.` : ''}`,
            level: 'error',
          });
        }
      } else {
        thin++;
        if (share < INK_MIN_SHARE) thinUnder++;
      }
    }
  }
  if (thin > 0) {
    issues.push({
      file: 'content/kit',
      where: 'art.ink16',
      message: `ink on the edge of the 16 px sprites (outline from the 18.10 rule, not enforced): ${thinUnder} of ${thin} are under ${INK_MIN_SHARE * 100}%`,
      level: 'warning',
    });
  }
  return issues;
}

/**
 * The edge a thing on the ground wears in the game (the owner's pick of 28.12, record hub:object-lines-1227:edge): made here as `pnpm bundle` makes it, on a copy, and refused when it comes out dark or thick.
 * The kit's file keeps the ink edge `checkInk` asks for: the bundle turns that line into the thin one, and a line it does not know (another dark colour) is named here.
 * A sprite whose spec entry asked for no outline has no line to thin and is passed by, as in `checkInk`.
 */
export function checkOwnEdge(a: Assembled): Issue[] {
  const issues: Issue[] = [];
  const inRepo = outlineReader(REPO_ROOT);
  for (const [kitId, kit] of Object.entries(a.kits)) {
    const noOutline = outlineReader(kit.dir.endsWith(kit.rel) ? kit.dir.slice(0, kit.dir.length - kit.rel.length) : undefined);
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (!wearsOwnEdge(name, s) || (noOutline(s.source) ?? inRepo(s.source)) === true) continue;
      let problem: string | undefined;
      try {
        const png = readPng(join(kit.dir, s.file));
        const frameHeight = s.cols === undefined ? png.height : s.h;
        problem = derivedOf(png, `own-edge:${s.w},${frameHeight}`, () => {
          const copy = { width: png.width, height: png.height, data: new Uint8Array(png.data) };
          ownEdge(copy, s.w, frameHeight);
          const m = measureEdge(copy, s.w, frameHeight);
          return m && edgeProblem(m);
        });
      } catch {
        continue; // a missing or unreadable PNG is checkKits' error to report
      }
      if (problem) issues.push({ file: `${kit.rel}/${s.file}`, where: `art.edge.${kitId}:${name}`, message: `${problem} (the thin edge of things on the ground, tools/src/kit/own-edge.ts)`, level: 'error' });
    }
  }
  return issues;
}
