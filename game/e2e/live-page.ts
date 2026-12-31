/**
 * What a test asks the page for is what a player can still use. A window that closes leaves a copy that fades for 170 ms outside `#ui`
 * (game/src/ui/window-motion.ts); it is inert, but `document.querySelector('.levelup-layer')` still found it, and a test pressed Enter once
 * more, into the world. On a tested page the document's own queries pass over what lies in such a copy. The game itself never asks the
 * document for a window (it asks `#ui`), so this hides nothing of the game's. A selector that names the motion (`.wm-`) sees everything.
 */
export function passOverLeaving(proto: Pick<Document, 'querySelector' | 'querySelectorAll'>): void {
  const one = proto.querySelector, all = proto.querySelectorAll;
  const COPY = '.wm-leaving, .wm-card-leaving';
  const live = (e: Element): boolean => !e.closest(COPY);
  proto.querySelectorAll = function (this: Document, selector: string) {
    const found = all.call(this, selector);
    return selector.includes('.wm-') || !one.call(this, COPY) ? found : ([...found].filter(live) as unknown as NodeListOf<Element>);
  } as Document['querySelectorAll'];
  proto.querySelector = function (this: Document, selector: string) {
    const first = one.call(this, selector);
    return !first || selector.includes('.wm-') || live(first) ? first : ([...all.call(this, selector)].find(live) ?? null);
  } as Document['querySelector'];
}

/** The same as a script for a page that is about to load. */
export const LIVE_PAGE = `(() => { const __name = (f) => f; (${passOverLeaving.toString()})(Document.prototype); })()`;
