/**
 * How the game's windows move (the owner's order of 08.12: the frame is alive, not a flat picture). A trial behind `?winmotion=a|b`:
 * without it nothing here adds an attribute, a node or a style. Which direction is right is the owner's pick from clips.
 *
 * - A, quiet: the frame's upper rail settles into place with a small rise, the world behind a docked window fades down slowly, one slow pass of
 *   light goes round the edge every several seconds, and a hovered well lifts its own edge.
 * - B, metal: the frame closes in from its corners and the crest lands last, the light runs in the engraved line as on the ring under a
 *   target (ring-light.ts), and a hovered item's foot line brightens.
 *
 * One implementation for every window that wears the shared frame: the pieces are read from the frame the window's own stylesheet
 * draws (`.ui-window::after`), so no window has a copy. Text never moves: a window's words fade, only its frame travels. Everything is
 * transform and opacity on the page, nothing in the game's frame, and no input waits for any of it. Under reduced motion nothing is built.
 */
import './window-motion.css';
import { lightAt } from '../ring-light';
import { phoneAsksReducedMotion } from '../settings';
import type { Layer } from './ui';

export type Variant = 'a' | 'b';

export const TIMING = {
  a: { open: 260, close: 160, lap: 4600, period: 7500 },
  b: { open: 300, close: 170, lap: 9000, period: 18000 },
  card: 180,
} as const;

export function variantOf(search: string): Variant | undefined {
  const v = new URLSearchParams(search).get('winmotion');
  return v === 'a' || v === 'b' ? v : undefined;
}

/** The page's variant; the root carries it for the stylesheet from the first window on. */
function variant(): Variant | undefined {
  // a page without an address (a small test page) has no switch
  const v = variantOf(window.location?.search ?? '');
  if (v) document.documentElement.dataset.winmotion = v;
  return v;
}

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
function frameOf(pieces: Piece[], way: 'in' | 'out', v: Variant, box: HTMLElement): HTMLElement {
  const frame = el(`wm-frame wm-${way}`);
  // the first layer of a background is the top one, so the pieces are laid from the last
  for (const piece of [...pieces].reverse()) {
    const { part } = piece;
    if (v === 'b' && (part === 'top' || part === 'bottom' || part === 'left' || part === 'right')) {
      // an edge runs in from its two corners: each half is its own clip, so nothing starts outside the window
      for (const half of [0, 1]) {
        const clip = el(`wm-half wm-${part} wm-half${half}`);
        clip.append(el('wm-run', piece.style));
        frame.append(clip);
      }
    } else frame.append(el(`wm-piece wm-${part}`, piece.style));
  }
  // a window that stands on the screen's foot has no room to rise from: its lower pieces stay where they are
  frame.style.setProperty('--wm-room', `${Math.max(0, Math.min(8, window.innerHeight - box.getBoundingClientRect().bottom))}px`);
  return frame;
}

// ---------------------------------------------------------------- the travelling light

interface Key {
  offset: number;
  transform?: string;
  opacity: number;
}

/** The length of the glint along the line, px (the stylesheet draws it). */
const GLINT = 150;

/**
 * Where the light is and how strong at each step of one period, as keyframes for the four edges (clockwise from the top left) and for the
 * crest, which catches it as it passes over the middle of the top.
 */
export function lightKeys(v: Variant, w: number, hh: number, seed = 7): { edges: Key[][]; crest: Key[]; duration: number } {
  const { lap, period } = TIMING[v];
  const around = 2 * (w + hh);
  const steps = Math.round(period / 100);
  const at: { s: number; strength: number }[] = [];
  if (v === 'a') {
    // one pass, eased at both ends, then rest
    for (let i = 0; i <= steps; i++) {
      const p = Math.min(1, (i * period) / steps / lap);
      const eased = p * p * (3 - 2 * p);
      at.push({ s: eased * around, strength: p >= 1 ? 0 : 0.8 * Math.min(1, p / 0.08, (1 - p) / 0.08) });
    }
  } else {
    // the ring's own walk, slowed, its way stretched so the loop closes on whole turns
    const slow = 3600 / lap;
    const way: number[] = [0];
    let before = lightAt(0, seed).turn;
    for (let i = 1; i <= steps; i++) {
      const now = lightAt((i * period * slow) / steps, seed).turn;
      way.push(way[i - 1]! + ((now - before + 1) % 1));
      before = now;
    }
    const whole = Math.max(1, Math.round(way[steps]!));
    for (let i = 0; i <= steps; i++) {
      const glint = lightAt((i * period * slow) / steps, seed).glint;
      // the last step wears the first one's light, so the loop has no seam
      at.push({ s: ((way[i]! / way[steps]!) * whole * around) % around, strength: i === steps ? at[0]!.strength : 0.45 + 0.55 * glint });
    }
  }
  const starts = [0, w, w + hh, 2 * w + hh];
  const lengths = [w, hh, w, hh];
  const edges = starts.map((from, edge) => at.map(({ s, strength }, i): Key => {
    let local = s - from;
    // the glint reaches over a corner from the edge before and into the edge after
    if (local < -GLINT) local += around;
    if (local > lengths[edge]! + GLINT) local -= around;
    const on = local > -GLINT / 2 && local < lengths[edge]! + GLINT / 2;
    const p = Math.max(-GLINT, Math.min(lengths[edge]! + GLINT, local));
    const back = edge >= 2;
    const go = Math.round(back ? lengths[edge]! - p : p);
    return { offset: i / steps, transform: edge % 2 ? `translateY(${go}px)` : `translateX(${go}px)`, opacity: on ? Number(strength.toFixed(3)) : 0 };
  }));
  const crest = at.map(({ s, strength }, i): Key => ({ offset: i / steps, opacity: Number((strength * Math.max(0, 1 - Math.abs(s - w / 2) / 220)).toFixed(3)) }));
  return { edges, crest, duration: period };
}

/** The light goes over the frame but never over the window's name: a hole where the plate hangs. */
function around(title: DOMRect | undefined, at: DOMRect): string {
  if (!title?.width) return '';
  const [l, t, r, b] = [title.left - at.left, title.top - at.top, title.right - at.left, title.bottom - at.top].map(Math.round);
  return `clip-path:polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l}px ${t}px, ${r}px ${t}px, ${r}px ${b}px, ${l}px ${b}px, ${l}px ${t}px);`;
}

/**
 * The light of one open window. It lies beside the window in its layer, over it: inside the window's box every step of it made the
 * browser paint the whole window again (measured: about 90 paints a second, none from here). Its animations run by themselves; it is
 * built again only when the window's size changes.
 */
function lightOf(box: HTMLElement, pieces: Piece[], v: Variant): void {
  const top = pieces.find((p) => p.part === 'top');
  if (!top) return;
  const w = box.clientWidth, hh = box.clientHeight;
  const r = box.getBoundingClientRect();
  const light = el('wm-light', `left:${r.left + (box.clientLeft || 0)}px;top:${r.top + (box.clientTop || 0)}px;width:${w}px;height:${hh}px;${around(box.querySelector('.ui-plaque, .dialog-name')?.getBoundingClientRect(), r)}`);
  // the engraved line: the middle of the carved cord, the dark groove of the plain metal edge
  light.style.setProperty('--wm-line', `${top.cord ? top.thick / 2 - 2 : 1}px`);
  light.style.setProperty('--wm-wide', top.cord ? '4px' : '2px');
  const keys = lightKeys(v, w, hh);
  // the light waits for the frame to have arrived
  const timing = { duration: keys.duration, iterations: Infinity, delay: TIMING[v].open, fill: 'backwards' as const };
  (['top', 'right', 'bottom', 'left'] as const).forEach((side, i) => {
    const edge = el(`wm-edge wm-${side}`);
    const glint = el('wm-glint');
    edge.append(glint);
    light.append(edge);
    glint.animate?.(keys.edges[i]! as unknown as Keyframe[], timing);
  });
  const crest = pieces.find((p) => p.part === 'crest');
  if (crest) {
    const shine = el('wm-crest', crest.style);
    light.append(shine);
    shine.animate?.(keys.crest as unknown as Keyframe[], timing);
  }
  (box.parentNode as HTMLElement | null)?.append(light);
}

/** Takes the light off a window. */
function lightOff(box: HTMLElement): void {
  (box.parentNode as HTMLElement | null)?.querySelector('.wm-light')?.remove();
}

// ---------------------------------------------------------------- windows

const boxOf = (layer: Layer): HTMLElement | null => layer.el.querySelector<HTMLElement>('.ui-window');

/** The frames of open windows, read once at the opening, for the closing. */
const framed = new WeakMap<HTMLElement, Piece[]>();

/** The window that is still on its way out, if any. */
let leaving: HTMLElement | undefined;
function dropLeaving(): void {
  leaving?.remove();
  leaving = undefined;
}

/** A layer went onto the page. The window is dressed once its content is in, before the first paint; no input waits. */
export function windowOpened(layer: Layer): void {
  const v = variant();
  if (!v) return;
  dropLeaving();
  queueMicrotask(() => {
    const box = boxOf(layer);
    // closed before it was dressed: the leftover keeps the frame it has
    if (!box?.isConnected || box.closest('.wm-leaving') || still()) return;
    const css = getComputedStyle(box, '::after');
    const pieces = piecesOf(css);
    if (!pieces.length) return;
    framed.set(box, pieces);
    const frame = frameOf(pieces, 'in', v, box);
    box.classList.add('wm-building');
    box.append(frame);
    window.setTimeout(() => {
      // a closing has taken this frame's place: the drawn one stays held off for it
      if (!frame.isConnected) return;
      frame.remove();
      box.classList.remove('wm-building');
    }, TIMING[v].open);
    lightOf(box, pieces, v);
    watchSize(box, pieces, v);
  });
}

/** The watchers of open windows' sizes, ended at the closing. */
const watchers = new WeakMap<HTMLElement, ResizeObserver>();

function watchSize(box: HTMLElement, pieces: Piece[], v: Variant): void {
  if (typeof ResizeObserver !== 'function') return;
  const where = (): string => {
    const r = box.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].join();
  };
  let was = where();
  // the layer too: a centred window moves without changing its size
  const watch = new ResizeObserver(() => {
    if (!box.isConnected) return watch.disconnect();
    const now = where();
    if (now === was) return;
    was = now;
    lightOff(box);
    // a turned screen draws the frame at other sizes: read it again, unless it is on its way in
    if (!box.classList.contains('wm-building')) pieces = piecesOf(getComputedStyle(box, '::after'));
    if (!still()) lightOf(box, pieces, v);
  });
  watchers.set(box, watch);
  watch.observe(box);
  if (box.parentNode) watch.observe(box.parentNode as HTMLElement);
}

/**
 * A layer was taken off: its window plays its way out as a leftover that takes no press, key or focus and is no layer of the page.
 * False, and the caller removes the layer as ever, when there is nothing to play.
 */
export function windowClosed(layer: Layer, playClose: boolean): boolean {
  const v = variant();
  const box = v ? boxOf(layer) : null;
  if (!v || !box) return false;
  dropLeaving();
  // one tab for another is a change of content, not a closing
  if (!playClose || still()) return false;
  const scrolled = [...layer.el.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollTop > 0).map((e) => [e, e.scrollTop] as const);
  layer.el.remove();
  const ghost = el('wm-leaving');
  ghost.setAttribute('inert', '');
  ghost.append(layer.el);
  // the window strip goes at once, but keeps its room: the window must not jump as it leaves
  if (layer.menu) layer.menu.setAttribute('style', 'visibility:hidden');
  watchers.get(box)?.disconnect();
  const pieces = framed.get(box);
  box.querySelector('.wm-frame')?.remove();
  lightOff(box);
  if (pieces) {
    box.classList.add('wm-building');
    box.append(frameOf(pieces, 'out', v, box));
  }
  document.body.append(ghost);
  for (const [e, top] of scrolled) e.scrollTop = top;
  leaving = ghost;
  window.setTimeout(() => {
    ghost.remove();
    if (leaving === ghost) leaving = undefined;
  }, TIMING[v].close);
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
  if (card.hidden || !variant() || still()) return;
  dropCard(card);
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.classList.add('wm-card-leaving');
  ghost.setAttribute('inert', '');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.removeAttribute('aria-label');
  card.before(ghost);
  // the copy of a rim would close onto it a second time
  ghost.querySelector('.wm-rim')?.remove();
  cardGhosts.set(card, ghost);
  window.setTimeout(() => { if (cardGhosts.get(card) === ghost) dropCard(card); }, TIMING.card);
}

/** A card is shown: a copy still fading gives way, and B's card gets its rim, which closes onto it. */
export function cardArrived(card: HTMLElement): void {
  const v = variant();
  if (!v) return;
  dropCard(card);
  if (v === 'b' && !still()) card.append(el('wm-rim'));
}
