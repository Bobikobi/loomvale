/** The valley's clock while something else has the screen. */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

it('the waking box holds the clock when it opened before the world was ready', async () => {
  const { ui, session } = openGame(bundle, false);
  ui.begin(session); // it waits for the world
  void say(ui, null, ['You wake up.'], [], { page: true });
  ui.worldReady();
  expect(app.session).toBe(session);
  expect(session.paused).toBe(true);
  app.controls.press('a');
  expect(session.paused).toBe(false);
});

it('a phone turned upright stops the clock, as its card says, and turned back lets it run', () => {
  const { session } = openGame(bundle);
  const turn = (w: number, h: number) => { Object.assign(page.win, { innerWidth: w, innerHeight: h }); page.win.dispatchEvent(new Event('resize')); };
  page.win.dispatchEvent(new Event('touchstart'));
  expect(session.paused).toBe(false);
  turn(390, 844);
  turn(390, 800); // the browser's own bar slides: the card is still up
  expect(page.root.textContent).toContain('The valley waits while you do.');
  expect(session.paused).toBe(true);
  turn(844, 390);
  expect(session.paused).toBe(false);
});

it('a game that begins under the card waits too', () => {
  const { ui, session } = openGame(bundle, false);
  page.win.dispatchEvent(new Event('touchstart'));
  Object.assign(page.win, { innerWidth: 390, innerHeight: 844 });
  page.win.dispatchEvent(new Event('resize'));
  ui.worldReady();
  ui.begin(session);
  expect(session.paused).toBe(true);
});
