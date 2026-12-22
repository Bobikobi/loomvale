import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { saveOnLeave } from '../src/page-life';
import { Session } from '../src/session';
import { openMenu } from '../src/ui/panels';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; vi.useRealTimers(); vi.unstubAllGlobals(); });

const leave = () => page.win.dispatchEvent(new Event('pagehide'));
const hide = (hidden: boolean) => { page.doc.hidden = hidden; page.doc.dispatchEvent(new Event('visibilitychange')); };

it('Start over leaves no save, although the page saves the game as it reloads', async () => {
  const { ui } = openGame(bundle);
  saveOnLeave(page.doc as unknown as Document, page.win as unknown as Window, () => app.session?.save());
  expect(Session.hasSave()).toBe(true);
  (page.win.location as { reload: () => void }).reload = () => { leave(); hide(true); };

  openMenu(ui);
  page.press('Start over');
  await vi.advanceTimersByTimeAsync(5000);
  page.press('Erase and start over');
  await vi.advanceTimersByTimeAsync(0);

  expect(Session.hasSave()).toBe(false);
});

it('a tab closed while it lies hidden does not write its old game over the one played on in another tab', () => {
  const { session: old } = openGame(bundle);
  saveOnLeave(page.doc as unknown as Document, page.win as unknown as Window, () => app.session?.save());
  hide(true);

  // the other tab: the same save, played on
  page.doc.hidden = false;
  const other = Session.restore(bundle)!;
  other.advance(200);
  other.save();
  page.doc.hidden = true;
  expect(other.tick).toBeGreaterThan(old.tick);

  leave();
  expect(Session.restore(bundle)!.tick).toBe(other.tick);
});

it('a page left while it shows, or shown again after it was hidden, still saves', () => {
  let saves = 0;
  saveOnLeave(page.doc as unknown as Document, page.win as unknown as Window, () => saves++);
  leave();
  expect(saves).toBe(1);
  hide(true);
  hide(false);
  leave();
  expect(saves).toBe(3);
});
