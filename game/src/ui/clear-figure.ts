/**
 * A dialogue or an action label that would stand over the player's figure stands beside it, on a phone
 * held on its side (a desk screen has room under the figure). Placed when it is shown, never per frame.
 */
import { boxesMeet, type Box } from '../signature';

/** the space kept between the figure and what stands beside it */
const GAP = 8;
/** the narrowest a dialogue stays comfortable to read */
export const SIDE_MIN = 300;
/** the same screen the windows' landscape rules are written for (kit.css) */
const PHONE_ON_ITS_SIDE = '(max-height: 520px) and (orientation: landscape)';

/** Which side of the figure a dialogue takes inside `from`..`to`, and how wide it may be there; nothing when neither side holds it. */
export function dialogSide(figure: Box, from: number, to: number): { side: 'left' | 'right'; width: number } | undefined {
  const left = figure.l - GAP - from;
  const right = to - figure.r - GAP;
  const width = Math.floor(Math.max(left, right));
  return width >= SIDE_MIN ? { side: left >= right ? 'left' : 'right', width } : undefined;
}

/** Where a label's left edge goes to clear the figure: before it where there is room, else after it; nothing when the two never met. */
export function labelAside(label: Box, figure: Box): number | undefined {
  if (!boxesMeet(label, figure)) return undefined;
  const before = figure.l - GAP - (label.r - label.l);
  return Math.floor(before >= GAP ? before : figure.r + GAP);
}

const onItsSide = (): boolean => typeof window !== 'undefined' && window.matchMedia?.(PHONE_ON_ITS_SIDE).matches === true;

/** The dialogue's box into the side the figure is not on. */
export function standBeside(layer: HTMLElement, box: HTMLElement, figure: Box | undefined): void {
  layer.classList.remove('side-left', 'side-right');
  box.style.maxWidth = '';
  if (!figure || !onItsSide()) return;
  const pad = getComputedStyle(layer);
  const spot = dialogSide(figure, parseFloat(pad.paddingLeft), window.innerWidth - parseFloat(pad.paddingRight));
  if (!spot) return;
  layer.classList.add(`side-${spot.side}`);
  box.style.maxWidth = `${spot.width}px`;
}

/** The action label off the figure; it keeps its height over the screen's foot and moves only across. */
export function standAside(label: HTMLElement, figure: Box | undefined): void {
  label.style.left = '';
  label.style.transform = '';
  if (!figure || label.hidden || !onItsSide()) return;
  const r = label.getBoundingClientRect();
  const left = labelAside({ l: r.left, t: r.top, r: r.right, b: r.bottom }, figure);
  if (left === undefined) return;
  label.style.left = `${left}px`;
  label.style.transform = 'none';
}
