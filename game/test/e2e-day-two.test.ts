/** The opening e2e's talk with Maru on day 2, for a run that already waited through a dawn: played without a browser, against the game's own rules for what he says and where he is. */
import { describe, expect, test } from 'vitest';

import { type State, newState, pickRemark, step } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { dayTwoTalk, saidDayTwo } from '../e2e/day-two';
import { homeNow } from '../src/home-hours';

const MARU = 'core/elder';
const b = loadBundle();

/** The first tick whose clock shows `hour` on the `day`th day after the start (tick 0 is noon). */
const at = (hour: number, day: number): number => (day - (hour < 12 ? 1 : 0)) * b.params.day_length_ms + Math.ceil(((hour + 12) % 24) * (b.params.day_length_ms / 24));

function player(done: readonly string[], bag: Readonly<Record<string, number>> = {}): State {
  const r = step(b, newState(b, 1), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  for (const q of done) r.state.player.quests[q] = 'done';
  Object.assign(r.state.player.bag, bag);
  return r.state;
}

describe('Maru on day 2 in the opening e2e', () => {
  // the three waits of the run (Pell's herbs, the stew asked late, the stew handed in late) and the first talk with him after each
  const talks = [
    ['asking for the stew', 17, player(['core/herbs-for-pell'])],
    ['the stew handed in', 18, player(['core/herbs-for-pell'], { 'core/herb-stew': 1 })],
    ['the coin handed in', 19, player(['core/herbs-for-pell', 'core/something-warm'], { 'core/maru-coin': 1 })],
  ] as const;

  test.each(talks)('a run that waited through a dawn hears his line in the first talk after it (%s), and does not look for him at night', async (_, hour, s) => {
    const heard = new Set<string>();
    expect(saidDayTwo(pickRemark(b, s, MARU, heard, at(hour, 0))?.say ?? [])).toBe(false); // not before the dawn
    const first = pickRemark(b, s, MARU, heard, at(hour, 1))!;
    expect(saidDayTwo(first.say)).toBe(true);
    heard.add(first.key);
    expect(saidDayTwo(pickRemark(b, s, MARU, heard, at(hour, 1))?.say ?? [])).toBe(false); // once
    // after the night's fall, with the key in the bag, he is not at his place outside
    s.player.bag['core/maru-house-key'] = 1;
    expect(homeNow(b, s, MARU, at(21, 1))).toBe(true);
    let visits = 0;
    const lines = await dayTwoTalk(true, first.say, async () => {
      visits++;
      return [];
    });
    expect(visits).toBe(0);
    expect(saidDayTwo(lines)).toBe(true);
  });

  test('a run that waited and never heard the line is still caught', async () => {
    expect(saidDayTwo(await dayTwoTalk(true, ['Good evening.'], async () => ['The bell rang again in the night. I counted.']))).toBe(false);
  });

  test('a run with no dawn yet goes to him in the morning, when he is outside, and only that talk counts', async () => {
    expect(homeNow(b, player(['core/a-coin-for-maru'], { 'core/maru-house-key': 1 }), MARU, at(6, 1))).toBe(false);
    expect(saidDayTwo(await dayTwoTalk(false, ['The bell rang again in the night. I counted.'], async () => ['Good morning.']))).toBe(false);
    expect(saidDayTwo(await dayTwoTalk(false, [], async () => ['The bell rang again in the night. I counted.']))).toBe(true);
  });
});
