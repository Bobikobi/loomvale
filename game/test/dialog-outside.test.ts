/** A press beside a dialogue goes on with it, as one on the box does, and does nothing in the world behind it (fresh eye 7). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { openFeedback } from '../src/ui/panels';
import { openGame, openPage, page, type PageElement } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

const bundle = loadBundle();
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

const last = (selector: string) => page.root.querySelectorAll(selector).at(-1)!;
const beside = () => last('.dialog-behind');
const text = () => last('.dialog-text').textContent;
/** A finger or a mouse button, down and up on one place: the browser's click comes last and says that a press made it. */
const press = (at: { fire(name: string, more?: Record<string, unknown>): void }) => { at.fire('pointerdown'); at.fire('pointerup'); at.fire('click', { detail: 1 }); };
const typed = () => vi.advanceTimersByTimeAsync(5000);
const FIRST = 'The mist lies on the valley.';

async function open(options: { label: string; value: string }[] = []) {
  const { ui } = openGame(bundle);
  await vi.advanceTimersByTimeAsync(0);
  const over = vi.fn();
  void say(ui, null, [FIRST, 'It thins.'], options).then(over);
  return { ui, over };
}

it.each(['.dialog', '.dialog-behind'])('the click of the press that opened the box does not go on when it lands on %s', async (part) => {
  await open();
  last(part).fire('click', { detail: 1 }); // the finger went down on the ground, before the box was there
  expect(text()).not.toBe(FIRST);
  await typed();
  last(part).fire('click', { detail: 1 });
  expect(text()).toBe(FIRST);
  press(last(part));
  expect(text()).not.toBe(FIRST);
});

it('a press beside the box while the letters run finishes them, and only the next goes on', async () => {
  const { over } = await open();
  press(beside());
  expect(text()).toBe(FIRST);
  await typed();
  expect(text()).toBe(FIRST);
  press(beside());
  await typed();
  expect(text()).toBe('It thins.');
  press(beside());
  await vi.advanceTimersByTimeAsync(0);
  expect(over).toHaveBeenCalledWith(null);
  expect(page.root.querySelectorAll('.dialog-behind')).toEqual([]);
});

it('the press that closes the box does nothing behind it: the world is held until its click, the last of it', async () => {
  const { ui } = await open();
  const world = { interact: vi.fn(), throwPress: vi.fn(), throwRelease: vi.fn(), startWork: vi.fn(), dropWork: vi.fn() };
  await typed();
  press(beside());
  await typed();
  app.world = world as unknown as NonNullable<typeof app.world>;
  const at = beside();
  // the HUD's buttons lie under it, so none of them takes the press
  expect(page.root.children.indexOf(at)).toBeGreaterThan(page.root.children.indexOf(last('.top')));
  at.fire('pointerdown');
  expect(ui.blocking).toBe(true);
  at.fire('pointerup');
  expect(ui.blocking).toBe(true); // what the world does on a press it does by now, and it asks this first
  delete app.world; // the HUD's redraw asks the real world for places on the screen
  at.fire('click', { detail: 1 });
  expect(ui.blocking).toBe(false);
  for (const act of Object.values(world)) expect(act).not.toHaveBeenCalled();
});

it('with a choice on the screen a press beside the box does nothing', async () => {
  const { over } = await open([{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]);
  await typed();
  press(beside());
  await typed();
  press(beside());
  press(beside());
  await vi.advanceTimersByTimeAsync(0);
  expect(over).not.toHaveBeenCalled();
  expect(page.buttons()).toEqual(expect.arrayContaining(['Yes', 'No']));
  page.press('No');
  await vi.advanceTimersByTimeAsync(0);
  expect(over).toHaveBeenCalledWith('no');
});

/** The on-screen buttons, as touch.ts puts them in the page before any window. */
const touchControls = () => page.root.append(Object.assign(document.createElement('div') as unknown as PageElement, { className: 'touch' }));

it('the on-screen A and B stay over what takes the press', async () => {
  const { ui } = openGame(bundle);
  await vi.advanceTimersByTimeAsync(0);
  touchControls();
  void say(ui, null, [FIRST]);
  const order = page.root.children;
  expect(order.indexOf(beside())).toBe(order.indexOf(last('.touch')) - 1);
});

it('over a window that is up, a press beside the box goes on with the box and leaves the window', async () => {
  const { ui } = openGame(bundle);
  await vi.advanceTimersByTimeAsync(0);
  touchControls();
  openFeedback(ui);
  void say(ui, null, [FIRST]);
  const order = page.root.children;
  expect(order.indexOf(beside())).toBeGreaterThan(order.indexOf(last('.panel-layer')));
  expect(order.indexOf(beside())).toBeLessThan(order.indexOf(last('.dialog-layer')));
});

it('the wheel beside the box still reaches the view behind it', async () => {
  await open();
  class Wheel { constructor(readonly type: string, readonly from: { deltaY: number }) {} get deltaY() { return this.from.deltaY; } }
  vi.stubGlobal('WheelEvent', Wheel);
  const turned: number[] = [];
  page.body.append(Object.assign(document.createElement('canvas') as unknown as PageElement, { dispatchEvent: (e: Wheel) => { turned.push(e.deltaY); return true; } }));
  beside().fire('wheel', { deltaY: -100 });
  expect(turned).toEqual([-100]);
  expect(text()).not.toBe(FIRST); // and it is no press: the letters run on
});

it.each(['a', 'b'] as const)('a box closed with %s takes its layer along', async (key) => {
  await open();
  for (let i = 0; i < 4; i++) app.controls.press(key);
  expect(page.root.querySelectorAll('.dialog, .dialog-behind')).toEqual([]);
});

it('every window closed at once takes the layer along', async () => {
  const { ui } = await open();
  ui.closeAll();
  expect(page.root.querySelectorAll('.dialog, .dialog-behind')).toEqual([]);
});
