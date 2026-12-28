// What a player reads when the valley's files do not come, and when a save cannot be written (public #1672).
import { readFileSync } from 'node:fs';

import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Controls } from '../src/input';
import { Session } from '../src/session';
import { LOAD_FAILED, UI, UNSAVED } from '../src/ui/ui';
import { MiniElement, MiniNode } from './helpers/mini-dom';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
let root: MiniElement;
let ui: UI;
const reload = vi.fn();

beforeAll(() => { bundle = loadBundle(); });

beforeEach(() => {
  vi.useFakeTimers();
  root = new MiniElement();
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('HTMLElement', MiniElement);
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerHeight: 900, setTimeout, clearTimeout, setInterval, clearInterval }));
  vi.stubGlobal('document', { body: new MiniElement(), createElement: () => new MiniElement(), createTextNode: (text: string) => new MiniNode(text) });
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: () => undefined, setItem: () => { throw new Error('quota exceeded'); } });
  app.bundle = bundle;
  app.controls = new Controls('standard');
  ui = new UI(root as unknown as HTMLElement);
});

afterEach(() => {
  delete app.session;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  reload.mockReset();
});

const loading = () => root.querySelector('.loading')!;

test('the failed load is said in place of the bar, and its button loads the page again', () => {
  ui.openTitle();
  ui.loadFailed();
  expect(loading().textContent).toContain(LOAD_FAILED);
  loading().querySelector('.btn')!.click();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a start pressed before or after the failure still reads it, not "Preparing the valley"', () => {
  const session = Session.fresh(bundle, 0);
  ui.begin(session);
  expect(loading().textContent).toBe('Preparing the valley');
  ui.loadFailed();
  expect(loading().textContent).toContain(LOAD_FAILED);
  ui.begin(session);
  expect(loading().textContent).toContain(LOAD_FAILED);
});

test.each(['before', 'after'])('a save that fails %s the valley opens is told once', async (when) => {
  ui.worldReady();
  await Promise.resolve();
  const toast = vi.spyOn(ui, 'toast');
  const session = Session.fresh(bundle, 0);
  if (when === 'after') ui.begin(session);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  session.save();
  if (when === 'before') ui.begin(session);
  session.save();
  expect(toast.mock.calls.filter(([text]) => text === UNSAVED)).toEqual([[UNSAVED, 'bad']]);
});

test('a tap goes through the loading strip to the title button under it, and the failed line takes its own', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // `#ui > *` turns taps on for every child of the page: only a rule that names #ui too can turn them off again
  const taps = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel, body]) => sel!.includes('.loading') && body!.includes('pointer-events'));
  expect(taps.map(([, sel, body]) => [sel!.trim(), body!.trim()])).toEqual([
    // the waking box's own layer lies over a failed line: it lets the press on Try again through
    ['#ui:has(> .loading.failed) > .dialog-behind', 'pointer-events: none;'],
    ['#ui > .loading.behind:not(.failed)', 'pointer-events: none;'],
  ]);
});

test('a view whose picture was lost says the valley loads, and the clock and the buttons wait until the line is gone', async () => {
  ui.worldReady();
  await Promise.resolve();
  const session = Session.fresh(bundle, 0);
  ui.begin(session);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  const uncover = ui.coverView();
  // beside the page's own windows, not among them: whatever opens in there later is inert too
  const line = (document.body as unknown as MiniElement).querySelector('.loading');
  expect(line?.textContent).toBe('Loading the valley');
  expect(loading()).toBeUndefined();
  expect((root as unknown as HTMLElement).inert).toBe(true);
  expect(session.paused).toBe(true);
  const interact = vi.fn();
  app.world = { interact } as unknown as NonNullable<typeof app.world>;
  expect(ui.handle('a')).toBe(true);
  expect(interact).not.toHaveBeenCalled();
  delete app.world;
  // a game begun under the line waits as well
  const other = Session.fresh(bundle, 0);
  ui.begin(other);
  expect(other.paused).toBe(true);
  uncover();
  expect(line?.isConnected).toBe(false);
  expect((root as unknown as HTMLElement).inert).toBe(false);
  expect(other.paused).toBe(false);
});
