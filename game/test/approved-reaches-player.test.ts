/**
 * An approved drawing is one a player meets. Each row names a sheet and asks the game's own choosing function, with no switch on the page's address, which
 * sheet it draws in that moment; the answer has to be the approved one. A drawing that lies in the kit and is never chosen is a gap: the ones known are listed with
 * their reason in tools/src/kit/approved-gaps.json, which only shrinks (tools/src/decisions/ratchets.ts), and a gap that closes has to leave the list.
 *
 * What this cannot see: a moment no function is asked about. The figure's own blow taken is drawn and `verbOfOutcome` names it, yet a wolf's bite asks for no clip.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { newState, setPieces, type Bundle, type PublicState } from '@game/kernel';
import { VERB_OF_AUTO, clipFor, creatureClipFor, gaitPose, verbOfOutcome, type ClipSprites, type CreatureSprites } from '../src/clips';
import { bareSheet, restSheet, walkLookSheet } from '../src/figure-base';
import type { Dir } from '../src/input';
import { REPO_ROOT } from '../../tools/src/load';
import { loadBundle } from '../../tools/test/helpers/world';

/** What a player's address holds. */
const NO_SWITCH = '';
const KIT = 'core/base-kit:';
const VIEWS = [['left', 'left'], ['front', 'down'], ['back', 'up']] as const satisfies readonly (readonly [string, Dir])[];
const RACES = ['human', 'elf', 'skeleton'] as const;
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
  const blow = verbOfOutcome({ kind: 'attack', striker: { side: 'player' }, struck: { side: 'foe' } })!;
  for (const [view, dir] of VIEWS) {
    for (const race of RACES) {
      const id = `core/${race}`;
      add(`chars/${race}_fell_${view}`, clipFor(clips, VERB_OF_AUTO.fell, id, dir)?.key);
      add(`chars/${race}_quarry_${view}`, clipFor(clips, VERB_OF_AUTO.mine, id, dir)?.key);
      add(`chars/${race}_strike_${view}`, clipFor(clips, blow, id, dir)?.key);
      add(`chars/${race}_jog_${view}`, gaitPose(clips, 'walk', id, dir, 0)?.key);
    }
    add(`chars/human_slow_walk_${view}`, gaitPose(clips, 'slow_walk', 'core/human', dir, 0)?.key);
    add(`chars/human_idle_${view}`, restSheet(b, as('human'), dir, NO_SWITCH, (key) => key in b.sprites)?.key);
    for (const verb of ['idle', 'walk'] as const) add(`creatures/wolf_${verb}_${view}`, creatureClipFor(b.sprites as CreatureSprites, 'core/wolf', verb, dir)?.key);
  }
  add('creatures/wolf_bite_left', creatureClipFor(b.sprites as CreatureSprites, 'core/wolf', 'bite', 'left')?.key);
  // each clothing set drawn whole, with every piece of it worn
  for (const key of Object.keys(b.sprites).sort()) {
    const m = /^core\/base-kit:(chars\/(human|elf|skeleton)_([a-z]+-[a-z]+)_down)$/.exec(key);
    if (!m) continue;
    const pieces = Object.entries(setPieces(b)).find(([id]) => id.endsWith(`/${m[3]}`))?.[1] ?? [];
    const worn = Object.fromEntries(pieces.map((id) => [b.items[id]!.wear!.slot, id]));
    add(m[1]!, walkLookSheet(b, as(m[2]!, worn), NO_SWITCH));
  }
  return out;
}

describe('an approved drawing reaches the player', () => {
  test('every approved sheet is the one the game draws, or a known gap', () => {
    const all = answers();
    expect(all.length).toBeGreaterThanOrEqual(54);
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
