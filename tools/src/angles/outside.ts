/**
 * What `pnpm check` says about a flat round picture the angle ruler reads outside the accepted range (docs/art/ANGLE_RULER.md): one `!` line
 * (a warning, never an error) for every kit picture that is new or changed against the base and is classed `flat-round` (a ring, a pit, a disc,
 * a campfire) whose reading, with its band, lies wholly outside `range.json`. A picture that has not changed is not named: one that
 * already reads outside is listed by `pnpm valley:angles`, not on every run (none does since the pit's redraw of 22.12).
 *
 * Only a sprite named `flat-round` in `classes.json` is read: the class is the curator's call, so a new ring that is not classed yet is not judged
 * here (it shows as unclassified in the index). The ruler runs only when such a picture changed, so an ordinary run of check pays nothing.
 */
import { execFileSync } from 'node:child_process';
import type { Issue } from '../load';
import classesFile from './classes.json' with { type: 'json' };
import { type Angles, buildAngles } from './valley-angles';
import type { Assembled } from '../assemble';

const KIT_DIR = 'content/kit/';
const SPRITES = classesFile.sprites as Record<string, string>;

/** The sheet path of a flat-round sprite key. */
export const sheetOfKey = (key: string): string => `${KIT_DIR}${key}.png`;

/** Runs git in `cwd`; stdout, or null when git fails. */
export type GitLines = (args: string[], cwd: string) => string | null;

const gitLines: GitLines = (args, cwd) => {
  try {
    return execFileSync('git', args, { cwd, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
  } catch {
    return null;
  }
};

/** The kit pictures added or changed against `base`, in the working tree (committed or not), plus untracked ones. */
export function changedKitPictures(base: string, root: string, git: GitLines = gitLines): Set<string> {
  const out = new Set<string>();
  const diff = git(['diff', '--name-only', '--diff-filter=AMR', base, '--', KIT_DIR], root);
  const fresh = git(['ls-files', '--others', '--exclude-standard', '--', KIT_DIR], root);
  for (const text of [diff, fresh]) {
    for (const line of (text ?? '').split('\n')) if (line.endsWith('.png')) out.add(line.trim());
  }
  return out;
}

/** The flat-round sprites of `classes.json` whose picture is in `changed`. */
export function changedFlatRound(changed: ReadonlySet<string>, classes: Readonly<Record<string, string>> = SPRITES): string[] {
  return Object.entries(classes).filter(([key, cls]) => cls === 'flat-round' && changed.has(sheetOfKey(key))).map(([key]) => key).sort();
}

/** One warning per changed flat-round row the ruler reads outside the range. Pure. */
export function outsideIssues(x: Pick<Angles, 'rows' | 'range'>, changed: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = [];
  for (const r of x.rows) {
    if (r.class !== 'flat-round' || r.verdict !== 'outside' || r.pitch === null || !changed.has(r.sheet)) continue;
    issues.push({
      file: r.sheet,
      where: `art.angle:${r.sprite}`,
      message: `the angle ruler reads this flat round picture at ${r.pitch} degrees (+-${r.band}), outside the game's camera range ${x.range.lo}-${x.range.hi}: draw it again at the camera's pitch (docs/art/ANGLE_RULER.md, \`pnpm valley:angles --measure ${r.sheet}\`). A warning, not a failure.`,
      level: 'warning',
    });
  }
  return issues;
}

/** The check's lines for a repository: nothing when no base, or no flat-round picture changed. */
export function angleOutsideIssues(assembled: Assembled, base: string | null, root: string, git: GitLines = gitLines, read: (a: Assembled) => Pick<Angles, 'rows' | 'range'> = buildAngles): Issue[] {
  if (base === null || !assembled.bundle) return [];
  const changed = changedKitPictures(base, root, git);
  if (changedFlatRound(changed).length === 0) return [];
  return outsideIssues(read(assembled), changed);
}
