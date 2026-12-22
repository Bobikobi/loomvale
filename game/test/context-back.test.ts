/** The graphics context comes back empty: the game is saved, then the page is loaded again (context-back.ts). */
import { expect, test } from 'vitest';
import { reloadOnContextBack } from '../src/context-back';

/** What happened, in order, when the context went and came back on a page. */
function told(page: { hidden: boolean }, game?: { unsaved?: boolean; full?: boolean }): string[] {
  const seen: string[] = [];
  const canvas = new EventTarget();
  const session = game && {
    unsaved: game.unsaved ?? false,
    save() {
      seen.push('save');
      if (game.full) session!.unsaved = true;
    },
  };
  reloadOnContextBack(canvas, page, () => session, () => seen.push('reload'));
  canvas.dispatchEvent(new Event('webglcontextlost'));
  expect(seen).toEqual([]);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  return seen;
}

test('the save is written before the page is loaded again', () => {
  expect(told({ hidden: false }, {})).toEqual(['save', 'reload']);
});

test('at the title, with no game under way, the page is just loaded again', () => {
  expect(told({ hidden: false })).toEqual(['reload']);
});

test('a hidden page writes nothing over what another tab may have saved since', () => {
  expect(told({ hidden: true }, {})).toEqual(['reload']);
});

test('a game this browser could not save is not thrown away', () => {
  expect(told({ hidden: false }, { full: true })).toEqual(['save']);
  expect(told({ hidden: true }, { unsaved: true })).toEqual([]);
});
