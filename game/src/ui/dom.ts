/** A small element builder, so the UI reads as markup without a framework. */
import { frameRect, sheetGrid, type Bundle } from '@game/kernel';
import { uiOriginals } from '../cast-scale-ui';
import { loopFrame } from '../clips';

type Child = Node | string | number | false | null | undefined;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function button(label: Child | Child[], onClick: (event: MouseEvent) => void, cls = '', disabled = false): HTMLButtonElement {
  const b = h('button', { class: `btn ${cls}`.trim(), type: 'button', disabled }, label);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick(e);
  });
  return b;
}

/**
 * The CSS that shows one frame of a sheet at a scale: the element's size, the picture and the part of it in view. A density-4 sprite has 4x
 * the pixels for the same size on the page. The sheet may be wrapped into rows (`cols`), so the cell comes from the kernel's one grid rule,
 * the same one the game's own slicing follows.
 */
export function spriteStyle(info: { url: string; w: number; h: number; frames: number; density: number; cols?: number }, scale = 2, frame = 0): string {
  const k = scale / info.density;
  const grid = sheetGrid(info);
  const cell = frameRect(info, frame);
  return (
    `width:${info.w * k}px;height:${info.h * k}px;background-image:url("${info.url}");` +
    `background-size:${grid.width * k}px ${grid.height * k}px;background-position:${-cell.x * k}px ${-cell.y * k}px`
  );
}

/**
 * A sprite from the kit as a crisp, scaled element. Frames other than the
 * first are shown by shifting a background strip.
 */
export function sprite(bundle: Bundle, ref: string | undefined, scale = 2, frame = 0, cls = ''): HTMLElement {
  const info = ref ? (uiOriginals.get(ref) ?? bundle.sprites[ref]) : undefined;
  if (!info) return h('span', { class: `sprite missing ${cls}`.trim(), style: `width:${16 * scale}px;height:${16 * scale}px` });
  return h('span', { class: `sprite ${cls}`.trim(), style: spriteStyle(info, scale, frame) });
}

/**
 * Plays a sheet's loop on a sprite element, at the sheet's own pace: its lead frames once, then the rest in a loop (clips.ts `loopFrame`).
 * It stops by itself when the element leaves the page, so a redrawn card leaves nothing running.
 */
export function playSprite(bundle: Bundle, el: HTMLElement, loop: { key: string; frames: number; frame_ms: number; lead?: number }, scale: number): void {
  const info = uiOriginals.get(loop.key) ?? bundle.sprites[loop.key];
  if (!info) return;
  let shown = 0;
  let start: number | undefined;
  const tick = (time: number): void => {
    if (!el.isConnected && start !== undefined) return;
    start ??= time;
    const frame = loopFrame(time - start, loop);
    if (frame !== shown) { shown = frame; el.setAttribute('style', spriteStyle(info, scale, frame)); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
