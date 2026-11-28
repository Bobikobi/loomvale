/**
 * What a draft shows, by code: the subject (a body or an object), the verb and the view, read from what the index rows
 * already hold (the file name, the run folder, the picture's name, the pool, the kit's own names). Pure: nothing here reads
 * the disk; `tags-facts.ts` reads the repo and `tags-cli.ts` writes the amendments.
 *
 * The rules are a TABLE (`RULES`). Each carries a tier (0 strongest) and two fixtures, one it must tag and one it must not;
 * `art-tags.test.ts` runs every fixture and fails a rule that has none. A field is decided by the strongest tier that has a
 * value; two different values in that tier are a conflict and the field stays `unknown`. Nothing is ever guessed: no rule reads
 * a provenance or a prompt (the figure-moves provenance says "human walk stance" for every race).
 *
 * A word in a name only counts as a pose when two of the three kinds meet in the same source (a body, a verb, a view):
 * `fish` alone is a prop, `human-fish` is a clip, `front` alone is a door.
 */
import { CLIP_VERBS, CREATURE_CLIP_VERBS } from '@game/schema';

import type { Draft, DraftSource, ReviewState } from './drafts.js';
import { MANAGER_PREFIX, MANAGER_RULES, mapFrame } from './tags-manager.js';

export const UNKNOWN = 'unknown';
export const VIEWS = ['front', 'back', 'side', 'three-quarter', 'top', 'none'] as const;
export type View = (typeof VIEWS)[number];
export const STATUSES = ['in-game', 'keep', 'reuse-parts', 'rework', 'archive', 'candidate', 'untagged'] as const;
export type Status = (typeof STATUSES)[number];

export const RACES = ['human', 'elf', 'skeleton'] as const;
/** Words that stand for a race in a run or file name. `b<race>` is the B base body of the race (the figure-moves lane's runs, confirmed by its own provenance "B base frames"). */
const RACE_ALIASES: Record<string, string> = { skel: 'skeleton', bhuman: 'human', belf: 'elf', bskel: 'skeleton', bskeleton: 'skeleton' };

/** What the repo says exists: bodies and objects. */
export interface Vocab {
  /** Creature ids as the kit writes them without the `core/` (`wolf`, `crow`). */
  creatures: ReadonlySet<string>;
  /** NPC ids (`elder`, `trader`). */
  npcs: ReadonlySet<string>;
  /** An object's name as the kit and the pools write it, to the id it is tagged with. */
  objects: ReadonlyMap<string, string>;
  /** A draft id to the creature clip a pack file names it in (the creature packs cite their frames by draft id). */
  packs: ReadonlyMap<string, { creature: string; verb: string; view: string }>;
  /** A draft id to the kit files its bytes or its manifest line became. */
  inGame: ReadonlyMap<string, readonly string[]>;
  /** A draft id to what a lane's own record says it shows (tools/art/tags-maps/*.json), with the map's rule name. */
  maps: ReadonlyMap<string, MapTag>;
}

/** One line of a lane's id map: the rule that names the map and the fields it knows. */
export interface MapTag { rule: string; subject?: string; verb?: string; view?: string }

export const EMPTY_VOCAB: Vocab = { creatures: new Set(), npcs: new Set(), objects: new Map(), packs: new Map(), inGame: new Map(), maps: new Map() };

/* ---- the words ---- */

const VERB_WORDS: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const v of [...CLIP_VERBS, ...CREATURE_CLIP_VERBS]) if (v !== 'down') out[v.replace(/_/g, '')] = v;
  for (const v of ['jog', 'cast', 'bow', 'chop', 'punch', 'claw', 'forage', 'talk', 'thrust', 'slash', 'bite', 'threat']) out[v] = v;
  out['death'] = 'die';
  out['carryloop'] = 'carry';
  out['landhard'] = 'land_hard';
  out['hitheavy'] = 'hit_heavy';
  out['hitbehind'] = 'hit_behind';
  return out;
})();

const VIEW_WORDS: Record<string, View> = { front: 'front', back: 'back', left: 'side', right: 'side', side: 'side', top: 'top', topdown: 'top' };

/** The compass names the wolf spritecast trial uses, as the game's view of a creature facing that way (north is away from the camera). */
const COMPASS: Record<string, View> = { north: 'back', south: 'front', east: 'side', west: 'side' };

/** One source's strings split into the words the rules read. Compound verbs lose their separator first (`hit_heavy` is one word). */
export function wordsOf(...strings: readonly (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const raw of strings) {
    if (raw === null || raw === undefined) continue;
    const text = raw.toLowerCase().replace(/\.(png|jpg|jpeg|webp|glb)$/, '').replace(/hit[-_ ]?heavy/g, 'hitheavy').replace(/hit[-_ ]?behind/g, 'hitbehind').replace(/land[-_ ]?hard/g, 'landhard');
    for (const part of text.split(/[^a-z0-9]+/)) {
      const word = part.replace(/\d+$/, '');
      if (word !== '' && !out.includes(word)) out.push(word);
    }
  }
  return out;
}

const stem = (file: string | null): string | null => (file === null ? null : file.replace(/\.[a-z0-9]+$/i, ''));

/** The strings of one source a rule may read: its run folder, its file and, for the first source, the draft's own name. */
export function sourceStrings(d: Draft, source: DraftSource, first: boolean): string[] {
  return [source.run, stem(source.file), first ? d.name : null].filter((s): s is string => s !== null && s !== '');
}

/** The views a lane's own vocabulary gives (compass words in the wolf spritecast trial, up/down in the codex rich-opening walks), or null when the lane has none. */
export function labelView(label: string, words: readonly string[]): View | null {
  if (/spritecast/i.test(label)) {
    const marks = words.filter((w) => w in COMPASS);
    if (marks.length === 0) return null;
    return marks.length === 1 ? COMPASS[marks[0]!]! : 'three-quarter';
  }
  if (/codex-rich-opening/i.test(label)) {
    const vertical = words.filter((w) => w === 'up' || w === 'down');
    const sideways = words.filter((w) => w === 'left' || w === 'right');
    if (vertical.length + sideways.length === 0) return null;
    if (vertical.length > 0 && sideways.length > 0) return 'three-quarter';
    return vertical.length > 0 ? (vertical[0] === 'down' ? 'front' : 'back') : 'side';
  }
  return null;
}

export interface Reading {
  bodies: Set<string>;
  verbs: Set<string>;
  views: Set<View>;
  words: string[];
}

export function readWords(words: readonly string[], vocab: Vocab): Reading {
  const r: Reading = { bodies: new Set(), verbs: new Set(), views: new Set(), words: [...words] };
  for (const w of words) {
    const race = (RACES as readonly string[]).includes(w) ? w : RACE_ALIASES[w];
    if (race !== undefined) r.bodies.add(race);
    else if (vocab.creatures.has(w) || vocab.npcs.has(w)) r.bodies.add(w);
    const verb = VERB_WORDS[w];
    if (verb !== undefined) r.verbs.add(verb);
    const view = VIEW_WORDS[w];
    if (view !== undefined) r.views.add(view);
  }
  return r;
}

/** True when two of body, verb, view are present: the name describes a picture of a posed body, not a prop that shares a word. */
const posed = (r: Reading): boolean => [r.bodies.size > 0, r.verbs.size > 0, r.views.size > 0].filter(Boolean).length >= 2;

/* ---- evidence and the rules ---- */

export type Field = 'subject' | 'verb' | 'view';
/** The tags a rule gives; `rule` names the manager rule behind them when one rule file holds several (the id maps). */
export type Evidence = Partial<Record<Field, string>> & { rule?: string };

export interface Ctx {
  d: Draft;
  vocab: Vocab;
  /** One reading per source, with that source's label. */
  sources: { label: string; reading: Reading; words: string[] }[];
}

export interface Fixture {
  /** A draft as the index holds it: only the fields a rule reads. */
  draft: { name: string; label?: string; run?: string; file?: string; pool?: string | null; extra?: { label: string; run: string; file: string }[]; id?: string };
  vocab?: Partial<Vocab>;
  /** The values the rule must give (must-tag) or the fields it must leave empty (must-not-tag). */
  expect: Evidence;
}

export interface TagRule {
  id: string;
  tier: 0 | 1 | 2 | 3;
  fields: readonly Field[];
  doc: string;
  /** One evidence per source or one for the draft; null or an empty list when the rule has nothing to say. */
  apply: (ctx: Ctx) => Evidence[];
  mustTag: Fixture;
  mustNot: Fixture;
}

const one = (values: ReadonlySet<string>): string | null => (values.size === 0 ? null : values.size === 1 ? [...values][0]! : UNKNOWN);

/** A body word in a posed source. Two different bodies in one source are a conflict, not a pick. */
const bodyTokens: TagRule = {
  id: 'body-words',
  tier: 1,
  fields: ['subject'],
  doc: 'a race, creature or NPC id as a word of the run, file or name, when a verb or a view stands beside it',
  apply: (c) => c.sources.flatMap((s) => (posed(s.reading) && s.reading.bodies.size > 0 ? [{ subject: one(s.reading.bodies)! }] : [])),
  mustTag: { draft: { name: 'walk-back-f1', run: 'human' }, expect: { subject: 'human' } },
  mustNot: { draft: { name: 'elf-plants-00', run: 'elf-plants' }, expect: {} },
};

const verbWords: TagRule = {
  id: 'verb-words',
  tier: 1,
  fields: ['verb'],
  doc: 'a clip verb as a word of the run, file or name, when a body or a view stands beside it',
  apply: (c) => c.sources.flatMap((s) => (posed(s.reading) && s.reading.verbs.size > 0 ? [{ verb: one(s.reading.verbs)! }] : [])),
  mustTag: { draft: { name: 'p03', run: 'throw-human-left-s2' }, expect: { verb: 'throw' } },
  mustNot: { draft: { name: 'fish_dried', run: 'props' }, expect: {} },
};

const viewWords: TagRule = {
  id: 'view-words',
  tier: 1,
  fields: ['view'],
  doc: 'front, back, left, right or side as a word of the run, file or name, when a body or a verb stands beside it (left and right are the one side view)',
  apply: (c) => c.sources.flatMap((s) => (posed(s.reading) && s.reading.views.size > 0 ? [{ view: one(s.reading.views)! }] : [])),
  mustTag: { draft: { name: 'p03', run: 'push-elf-back-s1' }, expect: { view: 'back' } },
  mustNot: { draft: { name: 'door_front', run: 'props' }, expect: {} },
};

/** The wolf spritecast trial names its directions by compass: `bite-north-west-6`. */
const compassViews: TagRule = {
  id: 'compass-views',
  tier: 0,
  fields: ['view'],
  doc: 'compass words (north is away from the camera) in the wolf spritecast trial: one word is back, front or side, two words are three-quarter',
  apply: (c) => c.sources.flatMap((s) => {
    const v = /spritecast/i.test(s.label) ? labelView(s.label, s.words) : null;
    return v === null ? [] : [{ view: v }];
  }),
  mustTag: { draft: { name: 'bite-north-west-6', label: 'wolf-spritecast-trial-2311' }, expect: { view: 'three-quarter' } },
  mustNot: { draft: { name: 'bite-north-west-6', label: 'some-other-lane' }, expect: {} },
};

/** The first rich-opening runs name the figure's directions as the old top-down game did: `walk_down-left_16`. */
const codexDirs: TagRule = {
  id: 'codex-dirs',
  tier: 0,
  fields: ['view'],
  doc: 'up, down, left, right in the codex rich-opening walk names: down is front, up is back, left and right are side, a diagonal is three-quarter',
  apply: (c) => c.sources.flatMap((s) => {
    const v = /codex-rich-opening/i.test(s.label) ? labelView(s.label, s.words) : null;
    return v === null ? [] : [{ view: v }];
  }),
  mustTag: { draft: { name: 'walk_down-left_16_id', label: 'codex-rich-opening' }, expect: { view: 'three-quarter' } },
  mustNot: { draft: { name: 'walk_down-left_16_id', label: 'elsewhere' }, expect: {} },
};

/** A frame the creature packs cite by id: the pack names its creature, view and verb. */
const packFrame: TagRule = {
  id: 'pack-frame',
  tier: 0,
  fields: ['subject', 'verb', 'view'],
  doc: 'a draft id a creature pack (tools/anim/creature/<creature>-pack.json) cites as a frame of its clip',
  apply: (c) => {
    const p = c.vocab.packs.get(c.d.id);
    return p === undefined ? [] : [{ subject: p.creature, verb: p.verb, view: p.view }];
  },
  mustTag: { draft: { name: 'f07', id: 'aaaaaaaaaaaaaaaa' }, vocab: { packs: new Map([['aaaaaaaaaaaaaaaa', { creature: 'wolf', verb: 'idle', view: 'side' }]]) }, expect: { subject: 'wolf', verb: 'idle', view: 'side' } },
  mustNot: { draft: { name: 'f07', id: 'bbbbbbbbbbbbbbbb' }, vocab: { packs: new Map([['aaaaaaaaaaaaaaaa', { creature: 'wolf', verb: 'idle', view: 'side' }]]) }, expect: {} },
};

/** A picture that is exactly a kit sprite's or a pool entry's name: an object, drawn still, with no view of its own. */
const objectExact: TagRule = {
  id: 'object-exact',
  tier: 2,
  fields: ['subject', 'verb', 'view'],
  doc: 'the draft\'s own name (without the time stamp or round tail) is exactly a kit sprite or a pool entry: an object, still, no view',
  apply: (c) => {
    const id = c.vocab.objects.get(objectNameOf(c.d.name));
    return id === undefined ? [] : [{ subject: id, verb: 'still', view: 'none' }];
  },
  mustTag: { draft: { name: 'tree_oak-2026-10-22T09-08-37-623Z' }, vocab: { objects: new Map([['tree_oak', 'props/tree_oak']]) }, expect: { subject: 'props/tree_oak', verb: 'still', view: 'none' } },
  mustNot: { draft: { name: 'tree_oak_variant_big' }, vocab: { objects: new Map([['tree_oak', 'props/tree_oak']]) }, expect: {} },
};

/** A still of a creature: a creature word and a view, in a lane whose label says stills, with no verb. */
const stillByLabel: TagRule = {
  id: 'still-by-label',
  tier: 1,
  fields: ['verb'],
  doc: 'a lane labelled `...stills` holds standing pictures: a body word and a view and no verb in the name is a still',
  apply: (c) => c.sources.flatMap((s) => (/stills/i.test(s.label) && s.reading.bodies.size > 0 && s.reading.views.size > 0 && s.reading.verbs.size === 0 ? [{ verb: 'still' }] : [])),
  mustTag: { draft: { name: 'crow_back', label: 'valley-animals-1127-stills' }, vocab: { creatures: new Set(['crow']) }, expect: { verb: 'still' } },
  mustNot: { draft: { name: 'crow_back_walk', label: 'valley-animals-1127-stills' }, vocab: { creatures: new Set(['crow']) }, expect: {} },
};

/** A lane whose whole label names one creature (the wolf trials): the subject of its posed pictures. */
const labelCreature: TagRule = {
  id: 'label-creature',
  tier: 3,
  fields: ['subject'],
  doc: 'a label that starts with a creature id (`wolf-spritecast-trial-2311`) names the subject of its posed pictures; weakest, any word in the name beats it',
  apply: (c) => c.sources.flatMap((s) => {
    const m = /^([a-z]+)-/.exec(s.label);
    return m?.[1] !== undefined && c.vocab.creatures.has(m[1]) && posed({ ...s.reading, bodies: new Set([m[1]]) }) ? [{ subject: m[1] }] : [];
  }),
  mustTag: { draft: { name: 'walk-east-6', label: 'wolf-spritecast-trial-2311' }, vocab: { creatures: new Set(['wolf']) }, expect: { subject: 'wolf' } },
  mustNot: { draft: { name: 'walk-east-6', label: 'ground-64' }, vocab: { creatures: new Set(['wolf']) }, expect: {} },
};

export const RULES: readonly TagRule[] = [packFrame, mapFrame, compassViews, codexDirs, bodyTokens, verbWords, viewWords, stillByLabel, objectExact, labelCreature, ...MANAGER_RULES];

/** An object's name as the pools and the kit write it: the draft's own name without the time stamp or round tail (prune's `objectName`). */
export function objectNameOf(name: string): string {
  return name.replace(/-\d{4}-\d{2}-\d{2}T[\d-]+Z?$/, '').replace(/_2c_[a-z]-1x$/, '').replace(/-\d+x?$/, '');
}

/* ---- combining ---- */

export interface Tags {
  subject: string;
  verb: string;
  view: string;
  /** Which rule decided each known field (for the report). */
  by: Partial<Record<Field, string>>;
}

export const isManagerRule = (id: string | undefined): boolean => id?.startsWith(MANAGER_PREFIX) === true;

export function contextOf(d: Draft, vocab: Vocab): Ctx {
  const sources = d.sources.map((s, i) => {
    const words = wordsOf(...sourceStrings(d, s, i === 0));
    const reading = readWords(words, vocab);
    const lv = labelView(s.label, words);
    if (lv !== null) reading.views.add(lv);
    return { label: s.label, reading, words };
  });
  return { d, vocab, sources: sources.length > 0 ? sources : [{ label: '', reading: readWords(wordsOf(d.name), vocab), words: wordsOf(d.name) }] };
}

export function tagDraft(d: Draft, vocab: Vocab, rules: readonly TagRule[] = RULES): Tags {
  const ctx = contextOf(d, vocab);
  const out: Tags = { subject: UNKNOWN, verb: UNKNOWN, view: UNKNOWN, by: {} };
  const found: Record<Field, { tier: number; rule: string; value: string }[]> = { subject: [], verb: [], view: [] };
  for (const rule of rules) {
    for (const ev of rule.apply(ctx)) for (const f of rule.fields) if (ev[f] !== undefined) found[f].push({ tier: rule.tier, rule: ev.rule ?? rule.id, value: ev[f]! });
  }
  for (const f of ['subject', 'verb', 'view'] as const) {
    const list = found[f];
    if (list.length === 0) continue;
    const best = Math.min(...list.map((x) => x.tier));
    const top = list.filter((x) => x.tier === best);
    const values = new Set(top.map((x) => x.value));
    if (values.size === 1 && !values.has(UNKNOWN)) {
      out[f] = top[0]!.value;
      out.by[f] = top[0]!.rule;
    }
  }
  return out;
}

/* ---- status ---- */

/** One word for queries: in the game, else the review state when it is set, else candidate (tagged) or untagged. */
export function statusOf(d: Pick<Draft, 'review' | 'in_game' | 'subject' | 'verb' | 'view'>, tags?: Pick<Tags, 'subject' | 'verb' | 'view'>): Status {
  if ((d.in_game?.length ?? 0) > 0) return 'in-game';
  const review: ReviewState = d.review;
  if (review !== 'unreviewed') return review;
  const t = tags ?? { subject: d.subject ?? UNKNOWN, verb: d.verb ?? UNKNOWN, view: d.view ?? UNKNOWN };
  return t.subject !== UNKNOWN || t.verb !== UNKNOWN || t.view !== UNKNOWN ? 'candidate' : 'untagged';
}
