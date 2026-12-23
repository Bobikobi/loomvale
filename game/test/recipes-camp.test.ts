/** The Recipes tab names the camp's pieces with their cost: the first task asks for a campfire, and it is no recipe. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { openJournal } from '../src/ui/panels';
import { stacks } from '../src/text';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

const bundle = loadBundle();
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

const cards = () => page.root.querySelectorAll('.camp-piece').map((card) => card.textContent);

it('every camp piece stands under "At a camp", above the recipes, with what it takes', () => {
  const { ui } = openGame(bundle);
  openJournal(ui, 'recipes');
  expect(page.root.querySelectorAll('h3').map((el) => el.textContent)).toEqual(['At a camp', 'Recipes']);
  const pieces = Object.values(bundle.camps);
  expect(cards()).toHaveLength(pieces.length);
  for (const c of pieces) expect(cards().some((text) => text.startsWith(c.title) && text.includes(stacks(bundle, c.inputs)))).toBe(true);
});

it('a piece that stands says so, and so does the one it was built over', () => {
  const { ui, session } = openGame(bundle);
  session.state.player.camp = ['core/workbench'];
  openJournal(ui, 'recipes');
  const of = (id: string) => cards().find((text) => text.startsWith(bundle.camps[id]!.title))!;
  expect(of('core/workbench')).toMatch(/Built$/);
  expect(of('core/work-stone')).toMatch(/Built$/);
  expect(of('core/workshop')).toContain('Built over the Workbench');
  expect(of('core/campfire')).not.toContain('Built');
});
