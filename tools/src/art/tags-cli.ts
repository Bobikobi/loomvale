/**
 * The drafts store's order, by code (public #968).
 *
 *   pnpm art:drafts tag [--dry] [--thumbs DIR] [--leftovers DIR] [--no-group] [--set-cutover]
 *       Tags every live draft by the rules of tags.ts (subject, verb, view, in_game, near-duplicate group) and appends one
 *       amendment line per draft that changes. `--dry` writes nothing and prints what it would. A second run adds nothing.
 *       `--leftovers DIR` writes the leftover list and one contact sheet per big group into DIR (a local folder, never committed).
 *   pnpm art:drafts find [--subject S] [--verb V] [--view W] [--status T] [--group G] [--limit N] [--json] [--sheet out.png]
 *       Queries the folded index. Prints id, status, group, store asset and kit file.
 *   pnpm art:drafts pages [--out DIR]
 *       Writes ANIM_INDEX.md/.json and DRAFTS_SUMMARY.md beside the private rows (drafts/pages/ of the record repo), or in DIR.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { DraftIndex, type Draft, INDEX_PATH } from './drafts.js';
import { makeSheet } from './prune-cli.js';
import { ROOT } from './queue.js';
import { readFacts } from './tags-facts.js';
import { phashesOf } from './tags-group.js';
import { CUTOVER_FILE, renderPages } from './tags-check.js';
import { indexHome, saveAtExit } from './drafts-home.js';
import { writeInGame } from './drafts-move.js';
import { leftoverGroups } from './tags-pages.js';
import { keyOf, planTags } from './tags-plan.js';
import { UNKNOWN, statusOf } from './tags.js';

/** Where thumbnails may be: this checkout's library folder, then the main checkout's. */
export function thumbDirs(root = ROOT): string[] {
  return [join(root, '.scratch/art-library/thumb'), join(homedir(), 'Projects/GAME/.scratch/art-library/thumb')];
}

function flagsOf(args: readonly string[]): { flags: Map<string, string | true>; positional: string[] } {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i]!;
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const next = args[i + 1];
    if (['--thumbs', '--leftovers', '--subject', '--verb', '--view', '--status', '--group', '--limit', '--sheet', '--base', '--out'].includes(a) && next !== undefined && !next.startsWith('--')) {
      flags.set(a.slice(2), next);
      i += 1;
    } else flags.set(a.slice(2), true);
  }
  return { flags, positional };
}

const str = (flags: Map<string, string | true>, k: string): string | undefined => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);

/* ---- tag ---- */

function leftoverFiles(drafts: readonly Draft[], dir: string, thumbs: string | null, say: (t: string) => void): void {
  mkdirSync(dir, { recursive: true });
  const groups = leftoverGroups(drafts);
  const lines = ['# Leftovers: drafts the rules could not fully tag', '', `${groups.reduce((a, g) => a + g.all, 0)} drafts in ${groups.length} source labels.`, ''];
  let sheets = 0;
  for (const g of groups) {
    const members = drafts.filter((d) => (d.sources[0]?.label ?? '?') === g.label && (d.subject === undefined || d.verb === undefined || d.view === undefined || d.subject === UNKNOWN || d.verb === UNKNOWN || d.view === UNKNOWN));
    let sheet = '';
    if (thumbs !== null && g.all >= 20) {
      const step = Math.max(1, Math.floor(members.length / 48));
      const files = members.filter((_, i) => i % step === 0).map((d) => join(thumbs, `${d.id}.webp`)).filter((f) => existsSync(f)).slice(0, 48);
      const name = `${String(sheets + 1).padStart(3, '0')}-${g.label.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 50)}.png`;
      if (files.length > 0 && makeSheet(files, join(dir, name))) { sheet = name; sheets += 1; }
    }
    lines.push(`- ${g.label}: ${g.all} (nothing known ${g.none}); runs ${g.runs.map(([r, n]) => `${r || '-'} ${n}`).join(', ')}${sheet === '' ? '' : `; sheet ${sheet}`}`);
  }
  writeFileSync(join(dir, 'leftovers.md'), `${lines.join('\n')}\n`);
  say(`leftovers: ${groups.length} labels, ${sheets} contact sheets, list in ${join(dir, 'leftovers.md')}`);
}

export function tagCommand(args: readonly string[], say: (t: string) => void): number {
  const { flags } = flagsOf(args);
  const index = DraftIndex.open(process.env['ART_DRAFTS_INDEX'] ?? INDEX_PATH);
  const live = index.live();
  const { vocab, inGame } = readFacts(live);
  const thumbArg = str(flags, 'thumbs');
  const thumbs = thumbArg !== undefined ? thumbArg : thumbDirs().find((d) => existsSync(d)) ?? null;
  // hashes only for the drafts that will have all three tags and no hash yet
  const first = planTags({ drafts: live, vocab, hashes: new Map() });
  let hashes = new Map<string, string>();
  if (!flags.has('no-group') && thumbs !== null) {
    const need = live.filter((d) => d.phash === undefined && keyOf(first.tags.get(d.id)!) !== null).map((d) => d.id);
    hashes = phashesOf(need, thumbs);
  } else if (!flags.has('no-group')) say('no thumbnails folder found: no near-duplicate groups (pass --thumbs DIR, or run pnpm art:library once)');
  const plan = planTags({ drafts: live, vocab, hashes: flags.has('no-group') ? new Map() : hashes });
  const total = live.length;
  const pct = (n: number): string => `${Math.round((n * 1000) / total) / 10}%`;
  say(`${total} live drafts. Tagged by code: subject ${plan.filled.subject} (${pct(plan.filled.subject)}), verb ${plan.filled.verb} (${pct(plan.filled.verb)}), view ${plan.filled.view} (${pct(plan.filled.view)}); all three ${[...plan.tags.values()].filter((t) => t.subject !== UNKNOWN && t.verb !== UNKNOWN && t.view !== UNKNOWN).length}; any ${[...plan.tags.values()].filter((t) => t.subject !== UNKNOWN || t.verb !== UNKNOWN || t.view !== UNKNOWN).length}`);
  say(`by rule: ${[...plan.byRule].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  say(`in game: ${plan.inGame} drafts resolved to kit files (${inGame.evidence.bytes} by bytes, ${inGame.evidence.manifest} by manifest line, ${inGame.evidence.pack} by creature pack); ${inGame.unresolved.length} kit pictures have no draft`);
  say(`groups: ${plan.grouped.drafts} drafts in ${plan.grouped.groups} groups (${plan.grouped.singletons} alone); ${plan.noHash} tagged drafts without a picture hash`);
  say(`${plan.amendments.length} amendment lines ${flags.has('dry') ? 'would be appended (--dry: nothing written)' : 'to append'}`);
  const leftDir = str(flags, 'leftovers');
  if (leftDir !== undefined) {
    // the leftover list reads the tags as they will be, so a dry run shows the real result
    const after = live.map((d) => ({ ...d, subject: plan.tags.get(d.id)!.subject, verb: plan.tags.get(d.id)!.verb, view: plan.tags.get(d.id)!.view }));
    leftoverFiles(after, leftDir, thumbs, say);
  }
  if (flags.has('dry')) return 0;
  if (flags.has('set-cutover')) {
    // drafts after this many first lines are "new" to the entry check of `pnpm check` (tags-check.ts)
    writeFileSync(join(ROOT, CUTOVER_FILE), `${JSON.stringify({ note: 'The number of drafts the index held when the tags landed (public #968). Drafts after that many are new: pnpm check warns for one with no subject, verb or view.', drafts: index.drafts.size }, null, 1)}\n`);
    say(`cutover: ${index.drafts.size} drafts, written to ${CUTOVER_FILE}`);
  }
  let written = 0;
  for (const patch of plan.amendments) if (index.amend(patch)) written += 1;
  say(`appended ${written} amendment lines to ${index.writes}`);
  if (process.env['ART_DRAFTS_INDEX'] === undefined) {
    say(writeInGame(ROOT, index));
  }
  return 0;
}

/* ---- find ---- */

export interface Found { id: string; status: string; subject: string; verb: string; view: string; group: string; asset: string; kit: string }

export function findDrafts(live: readonly Draft[], q: { subject?: string; verb?: string; view?: string; status?: string; group?: string }): Found[] {
  return live.flatMap((d) => {
    const subject = d.subject ?? UNKNOWN;
    const verb = d.verb ?? UNKNOWN;
    const view = d.view ?? UNKNOWN;
    const status = statusOf(d);
    if ((q.subject !== undefined && subject !== q.subject) || (q.verb !== undefined && verb !== q.verb) || (q.view !== undefined && view !== q.view) || (q.status !== undefined && status !== q.status) || (q.group !== undefined && d.group !== q.group)) return [];
    return [{ id: d.id, status, subject, verb, view, group: d.group ?? '-', asset: d.stored === null ? '-' : `${d.stored.tag}/${d.stored.assets.raw ?? Object.values(d.stored.assets)[0] ?? '-'}`, kit: (d.in_game ?? []).join(', ') || '-' }];
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function findCommand(args: readonly string[], say: (t: string) => void): number {
  const { flags } = flagsOf(args);
  const live = DraftIndex.open(process.env['ART_DRAFTS_INDEX'] ?? INDEX_PATH).live();
  const q = { subject: str(flags, 'subject'), verb: str(flags, 'verb'), view: str(flags, 'view'), status: str(flags, 'status'), group: str(flags, 'group') };
  const found = findDrafts(live, Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)));
  const limit = Number(str(flags, 'limit') ?? (flags.has('json') ? found.length : 50));
  const shown = found.slice(0, limit);
  if (flags.has('json')) say(JSON.stringify(shown, null, 1));
  else {
    say('id               status       subject          verb       view           group            store asset                                  kit file');
    for (const f of shown) say(`${f.id} ${f.status.padEnd(12)} ${f.subject.padEnd(16)} ${f.verb.padEnd(10)} ${f.view.padEnd(14)} ${f.group.padEnd(16)} ${f.asset.padEnd(44)} ${f.kit}`);
    say(`${found.length} drafts${found.length > shown.length ? `, ${shown.length} shown (--limit N)` : ''}`);
  }
  const sheet = str(flags, 'sheet');
  if (sheet !== undefined) {
    const dir = (str(flags, 'thumbs') !== undefined ? [str(flags, 'thumbs')!] : thumbDirs()).find((d) => existsSync(d));
    const files = dir === undefined ? [] : shown.slice(0, 48).map((f) => join(dir, `${f.id}.webp`)).filter((p) => existsSync(p));
    say(files.length > 0 && makeSheet(files, sheet) ? `sheet of ${files.length} thumbnails: ${sheet}` : 'no sheet: no thumbnails found for these drafts (pnpm art:library fetches them)');
  }
  return 0;
}

/* ---- pages ---- */

export function pagesCommand(args: readonly string[], say: (t: string) => void): number {
  const { flags } = flagsOf(args);
  if (flags.has('check') || (flags.has('out') && str(flags, 'out') === undefined)) throw new Error('Usage: art:drafts pages [--out DIR] (--check is gone: the pages are written beside the private rows)');
  const out = str(flags, 'out');
  const path = process.env['ART_DRAFTS_INDEX'] ?? INDEX_PATH;
  const home = indexHome(path);
  const dir = out ?? join(dirname(home.write), 'pages');
  mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(renderPages(DraftIndex.open(path).live()))) {
    writeFileSync(join(dir, basename(file)), text);
    say(`wrote ${join(dir, basename(file))}`);
  }
  if (out === undefined && home.record !== null) saveAtExit(home);
  return 0;
}

export const TAG_COMMANDS = ['tag', 'find', 'pages'] as const;

export function runTagsCli(argv: readonly string[]): number {
  const [command = '', ...rest] = argv;
  const say = (t: string): void => void process.stdout.write(`${t}\n`);
  switch (command) {
    case 'tag': return tagCommand(rest, say);
    case 'find': return findCommand(rest, say);
    case 'pages': return pagesCommand(rest, say);
    default: throw new Error('Usage: art:drafts <tag|find|pages> ...');
  }
}
