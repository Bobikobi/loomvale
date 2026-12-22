/**
 * `pnpm verdict:backfill` (public #1066, part 2): the owner's earlier verdicts into the ledger, `standards/verdicts.jsonl` of the
 * private production record. The tables it reads are there too.
 *
 *   hub     every answer of the hub (`answers/*.json`), joined to what its card showed (`hub/history/<id>/spec.json`, or the inbox);
 *   lands   his notes on the lands page, each classified by eye in `lands-verdicts.json`;
 *   chat    his chat verdicts and the picks the decisions log records, curated by eye in `chat-verdicts.json`.
 *
 * Idempotent: a row id comes from the source (`hub:<answer file>:<pick key>`), so a rerun adds nothing. The mapping from his pick words to a verdict is
 * an explicit table; a pick word it does not hold stops the backfill and prints itself. Only what he said becomes a row: an option he did not pick has none,
 * free text and picks explicitly ruled to have no verdict are counted as skipped, and a recipe is joined only where the shown picture IS a draft by hash.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { REPO_ROOT } from '../load';
import { recordStandardsDir } from './standard';
import { gradeFixturesPath, loadClipCtx, type GradeFixture } from './adapters';
import { buildClipTable, writeClipTable } from './clip-table';
import { gridOfPng, gridToBase64, scoreGrids } from './grade-score';
import {
  SUBJECTS, appendRows, retiredOr, recipeFor, rowProblems, shownRef,
  type AppendResult, type DraftLookup, type ShownRef, type Subject, type ToolId, type Verdict, type VerdictRow,
} from './verdict';

/* ---- the card rules: what kind of thing a hub card judged, and which tool made it ---- */

interface CardRule {
  match: RegExp;
  subject: Subject;
  tool: ToolId | null;
  /** a pick key that names another tool (a card with two routes) */
  perKey?: Record<string, ToolId | null>;
  /** a ruling or a number, not a made thing: its choices are `accepted` */
  policy?: boolean;
}

/**
 * First match wins. A tool is named only where the card itself says who drew it; where the card does not say, the row's tool is null.
 * `land-seam` is the land mend and frame join (the join lane's seam bar), `gemini-land` the Gemini land draws.
 */
export const CARD_RULES: readonly CardRule[] = [
  { match: /^anim-set-1114$|^anim-route-1120$|^clips-stage3-1120$/, subject: 'clip', tool: 'clip-gates' },
  { match: /^anim-trial-1114$/, subject: 'clip', tool: null, perKey: { P: 'pixellab', G: 'gpt' } },
  { match: /^human-moves-|^creature-clips-|^wolf-.*-2211$|^valley-animals-board$/, subject: 'clip', tool: null },
  { match: /^bridge-|^block-in-game-|^valley-ground-after-fix$/, subject: 'land-mend-join', tool: 'land-seam' },
  // 05.12 (manager ruling, public #1066): the two join cards judged the repaired joins of the valley (Gemini repaint of the join bands, the code seam check): card specs valley-ground-joins-1201 and valley-full-joins-town-1201.
  { match: /^valley-ground-joins-|^valley-full-joins-/, subject: 'land-mend-join', tool: 'land-seam' },
  { match: /^valley-grade-result$|^valley-grade-probe$/, subject: 'grade-light', tool: 'grade' },
  { match: /^valley-grade-target$|^look-v11d-|^water-1116$|^valley-rain-wash$|^valley-lake-marks$|^valley-depth-blur$/, subject: 'grade-light', tool: null },
  { match: /^ring-lands-o3-|^lands-originals-|^lands-pieces-|^repaint-trial-1116$/, subject: 'land-draw', tool: 'gemini-land' },
  { match: /^lands-batch-1115$|^valley-look-1122$/, subject: 'land-draw', tool: null },
  { match: /^map-table-o7-/, subject: 'land-draw', tool: 'script' },
  { match: /^gpt-/, subject: 'land-draw', tool: 'gpt' },
  { match: /^aoe2-4k-bridge$|^finished-game-bridge$|^free-finished-bridge$|^pixel-finished-bridge$|^valley-aoe-level$/, subject: 'land-draw', tool: 'gemini-land' },
  { match: /^soft-grid$/, subject: 'land-draw', tool: 'gpt' },
  { match: /^gemini-nightly-|^gemini-pick-|^gemini-rejected-/, subject: 'object-kit', tool: 'gemini' },
  { match: /^clothing-tiers-1$/, subject: 'object-kit', tool: 'gemini' },
  { match: /^clothing-look-|^clothing-sets-|^valley-last-16px-|^stone-liftable-/, subject: 'object-kit', tool: null },
  { match: /^skill-tree-|^dev-|^hub-design-set$|^workshop-frame-/, subject: 'ui-hud', tool: null },
  { match: /^clothing-pieces-|^clothing-routes-|^skill-families-|^figure-|^phone-camera-|^valley-scale-|^frame-places-|^world-map-/, subject: 'other', tool: null, policy: true },
  { match: /^asks-|^destination-targets|^matrix-q-|^systems-q-/, subject: 'other', tool: null, policy: true },
];

/** The subject a card's spec names for itself, for a card no rule above matches. A subject not listed here is `other`. */
const SPEC_SUBJECTS: Readonly<Record<string, Subject>> = {
  'target-marker-look': 'ui-hud',
  'gap4-day-light': 'grade-light',
  'gap5-gear-window': 'ui-hud',
  'gap7-area-title': 'ui-hud',
  'theme-detail-0812': 'ui-hud',
};

/* ---- pick words to a verdict ---- */

type PickDecision = Verdict | { verdict: null; why: string };

/** The wordings of the cards and the verdict each one is: `standards/pick-verdicts.json` of the private production record. */
export interface PickTable {
  LIKED: string[];
  REJECTED: string[];
  BEST: string[];
  ACCEPTED: string[];
  /** `<card>:<pick>`: a ruling that applies only on the named card */
  CARD_PICK_VERDICTS: Record<string, PickDecision>;
}

const tables = new Map<string, PickTable>();
export function readPickTable(dir: string = recordStandardsDir()): PickTable {
  const path = join(dir, 'pick-verdicts.json');
  let t = tables.get(path);
  if (t === undefined) tables.set(path, t = JSON.parse(readFileSync(path, 'utf8')) as PickTable);
  return t;
}

export class UnmappedPick extends Error {
  constructor(readonly card: string, readonly key: string, readonly pick: string) {
    super(`pick "${pick}" (card ${card}, key ${key}) is in no verdict table`);
  }
}

/** `siblings` are the ids of the spec's cards: a pick that names another of them ("O3" on a `direction` card) is the owner's pick from several. */
function decidePick(pick: string | undefined, card: string, key: string, policy: boolean, siblings: readonly string[], table: PickTable): PickDecision {
  if (pick === undefined) return { verdict: null, why: 'free text, no choice' };
  const cardVerdict = table.CARD_PICK_VERDICTS[`${card}:${pick}`];
  if (cardVerdict !== undefined) return cardVerdict;
  if (table.LIKED.includes(pick)) return 'liked';
  if (table.REJECTED.includes(pick)) return 'rejected';
  if (table.BEST.includes(pick)) return 'best';
  if (table.ACCEPTED.includes(pick)) return 'accepted';
  if (pick !== key && siblings.includes(pick)) return 'best';
  if (policy) return 'accepted';
  throw new UnmappedPick(card, key, pick);
}

/**
 * The verdict of a card's own option that no table lists, read from how the label is written. Used only for a card that scores no tool, so a
 * new subject never stops the backfill; a card that moves a tool's standard still needs its wording in `pick-verdicts.json`.
 * Keeping today's, "no" and "none" reject what was shown; a lettered option is his pick from several; anything else is a ruling.
 */
function ownOptionVerdict(pick: string): Verdict {
  if (/^(?:[A-Z]\d?\s*[:-]\s*)?(?:keep )?today\b/i.test(pick) || /^(?:no|none|needs work)\b/i.test(pick)) return 'rejected';
  if (/^[A-Z]\d?\s*[:-]\s/.test(pick)) return 'best';
  return 'accepted';
}

/** The verdict of one pick, or null for a skipped answer. */
export function pickVerdict(pick: string | undefined, card: string, key: string, policy: boolean, siblings: readonly string[] = [], table: PickTable = readPickTable()): Verdict | null {
  const decision = decidePick(pick, card, key, policy, siblings, table);
  return typeof decision === 'string' ? decision : decision.verdict;
}

/* ---- the hub ---- */

export interface HubCard { id: string; title?: string; kind?: string; img?: string[]; switch?: { items: [string, string][] }[]; options?: (string | { label: string })[] }
export interface HubSpec { title?: string; subject?: string; cards: HubCard[] }
export interface Answer { id: string; picks: Record<string, { pick?: string; note?: string; text?: string }>; received: string; void?: boolean }

export function loadSpec(hubDir: string, id: string): HubSpec | null {
  for (const sub of ['history', 'inbox', 'withdrawn']) {
    const p = join(hubDir, sub, id, 'spec.json');
    if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8')) as HubSpec;
  }
  return null;
}

export function cardImages(card: HubCard | undefined): string[] {
  if (card === undefined) return [];
  const imgs = Array.isArray(card.img) ? card.img : typeof card.img === 'string' ? [card.img as string] : [];
  const sw = (card.switch ?? []).flatMap((g) => g.items.map((i) => i[1]));
  return [...imgs, ...sw];
}

const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

export interface Report {
  hub: { answers: number; picks: number; rows: number; skipped: { id: string; why: string }[]; unmapped: string[]; unruled: string[]; shown: number; shownFound: number; joined: number };
  lands: { notes: number; rows: number };
  chat: { rows: number };
  grade?: { scored: number; skipped: string[] };
  clips?: { shown: number; files: number; withGates: number; failing: number; distinct: number; eyeFails: number; kept: number };
  append: AppendResult;
}

export interface Options {
  answersDir: string;
  hubDir: string;
  landsFile: string;
  landsTable: string;
  chatFile: string;
  /** the lane's grade fit reports, `<name>.grade.json` per hour (the grade's settings) */
  fitDir: string;
  animSet: string;
  lanes: string;
  standardsDir: string;
  ledger: string;
  dryRun: boolean;
  /** drop the clip-numbers entries whose source is gone (default: keep them) */
  pruneClipNumbers?: boolean;
  drafts?: DraftLookup;
  /** the wordings of the cards (`readPickTable`) */
  picks: PickTable;
}

export function defaultOptions(hubDir = join(homedir(), 'Projects/GAME/.scratch/hub'), standardsDir = recordStandardsDir()): Options {
  return {
    answersDir: join(hubDir, 'answers'),
    hubDir,
    landsFile: join(REPO_ROOT, '.scratch/verdict-sources/PICKS-final-0911.history.jsonl'),
    landsTable: join(standardsDir, 'lands-verdicts.json'),
    chatFile: join(standardsDir, 'chat-verdicts.json'),
    fitDir: '/mnt/data/GAME.worktrees/feat-valley-grade/.scratch/valley-grade/fit',
    animSet: join(homedir(), 'Projects/GAME/.scratch/anim-set'),
    lanes: '/mnt/data/GAME.worktrees',
    standardsDir,
    ledger: join(standardsDir, 'verdicts.jsonl'),
    dryRun: false,
    picks: readPickTable(standardsDir),
  };
}

export function hubRows(o: Options, report: Report['hub']): VerdictRow[] {
  const rows: VerdictRow[] = [];
  const files = readdirSync(o.answersDir).filter((f) => f.endsWith('.json')).sort();
  for (const f of files) {
    const stem = f.slice(0, -'.json'.length);
    const answer = JSON.parse(readFileSync(join(o.answersDir, f), 'utf8')) as Answer;
    report.answers += 1;
    const spec = loadSpec(o.hubDir, answer.id);
    const rule = CARD_RULES.find((r) => r.match.test(answer.id));
    if (rule === undefined) report.unruled.push(answer.id);
    for (const [key, p] of Object.entries(answer.picks)) {
      report.picks += 1;
      const card = spec?.cards.find((c) => c.id === key);
      const text = p.pick ?? p.text;
      const policy = rule?.policy === true || (rule === undefined && cardImages(card).length === 0);
      const scoresNothing = rule === undefined || (rule.tool === null && rule.perKey === undefined);
      let decision: PickDecision;
      let fromLabel = false;
      try {
        decision = decidePick(p.pick, answer.id, key, policy, spec?.cards.map((c) => c.id) ?? [], o.picks);
      } catch (e) {
        if (!(e instanceof UnmappedPick)) throw e;
        const own = (card?.options ?? []).some((x) => (typeof x === 'string' ? x : x.label) === e.pick);
        if (!scoresNothing || !own) { report.unmapped.push(e.message); continue; }
        decision = ownOptionVerdict(e.pick);
        fromLabel = true;
      }
      if (typeof decision !== 'string') { report.skipped.push({ id: `hub:${stem}:${key}`, why: decision.why }); continue; }
      const verdict = decision;
      const shown: ShownRef[] = cardImages(card).map((path) => shownRef(path, o.drafts));
      report.shown += shown.length;
      report.shownFound += shown.filter((s) => s.sha256 !== undefined).length;
      const tool = rule?.perKey?.[key] !== undefined ? rule.perKey[key] ?? null : rule?.tool ?? null;
      const recipe = recipeFor(shown, o.drafts);
      if (recipe !== null) report.joined += 1;
      // a verdict read from the label keeps the label, whatever it is: "rejected" alone would not say that he kept today's
      const pickNote = !fromLabel && (verdict === 'liked' || verdict === 'rejected') ? '' : text === undefined ? '' : ` - ${clip(text, 80)}`;
      const row: VerdictRow = {
        id: `hub:${stem}:${key}`,
        at: answer.received.slice(0, 19),
        source: 'hub',
        subject: rule?.subject ?? SPEC_SUBJECTS[spec?.subject ?? ''] ?? 'other',
        verdict,
        what: clip(`${spec?.title ?? answer.id} / ${card?.title ?? key}${pickNote}`, 200),
        words: (p.note ?? '').trim(),
        shown,
        ...retiredOr(tool),
        context: key,
        ...(recipe !== null ? { recipe } : {}),
        ...(stem.includes('.first-') ? { history: true as const } : {}),
      };
      rows.push(row);
    }
  }
  return rows;
}

/* ---- the grade's numbers: the score of the picture he saw against the look it was held to ---- */

/** Which of the lane's fits is the grade row each hour of the card ships: day 13:24, sunset 18:30, evening 20:30. */
const GRADE_FIT: Record<string, string> = { day: 'day804', sunset: 'sunset1110', evening: 'evening1230' };

export function enrichGrade(rows: VerdictRow[], o: Options): { fixtures: Record<string, GradeFixture>; scored: string[]; skipped: string[] } {
  const fixtures: Record<string, GradeFixture> = {};
  const scored: string[] = [];
  const skipped: string[] = [];
  const spec = loadSpec(o.hubDir, 'valley-grade-result');
  for (const row of rows) {
    if (!row.id.startsWith('hub:valley-grade-result:') || row.context === undefined) continue;
    const card = spec?.cards.find((c) => c.id === row.context);
    const items = (card?.switch ?? []).flatMap((g) => g.items);
    const result = items.find((i) => /grade pass/i.test(i[0]))?.[1];
    const target = items.find((i) => /target/i.test(i[0]))?.[1];
    if (result === undefined || target === undefined || !existsSync(result) || !existsSync(target)) { skipped.push(row.id); continue; }
    const r = gridOfPng(result), t = gridOfPng(target);
    fixtures[row.id] = { result: gridToBase64(r), target: gridToBase64(t) };
    row.numbers = { score: scoreGrids(r, t) };
    const fit = join(o.fitDir, `${GRADE_FIT[row.context] ?? ''}.grade.json`);
    if (existsSync(fit)) row.recipe = { fit: 'grade-fit', blur: 6, fit_name: GRADE_FIT[row.context], grade: JSON.parse(readFileSync(fit, 'utf8')) as Record<string, unknown> };
    scored.push(row.id);
  }
  return { fixtures, scored, skipped };
}

export function writeGradeFixtures(fixtures: Record<string, GradeFixture>, dir: string): void {
  const path = gradeFixturesPath(dir);
  const have = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as { fixtures: Record<string, GradeFixture> }).fixtures : {};
  const all = Object.fromEntries(Object.entries({ ...have, ...fixtures }).sort(([a], [b]) => (a < b ? -1 : 1)));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ _why: 'The inputs of the grade standard (tools/src/standards/grade-score.ts): for each grade verdict, the 64 x 36 block-mean grids (one byte a channel, base64) of the picture he saw and of the look it was held to. The target is a mock-up; this is its thirtieth-width numbers. Written by pnpm verdict:backfill, read by pnpm standards:recompute.', fixtures: all }, null, 1)}\n`);
}

/* ---- the lands page and the chat ---- */

interface LandsNote { verdict: Verdict; subject: Subject; what: string; en: string }

/** Israel's local time in November is UTC+2; the notes carry UTC. */
const localFromUtc = (iso: string): string => new Date(Date.parse(iso) + 2 * 3600 * 1000).toISOString().slice(0, 19);

export function landsRows(o: Options): VerdictRow[] {
  const table = (JSON.parse(readFileSync(o.landsTable, 'utf8')) as { notes: Record<string, LandsNote> }).notes;
  const rows: VerdictRow[] = [];
  const lines = readFileSync(o.landsFile, 'utf8').split('\n').filter((l) => l.trim() !== '');
  for (const l of lines) {
    const j = JSON.parse(l) as { when: string; changed: Record<string, string> };
    const [key, words] = Object.entries(j.changed)[0] as [string, string];
    const note = table[j.when];
    if (note === undefined) throw new Error(`lands note ${j.when} (${key}) has no classification in lands-verdicts.json`);
    rows.push({
      id: `lands:${j.when.replace(/[:.]/g, '-')}:${key.replace(/^stages:/, '')}`,
      at: localFromUtc(j.when),
      source: 'lands',
      subject: note.subject,
      verdict: note.verdict,
      what: note.what,
      words,
      words_en: note.en,
      shown: [],
      tool: null,
      context: key.replace(/^stages:/, ''),
    });
  }
  return rows;
}

export function chatRows(o: Options): VerdictRow[] {
  const file = JSON.parse(readFileSync(o.chatFile, 'utf8')) as { rows: (Omit<VerdictRow, 'source' | 'shown'> & { tool: ToolId | null })[] };
  return file.rows.map((r) => {
    const { retired: _drop, tool, ...rest } = r as typeof r & { retired?: boolean };
    void _drop;
    return { ...rest, ...retiredOr(tool), source: 'chat' as const, shown: [] };
  });
}

export function backfill(o: Options): Report {
  const report: Report = {
    hub: { answers: 0, picks: 0, rows: 0, skipped: [], unmapped: [], unruled: [], shown: 0, shownFound: 0, joined: 0 },
    lands: { notes: 0, rows: 0 },
    chat: { rows: 0 },
    append: { added: [], same: [], changed: [], refused: [] },
  };
  const hub = hubRows(o, report.hub);
  report.hub.rows = hub.length;
  const grade = enrichGrade(hub, o);
  report.grade = { scored: grade.scored.length, skipped: grade.skipped };
  const lands = landsRows(o);
  report.lands = { notes: lands.length, rows: lands.length };
  const chat = chatRows(o);
  report.chat.rows = chat.length;
  if (report.hub.unmapped.length > 0) return report;
  // a row's problems are found before anything is written, so one bad row writes none
  const all = [...hub, ...lands, ...chat].sort((a, b) => (a.at === b.at ? (a.id < b.id ? -1 : 1) : a.at < b.at ? -1 : 1));
  const known = new Set<string>();
  const bad: { id: string; problems: string[] }[] = [];
  for (const r of all) {
    const p = rowProblems(r, known).filter((x) => !x.startsWith('supersedes '));
    if (p.length > 0) bad.push({ id: r.id, problems: p });
    known.add(r.id);
  }
  if (bad.length > 0) { report.append.refused = bad; return report; }
  report.append = appendRows(all, o.ledger, { dryRun: o.dryRun });
  if (!o.dryRun) {
    if (Object.keys(grade.fixtures).length > 0) writeGradeFixtures(grade.fixtures, o.standardsDir);
    if (existsSync(join(o.animSet, 'manifest.json'))) {
      const t = buildClipTable({ animSet: o.animSet, lanes: o.lanes, base: loadClipCtx(o.standardsDir).table, prune: o.pruneClipNumbers });
      writeClipTable(t, o.standardsDir);
      report.clips = { shown: Object.keys(t.clips).length, ...t.stats, eyeFails: Object.keys(t.eye_fails).length };
    }
  }
  return report;
}

export function countBy(rows: readonly VerdictRow[], key: 'subject' | 'verdict' | 'tool' | 'source'): string {
  const c = new Map<string, number>();
  for (const r of rows) c.set(String(r[key]), (c.get(String(r[key])) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k} ${v}`).join(', ');
}

export function formatReport(r: Report, rows: readonly VerdictRow[]): string {
  const out: string[] = [];
  out.push(`hub: ${r.hub.answers} answers, ${r.hub.picks} picks -> ${r.hub.rows} rows; skipped ${r.hub.skipped.length} (${[...new Set(r.hub.skipped.map((s) => s.why))].join('; ')})`);
  out.push(`hub pictures: ${r.hub.shown} shown, ${r.hub.shownFound} still on disk (hashed), ${r.hub.joined} rows joined to a draft recipe`);
  out.push(`lands: ${r.lands.rows} rows; chat: ${r.chat.rows} rows`);
  if (r.hub.unruled.length > 0) out.push(`cards with no rule (subject other, tool null): ${r.hub.unruled.join(', ')}`);
  for (const u of r.hub.unmapped) out.push(`UNMAPPED ${u}`);
  for (const b of r.append.refused) out.push(`REFUSED ${b.id}: ${b.problems.join('; ')}`);
  if (r.grade !== undefined) out.push(`grade: ${r.grade.scored} verdicts scored against their target${r.grade.skipped.length > 0 ? `, ${r.grade.skipped.length} not (picture gone: ${r.grade.skipped.join(', ')})` : ''}`);
  if (r.clips !== undefined) out.push(`clips: ${r.clips.shown} card clips with gate numbers; ${r.clips.files} clip.json read, ${r.clips.withGates} with gate numbers, ${r.clips.failing} failing a gate (${r.clips.distinct} distinct); ${r.clips.eyeFails} the builder's eye refused that every gate passed; ${r.clips.kept} entries kept from the committed table with no source found now`);
  out.push(`ledger: added ${r.append.added.length}, already there ${r.append.same.length}, differs (not rewritten) ${r.append.changed.length}`);
  out.push(`ledger now ${rows.length} rows`);
  out.push(`  per subject: ${countBy(rows, 'subject')}`);
  out.push(`  per verdict: ${countBy(rows, 'verdict')}`);
  out.push(`  per tool: ${countBy(rows, 'tool')}`);
  out.push(`  per source: ${countBy(rows, 'source')}`);
  return out.join('\n');
}

export const SUBJECT_LIST = SUBJECTS;
export const baseName = basename;
