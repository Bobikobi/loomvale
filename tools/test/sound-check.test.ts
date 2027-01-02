import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/assemble';
import { readBoard } from '../src/board';
import { RATCHETS, readList } from '../src/decisions/ratchets';
import { loadAll, REPO_ROOT } from '../src/load';
import { checkSound, soundInput, soundProblems, tableProblems, type SoundInput, type SoundKit } from '../src/sound/check';
import { BASE_KIT, heardKey, heardOf, SITES, type SiteName } from '../src/sound/heard';
import { SOUND_OWED } from '../src/sound/owed';

const { files } = loadAll();
const assembled = assemble(files, readBoard());
const { input, lost } = soundInput(files, assembled, true);
const core = input.kits.find((k) => k.id === BASE_KIT)!;

/** The repo's own input with the core kit changed, and the errors it gives. */
function errors(change: { sprites?: SoundKit['sprites']; table?: SoundKit['table']; owed?: readonly string[] } = {}): string[] {
  const kit: SoundKit = { ...core, sprites: { ...core.sprites, ...change.sprites }, table: { ...core.table, ...change.table } };
  const next: SoundInput = { ...input, owed: change.owed ?? input.owed, kits: input.kits.map((k) => (k === core ? kit : k)) };
  return soundProblems(next).filter((i) => i.level === 'error').map((i) => i.message);
}

describe('the sound rule: nothing drawn enters before it is asked what it sounds like', () => {
  it('passes on the repo as it stands, and finds every line of the game it reads', () => {
    expect(lost).toEqual([]);
    expect(errors()).toEqual([]);
  });

  it('fails on the crow as it stands, taken off the waiting list, and passes on the campfire, from one run', () => {
    const found = errors({ owed: SOUND_OWED.filter((n) => !n.startsWith('creatures/crow:')) });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('creatures/crow has no sound answer for moves');
    expect(found[0]).toContain('"moves": "silent: <why>"');
    expect(core.table['props/campfire_lit']).toEqual({ lives: 'fire', acted: 'sfx:sizzle' });
    expect(found.some((m) => m.startsWith('props/campfire_lit '))).toBe(false);
  });

  it('refuses a new prop without an answer, and says how to answer', () => {
    const found = errors({ sprites: { 'props/bird_bath': {} } });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('props/bird_bath is drawn and has no sound answer');
    expect(found[0]).toContain('"props/bird_bath": { "silent": "<why>" }');
  });

  it('refuses a new item, creature, move and walking body without one', () => {
    const found = errors({
      sprites: {
        'items/shell': {},
        'creatures/newt_idle_front': { creature_clip: { creature: 'core/newt' } },
        'chars/human_wave_front': { clip: { race: 'core/human', verb: 'wave' } },
        'chars/miller_down': {},
      },
    });
    expect(found.map((m) => m.split(' ')[0]).sort()).toEqual(['bodies/miller', 'creatures/newt', 'items/shell', 'moves/wave']);
  });

  it('takes a variant of a drawn thing under the thing’s own row', () => {
    expect(errors({ sprites: { 'props/rock_small_d': {}, 'items/stone': {} } })).toEqual([]);
  });

  it('hears a tree come down otherwise than a lying log', () => {
    expect(errors({ table: { 'props/log_fallen': { acted: 'sfx:axe', falls: 'sfx:treebreak' } } })[0]).toContain('it plays sfx:branch or sfx:log-drop');
    expect(errors({ table: { 'props/tree_oak': { acted: 'sfx:axe', falls: 'sfx:branch' } } })[0]).toContain('it plays sfx:treebreak or sfx:treehit');
  });

  it('refuses "silent" without a reason', () => {
    expect(errors({ sprites: { 'props/bird_bath': {} }, table: { 'props/bird_bath': { silent: 'no' } } })[0]).toContain('without a reason');
    expect(errors({ sprites: { 'props/bird_bath': {} }, table: { 'props/bird_bath': { lives: 'silent' } } })[0]).toContain('without a reason');
  });

  it('refuses a name that is no sound of the game', () => {
    expect(errors({ table: { 'props/reeds': { acted: 'sfx:swish' } } })[0]).toContain('which is no sound of the game');
  });

  it('refuses an effect that exists and that no code plays for that kind', () => {
    const found = errors({ table: { 'props/reeds': { acted: 'sfx:hammer' } } });
    expect(found[0]).toContain('no code plays it for this kind');
    expect(found[0]).toContain('it plays sfx:gather');
  });

  it('refuses "silent" where the game plays something', () => {
    expect(errors({ table: { 'props/reeds': { silent: 'reeds standing in the water' } } })[0]).toContain('is not silent: the game plays sfx:gather');
  });

  it('refuses a name on the waiting list that has its answer, one that draws nothing, and a moment that is none', () => {
    expect(errors({ owed: [...SOUND_OWED, 'creatures/wolf:lives'] })[0]).toContain('has its answer for lives now');
    expect(errors({ owed: [...SOUND_OWED, 'creatures/dragon:lives'] })[0]).toContain('no drawn kind or no moment');
    expect(errors({ owed: [...SOUND_OWED, 'creatures/crow:sings'] })[0]).toContain('no drawn kind or no moment');
    expect(errors({ table: { 'rooms/candle': { silent: 'a candle that does nothing' } } })[0]).toContain('take "rooms/candle" off SOUND_OWED');
  });

  it('refuses a row for a kind that nothing draws', () => {
    expect(errors({ table: { 'props/gazebo': { silent: 'a thing nobody drew' } } })[0]).toContain('draws no such kind');
  });

  it('holds a copy of the content to its rows alone: what the game plays is read off the repo’s own map', () => {
    expect(soundProblems({ ...input, heard: new Map(), whole: false }).filter((i) => i.level === 'error')).toEqual([]);
    const copy = { ...input, heard: new Map(), whole: false, kits: input.kits.map((k) => (k === core ? { ...core, sprites: { ...core.sprites, 'props/bird_bath': {} } } : k)) };
    expect(soundProblems(copy).filter((i) => i.level === 'error').map((i) => i.message)).toEqual([expect.stringContaining('props/bird_bath is drawn')]);
  });

  it('asks a new object of a painted room', () => {
    const found = soundProblems({ ...input, rooms: [...input.rooms, 'rooms/music_box'] }).map((i) => i.message);
    expect(found.filter((m) => m.startsWith('rooms/'))).toEqual([expect.stringContaining('rooms/music_box is drawn and has no sound answer')]);
  });

  it('warns a creator’s kit in the same words, and never fails it', () => {
    const mine: SoundKit = { id: 'someone/kit', file: 'content/kit/someone/sounds.json', sprites: { 'items/shell': {} }, table: {} };
    const found = soundProblems({ ...input, kits: [...input.kits, mine] }).filter((i) => i.file === mine.file);
    expect(found).toEqual([expect.objectContaining({ level: 'warning', message: expect.stringContaining('items/shell is drawn and has no sound answer') })]);
  });

  it('asks for the row when a waiting thing gets its sound', () => {
    const heard = new Map(input.heard).set(heardKey(BASE_KIT, 'rooms/candle'), new Map([['lives' as const, new Set(['fire'])]]));
    expect(soundProblems({ ...input, heard }).filter((i) => i.level === 'error').map((i) => i.message)).toEqual([expect.stringContaining('rooms/candle has its sound now')]);
  });

  it('lets a creator’s drawing of a core move and body answer with what the game plays for it', () => {
    const sprites = { 'chars/human_miller_dig_front': { clip: { race: 'core/human', verb: 'dig' } } };
    const { heard } = heardOf({ bundle: assembled.bundle!, kits: [...input.kits, { id: 'someone/kit', sprites }], painted: input.painted, source: (file) => readFileSync(join(REPO_ROOT, file), 'utf8') });
    const mine: SoundKit = { id: 'someone/kit', file: 'content/kit/someone/sounds.json', sprites, table: { 'moves/dig': { moves: 'sfx:shovel' }, 'bodies/human': { moves: 'steps' } } };
    expect(soundProblems({ ...input, heard, kits: [...input.kits, mine] }).filter((i) => i.file === mine.file)).toEqual([]);
  });

  it('does not let a creator’s content turn a core row false', () => {
    const b = assembled.bundle!;
    const node = Object.values(b.resources).find((r) => r.sprite.endsWith(':props/reeds'))!;
    const bundle = { ...b, resources: { ...b.resources, 'someone/thicket': { ...node, sprite: `${BASE_KIT}:props/rock_mossy` } } };
    const { heard } = heardOf({ bundle, kits: input.kits, painted: input.painted, source: (file) => readFileSync(join(REPO_ROOT, file), 'utf8') });
    expect(heard.get(heardKey(BASE_KIT, 'props/rock_mossy'))).toEqual(input.heard.get(heardKey(BASE_KIT, 'props/rock_mossy')));
  });

  it('reads one creator’s table against all of that creator’s kits', () => {
    const table = { 'items/shell': { acted: 'sfx:pickup', falls: 'sfx:drop' }, 'props/urn': { silent: 'clay standing still' } };
    const kit = (id: string, name: string): SoundKit => ({ id, file: 'content/kit/someone/sounds.json', sprites: { [name]: {} }, table });
    const mine = [kit('someone/a', 'items/shell'), kit('someone/b', 'props/urn')];
    const found = soundProblems({ ...input, heard: new Map(), whole: true, kits: [...input.kits, ...mine] }).filter((i) => i.file === mine[0]!.file);
    expect(found.filter((i) => i.message.includes('draws no such kind'))).toEqual([]);
  });

  it('refuses a kind answered twice and a sounds file beside no kit', () => {
    const table = files.find((f) => (f.data as { id: string }).id === 'core/sounds')!;
    expect(tableProblems([table], [BASE_KIT])).toEqual([]);
    expect(tableProblems([table, table], [BASE_KIT]).length).toBeGreaterThan(0);
    expect(tableProblems([table], []).map((i) => i.message)).toEqual([expect.stringContaining('has no kit')]);
    // a creator's is a warning the tests of the whole content pass over
    expect(tableProblems([table], [])[0]!.where).toBe('sounds.core');
  });

  it('keeps every line of the game it reads alive: a line that is gone is an error', () => {
    for (const name of Object.keys(SITES) as SiteName[]) expect(SITES[name].has.test(readFileSync(join(REPO_ROOT, SITES[name].file), 'utf8')), name).toBe(true);
    expect(checkSound(files, assembled, true)).toEqual(soundProblems(input));
  });

  it('is not satisfied by another call of the same effect: each line it reads is its own', () => {
    const own: [SiteName, RegExp][] = [
      ['paws', /sound\.sfx\('thud', \{ gain: 0\.5/], ['bite', /for \(const bite of fresh\)[^\n]*/], ['latch', /this\.rings\.hide\(\);\s*sound\.sfx\('latch'\);/],
      ['logDrop', /else sound\.sfx\('log-drop', \{ heard: landed \}\);/], ['mineSplit', /sound\.sfx\('stone-split', [^\n]*/],
    ];
    for (const [site, call] of own) {
      const source = readFileSync(join(REPO_ROOT, SITES[site].file), 'utf8');
      expect(call.test(source), site).toBe(true);
      expect(SITES[site].has.test(source.replace(call, '')), site).toBe(false);
    }
  });

  it('holds the waiting list to what it was: it only gets shorter', () => {
    expect(SOUND_OWED.length).toBeLessThanOrEqual(OWED_TODAY);
    expect(new Set(SOUND_OWED).size).toBe(SOUND_OWED.length);
    const ratchet = RATCHETS.find((r) => r.name === 'SOUND_OWED')!;
    expect(readList(readFileSync(join(REPO_ROOT, ratchet.file), 'utf8'), ratchet)).toEqual([...SOUND_OWED]);
    expect(input.heard.get(heardKey(BASE_KIT, 'rooms/candle'))).toBeUndefined();
  });

  it('hears an animal by its own voice, and only one that has its recording', () => {
    expect([...input.heard.get(heardKey(BASE_KIT, 'creatures/crow'))!]).toEqual([['lives', new Set(['voice:crow'])]]);
    expect([...input.heard.get(heardKey(BASE_KIT, 'creatures/hare'))!]).toEqual([['moves', new Set(['voice:hare-thump'])]]);
    expect(errors({ table: { 'creatures/crow': { lives: 'voice:sparrow' } } })[0]).toContain('it plays voice:crow');
  });
});

/** The list's length on the day the rule joined the game (27.12.2026). */
const OWED_TODAY = 34;
