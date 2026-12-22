/** The game on a server, met through the title and the page's own UI: a slow answer, and a line that drops and comes back. */
import { type Bundle, publicState } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Session } from '../src/session';
import { UI } from '../src/ui/ui';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
let line: 'up' | 'down' | 'signed out';
let asked: string[];
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => {
  vi.useFakeTimers();
  openPage();
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  line = 'up';
  asked = [];
  const { session } = openGame(bundle, false);
  const reply = { state: publicState((session as Session).state), version: 1, appears: [] };
  page.root.replaceChildren();
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(new URL(url).pathname);
    await new Promise((r) => setTimeout(r, 100));
    if (line === 'down') throw new TypeError('Failed to fetch');
    if (line === 'signed out') return new Response('{}', { status: 401 });
    return Response.json(reply);
  });
});
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

/** The page as a signed-in player opens it, up to the title's buttons. */
async function title(): Promise<UI> {
  const ui = new UI(page.root as unknown as HTMLElement);
  app.ui = ui;
  ui.worldReady();
  await vi.advanceTimersByTimeAsync(200);
  return ui;
}

it('Continue tapped twice while the server answers begins one game', async () => {
  const ui = await title();
  const begun = vi.spyOn(ui, 'begin');
  page.press('Continue');
  page.press('Continue');
  await vi.advanceTimersByTimeAsync(300);
  expect(begun).toHaveBeenCalledTimes(1);
});
