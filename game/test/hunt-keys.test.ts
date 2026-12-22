/** Keys where two parts meet: a window's own controls, a key held down across a window or across the page losing focus. */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { h } from '../src/ui/dom';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A control inside an open window, in focus, and how often it was clicked. */
function inWindow(tag: string, clicked = vi.fn()) {
  const { ui } = openGame(bundle);
  const control = h(tag, { onclick: clicked });
  const layer = { el: h('div', { class: 'layer' }, control), onClose: vi.fn() };
  ui.push(layer);
  control.focus();
  return { clicked, closed: layer.onClose };
}

it('a list in focus keeps its keys: the arrows choose in it and X does not close the window behind it', () => {
  const { closed } = inWindow('select');
  expect(page.key('ArrowDown')).toBe(false);
  expect(page.key('KeyX')).toBe(false);
  expect(closed).not.toHaveBeenCalled();
});

it('Enter follows a link in a window, and Enter or Space opens a summary in it', () => {
  const link = inWindow('a');
  page.key('Enter');
  expect(link.clicked).toHaveBeenCalledTimes(1);
  const summary = inWindow('summary');
  page.key('Enter');
  page.key('Space');
  expect(summary.clicked).toHaveBeenCalledTimes(2);
});
