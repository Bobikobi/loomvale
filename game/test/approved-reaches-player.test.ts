/**
 * An approved drawing is one a player meets. Each row names a sheet and asks the game's own choosing function, with no switch on the page's address, which
 * sheet it draws in that moment; the answer has to be the approved one. A drawing that lies in the kit and is never chosen is a gap: the ones known are listed with
 * their reason in tools/src/kit/approved-gaps.json, which only shrinks (tools/src/decisions/ratchets.ts), and a gap that closes has to leave the list.
 *
 * The human's slow walk sheet is no longer on the list: it is a draft again since 2026-12-26 (decisions/2026-12-25-the-walk-is-the-default.md); a new figure's slow walk comes back here when it is approved.
 *
 * What this cannot see: a moment no function is asked about. The figure's own blow taken is drawn and `verbOfOutcome` names it, yet a wolf's bite asks for no clip.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { newState, setPieces, type Bundle, type PublicState } from '@game/kernel';
import { VERB_OF_AUTO, clipFor, creatureClipFor, gaitPose, verbOfOutcome, type ClipSprites, type CreatureSprites } from '../src/clips';
import { bareSheet, isBaseFigure, restSheet, walkLookSheet } from '../src/figure-base';
import type { Dir } from '../src/input';
import { poseSheet } from '../src/walking';
import { REPO_ROOT } from '../../tools/src/load';
import { loadBundle } from '../../tools/test/helpers/world';

/** What a player's address holds. */
const NO_SWITCH = '';
const KIT = 'core/base-kit:';
const VIEWS = [['left', 'left'], ['front', 'down'], ['back', 'up']] as const satisfies readonly (readonly [string, Dir])[];
const RACES = ['human', 'elf', 'skeleton'] as const;
/** The clothing sets drawn whole, by race. Named here, so a set drawn later is judged when it is approved and not by the pattern of its name. */
const SETS = [['human', 'reed-walker'], ['elf', 'reed-walker'], ['skeleton', 'reed-walker'], ['human', 'digger-leathers'], ['human', 'hardened-leathers']] as const;
const gaps = JSON.parse(readFileSync(join(REPO_ROOT, 'tools', 'src', 'kit', 'approved-gaps.json'), 'utf8')) as Record<string, string>;

let b: Bundle;
let clips: ClipSprites;
beforeAll(() => {
  b = loadBundle();
  clips = b.sprites as ClipSprites;
});

const as = (race: string, worn: Record<string, string> = {}): PublicState => {
  const s = newState(b, 0);
  s.player.race = `core/${race}`;
  s.player.look = 0;
  s.player.worn = worn;
  return s;
};

/** Every approved sheet beside the sheet the game answers with. */
function answers(): [approved: string, shown: string | undefined][] {
  const out: [string, string | undefined][] = [];
  const add = (sheet: string, shown: string | undefined): void => { out.push([KIT + sheet, shown]); };
  // work asks for the clip of the look first and the race's own after it, as the scene does (world.ts playClip)
  const work = (verb: 'fell' | 'quarry', race: string, dir: Dir): string | undefined =>
    (clipFor(clips, verb, `core/${race}`, dir, 0, walkLookSheet(b, as(race), NO_SWITCH)) ?? clipFor(clips, verb, `core/${race}`, dir))?.key;
  const blow = verbOfOutcome({ kind: 'attack', striker: { side: 'player' }, struck: { side: 'foe' } })!;
  for (const [view, dir] of VIEWS) {
    for (const race of RACES) {
      const id = `core/${race}`;
      add(`chars/${race}_fell_${view}`, work(VERB_OF_AUTO.fell as 'fell', race, dir));
      add(`chars/${race}_quarry_${view}`, work(VERB_OF_AUTO.mine as 'quarry', race, dir));
      add(`chars/${race}_strike_${view}`, clipFor(clips, blow, id, dir)?.key);
      add(`chars/${race}_jog_${view}`, gaitPose(clips, 'walk', id, dir, 0)?.key);
    }
    add(`chars/human_idle_${view}`, restSheet(b, as('human'), dir, NO_SWITCH, (key) => key in b.sprites)?.key);
    add(`chars/human_idle_${view}_v2`, clipFor(clips, 'idle', 'core/human', dir, 0.99)?.key); // the second take, one of the two played after five seconds still
    for (const verb of ['idle', 'walk'] as const) add(`creatures/wolf_${verb}_${view}`, creatureClipFor(b.sprites as CreatureSprites, 'core/wolf', verb, dir)?.key);
  }
  add('creatures/wolf_bite_left', creatureClipFor(b.sprites as CreatureSprites, 'core/wolf', 'bite', 'left')?.key);
  // each clothing set drawn whole, with every piece of it worn
  for (const [race, set] of SETS) {
    const worn = Object.fromEntries((setPieces(b)[`core/${set}`] ?? []).map((id) => [b.items[id]!.wear!.slot, id]));
    const base = walkLookSheet(b, as(race, worn), NO_SWITCH);
    for (const dir of ['down', 'left', 'up'] as const) add(`chars/${race}_${set}_${dir}`, poseSheet(b.sprites, base, 'walk', dir).key);
  }
  return out;
}

describe('an approved drawing reaches the player', () => {
  test('every approved sheet is the one the game draws, or a known gap', () => {
    const all = answers();
    expect(all).toHaveLength(64);
    for (const [approved] of all) expect(b.sprites, approved).toHaveProperty([approved]);
    for (const race of RACES) expect(isBaseFigure(b, as(race), NO_SWITCH), race).toBe(true); // the scene draws the walk and work clips on the race's own figure only
    expect(all.filter(([approved, shown]) => shown !== approved && !(approved in gaps))).toEqual([]);
  });

  test('the bad case, without the list: a whole set worn still gives the bare figure', () => {
    const missed = answers().filter(([approved, shown]) => shown !== approved);
    expect(missed.map(([approved]) => approved).sort()).toEqual(Object.keys(gaps).sort()); // a gap that closes leaves the list with the change that closes it
    if ('core/base-kit:chars/human_reed-walker_down' in gaps) expect(missed).toContainEqual(['core/base-kit:chars/human_reed-walker_down', bareSheet(b, as('human').player)]);
  });

  test('every known gap says why', () => {
    for (const why of Object.values(gaps)) expect(why.length).toBeGreaterThan(20);
  });

  test('the slow walk keeps its approved pace, 520 ms a tile (the walk, the height and the room have their own tests)', () => {
    expect(b.params.load.slow_walk_step_ms).toBe(520);
  });
});
