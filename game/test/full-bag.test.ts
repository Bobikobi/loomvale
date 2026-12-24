/** A full bag is said once, by a rustle and by "Full" on the screen (G27); a refusal for want of room rustles too, and a step never sounds of the load. */
import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { MIN_GAP_MS, gapAllows } from '../src/audio/heard';
import { EVENT_SOUNDS } from '../src/ui/feedback';
import { FULL_BAG, NO_ROOM, filledUp } from '../src/ui/load';
import { UI } from '../src/ui/ui';

vi.mock('../src/ui/dom', async (real) => ({ ...(await real<object>()), h: () => ({}) }));

afterEach(() => vi.restoreAllMocks());

/** What each look at the bag says, as [used, places]. */
const looks = (...seen: [number, number][]) => {
  const memory = {};
  return seen.map(([used, places]) => filledUp(memory, 'one game', { used, places }));
};

test('the bag is said to be full at the moment it fills, once, and again only after room was made', () => {
  expect(looks([22, 24], [24, 24], [24, 24], [24, 24], [20, 24], [22, 24], [24, 24])).toEqual([false, true, false, false, false, false, true]);
});

test('a game opened with a full bag says nothing, nor does another game opened after it', () => {
  expect(looks([24, 24], [24, 24])).toEqual([false, false]);
  const memory = {};
  filledUp(memory, 'one game', { used: 3, places: 24 });
  expect(filledUp(memory, 'another', { used: 24, places: 24 })).toBe(false);
});

test('a smaller bag on the back fills nothing: only a thing that goes in does', () => {
  expect(looks([12, 24], [12, 12], [10, 12], [12, 12])).toEqual([false, false, false, true]);
});

test('a refusal for want of room rustles, and another refusal does not', () => {
  const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
  const ui = Object.assign(Object.create(UI.prototype) as object, { hud: { querySelector: () => null }, band: { add() { /* not looked at */ } }, runBand() { /* not looked at */ } }) as unknown as UI;
  app.bundle = {} as typeof app.bundle;
  for (const line of ['Your bag is full.', 'No room for the log.', 'No room for what is here.', 'Your bag has no room for that. Make room first.', 'Your bag is too full.']) {
    sfx.mockClear();
    ui.toast(line, 'bad');
    expect(sfx.mock.calls, line).toEqual([['bag']]);
  }
  sfx.mockClear();
  ui.toast('Too heavy to carry more. Lighten the load first.', 'bad');
  ui.toast('Heavy going.');
  // a find left behind is sounded by its event, inside the batch's own plan
  ui.toast('Bag full - 2 Log left behind', 'bad');
  expect(sfx).not.toHaveBeenCalled();
});

test('only a full bag shows "Full": a thing too large for the places left has its own line', () => {
  expect(FULL_BAG.test('No room for the log.')).toBe(false);
  expect(NO_ROOM.test('No room for the log.')).toBe(true);
});

test('the filling and what it left behind are one rustle', () => {
  expect(EVENT_SOUNDS.bag_full).toEqual({ sfx: 'bag' });
  expect(MIN_GAP_MS.bag).toBe(1000);
  expect(gapAllows('bag', 1300, 1000)).toBe(false);
  expect(gapAllows('bag', 2300, 1000)).toBe(true);
});
