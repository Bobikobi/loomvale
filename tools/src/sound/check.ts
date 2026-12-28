/**
 * Nothing drawn enters the game before the code has asked what it sounds like (the owner, 26.12; docs/creators/SOUNDS.md). Every drawn kind
 * of a kit, every kind of the painted lands and every object of the painted rooms has a row in its kit's `sounds.json`, and the row answers
 * the moments that can happen to it with a sound the game plays for it (tools/src/sound/heard.ts) or with `silent` and a reason. What is
 * silent today waits by name in owed.ts, a list that only gets shorter. The core kit's breach is an error; a creator's kit is warned.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import type { SoundRow, SoundsFile } from '@game/schema';
import { IN_CELLAR, type InCellar } from '../../../game/src/audio/cellar';
import { RECORDED } from '../../../game/src/audio/recorded';
import { RECORDED_ONLY, SFX_IDS } from '../../../game/src/audio/sfx';
import { GROUND_COVER, LEANS } from '../../../game/src/painted-wind';
import type { Assembled } from '../assemble';
import { REPO_ROOT, toRepoPath, type Issue, type Loaded } from '../load';
import { BASE_KIT, heardKey, heardOf, SOUND_WORDS, type Heard, type SiteName } from './heard';
import { isWalkSheet, kindsOfSprite, MOMENTS, roomKind, type Moment, type SoundSprite } from './kinds';
import { SOUND_OWED } from './owed';

export interface SoundKit {
  id: string;
  /** the sounds file's path from the repo root, where a missing answer is to be written */
  file: string;
  sprites: Readonly<Record<string, SoundSprite>>;
  table: Readonly<Record<string, SoundRow>>;
}

export interface SoundInput {
  kits: readonly SoundKit[];
  /** `painted/<kind>` of the painted lands, asked of the core table */
  painted: readonly string[];
  /** `rooms/<object>` of the painted rooms, asked of the core table */
  rooms: readonly string[];
  owed: readonly string[];
  heard: Heard;
  /** false for a test's copy or a world of its own: a name on the list, or in a table, that draws nothing there is not held */
  whole: boolean;
}

const OWED_FILE = 'tools/src/sound/owed.ts';
const HOW = 'docs/creators/SOUNDS.md';

/** The row a kind takes, following `same`: the kit's own table, then the core's. */
function resolve(kind: string, kit: SoundKit, core: SoundKit | undefined): { row?: SoundRow; broken?: string } {
  const seen = new Set<string>();
  let row: SoundRow | undefined = kit.table[kind];
  while (row?.same !== undefined) {
    const { same, ...rest } = row;
    if (Object.keys(rest).length > 0) return { broken: 'has "same" beside other answers: a row takes another kind\'s whole, or says its own' };
    if (seen.has(same)) return { broken: `goes round in "same" (${same})` };
    seen.add(same);
    row = kit.table[same] ?? core?.table[same];
    if (!row) return { broken: `is "same" as ${same}, which has no row` };
  }
  return { row };
}

const reasonOf = (answer: string): string => answer.slice('silent'.length).replace(/^\s*:\s*/, '').trim();
const isSilent = (answer: string): boolean => answer === 'silent' || answer.startsWith('silent:');

export function soundProblems({ kits, painted, rooms, owed, heard, whole }: SoundInput): Issue[] {
  const issues: Issue[] = [];
  const core = kits.find((k) => k.id === BASE_KIT);
  const names = new Set<string>();
  // one creator's kits share one table: a row is unused only when none of them draws its kind
  const tables = new Map<string, { kit: SoundKit; drawn: Set<string> }>();
  for (const kit of kits) {
    const isCore = kit === core;
    const say = (kind: string, message: string): void => {
      issues.push({ file: kit.file, where: `sounds.${kind}`, message: `${kind} ${message}`, level: isCore ? 'error' : 'warning' });
    };
    // the moments every kind of a family is asked, beside what the game already plays for it
    const asked = new Map<string, Set<Moment>>();
    const ask = (kind: string, ...moments: Moment[]): void => {
      const set = asked.get(kind) ?? new Set<Moment>();
      for (const m of moments) set.add(m);
      asked.set(kind, set);
    };
    for (const [name, s] of Object.entries(kit.sprites)) {
      for (const kind of kindsOfSprite(name, s)) {
        if (kind.startsWith('creatures/')) ask(kind, 'lives', 'moves');
        else if (kind.startsWith('moves/') || (kind.startsWith('bodies/') && isWalkSheet(name, s))) ask(kind, 'moves');
        else if (kind === 'tiles/water') ask(kind, 'lives');
        else ask(kind);
      }
    }
    if (isCore) {
      for (const kind of painted) {
        const name = kind.slice('painted/'.length);
        if (LEANS.has(name) || GROUND_COVER.has(name)) ask(kind, 'moves');
        else ask(kind);
      }
      for (const kind of rooms) ask(kind);
    }
    for (const kind of asked.keys()) names.add(kind);

    for (const [kind, base] of asked) {
      // what the game plays is read off the repo's own map and content: a copy or a world of its own places things elsewhere, so there only the rows are held
      const plays = (whole ? heard.get(heardKey(kit.id, kind)) : undefined) ?? new Map<Moment, Set<string>>();
      const { row, broken } = resolve(kind, kit, core);
      if (broken) {
        say(kind, broken);
        continue;
      }
      const waiting = isCore ? owed : [];
      // a whole kind waits (a room's object): it has no row, or it is stale
      if (waiting.includes(kind)) {
        if (row) say(kind, `has its answer now: take "${kind}" off SOUND_OWED in ${OWED_FILE}`);
        else if (plays.size > 0) say(kind, `has its sound now: write its row in ${kit.file} and take "${kind}" off SOUND_OWED in ${OWED_FILE}`);
        continue;
      }
      if (row?.silent !== undefined) {
        if (MOMENTS.some((m) => row[m] !== undefined)) say(kind, 'says "silent" for the whole kind and answers a moment too: say one or the other');
        else if (row.silent.trim().length < 8) say(kind, 'is "silent" without a reason in words, for example "a pebble lying on the ground"');
        else if (plays.size > 0) say(kind, `is not silent: the game plays ${[...plays].map(([m, w]) => `${[...w].join(' or ')} (${m})`).join(', ')} for it`);
        for (const m of MOMENTS) if (waiting.includes(`${kind}:${m}`)) say(kind, `is said to be silent: take "${kind}:${m}" off SOUND_OWED in ${OWED_FILE}`);
        continue;
      }
      const missing: Moment[] = [];
      for (const m of MOMENTS) {
        const answer = row?.[m];
        const held = waiting.includes(`${kind}:${m}`);
        const words = plays.get(m);
        if (held) {
          if (answer !== undefined) say(kind, `has its answer for ${m} now: take "${kind}:${m}" off SOUND_OWED in ${OWED_FILE}`);
          else if (words) say(kind, `has its sound for ${m} now (${[...words].join(', ')}): answer it in the row and take "${kind}:${m}" off SOUND_OWED in ${OWED_FILE}`);
          continue;
        }
        if (answer === undefined) {
          if (base.has(m) || words) missing.push(m);
          continue;
        }
        if (isSilent(answer)) {
          if (reasonOf(answer).length < 8) say(kind, `is "silent" for ${m} without a reason in words: write "silent: <why>"`);
          else if (words) say(kind, `is not silent when it ${m}: the game plays ${[...words].join(' or ')} for it`);
        } else if (!SOUND_WORDS.includes(answer)) {
          say(kind, `names "${answer}" for ${m}, which is no sound of the game: an effect of game/src/audio/sfx.ts as "sfx:<id>", an animal's recorded voice as "voice:<id>", or one of fire, steps, step:<ground>, creak, rain, stream, leaves (${HOW})`);
        } else if (whole && !words?.has(answer)) {
          say(kind, `names "${answer}" for ${m}, and no code plays it for this kind (tools/src/sound/heard.ts; a voice switched off in steady-on.ts is not heard)${words ? `: it plays ${[...words].join(' or ')}` : ''}`);
        }
      }
      if (missing.length > 0) {
        say(kind, `has no sound answer for ${missing.join(', ')}: write its row in ${kit.file}, for example "${kind}": { ${missing.map((m) => `"${m}": ${plays.get(m) ? `"${[...plays.get(m)!][0]}"` : '"silent: <why>"'}`).join(', ')} } (${HOW})`);
      } else if (!row && base.size === 0 && plays.size === 0 && !MOMENTS.some((m) => waiting.includes(`${kind}:${m}`))) {
        say(kind, `is drawn and has no sound answer: write its row in ${kit.file}, for example "${kind}": { "silent": "<why>" }, or name the sound it makes (${HOW})`);
      } else if (row && !MOMENTS.some((m) => row[m] !== undefined)) {
        say(kind, 'has an empty row: answer a moment, or say "silent" and why');
      }
    }
    const shared = tables.get(kit.file) ?? { kit, drawn: new Set<string>() };
    tables.set(kit.file, shared);
    for (const kind of asked.keys()) shared.drawn.add(kind);
  }
  if (whole) {
    for (const { kit, drawn } of tables.values()) {
      for (const kind of Object.keys(kit.table)) {
        if (!drawn.has(kind)) issues.push({ file: kit.file, where: `sounds.${kind}`, message: `${kind} has a row, and the kit draws no such kind: take the row out, or name the kind as the drawing is named`, level: kit === core ? 'error' : 'warning' });
      }
    }
    for (const entry of owed) {
      const [kind, moment] = entry.split(/:(?=[a-z]+$)/);
      if (!names.has(kind!) || (moment !== undefined && !(MOMENTS as readonly string[]).includes(moment))) {
        issues.push({ file: OWED_FILE, where: 'SOUND_OWED', message: `names "${entry}", which is no drawn kind or no moment: take it off the list`, level: 'error' });
      }
    }
  }
  return issues;
}

const PAINTED_DIR = join('game', 'painted');

/** The kinds of the painted lands' pieces, by the names in their committed crowns files (`"oak #15"`). */
export function paintedKinds(repo = REPO_ROOT): string[] {
  const dir = join(repo, PAINTED_DIR);
  if (!existsSync(dir)) return [];
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.crowns.json'))) {
    const { pieces } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { pieces: [string, ...unknown[]][] };
    for (const [name] of pieces) out.add(`painted/${name.replace(/ #\d+$/, '')}`);
  }
  return [...out].sort();
}

/** The objects of the painted rooms, by their sheets. */
export function roomKinds(repo = REPO_ROOT): string[] {
  const dir = join(repo, PAINTED_DIR, 'rooms');
  if (!existsSync(dir)) return [];
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const { objects } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { objects?: { id: string }[] };
    for (const o of objects ?? []) out.add(roomKind(o.id));
  }
  return [...out].sort();
}

/** What the content and the code give the rule. `whole`: the repo's own content, which alone is held to the painted lands, the rooms and the waiting list. */
export function soundInput(files: readonly Loaded[], a: Assembled, whole: boolean, repo = REPO_ROOT): { input: SoundInput; lost: SiteName[] } {
  const bundle: Bundle = a.bundle!;
  const tables = files.filter((f) => (f.data as { type: string }).type === 'sounds');
  const kits: SoundKit[] = Object.entries(a.kits).map(([id, kit]) => {
    const creator = id.slice(0, id.indexOf('/'));
    const own = tables.filter((f) => f.data.creator === creator);
    return {
      id,
      file: own[0] ? toRepoPath(own[0].abs) : `content/kit/${creator}/sounds.json`,
      sprites: kit.sprites,
      table: Object.assign({}, ...own.map((f) => (f.data as unknown as SoundsFile).sounds)) as Record<string, SoundRow>,
    };
  });
  const painted = whole ? paintedKinds(repo) : [];
  const source = (file: string): string => {
    const path = join(repo, file);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  };
  const { heard, lost } = heardOf({ bundle, kits, painted, source });
  return { input: { kits, painted, rooms: whole ? roomKinds(repo) : [], owed: SOUND_OWED, heard, whole }, lost };
}

/** What a merge of the tables would hide: a kind answered twice by one creator, and a sounds file with no kit to answer for. */
export function tableProblems(files: readonly Loaded[], kits: readonly string[]): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    if ((f.data as { type: string }).type !== 'sounds') continue;
    const { creator, sounds } = f.data as unknown as SoundsFile;
    const file = toRepoPath(f.abs);
    const level = creator === 'core' ? 'error' : 'warning';
    if (!kits.some((id) => id.startsWith(`${creator}/`))) issues.push({ file, where: `sounds.${creator}`, message: `answers for "${creator}", which has no kit: put it beside the kit.json it answers for`, level });
    for (const kind of Object.keys(sounds)) {
      if (seen.has(`${creator}|${kind}`)) issues.push({ file, where: `sounds.${kind}`, message: `${kind} is answered twice by "${creator}": keep one row`, level });
      seen.add(`${creator}|${kind}`);
    }
  }
  return issues;
}

const CELLAR_FILE = 'game/src/audio/cellar.ts';
/** Every effect and every recording says how it is heard in a cellar: with the room's echo, or dry and why. */
export function cellarProblems(table: Readonly<Partial<Record<string, InCellar>>> = IN_CELLAR, ids: readonly string[] = [...SFX_IDS, ...RECORDED_ONLY, ...Object.keys(RECORDED)]): Issue[] {
  return [...new Set(ids)].flatMap((id): Issue[] => {
    const row = table[id];
    if (row === 'echo' || (row && row.dry.trim() !== '')) return [];
    return [{ file: CELLAR_FILE, where: `IN_CELLAR.${id}`, message: `${id} does not say how it sounds in a cellar: 'echo' when it is made in the room, or { dry: '<why>' }`, level: 'error' }];
  });
}

/** The check as `pnpm check` runs it. */
export function checkSound(files: readonly Loaded[], a: Assembled, whole: boolean, repo = REPO_ROOT): Issue[] {
  if (!a.bundle) return [];
  const { input, lost } = soundInput(files, a, whole, repo);
  const issues = [...soundProblems(input), ...tableProblems(files, Object.keys(a.kits)), ...(whole ? cellarProblems() : [])];
  for (const site of lost) {
    issues.push({ file: 'tools/src/sound/heard.ts', where: `SITES.${site}`, message: 'the line of the game that played this sound is gone or moved: name the line that plays it now, or take the way out', level: 'error' });
  }
  return issues;
}
