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
