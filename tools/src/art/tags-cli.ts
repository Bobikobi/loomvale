/**
 * The drafts store's order, by code (public #968).
 *
 *   pnpm art:drafts tag [--dry] [--thumbs DIR] [--leftovers DIR] [--no-group]
 *       Tags every live draft by the rules of tags.ts (subject, verb, view, in_game, near-duplicate group) and appends one
 *       amendment line per draft that changes. `--dry` writes nothing and prints what it would. A second run adds nothing.
 *       `--leftovers DIR` writes the leftover list and one contact sheet per big group into DIR (a local folder, never committed).
 *   pnpm art:drafts find [--subject S] [--verb V] [--view W] [--status T] [--group G] [--limit N] [--json] [--sheet out.png]
 *       Queries the folded index. Prints id, status, group, store asset and kit file.
 *   pnpm art:drafts pages [--check]
 *       Writes docs/art/ANIM_INDEX.md/.json and docs/art/DRAFTS_SUMMARY.md; with --check writes nothing and exits 1 when stale.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { DraftIndex, type Draft, INDEX_PATH } from './drafts.js';
import { makeSheet } from './prune-cli.js';
import { ROOT } from './queue.js';
import { readFacts } from './tags-facts.js';
import { phashesOf } from './tags-group.js';
import { ANIM_JSON, ANIM_MD, INVENTORY_JSON, SUMMARY_MD, type InventoryRow, buildAnimIndex, leftoverGroups, renderAnimJson, renderAnimMd, renderSummary } from './tags-pages.js';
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
    if (['--thumbs', '--leftovers', '--subject', '--verb', '--view', '--status', '--group', '--limit', '--sheet', '--base'].includes(a) && next !== undefined && !next.startsWith('--')) {
      flags.set(a.slice(2), next);
      i += 1;
    } else flags.set(a.slice(2), true);
  }
  return { flags, positional };
}

const str = (flags: Map<string, string | true>, k: string): string | undefined => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);

/* ---- the pages ---- */

export function readInventoryRows(root = ROOT): InventoryRow[] {
  const file = join(root, INVENTORY_JSON);
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, 'utf8')) as { rows: InventoryRow[] }).rows;
}

/** The three pages as text, from the repo's index and inventory. */
export function renderPages(drafts: readonly Draft[], root = ROOT): Record<string, string> {
  const anim = buildAnimIndex(drafts, readInventoryRows(root));
  return { [ANIM_MD]: renderAnimMd(anim), [ANIM_JSON]: renderAnimJson(anim), [SUMMARY_MD]: renderSummary(drafts) };
}

/** The pages that are not what the repo makes now (a missing file counts). */
export function stalePages(indexPath = INDEX_PATH, root = ROOT): string[] {
  const live = DraftIndex.open(indexPath).live();
  const pages = renderPages(live, root);
  return Object.entries(pages).filter(([file, text]) => !existsSync(join(root, file)) || readFileSync(join(root, file), 'utf8') !== text).map(([file]) => file);
}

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
  let written = 0;
  for (const patch of plan.amendments) if (index.amend(patch)) written += 1;
  say(`appended ${written} amendment lines to ${index.path}`);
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
  if (flags.has('check')) {
    const stale = stalePages();
    say(stale.length === 0 ? 'drafts pages: fresh' : `drafts pages: stale: ${stale.join(', ')} (run pnpm art:drafts pages)`);
    return stale.length === 0 ? 0 : 1;
  }
  const pages = renderPages(DraftIndex.open(process.env['ART_DRAFTS_INDEX'] ?? INDEX_PATH).live());
  for (const [file, text] of Object.entries(pages)) {
    mkdirSync(join(ROOT, file, '..'), { recursive: true });
    writeFileSync(join(ROOT, file), text);
    say(`wrote ${file}`);
  }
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
