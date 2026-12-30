/**
 * On a phone the skill tree opens with no spoke's name under its zoom buttons, from the first frame it is shown in: the size observer
 * runs before that frame is painted, so what stands when it returns is what the player sees (ui/tree.ts `clearTools`).
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { treeScreen, type TreeMemo } from '../src/ui/tree';
import { openGame, openPage, page, PageElement } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));
vi.mock('../src/ui/tree-scene', () => ({ loadScene: () => new Promise(() => {}), runScene: () => undefined }));

/** The tree's view on a phone on its side, 844 x 390 under the 44 px window strip, and the buttons in its corner (kit.css). */
const VIEW = { w: 844, h: 346 };
const TOOLS = { left: 618, top: 272, right: 816, bottom: 320 };
const NAME = { w: 60, h: 24 };

/** A name's box where its transform puts it: a point in px, then a share of its own size. */
function nameBox(el: PageElement) {
  const m = /translate\((-?\d+)px, (-?\d+)px\) translate\((-?\d+)%, (-?\d+)%\)/.exec(String(el.style.transform ?? ''));
  if (!m) return { left: 0, top: 0, right: 0, bottom: 0 };
  const [x, y, ax, ay] = m.slice(1).map(Number) as [number, number, number, number];
  const left = x + (ax / 100) * NAME.w;
  const top = y + (ay / 100) * NAME.h;
  return { left, top, right: left + NAME.w, bottom: top + NAME.h };
}

const bundle = loadBundle();
let sized: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  openPage();
  vi.stubGlobal('ResizeObserver', class { constructor(fn: () => void) { sized = fn; } observe() {} disconnect() {} });
  // a canvas that takes every call and draws nothing: the spokes' names are placed beside their painted lines
  const paint: object = new Proxy(() => paint, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : paint), set: () => true });
  Object.assign(PageElement.prototype, { getContext: () => paint });
  vi.stubGlobal('getComputedStyle', () => ({ position: 'static', getPropertyValue: () => '#808080' }));
  vi.spyOn(PageElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: PageElement) {
    const r = this.classList.contains('tree-tools') ? TOOLS : this.classList.contains('tree-label') ? nameBox(this) : { left: 0, top: 0, right: 0, bottom: 0 };
    return { ...r, width: r.right - r.left, height: r.bottom - r.top, x: r.left, y: r.top };
  });
});
afterEach(() => {
  delete app.session;
  delete app.world;
  delete (PageElement.prototype as unknown as { getContext?: unknown }).getContext;
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the first frame of the tree on a phone has no name under the zoom buttons', () => {
  const { ui } = openGame(bundle);
  const memo: TreeMemo = {};
  const tree = treeScreen(ui, memo, () => {}) as unknown as PageElement;
  page.root.append(tree);
  const view = tree.querySelector('.tree-view')!;
  view.clientWidth = VIEW.w;
  view.clientHeight = VIEW.h;
  // no timer and no frame runs between this call and the look
  sized!();
  const under = tree
    .querySelectorAll('.tree-spoke')
    .filter((l) => {
      const r = nameBox(l);
      return r.left < TOOLS.right && TOOLS.left < r.right && r.top < TOOLS.bottom && TOOLS.top < r.bottom;
    })
    .map((l) => l.textContent);
  expect(under).toEqual([]);
  // the tree did stand higher for it: in the middle of this view a name would lie there
  expect(memo.cam!.y).toBeGreaterThan(0);
});
