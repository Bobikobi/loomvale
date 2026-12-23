/**
 * The Gear window slides back out the way it came and then takes itself away (its way in is bagwin.css, the window in motion).
 * The game goes on from the moment it is closed: the picture that leaves takes no press and no reader.
 */
const OUT_MS = 160;

/** Whether the phone asks for less motion or the player chose it: both, as the stylesheets have it (settings.css). */
const still = (): boolean =>
  document.documentElement.dataset.motion === 'reduced' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** False for every layer that is not the Gear window, and with motion off: the caller takes it away at once. */
export function slideOut(layer: HTMLElement): boolean {
  const box = layer.querySelector<HTMLElement>(':scope > .panel.bagwin');
  if (!box || typeof box.animate !== 'function' || still()) return false;
  // the menu bar and the open card are the next window's business, not the leaving one's
  for (const other of layer.children) if (other !== box) (other as HTMLElement).hidden = true;
  layer.inert = true;
  layer.style.pointerEvents = 'none';
  const drop = (): void => layer.remove();
  void box.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '28px 0' }], { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' }).finished.then(drop, drop);
  // a hidden tab may never end an animation: the timer takes the window away all the same
  window.setTimeout(drop, OUT_MS * 2);
  return true;
}
