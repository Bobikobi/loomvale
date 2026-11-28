/**
 * The manager's rules for drafts the name-reading rules (tags.ts) cannot tag (public #968, part 2).
 *
 * Two kinds, both decided from a lane's OWN records, never from the picture alone and never from the prompt's prose:
 *
 * - an id map (`tools/art/tags-maps/<lane>.json`): the lane's folder that held the picture, found by the picture's hash (a draft's
 *   id is the first 16 hex of its sha256), written once by a script and committed. A picture found in folders that disagree on a
 *   field leaves that field unknown.
 * - a label rule (`MANAGER_ROWS` below): "all of source label L (optionally run R, optionally names N) = subject S, verb V, view W",
 *   taken from the lane's contact sheet, its run folders, its STATE or manifest and the pull request that made it. Each row names
 *   what it read in `doc` and carries a fixture that must tag and one that must not (art-tags.test.ts runs both).
 *
 * Amendments from these rules are stamped `tag_by: "manager-rule"` with `tag_rule: <ids>`; a review is never touched. The rules sit
 * below the name words (tier 1) except the id maps, which read a record and not a name (tier 0). Where a sheet or a record cannot
 * settle a field it stays unknown: the reasons are written in `.scratch` and in docs/art/DRAFTS_SUMMARY.md's leftovers, not guessed.
 */
import type { Ctx, Evidence, Fixture, TagRule } from './tags.js';

/** The rule ids of the manager's own rules start with this; the stamp on an amendment drops it. */
export const MANAGER_PREFIX = 'mgr:';

/** The id maps: a lane's record of which folder (so which race, verb and view) held each picture. */
export const mapFrame: TagRule = {
  id: 'mgr:map-frame',
  tier: 0,
  fields: ['subject', 'verb', 'view'],
  doc: 'a draft id an id map (tools/art/tags-maps/*.json) lists: the lane folder that held the picture names its race, verb and view',
  apply: (c) => {
    const m = c.vocab.maps.get(c.d.id);
    if (m === undefined) return [];
    const ev: Evidence = { rule: `${MANAGER_PREFIX}${m.rule}` };
    if (m.subject !== undefined) ev.subject = m.subject;
    if (m.verb !== undefined) ev.verb = m.verb;
    if (m.view !== undefined) ev.view = m.view;
    return [ev];
  },
  mustTag: { draft: { name: 'f1', id: 'aaaaaaaaaaaaaaaa' }, vocab: { maps: new Map([['aaaaaaaaaaaaaaaa', { rule: 'lane-folders', subject: 'human', verb: 'fell', view: 'side' }]]) }, expect: { subject: 'human', verb: 'fell', view: 'side' } },
  mustNot: { draft: { name: 'f1', id: 'bbbbbbbbbbbbbbbb' }, vocab: { maps: new Map([['aaaaaaaaaaaaaaaa', { rule: 'lane-folders', subject: 'human', verb: 'fell', view: 'side' }]]) }, expect: {} },
};

export interface ManagerRow {
  /** Short id, written on the amendment as `tag_rule`. */
  id: string;
  /** The draft's source label, exactly or as a pattern. */
  label: string | RegExp;
  /** Narrow to one run folder (a source's `run`). */
  run?: RegExp;
  /** Narrow to names (the draft's own name or its file's stem). */
  name?: RegExp;
  subject?: string;
  verb?: string;
  view?: string;
  /** What the lane's records say, and where (a sheet, a STATE line, a pull request). */
  doc: string;
  mustTag: Fixture;
  mustNot: Fixture;
}

const stemOf = (f: string | null): string => (f ?? '').replace(/\.[a-z0-9]+$/i, '');

export function rowMatches(row: ManagerRow, c: Ctx): boolean {
  return c.d.sources.some((s) => (typeof row.label === 'string' ? s.label === row.label : row.label.test(s.label)) && (row.run === undefined || row.run.test(s.run ?? '')) && (row.name === undefined || row.name.test(c.d.name) || row.name.test(stemOf(s.file))));
}

export function ruleOf(row: ManagerRow): TagRule {
  const fields = (['subject', 'verb', 'view'] as const).filter((f) => row[f] !== undefined);
  return {
    id: `${MANAGER_PREFIX}${row.id}`,
    tier: 2,
    fields,
    doc: row.doc,
    apply: (c) => {
      if (!rowMatches(row, c)) return [];
      const ev: Evidence = {};
      for (const f of fields) ev[f] = row[f]!;
      return [ev];
    },
    mustTag: row.mustTag,
    mustNot: row.mustNot,
  };
}

/** One row per label (or run). Filled lane by lane; see docs/art/REUSE.md "Manager rules". */
export const MANAGER_ROWS: readonly ManagerRow[] = [];

export const MANAGER_RULES: readonly TagRule[] = MANAGER_ROWS.map(ruleOf);
