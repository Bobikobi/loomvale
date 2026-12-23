/**
 * A sign that a window's words go on below its edge: the dialogue's own mark, shown while there is
 * something left to scroll to. It moves only when the window scrolls, changes size or changes words.
 */
import { h } from './dom';

export function markMore(scroller: HTMLElement, host: HTMLElement): void {
  if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return;
  const mark = h('span', { class: 'window-more', 'aria-hidden': 'true', hidden: true }, '▼');
  host.append(mark);
  const update = () => {
    mark.hidden = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 2;
  };
  scroller.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(scroller);
  new MutationObserver(update).observe(scroller, { childList: true, subtree: true });
}
