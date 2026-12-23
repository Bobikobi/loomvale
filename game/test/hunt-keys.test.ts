/** Keys where two parts meet: a window's own controls, a key held down across a window or across the page losing focus. */
import { type Bundle, seaWindow } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { h } from '../src/ui/dom';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A control inside an open window, in focus, and how often it was clicked. */
function inWindow(tag: keyof HTMLElementTagNameMap, clicked = vi.fn()) {
  const { ui } = openGame(bundle);
  const control = h(tag, { onclick: clicked });
  const layer = { el: h('div', { class: 'layer' }, control), onClose: vi.fn() };
  ui.push(layer);
  control.focus();
  return { clicked, closed: layer.onClose, el: layer.el };
}

it('a list in focus keeps its keys: the arrows choose in it and X does not close the window behind it', () => {
  const { closed } = inWindow('select');
  expect(page.key('ArrowDown')).toBe(false);
  expect(page.key('KeyX')).toBe(false);
  expect(closed).not.toHaveBeenCalled();
  page.key('Escape');
  expect(closed).toHaveBeenCalledTimes(1);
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

it('Enter on an answer of the crossing card gives the answer, and does not sail on instead', async () => {
  const { ui, session } = openGame(bundle);
  const passage = bundle.passages['core/bay-crossing']!;
  const event = passage.events.findIndex((e) => e.id === 'core/drifting-crate');
  session.state.player.aboard = { passage: 'core/bay-crossing', segment: seaWindow(passage, passage.events[event]!).first, event, answers: 0, answeredAt: -1, outcome: 'open' };
  ui.renderHud();
  await vi.advanceTimersByTimeAsync(0); // the title is closed
  const acted = vi.spyOn(session, 'act');
  page.root.querySelector('.sea-answer')!.focus();
  page.key('Enter');
  await vi.advanceTimersByTimeAsync(0);
  expect(acted.mock.calls.map(([a]) => a.t)).toEqual(['answer']);
});

it('a window on its way out is closed already: Enter does not work its controls (ui/slide-out.ts)', () => {
  const link = inWindow('a');
  link.el.setAttribute('inert', '');
  page.key('Enter');
  expect(link.clicked).not.toHaveBeenCalled();
});

it('a held Enter that turns the last page does not also pick the option that comes up', async () => {
  const { ui } = openGame(bundle);
  await vi.advanceTimersByTimeAsync(0);
  const picked = vi.fn();
  void say(ui, null, ['Erase it?'], [{ label: 'Erase', value: 'yes' }]).then(picked);
  page.key('Enter'); // the line is finished, and its option is in focus
  expect(page.activeElement.textContent).toBe('Erase');
  page.key('Enter', 'keydown', true);
  await vi.advanceTimersByTimeAsync(0);
  expect(picked).not.toHaveBeenCalled();
  page.key('Enter');
  await vi.advanceTimersByTimeAsync(0);
  expect(picked).toHaveBeenCalledWith('yes');
});

it('B held as the page loses focus is let go: the throw does not charge on to its full power by itself', () => {
  openGame(bundle);
  const ups: string[] = [];
  app.controls.onButtonUp((b) => ups.push(b));
  page.key('KeyX');
  page.win.dispatchEvent(new Event('blur'));
  expect(ups).toEqual(['b']);
  page.win.dispatchEvent(new Event('blur'));
  expect(ups).toEqual(['b']);
});
