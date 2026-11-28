/**
 * The tagger's plan: for every live draft, the amendment (if any) that brings its subject, verb, view, in_game, phash and
 * group up to what the rules say. Pure given its inputs; `tags-cli.ts` reads the repo and writes the lines.
 *
 * - Append-only: the plan is amendment lines; a draft whose fields already hold the values gets none, so a second run adds nothing.
 * - Unknown is never written: a draft the rules know nothing about keeps no tag fields (absent reads as unknown).
 * - A tag a person or an agent wrote (`tag_by` other than `code`) is not overwritten; `review`, `review_by` and `review_note` are
 *   never in an amendment of this tool.
 */
import type { Amendment, Draft } from './drafts.js';
import { type Candidate, assignGroups } from './tags-group.js';
import { MANAGER_PREFIX } from './tags-manager.js';
import { type Field, type Tags, UNKNOWN, type Vocab, isManagerRule, tagDraft } from './tags.js';

export const TAG_BY = 'code';
export const MANAGER_BY = 'manager-rule';
/** Tags the tools own and may rewrite; any other `tag_by` (a push, a person) stands. */
const toolOwned = (by: string | undefined): boolean => by === undefined || by === TAG_BY || by === MANAGER_BY;
const FIELDS: readonly Field[] = ['subject', 'verb', 'view'];

export const keyOf = (t: { subject?: string; verb?: string; view?: string }): string | null =>
  [t.subject, t.verb, t.view].every((v) => v !== undefined && v !== UNKNOWN) ? `${t.subject}|${t.verb}|${t.view}` : null;

export interface Plan {
  amendments: Amendment[];
  /** Per field, how many live drafts the rules know, and which rule decided them. */
  filled: Record<Field, number>;
  byRule: Map<string, number>;
  /** Tags after the plan: what each draft will hold. */
  tags: Map<string, Tags>;
  inGame: number;
  grouped: { drafts: number; groups: number; singletons: number };
  noHash: number;
}

export interface PlanInput {
  drafts: readonly Draft[];
  vocab: Vocab;
  /** Picture hashes by draft id (thumbnails), only for the drafts that have a picture to read. */
  hashes: ReadonlyMap<string, string>;
}

/** The tags a draft will hold once the plan is written: the rules' value, else what it already has. A person's tags stand. */
export function tagsAfter(d: Draft, vocab: Vocab): Tags {
  const fresh = tagDraft(d, vocab);
  if (!toolOwned(d.tag_by)) return { subject: d.subject ?? UNKNOWN, verb: d.verb ?? UNKNOWN, view: d.view ?? UNKNOWN, by: {} };
  return {
    subject: fresh.subject !== UNKNOWN ? fresh.subject : d.subject ?? UNKNOWN,
    verb: fresh.verb !== UNKNOWN ? fresh.verb : d.verb ?? UNKNOWN,
    view: fresh.view !== UNKNOWN ? fresh.view : d.view ?? UNKNOWN,
    by: fresh.by,
  };
}

export function planTags(input: PlanInput): Plan {
  const { vocab } = input;
  const live = [...input.drafts].sort((a, b) => (a.id < b.id ? -1 : 1));
  const tags = new Map<string, Tags>();
  const filled: Record<Field, number> = { subject: 0, verb: 0, view: 0 };
  const byRule = new Map<string, number>();
  const patches = new Map<string, Amendment>();
  const patchOf = (id: string): Amendment => {
    let p = patches.get(id);
    if (p === undefined) { p = { id, amend: true }; patches.set(id, p); }
    return p;
  };
  let inGame = 0;
  for (const d of live) {
    const t = tagsAfter(d, vocab);
    tags.set(d.id, t);
    const mine = toolOwned(d.tag_by);
    const managers = new Set<string>();
    let changed = false;
    for (const f of FIELDS) {
      if (t[f] === UNKNOWN) continue;
      filled[f] += 1;
      const rule = t.by[f];
      if (rule !== undefined) byRule.set(`${f}:${rule}`, (byRule.get(`${f}:${rule}`) ?? 0) + 1);
      if (isManagerRule(rule)) managers.add(rule!.slice(MANAGER_PREFIX.length));
      if (mine && d[f] !== t[f]) { patchOf(d.id)[f] = t[f]; changed = true; }
    }
    // a draft any of whose fields a manager rule decides is stamped with that rule; the rest of the plan keeps `code`
    if (changed && mine) {
      const p = patchOf(d.id);
      if (managers.size > 0) { p.tag_by = MANAGER_BY; p.tag_rule = [...managers].sort().join(','); } else p.tag_by = d.tag_by === MANAGER_BY ? MANAGER_BY : TAG_BY;
    }
    const games = vocab.inGame.get(d.id);
    if (games !== undefined && games.length > 0) {
      inGame += 1;
      if (JSON.stringify(d.in_game ?? []) !== JSON.stringify(games)) patchOf(d.id).in_game = [...games];
    }
  }
  // near-duplicate groups: only for drafts whose subject, verb and view are all known and whose picture has a hash
  const seeds = new Map<string, { id: string; hash: string }[]>();
  const fresh: Candidate[] = [];
  let noHash = 0;
  for (const d of live) {
    const key = keyOf(tags.get(d.id)!);
    if (key === null) continue;
    const hash = d.phash ?? input.hashes.get(d.id);
    if (hash === undefined) { noHash += 1; continue; }
    if (d.phash === undefined) patchOf(d.id).phash = hash;
    if (d.group !== undefined) {
      if (d.group === d.id) seeds.set(key, [...(seeds.get(key) ?? []), { id: d.id, hash }]);
    } else fresh.push({ id: d.id, key, hash });
  }
  const assigned = assignGroups(fresh, seeds);
  const byId0 = new Map(live.map((d) => [d.id, d]));
  const d0 = (id: string): Draft | undefined => byId0.get(id);
  for (const [id, group] of assigned) {
    const p = patchOf(id);
    p.group = group;
    if (p.tag_by === undefined && (d0(id)?.tag_by === undefined)) p.tag_by = TAG_BY;
  }
  const sizes = new Map<string, number>();
  for (const d of live) {
    const g = assigned.get(d.id) ?? d.group;
    if (g !== undefined) sizes.set(g, (sizes.get(g) ?? 0) + 1);
  }
  // a draft whose phash was patched but has a person's tags keeps tag_by as it is
  const byId = new Map(live.map((d) => [d.id, d]));
  for (const [id, p] of patches) {
    const d = byId.get(id);
    if (!toolOwned(d?.tag_by)) { delete p.tag_by; delete p.tag_rule; }
  }
  const amendments = [...patches.values()].filter((p) => Object.keys(p).length > 2).sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    amendments, filled, byRule, tags, inGame,
    grouped: { drafts: [...sizes.values()].reduce((a, b) => a + b, 0), groups: sizes.size, singletons: [...sizes.values()].filter((n) => n === 1).length },
    noHash,
  };
}
