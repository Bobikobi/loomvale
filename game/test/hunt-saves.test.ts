import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { giveWayOnReturn, saveOnLeave } from '../src/page-life';
import { Session } from '../src/session';
import { openFeedback, openMenu } from '../src/ui/panels';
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

describe('a tab shown again', () => {
  const reload = vi.fn();
  /** The game's page, hidden while the same save may be played on in another tab. */
  const hidden = () => {
    const game = openGame(bundle);
    saveOnLeave(page.doc as unknown as Document, page.win as unknown as Window, () => app.session?.save());
    giveWayOnReturn(page.doc as unknown as Document, () => app.session as Session, (go) => game.ui.whenWritten(go), reload);
    return { ...game, hide: () => hide(true) };
  };
  const playOn = () => {
    page.doc.hidden = false;
    const other = Session.restore(bundle)!;
    other.advance(200);
    other.save();
    page.doc.hidden = true;
    return other;
  };
  beforeEach(() => reload.mockClear());

  it('loads the newer save another tab wrote, and never writes over it', () => {
    const { session: old, hide: away } = hidden();
    away();
    const other = playOn();
    hide(false);
    expect(reload).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) old.advance(100); // the frames until the page is gone
    leave();
    expect(Session.restore(bundle)!.tick).toBe(other.tick);
  });

  it('goes on with its own game when nothing else wrote', () => {
    const { session, hide: away } = hidden();
    away();
    hide(false);
    expect(reload).not.toHaveBeenCalled();
    const before = session.tick;
    for (let i = 0; i < 60; i++) session.advance(100);
    expect(session.tick).toBeGreaterThan(before);
    expect(Session.restore(bundle)!.tick).toBeGreaterThan(before);
  });

  it('keeps a window with typed words, and loads the newer save as it closes', () => {
    const { ui, hide: away } = hidden();
    openFeedback(ui);
    page.root.querySelector('textarea')!.value = 'The bridge is';
    away();
    const other = playOn();
    hide(false);
    expect(reload).not.toHaveBeenCalled();
    leave();
    expect(Session.restore(bundle)!.tick).toBe(other.tick);
    page.press('Close');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not wait for a window with no words in it', () => {
    const { ui, hide: away } = hidden();
    openFeedback(ui);
    away();
    playOn();
    hide(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not take a ticked box for words', () => {
    const { ui, hide: away } = hidden();
    openMenu(ui);
    page.press('Report a problem');
    expect(page.root.querySelectorAll('input').map((el) => el.type)).toContain('checkbox');
    away();
    playOn();
    hide(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not bring back a game another tab erased', () => {
    const { session: old, hide: away } = hidden();
    away();
    Session.erase(); // Start over, in the other tab
    hide(false);
    expect(reload).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) old.advance(100);
    leave();
    expect(Session.hasSave()).toBe(false);
  });
});
