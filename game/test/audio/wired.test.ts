/** Every recorded moment names a file that is there and its row in the licences, no made sound stands behind it, and each kind of work, food, fire and lamp asks for its own. */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fireOf, logMsOf, newState, OWN_FIRE } from '@game/kernel';
import { expect, test } from 'vitest';

import { loadBundle } from '../../../tools/test/helpers/world';
import { isRecordedOnly, RECORDED } from '../../src/audio/recorded';
import { RECORDED_ONLY, SFX_IDS } from '../../src/audio/sfx';
import { eatCue, hammerOf, LAMP_GAP_MS, LampSound, tookFire } from '../../src/work-sounds';

const at = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path: string) => readFileSync(at(path), 'utf8');

test('a recorded moment has its file and its licence row, a credit where the licence asks for one, and no made sound', () => {
  const licences = read('public/sounds/LICENSE.txt');
  const credits = read('../tools/src/cli.ts');
  for (const id of RECORDED_ONLY) {
    const { file } = RECORDED[id];
    expect(existsSync(at(`public/${file}`)), id).toBe(true);
    expect(licences, id).toContain(`\n${file.slice('sounds/'.length)}: `);
    expect((SFX_IDS as readonly string[]).includes(id), id).toBe(false);
    expect(isRecordedOnly(id)).toBe(true);
  }
  // every page whose licence asks for a name is named in the credits too
  const owed = licences.split('\n').filter((line) => /CC BY/.test(line)).flatMap((line) => [...line.matchAll(/sounds\/(\d+)\/[^"]*? - CC BY/g)].map((m) => m[1]!));
  expect(owed.length).toBeGreaterThan(5);
  for (const page of owed) expect(credits, page).toContain(`/sounds/${page}/`);
});

test('the scenes ask for the recording and no longer for the made sound it replaced', () => {
  const world = read('src/scenes/world.ts');
  for (const id of ['gather', 'stone-split', 'log-drop', 'fishout', 'tug']) expect(world.split(`sound.sfx('${id}'`).length, id).toBe(2);
  // the pick sounds in two places: a blow of the work, and the one blow that moves nothing (`tryInVain`)
  expect(world.split("sound.sfx('pick'").length, 'pick').toBe(3);
  for (const old of ['crack', 'strike', 'pluck']) expect(world, old).not.toContain(`sound.sfx('${old}'`);
});

test('boards take the hammer, small things a light one, stone the mallet', () => {
  expect(['core/old-bridge', 'core/workbench', 'core/workshop', undefined].map(hammerOf)).toEqual(['hammer', 'hammer', 'hammer', 'hammer']);
  expect(['core/storage-chest', 'core/campfire'].map(hammerOf)).toEqual(['hammer-light', 'hammer-light']);
  expect(['core/arch-way', 'core/work-stone'].map(hammerOf)).toEqual(['mallet', 'mallet']);
});

test('food sounds by its texture, and what is drunk or is no food keeps its sound', () => {
  const b = loadBundle();
  const foods = Object.keys(b.items).filter((id) => b.items[id]!.food);
  // Pin our foods' sounds so a contributor can add food without changing these lists.
  const own = foods.filter((id) => id.startsWith('core/') || id.startsWith('ceosisrael/'));
  const said = (sfx: string) => own.filter((id) => eatCue(b, id).sfx === sfx).sort();
  expect(said('eat-crisp')).toEqual(['ceosisrael/fig', 'core/bellberry', 'core/berry']);
  expect(said('pluck')).toEqual(['core/bandage', 'core/bellberry-broth', 'core/first-aid-kit', 'core/herb-stew', 'core/herb-tea']);
  expect(said('eat-soft')).toEqual(['ceosisrael/sunleaf-mushrooms', 'core/berry-mash', 'core/grilled-fish', 'core/hare-meat', 'core/mushroom', 'core/mushroom-skewer', 'core/roe-meat', 'core/wolf-meat']);
  for (const id of foods) expect(['eat-crisp', 'pluck', 'eat-soft'], id).toContain(eatCue(b, id).sfx);
});

test('a fire that was out takes, and a log on a burning one does not', () => {
  const b = loadBundle();
  const s = newState(b, 1);
  s.player.own = { at: [3, 3], lit: 1_000, until: 61_000, log: 60_000 };
  expect(logMsOf(b, s, OWN_FIRE)).toBe(60_000);
  expect(tookFire(b, s, OWN_FIRE, 61_000)).toBe(true);
  s.player.own.until = 121_000;
  expect(fireOf(s, OWN_FIRE)?.lit).toBe(1_000);
  expect(tookFire(b, s, OWN_FIRE, 121_000)).toBe(false);
});

test('her lamp sounds as it is lit and put out, not at load, not in a fall, and once in 20 s', () => {
  const lamp = new LampSound();
  // a game that opens in the night: the lamp is lit within its first frames, in silence
  expect(lamp.turned(false, 0)).toBeUndefined();
  expect(lamp.turned(true, 16)).toBeUndefined();
  expect(lamp.turned(false, 1_000)).toBe('lamp-out');
  expect(lamp.turned(true, 1_000 + LAMP_GAP_MS - 1)).toBeUndefined();
  expect(lamp.turned(true, 60_000)).toBeUndefined();
  expect(lamp.turned(false, 60_001)).toBe('lamp-out');
  expect(lamp.turned(true, 90_000)).toBe('lamp-light');
  // a window was open for a while, and dark fell just after it closed
  expect(lamp.turned(false, 120_000)).toBe('lamp-out');
  expect(lamp.turned(true, 150_000)).toBe('lamp-light');
  // a fall forgets it: she comes to with the lamp put out, and that is no putting out
  lamp.reset();
  expect(lamp.turned(false, 200_001)).toBeUndefined();
  expect(lamp.turned(true, 202_000)).toBe('lamp-light');
});
