/** Windows closed or left by a way their code did not think of. */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { openFeedback, openOpeningReview, reviewAsked } from '../src/ui/panels';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const tick = () => vi.advanceTimersByTimeAsync(0);

it.each(['Escape', 'KeyJ'])('the opening review closed with %s is a skip: it is not asked again, and what comes after it comes', async (key) => {
  const { ui } = openGame(bundle);
  await tick();
  const over = vi.fn();
  void openOpeningReview(ui).then(over);
  page.key(key);
  await tick();
  expect(page.buttons()).not.toContain('Skip');
  expect(over).toHaveBeenCalled();
  expect(reviewAsked()).toBe(true);
});

it('text selected with a drag that ends outside the window does not close it and lose the words', () => {
  const { ui } = openGame(bundle);
  openFeedback(ui);
  const layer = page.root.querySelector('.panel-layer')!;
  const text = page.root.querySelector('textarea')!;
  text.fire('pointerdown');
  layer.fire('click'); // the browser sends the click of such a drag to what holds both ends
  expect(text.isConnected).toBe(true);
  layer.fire('pointerdown');
  layer.fire('click');
  expect(text.isConnected).toBe(false);
});

it('A still answers a dialogue whose options lost the focus to a tap beside them', async () => {
  const { ui } = openGame(bundle);
  await tick();
  const picked = vi.fn();
  void say(ui, null, ['Well?'], [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]).then(picked);
  app.controls.press('a'); // the whole line
  page.activeElement.blur();
  app.controls.press('a');
  expect(page.activeElement.textContent).toBe('Yes');
  app.controls.press('a');
  await tick();
  expect(picked).toHaveBeenCalledWith('yes');
});
