/**
 * What the repo says exists, for the tagger (`tags.ts`): the creature and NPC ids, the objects (kit sprites and pool entries),
 * the frames the creature packs cite, and which kit files a draft became. Reads the disk; the rules never do.
 *
 * "Became" is by evidence the repo holds, never by name: a kit file whose bytes are a draft's raw, full or imported picture; a
 * kit sprite's `source.manifest` line that names the draft's id; a creature pack that cites the draft's id as a frame of a
 * clip the kit has a sheet for. A kit sprite no draft resolves to is listed in `unresolved` (the human clips, mostly): it is
 * reported, never guessed.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Draft } from './drafts.js';
import { ROOT } from './queue.js';
import { MANAGER_PREFIX } from './tags-manager.js';
import { RULES, UNKNOWN, VIEWS, type MapTag, type Vocab, isManagerRule, tagDraft } from './tags.js';

interface KitSprite {
  file?: string;
  clip?: { race?: string; view?: string; verb?: string };
  creature_clip?: { creature?: string; view?: string; verb?: string };
  still_of?: string;
  density?: number;
  source?: { manifest?: string; spec?: string };
}

export interface KitFile { kit: string; id: string; path: string; sprite: KitSprite }

const readJson = <T>(path: string): T | null => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null);

/** Every sprite of every kit under content/kit, with the repo path of its picture. */
export function readKitFiles(root = ROOT): KitFile[] {
  const out: KitFile[] = [];
  const base = join(root, 'content/kit');
  if (!existsSync(base)) return out;
  for (const kit of readdirSync(base).sort()) {
    const doc = readJson<{ kit?: { sprites?: Record<string, KitSprite> } }>(join(base, kit, 'kit.json'));
    for (const [id, sprite] of Object.entries(doc?.kit?.sprites ?? {})) {
      if (typeof sprite.file === 'string') out.push({ kit, id, path: `content/kit/${kit}/${sprite.file}`, sprite });
    }
  }
  return out;
}

interface PackClip { view: string; verb: string; frames: string[] }

/** The creature ids the game knows (map.creatures.kinds, without the `core/`), the NPC ids, and the packs. */
export function readVocab(root = ROOT): Pick<Vocab, 'creatures' | 'npcs' | 'packs'> & { packClips: Map<string, { creature: string; clips: PackClip[] }> } {
  const creatures = new Set<string>();
  const map = readJson<{ map?: { creatures?: { kinds?: Record<string, unknown> } } }>(join(root, 'content/core/map.json'));
  for (const id of Object.keys(map?.map?.creatures?.kinds ?? {})) creatures.add(id.replace(/^core\//, ''));
  const npcs = new Set<string>();
  const npcDir = join(root, 'content/core/npcs');
  if (existsSync(npcDir)) for (const f of readdirSync(npcDir)) if (f.endsWith('.json')) npcs.add(f.replace(/\.json$/, ''));
  const packs = new Map<string, { creature: string; verb: string; view: string }>();
  const packClips = new Map<string, { creature: string; clips: PackClip[] }>();
  const packDir = join(root, 'tools/anim/creature');
  if (existsSync(packDir)) {
    for (const f of readdirSync(packDir).filter((n) => n.endsWith('-pack.json')).sort()) {
      const pack = readJson<{ creature?: string; clips?: PackClip[] }>(join(packDir, f));
      const creature = (pack?.creature ?? '').replace(/^core\//, '');
      if (creature === '') continue;
      packClips.set(creature, { creature, clips: pack?.clips ?? [] });
      for (const clip of pack?.clips ?? []) {
        const view = clip.view === 'left' || clip.view === 'right' ? 'side' : clip.view;
        for (const id of clip.frames ?? []) if (typeof id === 'string') packs.set(id, { creature, verb: clip.verb, view });
      }
    }
  }
  return { creatures, npcs, packs, packClips };
}

const KIT_OBJECT_DIRS = ['props', 'items', 'tiles'];
/** Pools whose entries are people in a pose (`player_work_up`), not objects: their pictures are not tagged as objects. */
const BODY_POOLS = ['cast'];

/** An object's name to the id it is tagged with: the kit sprite (`props/tree_oak`) when there is one, else the pool entry (`pool:props/tree_oak`). */
export function readObjectIds(root = ROOT): Map<string, string> {
  const out = new Map<string, string>();
  for (const k of readKitFiles(root)) {
    const [dir, name] = k.id.split('/');
    if (dir !== undefined && name !== undefined && KIT_OBJECT_DIRS.includes(dir) && !out.has(name)) out.set(name, `${k.kit}/${k.id}`);
  }
  const pools = join(root, 'tools/kit-gen/pools');
  if (existsSync(pools)) {
    for (const f of readdirSync(pools).filter((n) => n.endsWith('.json') && !BODY_POOLS.includes(n.replace(/\.json$/, ''))).sort()) {
      const parsed = readJson<{ entries?: Record<string, unknown>[] }>(join(pools, f));
      for (const e of parsed?.entries ?? []) if (typeof e['name'] === 'string' && !out.has(e['name'])) out.set(e['name'], `pool:${f.replace(/\.json$/, '')}/${e['name']}`);
    }
  }
  return out;
}

export interface InGame {
  /** Draft id to the kit pictures it became, sorted. */
  byDraft: Map<string, string[]>;
  /** Kit pictures with no draft resolved to them, by sprite id. */
  unresolved: { kit: string; id: string; path: string; why: string }[];
  /** How each draft was found: the count per kind of evidence. */
  evidence: { bytes: number; manifest: number; pack: number };
}

const HEX16 = /(?<![0-9a-f])[0-9a-f]{16}(?![0-9a-f])/g;

export function resolveInGame(drafts: readonly Draft[], root = ROOT, packClips: ReadonlyMap<string, { creature: string; clips: PackClip[] }> = readVocab(root).packClips): InGame {
  const ids = new Set(drafts.map((d) => d.id));
  const bySha = new Map<string, string[]>();
  for (const d of drafts) for (const kind of ['raw', 'full', 'imported'] as const) {
    const f = d.files[kind];
    if (f) bySha.set(f.sha256, [...(bySha.get(f.sha256) ?? []), d.id]);
  }
  const byDraft = new Map<string, Set<string>>();
  const evidence = { bytes: 0, manifest: 0, pack: 0 };
  const add = (id: string, path: string, kind: keyof typeof evidence): void => {
    const set = byDraft.get(id) ?? new Set<string>();
    if (!set.has(path)) evidence[kind] += 1;
    set.add(path);
    byDraft.set(id, set);
  };
  const manifests = new Map<string, string[]>();
  const kitFiles = readKitFiles(root);
  const resolved = new Set<string>();
  for (const k of kitFiles) {
    const file = join(root, k.path);
    if (existsSync(file)) {
      const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
      for (const id of bySha.get(sha) ?? []) { add(id, k.path, 'bytes'); resolved.add(k.path); }
    }
    const m = /^(.+):(\d+)$/.exec(k.sprite.source?.manifest ?? '');
    if (m?.[1] !== undefined && m[2] !== undefined) {
      if (!manifests.has(m[1])) manifests.set(m[1], existsSync(join(root, m[1])) ? readFileSync(join(root, m[1]), 'utf8').split('\n') : []);
      const line = manifests.get(m[1])![Number(m[2]) - 1] ?? '';
      for (const t of new Set(line.match(HEX16) ?? [])) if (ids.has(t)) { add(t, k.path, 'manifest'); resolved.add(k.path); }
    }
  }
  // the creature packs: a clip's frames are the drafts of the sheet `creatures/<creature>_<verb>_<view>` the kit holds
  const kitById = new Map(kitFiles.map((k) => [`${k.kit}/${k.id}`, k]));
  for (const { creature, clips } of packClips.values()) {
    for (const clip of clips) {
      const sheet = kitById.get(`core/creatures/${creature}_${clip.verb}_${clip.view}`);
      if (sheet === undefined) continue;
      for (const id of clip.frames ?? []) if (ids.has(id)) { add(id, sheet.path, 'pack'); resolved.add(sheet.path); }
    }
  }
  const unresolved = kitFiles.filter((k) => !resolved.has(k.path) && (k.sprite.clip !== undefined || k.sprite.creature_clip !== undefined || (k.sprite.density ?? 0) >= 4 || k.sprite.source !== undefined))
    .map((k) => ({ kit: k.kit, id: k.id, path: k.path, why: k.sprite.clip !== undefined ? 'a drawn figure clip' : k.sprite.creature_clip !== undefined ? 'a drawn creature clip' : 'a drawn sprite' }));
  return { byDraft: new Map([...byDraft].map(([id, set]) => [id, [...set].sort()])), unresolved, evidence };
}

/** The lane id maps under tools/art/tags-maps: `{rule, tags: {"subject|verb|view": [draft ids]}}`, an empty part of the key meaning the field is not known. */
export function readMaps(root = ROOT): Map<string, MapTag> {
  const out = new Map<string, MapTag>();
  const dir = join(root, 'tools/art/tags-maps');
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const doc = readJson<{ rule?: string; tags?: Record<string, string[]> }>(join(dir, f));
    const rule = doc?.rule ?? f.replace(/\.json$/, '');
    for (const [key, ids] of Object.entries(doc?.tags ?? {})) {
      const [subject = '', verb = '', view = ''] = key.split('|');
      const tag: MapTag = { rule, ...(subject === '' ? {} : { subject }), ...(verb === '' ? {} : { verb }), ...(view === '' ? {} : { view }) };
      for (const id of ids) out.set(id, tag);
    }
  }
  return out;
}

/** The whole vocabulary, with the repo's objects and the in-game map folded in. */
export function readFacts(drafts: readonly Draft[], root = ROOT): { vocab: Vocab; inGame: InGame } {
  const base = readVocab(root);
  const inGame = resolveInGame(drafts, root, base.packClips);
  return { vocab: { creatures: base.creatures, npcs: base.npcs, objects: readObjectIds(root), packs: base.packs, inGame: inGame.byDraft, maps: readMaps(root) }, inGame };
}

/* ---- a new draft enters tagged ---- */

export interface Explicit { subject?: string; verb?: string; view?: string }

/** The vocabulary without the in-game map: what a new draft is read against. Read once per process and root. */
const cache = new Map<string, Vocab>();
export function vocabFor(root = ROOT): Vocab {
  const hit = cache.get(root);
  if (hit !== undefined) return hit;
  const base = readVocab(root);
  const vocab: Vocab = { creatures: base.creatures, npcs: base.npcs, objects: readObjectIds(root), packs: base.packs, inGame: new Map(), maps: readMaps(root) };
  cache.set(root, vocab);
  return vocab;
}

/** An explicit tag must be a word, and a view must be one the index knows. */
export function checkExplicit(e: Explicit): void {
  for (const k of ['subject', 'verb', 'view'] as const) if (e[k] !== undefined && (e[k] === '' || e[k] === UNKNOWN)) throw new Error(`--${k} must be a word (or left out), not "${e[k]}"`);
  if (e.view !== undefined && !(VIEWS as readonly string[]).includes(e.view)) throw new Error(`--view must be one of ${VIEWS.join(', ')}`);
}

/**
 * Tag a draft record that is about to enter the index: the tags given on the command line or in the spec entry first
 * (`tag_by: "push"`), then what the rules read from the name for the fields still empty (`tag_by: "code"`). Unknown stays absent.
 */
export function tagRecord(record: Draft, explicit: Explicit = {}, root = ROOT): void {
  checkExplicit(explicit);
  let given = false;
  for (const k of ['subject', 'verb', 'view'] as const) {
    if (explicit[k] !== undefined) { record[k] = explicit[k]; given = true; }
  }
  const read = tagDraft(record, vocabFor(root), RULES);
  let filled = false;
  const managers = new Set<string>();
  for (const k of ['subject', 'verb', 'view'] as const) {
    if (record[k] === undefined && read[k] !== UNKNOWN) {
      record[k] = read[k];
      filled = true;
      const by = read.by[k];
      if (isManagerRule(by)) managers.add(by!.slice(MANAGER_PREFIX.length));
    }
  }
  if (given) record.tag_by = 'push';
  else if (filled && record.tag_by === undefined) {
    record.tag_by = managers.size > 0 ? 'manager-rule' : 'code';
    if (managers.size > 0) record.tag_rule = [...managers].sort().join(',');
  }
}
