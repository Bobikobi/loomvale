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
import type { Issue } from './load';
import { INK_HEX, inkShareOf } from './kit/ink';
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
  for (const [kitId, kit] of Object.entries(a.kits)) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (name.startsWith('tiles/') || name.startsWith('creatures/')) continue; // ground is seamless; animals wear no outline (pick C, 31.10)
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
          file: `content/kit/${kitId}/${s.file}`,
          where: `art.ink.${kitId}:${name}`,
          message: `a townsperson's sheet must be a 64 px (density 4) sprite so the ink edge is measured on it (the owner's pick of 20.12.2026)`,
          level: 'error',
        });
      }
      if (s.density === 4) {
        if (share < INK_MIN_SHARE) {
          issues.push({
            file: `content/kit/${kitId}/${s.file}`,
            where: `art.ink.${kitId}:${name}`,
            message: `only ${(share * 100).toFixed(0)}% of its edge pixels are ink ${INK_HEX}, at least ${INK_MIN_SHARE * 100}% is needed. Run "pnpm kit:ink".`,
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
