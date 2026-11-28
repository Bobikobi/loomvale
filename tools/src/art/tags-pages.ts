/**
 * The two generated pages of the drafts store (`pnpm art:drafts pages`, checked fresh by `pnpm check`):
 *
 * - `docs/art/ANIM_INDEX.md` and `.json`: for each body (a race, a creature, an NPC) a table of verb by view, each cell `in game`,
 *   `draft only` or `missing`.
 * - `docs/art/DRAFTS_SUMMARY.md`: counts by subject, status, pool and route, and the leftover groups.
 *
 * Both are pure functions of the committed index and the committed VALLEY_INVENTORY.json: no thumbnails, no GitHub, no clock, a
 * stable sort everywhere, so the same repo makes the same bytes on any machine.
 *
 * How a take is counted: a take is one run folder of one source label (`<label>|<run>`): the frames of one generation job share a
 * run folder, so a clip drawn as eight frames is one take, and redraws of it are more.
 */
import { CLIP_VERBS } from '@game/schema';

import type { Draft } from './drafts.js';
import { UNKNOWN, statusOf } from './tags.js';

export const ANIM_MD = 'docs/art/ANIM_INDEX.md';
export const ANIM_JSON = 'docs/art/ANIM_INDEX.json';
export const SUMMARY_MD = 'docs/art/DRAFTS_SUMMARY.md';
export const INVENTORY_JSON = 'docs/design/VALLEY_INVENTORY.json';
export const GAPS_MD = 'docs/design/VALLEY_GAPS.md';

export interface InventoryRow { id: string; kind: string; state: string; frames: number | null; sheet: string | null }

const VIEW_COLUMNS = ['front', 'back', 'side', 'three-quarter', 'top'] as const;
const BASE_VIEWS = ['front', 'back', 'side'] as const;
const KIT_VIEW: Record<string, string> = { left: 'side', right: 'side', front: 'front', back: 'back' };

export const takeOf = (d: Draft): string => `${d.sources[0]?.label ?? '?'}|${d.sources[0]?.run ?? ''}`;

const known = (v: string | undefined): v is string => v !== undefined && v !== UNKNOWN;

/** Count then name: the order every table of these pages uses. */
function ranked(counts: ReadonlyMap<string, number>): [string, number][] {
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

function tally(drafts: readonly Draft[], f: (d: Draft) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of drafts) m.set(f(d), (m.get(f(d)) ?? 0) + 1);
  return m;
}

const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]): string[] => [
  `| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`),
];

/* ---- the anim index ---- */

export type CellState = 'in game' | 'draft only' | 'missing';

export interface Cell {
  body: string;
  verb: string;
  view: string;
  state: CellState;
  /** The game asks for this clip (the inventory has a row for it). */
  asked: boolean;
  frames: number | null;
  file: string | null;
  /** Distinct takes among the live tagged drafts of the cell. */
  takes: number;
  groups: string[];
}

export interface AnimIndex {
  bodies: { id: string; kind: 'race' | 'creature' | 'npc'; cells: Cell[] }[];
  totals: { cells: number; 'in game': number; 'draft only': number; missing: number; asked: number; askedMissing: number };
  /** Live drafts the index counts in a cell (subject, verb and view all known and the subject is a body). */
  drafts: number;
}

const RACE_ORDER = ['human', 'elf', 'skeleton'];

function verbOrder(verbs: Iterable<string>): string[] {
  const rank = new Map<string, number>([['walk', 0], ['idle', 1], ...(CLIP_VERBS as readonly string[]).map((v, i) => [v, i + 2] as [string, number])]);
  return [...new Set(verbs)].sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999) || (a < b ? -1 : 1));
}

export function buildAnimIndex(drafts: readonly Draft[], rows: readonly InventoryRow[]): AnimIndex {
  const kindOf = new Map<string, 'race' | 'creature' | 'npc'>();
  const asked = new Map<string, InventoryRow>();
  for (const r of rows) {
    const m = /^core\/([a-z_]+):([a-z_]+):(front|back|left)$/.exec(r.id);
    if (m === null) continue;
    const [, body, verb, view] = m as unknown as [string, string, string, string];
    if (r.kind === 'figure clip') kindOf.set(body, 'race');
    else if (r.kind === 'creature clip') kindOf.set(body, 'creature');
    else continue;
    asked.set(`${body}|${verb}|${KIT_VIEW[view]!}`, r);
  }
  for (const r of rows) {
    const m = /^core\/([a-z_]+):([a-z_]+)$/.exec(r.id);
    if (m !== null && r.kind === 'npc clip') {
      kindOf.set(m[1]!, 'npc');
      asked.set(`${m[1]!}|${m[2]!}|front`, r);
    }
  }
  // the live drafts that say what they are, by body
  const cellDrafts = new Map<string, Draft[]>();
  let counted = 0;
  for (const d of drafts) {
    if (!known(d.subject) || !known(d.verb) || !known(d.view) || !kindOf.has(d.subject)) continue;
    const k = `${d.subject}|${d.verb}|${d.view}`;
    cellDrafts.set(k, [...(cellDrafts.get(k) ?? []), d]);
    counted += 1;
  }
  const bodies: AnimIndex['bodies'] = [];
  const order = [
    ...RACE_ORDER.filter((b) => kindOf.get(b) === 'race'), ...[...kindOf].filter(([b, k]) => k === 'race' && !RACE_ORDER.includes(b)).map(([b]) => b).sort(),
    ...[...kindOf].filter(([, k]) => k === 'creature').map(([b]) => b).sort(),
    ...[...kindOf].filter(([, k]) => k === 'npc').map(([b]) => b).sort(),
  ];
  const totals = { cells: 0, 'in game': 0, 'draft only': 0, missing: 0, asked: 0, askedMissing: 0 };
  for (const body of order) {
    const verbs = verbOrder([...asked.keys()].filter((k) => k.startsWith(`${body}|`)).map((k) => k.split('|')[1]!).concat([...cellDrafts.keys()].filter((k) => k.startsWith(`${body}|`)).map((k) => k.split('|')[1]!)));
    const views = [...BASE_VIEWS, ...(['three-quarter', 'top'] as const).filter((v) => [...cellDrafts.keys()].some((k) => k.startsWith(`${body}|`) && k.endsWith(`|${v}`)))];
    const cells: Cell[] = [];
    for (const verb of verbs) {
      for (const view of views) {
        const key = `${body}|${verb}|${view}`;
        const row = asked.get(key);
        const ds = cellDrafts.get(key) ?? [];
        const inGame = row !== undefined && (row.state === 'drawn clip' || row.state === '16px' || row.state === 'rich') && row.sheet !== null;
        const state: CellState = inGame ? 'in game' : ds.length > 0 ? 'draft only' : 'missing';
        cells.push({
          body, verb, view, state, asked: row !== undefined, frames: inGame ? row.frames : null, file: inGame ? row.sheet : null,
          takes: new Set(ds.map(takeOf)).size, groups: [...new Set(ds.flatMap((d) => (d.group === undefined ? [] : [d.group])))].sort(),
        });
        totals.cells += 1;
        totals[state] += 1;
        if (row !== undefined) {
          totals.asked += 1;
          if (state === 'missing') totals.askedMissing += 1;
        }
      }
    }
    bodies.push({ id: body, kind: kindOf.get(body)!, cells });
  }
  return { bodies, totals, drafts: counted };
}

const cellText = (c: Cell): string => {
  const groups = c.groups.length === 0 ? '' : `, groups ${c.groups.slice(0, 3).join(' ')}${c.groups.length > 3 ? ` +${c.groups.length - 3}` : ''}`;
  if (c.state === 'in game') return `in game (${c.frames ?? 1} frames, ${c.file!.replace(/^content\/kit\//, '')})${c.takes > 0 ? `; ${c.takes} draft takes` : ''}`;
  if (c.state === 'draft only') return `draft only (${c.takes} take${c.takes === 1 ? '' : 's'}${groups})`;
  return c.asked ? '**missing**' : 'missing';
};

export function renderAnimMd(index: AnimIndex): string {
  const t = index.totals;
  const out = [
    '# Animation index',
    '',
    '<!-- generated by `pnpm art:drafts pages`; do not edit by hand. `pnpm check` warns when it is stale. -->',
    '',
    'What the game has and what the drafts store holds for each body, by verb and view. Read the cell, not the picture: a manager who asks "which elf idle takes do we have, which is in the game, which view is missing" finds it here.',
    '',
    '- **in game**: the kit holds a sheet that plays it (frames, kit file). The game asks for the clip when the cell has a row in `docs/design/VALLEY_INVENTORY.json`.',
    '- **draft only**: no sheet in the game, and the store holds drafts tagged with this body, verb and view (`pnpm art:drafts tag`). Takes: a take is one run folder of one source label, so the frames of one job are one take. Groups are near-duplicate groups (`pnpm art:drafts find --group <id>`).',
    '- **missing**: neither. In bold when the game asks for the clip.',
    '- A view `side` covers the kit\'s `left`. Drafts whose subject, verb or view the rules could not read are not here: they are the leftovers in `docs/art/DRAFTS_SUMMARY.md`.',
    '',
    `Cells: ${t.cells}; in game ${t['in game']}, draft only ${t['draft only']}, missing ${t.missing}. Cells the game asks for: ${t.asked}, of which missing ${t.askedMissing}. Tagged drafts counted: ${index.drafts}.`,
    '',
    `TODO: \`${GAPS_MD}\` (public #967, #969) names the animations the valley still needs; they are not read from it yet. Until they are, "asked" means a row of the valley inventory. When that page is machine-readable, add its required verbs as rows here.`,
    '',
  ];
  for (const b of index.bodies) {
    const views = [...new Set(b.cells.map((c) => c.view))];
    const verbs = [...new Set(b.cells.map((c) => c.verb))];
    out.push(`## ${b.id} (${b.kind})`, '');
    out.push(...table(['verb', ...views], verbs.map((v) => [`\`${v}\``, ...views.map((w) => cellText(b.cells.find((c) => c.verb === v && c.view === w)!))])), '');
  }
  return `${out.join('\n')}`;
}

export function renderAnimJson(index: AnimIndex): string {
  return `${JSON.stringify({ generated_by: 'pnpm art:drafts pages (tools/src/art/tags-pages.ts)', totals: index.totals, tagged_drafts: index.drafts, bodies: index.bodies }, null, 1)}\n`;
}

/* ---- the summary ---- */

/** A draft the rules could not fully read: some of subject, verb, view is unknown. */
export const isLeftover = (d: Draft): boolean => !known(d.subject) || !known(d.verb) || !known(d.view);

export function leftoverGroups(drafts: readonly Draft[]): { label: string; all: number; none: number; runs: [string, number][] }[] {
  const by = new Map<string, Draft[]>();
  for (const d of drafts) if (isLeftover(d)) by.set(d.sources[0]?.label ?? '?', [...(by.get(d.sources[0]?.label ?? '?') ?? []), d]);
  return [...by].map(([label, ds]) => ({
    label, all: ds.length, none: ds.filter((d) => !known(d.subject) && !known(d.verb) && !known(d.view)).length,
    runs: ranked(tally(ds, (d) => (d.sources[0]?.run ?? '').replace(/\d+/g, 'N'))).slice(0, 3),
  })).sort((a, b) => b.all - a.all || (a.label < b.label ? -1 : 1));
}

export function renderSummary(drafts: readonly Draft[]): string {
  const total = drafts.length;
  const pct = (n: number): string => `${total === 0 ? 0 : Math.round((n * 1000) / total) / 10}%`;
  const out = ['# Drafts summary', '', '<!-- generated by `pnpm art:drafts pages`; do not edit by hand. `pnpm check` warns when it is stale. -->', ''];
  out.push(`${total} live drafts (files still in the store). Status is derived: \`in-game\` (a kit file used its picture), else the review state, else \`candidate\` (unreviewed, but tagged) or \`untagged\`.`, '');
  const tagged = (f: (d: Draft) => string | undefined): number => drafts.filter((d) => known(f(d))).length;
  out.push('## Tagged by code', '', ...table(['field', 'drafts', 'share'], [
    ['subject', tagged((d) => d.subject), pct(tagged((d) => d.subject))], ['verb', tagged((d) => d.verb), pct(tagged((d) => d.verb))], ['view', tagged((d) => d.view), pct(tagged((d) => d.view))],
    ['in game', drafts.filter((d) => (d.in_game?.length ?? 0) > 0).length, pct(drafts.filter((d) => (d.in_game?.length ?? 0) > 0).length)],
    ['near-duplicate group', drafts.filter((d) => d.group !== undefined).length, pct(drafts.filter((d) => d.group !== undefined).length)],
  ]), '');
  const sect = (title: string, counts: ReadonlyMap<string, number>, limit = 40): void => {
    const rows = ranked(counts);
    out.push(`## ${title}`, '', ...table([title.replace(/^By /, ''), 'drafts'], rows.slice(0, limit).map(([k, n]) => [`\`${k}\``, n])));
    if (rows.length > limit) out.push('', `${rows.length - limit} more not shown (${rows.slice(limit).reduce((a, [, n]) => a + n, 0)} drafts).`);
    out.push('');
  };
  sect('By status', tally(drafts, (d) => statusOf(d)));
  sect('By subject', tally(drafts, (d) => (known(d.subject) ? d.subject : UNKNOWN)));
  sect('By verb', tally(drafts, (d) => (known(d.verb) ? d.verb : UNKNOWN)));
  sect('By view', tally(drafts, (d) => (known(d.view) ? d.view : UNKNOWN)));
  sect('By pool', tally(drafts, (d) => d.pool ?? 'none'));
  sect('By route', tally(drafts, (d) => d.route ?? 'none'));
  const left = leftoverGroups(drafts);
  const leftTotal = left.reduce((a, g) => a + g.all, 0);
  out.push('## Leftovers', '', `${leftTotal} live drafts (${pct(leftTotal)}) have at least one of subject, verb, view unknown; ${left.reduce((a, g) => a + g.none, 0)} have none of the three. They are listed by source label (the first source of the draft), the biggest first, with the commonest run folders (digits shown as N).`, '');
  out.push(...table(['source label', 'leftover drafts', 'of them nothing known', 'commonest run folders'], left.slice(0, 60).map((g) => [`\`${g.label.slice(0, 70)}\``, g.all, g.none, g.runs.map(([r, n]) => `${r === '' ? '-' : r} ${n}`).join(', ')])));
  if (left.length > 60) out.push('', `${left.length - 60} more labels not shown (${left.slice(60).reduce((a, g) => a + g.all, 0)} drafts).`);
  out.push('');
  return out.join('\n');
}
