/** Windows closed or left by a way their code did not think of. */
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { offerSignup } from '../src/ui/signup';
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
  expect(page.root.contains(text)).toBe(false); // it may still fade out beside the page's windows, as no window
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

it('a name the stone would not take is not said to be cut', async () => {
  const { ui, session } = openGame(bundle);
  await tick();
  const act = session.act.bind(session);
  vi.spyOn(session, 'act').mockImplementation((a) => (a.t === 'carve' ? { ok: false, error: 'Waiting for the connection' } : act(a)));
  const released = vi.fn();
  app.world = { stoneStop: async () => {}, stoneRelease: released, dropWork() {}, screenOf: () => ({ x: 0, y: 0 }) } as unknown as NonNullable<typeof app.world>;
  void (ui as unknown as { stoneBeat(id: string, pay: boolean): Promise<void> }).stoneBeat('core/old-bridge', false);
  await tick();
  page.press('Leave it to the stone');
  await vi.advanceTimersByTimeAsync(1000);
  expect(page.root.textContent).toContain('Waiting for the connection');
  expect(page.root.textContent).not.toContain('You cut');
  expect(released).toHaveBeenCalled();
});

it('a sign-in link asked for with the line down says that it waits', async () => {
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  const { ui } = openGame(bundle);
  offerSignup(ui);
  page.press('Send me a link');
  await tick();
  expect(page.root.querySelector('.signup .error')!.textContent).toBe('Waiting for the connection.');
});

it.each([
  ['the server refused says the refusal', 429, '{"error":"Too many"}', 'Too many'],
  ['the server refused with no word says that it was not sent', 502, '<html>', 'The link could not be sent.'],
  ['the server took is on its way', 202, '{"sent":true}', 'If that address can sign in, a link is on its way.'],
])('a sign-in link %s', async (_what, status, body, said) => {
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  vi.stubGlobal('fetch', async () => new Response(body, { status }));
  const { ui } = openGame(bundle);
  offerSignup(ui);
  page.press('Send me a link');
  await tick();
  expect(page.root.querySelector('.signup .error')!.textContent).toBe(said);
});

it.each([['its button', () => page.press('Not now')], ['Escape', () => page.key('Escape')]])('the form after a sign-in is left by %s, and does not come back with the page', async (_how, leave) => {
  vi.stubEnv('VITE_GAME_SERVER', 'http://server');
  (page.win.location as { hash: string }).hash = '#signin=signup';
  const { ui } = openGame(bundle);
  await tick();
  offerSignup(ui);
  expect(page.buttons()).toContain('Make my account');
  leave();
  expect(page.buttons()).not.toContain('Make my account');
  expect((page.win.location as { hash: string }).hash).toBe('');
});
