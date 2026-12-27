/**
 * How the game's windows move: the owner's pick B, metal, of 26.12 (decisions/2026-12-27-every-window-moves-as-metal.md). The frame closes
 * in from its corners, the carved edges run in from them and the crest lands last; then one light passes once along the carved line of the
 * top, and a hovered item's foot line brightens. An open window at rest has no node, animation or watcher of this file.
 *
 * One implementation for every window that wears the shared frame: the pieces are read from the frame the window's own stylesheet
 * draws (`.ui-window::after`), so no window has a copy. Text never moves: a window's words fade, only its frame travels. Everything is
 * transform and opacity on the page, nothing in the game's frame, and no input waits for any of it. Under reduced motion nothing is built.
 */
import './window-motion.css';
import { phoneAsksReducedMotion } from '../settings';
import type { Layer } from './ui';

/** The times of a window's motion, ms. `light` is counted from the opening: the light's pass starts when the frame has arrived and is over by then. */
export const TIMING = { open: 300, close: 170, light: 1600, card: 180, rim: 240 } as const;

const still = (): boolean => document.documentElement.dataset.motion === 'reduced' || phoneAsksReducedMotion();

const el = (cls: string, style = ''): HTMLElement => {
  const node = document.createElement('div');
  node.className = cls;
  if (style) node.setAttribute('style', style);
  node.setAttribute('aria-hidden', 'true');
  return node;
};

// ---------------------------------------------------------------- the frame's own pieces

/** A list value of CSS split at its top level: the commas inside `url()` and functions stay. */
export function layersOf(value: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = '', from = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) { if (c === quote && value[i - 1] !== '\\') quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) { out.push(value.slice(from, i).trim()); from = i + 1; }
  }
  out.push(value.slice(from).trim());
  return out;
}

export type Part = 'crest' | 'tl' | 'tr' | 'bl' | 'br' | 'top' | 'bottom' | 'left' | 'right';

export interface Piece {
  part: Part;
  /** the one background layer, as the stylesheet draws it */
  style: string;
  /** the drawn height of a top or bottom edge, px */
  thick: number;
  cord: boolean;
}

/** The pieces of a window's frame, from its computed `::after` background. */
export function piecesOf(css: { backgroundImage?: string; backgroundSize?: string; backgroundPosition?: string; backgroundRepeat?: string }): Piece[] {
  if (!css.backgroundImage) return [];
  const [images, sizes, spots, repeats] = [css.backgroundImage, css.backgroundSize ?? 'auto', css.backgroundPosition ?? '0% 0%', css.backgroundRepeat ?? 'repeat'].map(layersOf);
  return images!.flatMap((image, i): Piece[] => {
    const name = /\/([\w-]+)\.(?:png|webp)/.exec(image)?.[1];
    if (!name) return [];
    const size = sizes![i % sizes!.length]!;
    const spot = spots![i % spots!.length]!;
    const [x = '0%', y = '0%'] = spot.split(' ');
    const far = (v: string): boolean => v === '100%';
    const part = (name === 'cord-h' ? (far(y) ? 'bottom' : 'top') : name === 'cord-v' ? (far(x) ? 'right' : 'left') : name) as Part;
    const repeat = repeats![i % repeats!.length]!;
    const thick = Number(/([\d.]+)px$/.exec(size)?.[1] ?? 8);
    return [{ part, thick, cord: name.startsWith('cord'), style: `background-image:${image};background-size:${size};background-position:${spot};background-repeat:${repeat}` }];
  });
}

/** The frame as separate pieces, so each can travel; it lies over the window for one opening or closing, while the drawn frame is held off. */
function frameOf(pieces: Piece[], way: 'in' | 'out'): HTMLElement {
  const frame = el(`wm-frame wm-${way}`);
  // the first layer of a background is the top one, so the pieces are laid from the last
  for (const piece of [...pieces].reverse()) {
    const { part } = piece;
    if (part === 'top' || part === 'bottom' || part === 'left' || part === 'right') {
      // an edge runs in from its two corners: each half is its own clip, so nothing starts outside the window
      for (const half of [0, 1]) {
        const clip = el(`wm-half wm-${part} wm-half${half}`);
        clip.append(el('wm-run', piece.style));
        frame.append(clip);
      }
    } else frame.append(el(`wm-piece wm-${part}`, piece.style));
  }
  return frame;
}

// ---------------------------------------------------------------- the light that passes once

/** The length of the glint along the line, px (the stylesheet draws it). */
const GLINT = 150;
/** How far from the crest's middle the light still catches it, px. */
const CREST_REACH = 220;

/** One pass along a top edge `w` px long, as keyframes for the glint and for the crest, which catches it as it goes by. */
export function passKeys(w: number): { glint: Keyframe[]; crest: Keyframe[] } {
  const at = (x: number): string => `translateX(${Math.round(x)}px)`;
  const way = w + GLINT;
  const reach = Math.min(0.5, CREST_REACH / way);
  return {
    glint: [
      { offset: 0, transform: at(-GLINT / 2), opacity: 0 },
      { offset: 0.1, transform: at(-GLINT / 2 + way * 0.1), opacity: 1 },
      { offset: 0.85, transform: at(-GLINT / 2 + way * 0.85), opacity: 1 },
      { offset: 1, transform: at(w + GLINT / 2), opacity: 0 },
    ],
    crest: [{ offset: 0, opacity: 0 }, { offset: 0.5 - reach, opacity: 0 }, { offset: 0.5, opacity: 1 }, { offset: 0.5 + reach, opacity: 0 }, { offset: 1, opacity: 0 }],
  };
}

/** The light goes over the frame but never over the window's name or its close button: a hole where each stands. */
export function holes(over: readonly DOMRect[], at: DOMRect): string {
  const cut = over.filter((r) => r.width > 0).map((r) => {
    const [l, t, rr, b] = [r.left - at.left, r.top - at.top, r.right - at.left, r.bottom - at.top].map(Math.round);
    return `${l}px ${t}px, ${rr}px ${t}px, ${rr}px ${b}px, ${l}px ${b}px, ${l}px ${t}px, 0 0`;
  });
  return cut.length ? `clip-path:polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${cut.join(', ')});` : '';
}

/** What takes the light of an open window away, while it passes. */
const passing = new WeakMap<HTMLElement, () => void>();

/** Takes the light off a window, if it still passes. */
function lightOff(box: HTMLElement): void {
  passing.get(box)?.();
}

/**
 * The light of a window that just opened. It lies beside the window in its layer, over it: inside the window's box every step of it made
 * the browser paint the whole window again. It goes when its pass is over, when the window closes, or when the window changes its width.
 */
function lightOf(box: HTMLElement, pieces: Piece[]): void {
  const top = pieces.find((p) => p.part === 'top');
  const layer = box.parentNode as HTMLElement | null;
  if (!top || !layer) return;
  const r = box.getBoundingClientRect();
  const w = box.clientWidth;
  const over = [...layer.querySelectorAll<HTMLElement>('.ui-plaque, .dialog-name, .btn.close')].map((e) => e.getBoundingClientRect());
  const light = el('wm-light', `left:${r.left + (box.clientLeft || 0)}px;top:${r.top + (box.clientTop || 0)}px;width:${w}px;height:${box.clientHeight}px;${holes(over, r)}`);
  // the engraved line: the middle of the carved cord, the dark groove of the plain metal edge
  light.style.setProperty('--wm-line', `${top.cord ? top.thick / 2 - 2 : 1}px`);
  light.style.setProperty('--wm-wide', top.cord ? '4px' : '2px');
  const keys = passKeys(w);
  // the light waits for the frame to have arrived
  const timing = { duration: TIMING.light - TIMING.open, delay: TIMING.open, fill: 'both' as const };
  const edge = el('wm-edge');
  const glint = el('wm-glint');
  edge.append(glint);
  light.append(edge);
  const runs = [glint.animate?.(keys.glint, timing)];
  const crest = pieces.find((p) => p.part === 'crest');
  if (crest) {
    const shine = el('wm-crest', crest.style);
    light.append(shine);
    runs.push(shine.animate?.(keys.crest, timing));
  }
  layer.append(light);

  // a dialogue box grows as its words are typed: the light keeps to its top. Another width is another way, and ends it
  const follow = (): void => {
    const now = box.getBoundingClientRect();
    if (now.width !== r.width) return off();
    light.style.setProperty('left', `${now.left + (box.clientLeft || 0)}px`);
    light.style.setProperty('top', `${now.top + (box.clientTop || 0)}px`);
  };
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(follow) : undefined;
  const off = (): void => {
    window.clearTimeout(timer);
    watch?.disconnect();
    for (const run of runs) run?.cancel?.();
    light.remove();
    passing.delete(box);
  };
  const timer = window.setTimeout(off, TIMING.light);
  passing.set(box, off);
  watch?.observe(box);
  // the layer too: a centred window moves without changing its size
  watch?.observe(layer);
}

// ---------------------------------------------------------------- windows

const boxOf = (layer: Layer): HTMLElement | null => layer.el.querySelector<HTMLElement>('.ui-window');

/** The frame of a window that is still opening: the drawn one is held off then and cannot be read. */
const framed = new WeakMap<HTMLElement, Piece[]>();

/** The windows that are still on their way out: more than one when a box and the window under it close together. */
const leaving = new Set<HTMLElement>();
function dropLeaving(): void {
  for (const ghost of leaving) ghost.remove();
  leaving.clear();
}

/** A layer went onto the page. The window is dressed once its content is in, before the first paint; no input waits. */
export function windowOpened(layer: Layer): void {
  dropLeaving();
  queueMicrotask(() => {
    const box = boxOf(layer);
    // closed before it was dressed: the leftover keeps the frame it has
    if (!box?.isConnected || box.closest('.wm-leaving') || still()) return;
    const pieces = piecesOf(getComputedStyle(box, '::after'));
    if (!pieces.length) return;
    framed.set(box, pieces);
    const frame = frameOf(pieces, 'in');
    box.classList.add('wm-building');
    box.append(frame);
    window.setTimeout(() => {
      // a closing has taken this frame's place: the drawn one stays held off for it
      if (!frame.isConnected) return;
      frame.remove();
      box.classList.remove('wm-building');
    }, TIMING.open);
    lightOf(box, pieces);
  });
}

/**
 * A layer was taken off: its window plays its way out as a leftover that takes no press, key or focus and is no layer of the page.
 * False, and the caller removes the layer as ever, when there is nothing to play.
 */
export function windowClosed(layer: Layer, playClose: boolean): boolean {
  const box = boxOf(layer);
  if (!box) return false;
  lightOff(box);
  // one tab for another is a change of content, not a closing
  if (!playClose || still()) return false;
  const scrolled = [...layer.el.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => [e, e.scrollTop, e.scrollLeft] as const);
  const pieces = box.classList.contains('wm-building') ? (framed.get(box) ?? []) : piecesOf(getComputedStyle(box, '::after'));
  layer.el.remove();
  const ghost = el('wm-leaving');
  ghost.setAttribute('inert', '');
  ghost.append(layer.el);
  // the window strip goes at once, but keeps its room: the window must not jump as it leaves
  if (layer.menu) layer.menu.setAttribute('style', 'visibility:hidden');
  box.querySelector('.wm-frame')?.remove();
  if (pieces.length) {
    box.classList.add('wm-building');
    box.append(frameOf(pieces, 'out'));
  }
  // the box on top closes first: what closes after it stays under it
  const [over] = [...leaving].slice(-1);
  if (over) over.before(ghost);
  else document.body.append(ghost);
  for (const [e, top, left] of scrolled) [e.scrollTop, e.scrollLeft] = [top, left];
  leaving.add(ghost);
  window.setTimeout(() => {
    ghost.remove();
    leaving.delete(ghost);
  }, TIMING.close);
  return true;
}

// ---------------------------------------------------------------- the item's card

const cardGhosts = new WeakMap<HTMLElement, HTMLElement>();

function dropCard(card: HTMLElement): void {
  cardGhosts.get(card)?.remove();
  cardGhosts.delete(card);
}

/** The card is about to be hidden: a copy fades where it stood. */
export function cardLeaving(card: HTMLElement): void {
  if (card.hidden || still()) return;
  dropCard(card);
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.classList.add('wm-card-leaving');
  ghost.setAttribute('inert', '');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('aria-label');
  card.before(ghost);
  ghost.scrollTop = card.scrollTop;
  // the copy of a rim would close onto it a second time
  ghost.querySelector('.wm-rim')?.remove();
  cardGhosts.set(card, ghost);
  window.setTimeout(() => { if (cardGhosts.get(card) === ghost) dropCard(card); }, TIMING.card);
}

/** A card is shown: a copy still fading gives way, and the card gets its rim, which closes onto it. */
export function cardArrived(card: HTMLElement): void {
  dropCard(card);
  if (still()) return;
  const rim = el('wm-rim');
  card.append(rim);
  window.setTimeout(() => rim.remove(), TIMING.rim);
}
