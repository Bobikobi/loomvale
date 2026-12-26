/** Clothes sound of cloth when they go on or come off; a jewel and what a hand holds do not, and a refused change is silent. */
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Bundle, WearSlot } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { clothSounds, isCloth, openBag } from '../src/ui/panels';
import { openGame, openPage } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('every thing that is worn sounds by its place', () => {
  const sfx = vi.spyOn(sound, 'sfx').mockImplementation(() => undefined);
  const worn = Object.entries(bundle.items).filter(([, item]) => item.wear);
  expect(worn.length).toBeGreaterThan(5);
  for (const [item, { wear }] of worn) {
    sfx.mockClear();
    clothSounds(bundle, { t: 'wear', item });
    expect(sfx.mock.calls, item).toEqual(['jewelry', 'hand'].includes(wear!.slot) ? [] : [['cloth']]);
  }
  sfx.mockClear();
  for (const slot of ['jewelry1', 'jewelry2', 'hand'] as WearSlot[]) clothSounds(bundle, { t: 'unwear', slot });
  clothSounds(bundle, { t: 'sort' });
  expect(sfx).not.toHaveBeenCalled();
  clothSounds(bundle, { t: 'unwear', slot: 'top' });
  expect(sfx.mock.calls).toEqual([['cloth']]);
  expect(isCloth(undefined)).toBe(false);
});

test('the files of the clothes and the bag are asked for when the gear opens, and not before', () => {
  const near = vi.spyOn(sound, 'near').mockImplementation(() => undefined);
  const { ui, session } = openGame(bundle);
  app.session = session;
  expect(near).not.toHaveBeenCalled();
  openBag(ui);
  expect(near.mock.calls).toEqual([['cloth', 'bag']]);
});
