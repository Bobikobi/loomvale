/**
 * The compare line of a clip in which the figure walks but which is about something else (the valley's mist, a light, a building): it needs no measured walks from outside, because the walk
 * in it is the one the game already has. Nobody's word is taken for that. The gate reads the two builds the clips were taken from (today's game and the lane's):
 *   - every walk sheet is the same in both: the picture byte for byte, and what the build's scripts say of it (poses, travel, fit, painted scale);
 *   - a sheet the clip shows (`measured_from.sheets` of the recorder; every sheet when the meta names none, or one no build has) is `origin/develop`'s now, picture and kit entry;
 *   - any other sheet is develop's picture now or one develop held before (it moved on while the clips were made). A picture that never landed fails, whatever the meta says.
 * And the other clip of the pair is there, with a meta of the same walk: gait, view, pace, poses, cycle and headings (so a code change that lays the same sheets another way is seen).
 * A clip about a gait can never pass here. Not proved: that the two clips were filmed on the two builds named (their step logs carry the build's sha, and are held to it), and a painted scale changed in both.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { GAITS } from '@game/kernel';

import { CARRY } from './clip-gate-load.js';
import type { StepsToday } from './clip-gate-steps.js';
import { git } from './git.js';

/** `compare` of a clip that is about something else than the walk in it. Paths are read from the clip's own folder. */
export interface SubjectComparison {
  /** what the clip is about, in a few words */
  about: string;
  /** the other clip of the pair: today's game on the same walk (in the meta of today's clip, the new one) */
  beside: string;
  /** the folders of the two builds: today's game, and the one this clip was taken from */
  builds: { today: string; ours: string };
  /** a side view: the 60 frames a second log of the clip beside it (its own `--steps`), for a walk that is over the bar of `step-slip` as it ships. Both logs carry `build`, the sha of the build they were taken on */
  steps?: string;
}

export const SUBJECT_BAR =
  "a subject that is no gait, every walk sheet the same in both builds and develop's own (the picture byte for byte, the entry in the scripts), and today's game on the same walk beside it";
export const DEVELOP = 'origin/develop';

/** The clips' verbs a figure travels by: the jog is the game's walk, and a carry is laid by the distance walked. */
const TRAVEL = new Set<string>([...GAITS, 'jog', 'carry']);
const GAIT_WORD = /\b(?:walk|jog|run|sprint|sneak|creep|gait|stride|step|footstep|cadence|pace|foot|feet|leg)(?:s|d|ing|ning|ped|ping|ged|ging)?\b|\b(?:strode|striding|pacing|ran)\b/i;
/** What a carry is about when it is about the carry: asked of `figure-carry` alone, a walking figure may well hold something. */
const CARRY_WORD = /\b(?:carr(?:y|ies|ied|ying)|haul(?:s|ed|ing)?|lug(?:s|ged|ging)?|load(?:s|ed|ing)?|lift(?:s|ed|ing)?)\b/i;
/** How far two takes of one walk may read apart, as a share: the pace line's own tolerance. */
const SAME_WALK = 0.02;
const SAME_WALK_NUMBERS = ['pace_ms_per_tile', 'cycle_ms', 'ground_speed_art_px_per_s'] as const;

const record = (v: unknown): Record<string, unknown> | undefined => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const words = (v: unknown): string | undefined => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined);

/** The object literal that opens at `at` (a `{`), strings of any quote skipped. */
function literal(text: string, at: number): string | undefined {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(at, i + 1);
  }
  return undefined;
}

/** A figure's travel sheet: a townsperson's walk by its name (`pell_walk_left` says nothing of itself), any other by its entry, a `stride` or a clip whose verb is a gait. */
function travels(name: string, entry: string): boolean {
  const verb = /["']?verb["']?:\s*["'`](\w+)["'`]/.exec(entry)?.[1];
  return /_walk_/.test(name) || /["']?stride["']?:\s*\{/.test(entry) || (verb !== undefined && TRAVEL.has(verb));
}

/** Every entry of a figure's sheet in a build's scripts, by its ref: one text for each place that names it. */
export function sheetEntries(build: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const file of readdirSync(join(build, 'assets')).filter((f) => f.endsWith('.js')).sort()) {
    const text = readFileSync(join(build, 'assets', file), 'utf8');
    for (const m of text.matchAll(/["'`]([a-z0-9_-]+\/[a-z0-9_-]+:chars\/[a-z0-9_-]+)["'`]:\s*\{/g)) {
      const entry = literal(text, m.index + m[0].length - 1);
      if (entry !== undefined) out.set(m[1]!, [...(out.get(m[1]!) ?? []), entry]);
    }
  }
  for (const list of out.values()) list.sort();
  return out;
}

const blobOf = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/** How a sheet's poses are laid, as the kit file gives it and the build's own entry repeats it. */
const LAID = ['w', 'h', 'frames', 'density', 'clip', 'stride'] as const;

/** A walk sheet as develop holds it: the git blob of its picture, the picture's path, and how its poses are laid. */
export interface DevelopSheet {
  laid: Record<string, unknown>;
  blob: string;
  path: string;
}

/** The walk sheets develop holds, by ref. */
export function developSheets(root: string, develop: string): Map<string, DevelopSheet> {
  const blobs = new Map<string, string>();
  for (const line of git(root, ['ls-tree', '-r', develop, '--', 'content/kit']).split('\n')) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (m) blobs.set(m[2]!, m[1]!);
  }
  const out = new Map<string, DevelopSheet>();
  for (const path of blobs.keys()) {
    if (!/^content\/kit\/[^/]+\/kit\.json$/.test(path)) continue;
    const pack = JSON.parse(git(root, ['show', `${develop}:${path}`])) as { id?: string; kit?: { sprites?: Record<string, { file?: string } & Record<string, unknown>> } };
    for (const [name, sprite] of Object.entries(pack.kit?.sprites ?? {})) {
      if (!name.startsWith('chars/') || !travels(name, JSON.stringify(sprite))) continue;
      const picture = `${dirname(path)}/${sprite.file}`;
      out.set(`${pack.id}:${name}`, { blob: blobs.get(picture) ?? 'no picture', path: picture, laid: sprite });
    }
  }
  return out;
}

/** A value without its fields that are `false`: the bundle leaves those out. */
const said = (v: unknown): unknown => (record(v) ? Object.fromEntries(Object.entries(v as object).filter(([, x]) => x !== false)) : v);

/** Whether a build's entries lay a sheet as develop's kit file does: the entry that names the picture (the painted scale is code, and is held between the builds only). */
function laidAs(entries: readonly string[], want: Record<string, unknown>): boolean {
  const own = entries.flatMap((entry) => {
    try {
      return [JSON.parse(entry) as Record<string, unknown>];
    } catch {
      return []; // the overlay entries are code, not JSON
    }
  }).filter((entry) => 'frames' in entry);
  return own.length > 0 && own.every((entry) => LAID.every((k) => isDeepStrictEqual(said(entry[k]), said(want[k]))));
}

/** Every picture develop itself has held at a path, as git blobs (its own line of commits, not the tries inside a merged branch). */
function heldBefore(root: string, develop: string, path: string): Set<string> {
  const log = git(root, ['log', '--first-parent', '-m', '--raw', '--no-abbrev', '--no-renames', '--format=', develop, '--', path]);
  return new Set([...log.matchAll(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) /gm)].map((m) => m[1]!));
}

/** What keeps the walk in the two builds from being develop's own; empty when it is. `named` are the sheets the clip's meta says it shows: a name no build has, or no walk among them, and every sheet counts as shown. */
export function sheetProblems(builds: { today: string; ours: string }, root: string, develop: string, named?: readonly string[]): { sheets: number; older: string[]; problems: string[] } {
  const held = developSheets(root, develop);
  const entries = { today: sheetEntries(builds.today), ours: sheetEntries(builds.ours) };
  const refs = new Set(held.keys());
  for (const side of Object.values(entries)) for (const [ref, list] of side) if (list.some((entry) => travels(ref, entry))) refs.add(ref);
  const shown = named?.every((ref) => entries.ours.has(ref)) && named.some((ref) => refs.has(ref)) ? named : undefined;
  const folder = new Map([...held].map(([ref, sheet]) => [ref.split(':')[0]!, sheet.path.slice(0, sheet.path.indexOf('/chars/'))]));
  const problems: string[] = [];
  const older: string[] = [];
  if (held.size === 0) problems.push('develop holds no walk sheet: nothing to compare with');
  for (const ref of [...refs].sort()) {
    const [pack, name] = ref.split(':') as [string, string];
    const picture = (side: 'today' | 'ours'): string | undefined => {
      const file = join(builds[side], 'kit', pack, `${name}.png`);
      return existsSync(file) ? blobOf(readFileSync(file)) : undefined;
    };
    const [was, now] = [picture('today'), picture('ours')];
    const [a, b] = [entries.today.get(ref) ?? [], entries.ours.get(ref) ?? []];
    const live = held.get(ref);
    if (was !== now) problems.push(`${ref} is not the same picture in the two builds`);
    else if (!isDeepStrictEqual(a, b)) problems.push(`${ref} is laid another way in the build of ours (its poses, travel, fit or scale)`);
    else if (now === undefined || a.length === 0) {
      // a sheet develop gained after both builds were made is in neither, and so not in the clip
      if (now !== undefined || a.length > 0 || shown === undefined || shown.includes(ref)) problems.push(`${ref} is not in the builds`);
      else older.push(ref);
    } else if (live?.blob === now && laidAs(a, live.laid)) continue;
    else if (live?.blob === now && (shown === undefined || shown.includes(ref))) problems.push(`${ref} is not laid as develop's kit file says (its poses, travel or anchor)`);
    else if (shown === undefined || shown.includes(ref)) problems.push(`${ref} is not develop's picture`);
    else if (heldBefore(root, develop, live?.path ?? `${folder.get(pack)}/${name}.png`).has(now)) older.push(ref);
    else problems.push(`${ref} is a picture develop never held`);
  }
  return { sheets: refs.size, older, problems };
}

/** What tells two takes of one walk apart by their metas; empty when they are the same walk. */
export function walkProblems(ours: object, today: object): string[] {
  const [a, b] = [ours as Record<string, unknown>, today as Record<string, unknown>];
  // a clip may name no view (it is judged as a side one); then the other may not name one either
  const problems = (['body', 'view', 'poses', 'heading_samples'] as const).filter((k) => (k !== 'view' && a[k] === undefined) || !isDeepStrictEqual(a[k], b[k])).map((k) => `${k} is missing or not the same in the clip beside it`);
  for (const k of SAME_WALK_NUMBERS) {
    const [x, y] = [a[k], b[k]];
    if (typeof x !== 'number' || typeof y !== 'number' || !(x > 0) || !(Math.abs(x - y) <= SAME_WALK * x)) problems.push(`${k} is missing or not the same in the clip beside it`);
  }
  return problems;
}

function shownSheets(meta: object): string[] | undefined {
  const sheets = record((meta as { measured_from?: unknown }).measured_from)?.sheets;
  return Array.isArray(sheets) && sheets.length > 0 && sheets.every((s) => typeof s === 'string') ? (sheets as string[]) : undefined;
}

/** The compare line of a clip about something else than the walk in it (`compare.about`). `clip` is the clip's own path, `root` a checkout that knows `develop`. */
export function checkSubject(meta: object & { compare?: unknown; body?: string }, clip: string, root: string, body = meta.body, develop = DEVELOP): { pass: boolean; value: unknown } {
  const block = record(meta.compare) ?? {};
  const about = words(block.about);
  const beside = words(block.beside);
  const named = record(block.builds) ?? {};
  const folders = { today: words(named.today), ours: words(named.ours) };
  const problems: string[] = [];
  const read: Record<string, unknown> = {};
  if (!about) problems.push('compare.about must say what the clip is about');
  else if (GAIT_WORD.test(about) || (body === CARRY && CARRY_WORD.test(about))) problems.push(`compare.about names a gait ("${about}"): a clip about how a body travels owes the measured walks (if it is not about that, say it in other words)`);
  if (!body?.startsWith('figure-')) problems.push(`compare.about is for a clip in which the figure walks, not for body "${body}"`);
  if (block.refs !== undefined || block.ours !== undefined) problems.push('compare.about and a measured block do not go together');
  const here = dirname(resolve(clip));
  try {
    const other = beside === undefined ? undefined : resolve(here, beside);
    if (other === undefined) problems.push("compare.beside must name the other clip of the pair (today's game on the same walk)");
    else if (other === resolve(clip) || (existsSync(other) && existsSync(clip) && readFileSync(other).equals(readFileSync(clip)))) problems.push('compare.beside is the clip itself');
    else if (!existsSync(other) || !existsSync(`${other}.meta.json`)) problems.push(`the clip beside it, or its meta, is not there: ${beside}`);
    else problems.push(...walkProblems(meta, JSON.parse(readFileSync(`${other}.meta.json`, 'utf8')) as object));
    if (!folders.today || !folders.ours) problems.push('compare.builds must name the two builds, today and ours');
    else {
      const builds = { today: resolve(here, folders.today), ours: resolve(here, folders.ours) };
      const missing = Object.entries(builds).filter(([, dir]) => !existsSync(join(dir, 'assets')));
      if (missing.length === 0 && realpathSync(builds.today) === realpathSync(builds.ours)) problems.push('compare.builds names one build twice');
      else if (missing.length > 0) problems.push(...missing.map(([side, dir]) => `the build of ${side} is not there: ${dir}`));
      else {
        read.develop = git(root, ['rev-parse', '--short=9', `${develop}^{commit}`]).trim();
        const found = sheetProblems(builds, root, develop, shownSheets(meta));
        read.walk_sheets = found.sheets;
        if (found.older.length > 0) read.not_shown_and_older_than_develop = found.older;
        problems.push(...found.problems);
      }
    }
  } catch (error) {
    problems.push(`the clips, the builds or develop could not be read: ${(error as Error).message.split('\n')[0]}`);
  }
  return { pass: problems.length === 0, value: { about: about ?? null, beside: beside ?? null, ...read, ...(problems.length > 0 ? { problems } : {}) } };
}

/** The sha of a build, which a recorder writes into its step log as `build`: of the page itself, for it names the entry script by its content, and the entry every other script. */
export const buildSha = (build: string): string => createHash('sha256').update(readFileSync(join(build, 'index.html'))).digest('hex');

/** What `step-slip` reads of the clip beside this one. Only for a clip whose `compare` line passed: its walk sheets are develop's, so the walk in it is the one the game ships. */
export function stepsBeside(meta: { compare?: unknown }, clip: string, root: string, cells: { sheet?: Buffer; width?: number; log?: string }, develop = DEVELOP): StepsToday {
  const steps = words(record(meta.compare)?.steps);
  const here = dirname(resolve(clip));
  const named = record(record(meta.compare)?.builds) ?? {};
  const builds = [named.today, named.ours].map((dir) => resolve(here, String(dir)));
  let held: Map<string, DevelopSheet> | undefined;
  const liveSheets = () => held ??= developSheets(root, develop);
  // develop's picture now, and the one both takes were filmed with: a sheet the clip does not name may be an older one in the builds
  const shipped = (tex: string, width = cells.width): boolean => {
    const live = liveSheets().get(tex);
    if (live === undefined || cells.sheet === undefined || (width !== undefined && width !== live.laid.w)) return false;
    const files = builds.map((dir) => join(dir, 'kit', `${tex.replace(':', '/')}.png`));
    return live.blob === blobOf(cells.sheet) && files.every((file) => existsSync(file) && readFileSync(file).equals(cells.sheet!));
  };
  const shippedHold = (width: number): boolean =>
    Array.from(shownSheets(meta) ?? liveSheets().keys()).some((tex) => shipped(tex, width));
  const today = { shipped, shippedHold };
  if (steps === undefined) return today;
  const path = resolve(here, steps);
  if (!existsSync(path)) return { ...today, problem: `the log of the clip beside it is not there: ${steps}` };
  if (cells.log !== undefined && existsSync(cells.log) && realpathSync(path) === realpathSync(cells.log)) return { ...today, problem: 'compare.steps is the log of this clip itself' };
  try {
    // the two takes come from the two builds of the pair, one each
    const shas = builds.map(buildSha);
    const log = readFileSync(path, 'utf8');
    const [own, other] = [cells.log === undefined ? '{}' : readFileSync(cells.log, 'utf8'), log].map((text) => shas.indexOf(String(record(JSON.parse(text))?.build)));
    if (own === -1) return { ...today, problem: 'the log of this clip carries no `build`, or one that is not named in compare.builds' };
    if (other === -1) return { ...today, problem: 'the log of the clip beside it carries no `build`, or one that is not named in compare.builds' };
    if (own === other) return { ...today, problem: 'both logs were taken on one build' };
    return { ...today, log };
  } catch (error) {
    return { ...today, problem: `the logs or the builds could not be read: ${(error as Error).message.split('\n')[0]}` };
  }
}
