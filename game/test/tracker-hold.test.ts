/** The task line's 6 s are counted only while the player can see it: what covers it holds the count, and it goes on after. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

const bundle = loadBundle();
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

const up = () => !page.root.querySelector('.tracker')!.hidden;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** the line's 6 s and its fade, with room for one tick of the count */
const GONE = 6000 + 250 + 200;

it('stands 6 s with nothing over it, then goes', async () => {
  openGame(bundle);
  await pass(5800);
  expect(up()).toBe(true);
  await pass(GONE - 5800);
  expect(up()).toBe(false);
});

it('keeps its whole 6 s behind a box opened as it goes up and read for 8 s', async () => {
  const { ui } = openGame(bundle);
  void say(ui, null, ['You wake in the grass.'], [], { page: true });
  await pass(8000);
  expect(up()).toBe(true);
  ui.closeAll();
  await pass(5800);
  expect(up()).toBe(true);
  await pass(GONE - 5800);
  expect(up()).toBe(false);
});

it('stops for a second box in the middle and goes on after it', async () => {
  const { ui } = openGame(bundle);
  await pass(2000);
  void say(ui, null, ['A word.'], [], { page: true });
  await pass(8000);
  ui.closeAll();
  await pass(3800);
  expect(up()).toBe(true);
  await pass(GONE - 2000 - 3800);
  expect(up()).toBe(false);
});

it('waits under the card of a phone held upright', async () => {
  const { ui } = openGame(bundle);
  const hold = ui as unknown as { holdForTurn(on: boolean): void };
  hold.holdForTurn(true);
  await pass(8000);
  hold.holdForTurn(false);
  await pass(5800);
  expect(up()).toBe(true);
  await pass(GONE - 5800);
  expect(up()).toBe(false);
});

it('waits while the valley comes back over a lost picture', async () => {
  const { ui } = openGame(bundle);
  const back = ui.coverView();
  await pass(8000);
  back();
  await pass(5800);
  expect(up()).toBe(true);
});

it('waits while the page is in the background', async () => {
  openGame(bundle);
  page.doc.hidden = true;
  await pass(8000);
  page.doc.hidden = false;
  await pass(5800);
  expect(up()).toBe(true);
  await pass(GONE - 5800);
  expect(up()).toBe(false);
});

it('counts aboard the boat, where nothing stands over the line', async () => {
  const { session } = openGame(bundle);
  session.state.player.aboard = { passage: 'core/bay-crossing', segment: 0, event: 0, answers: 0, answeredAt: -1, outcome: 'open' };
  await pass(GONE);
  expect(up()).toBe(false);
});
