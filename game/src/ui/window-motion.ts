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
export const TIMING = { open: 300, close: 170, light: 1600, card: 180, rim: 240, shade: 160 } as const;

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
function frameOf(pieces: Piece[], way: 'in' | 'out', style: string): HTMLElement {
  const frame = el(`wm-frame wm-${way}`, style);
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

// ---------------------------------------------------------------- beside the window

/** What stands over a frame and is never covered: a name's plate, with the depth of its two points (plaque-p2.png, `.dialog-name`), and the cross. */
const OVER = [['.ui-plaque', 11], ['.dialog-name', 10], ['.btn.close', 0]] as const;

/** What lies over a window but never over its name or its close button: a hole where each stands, in the plate's own shape. */
export function holes(over: readonly { box: DOMRect; point?: number }[], at: Pick<DOMRect, 'left' | 'top'>): string {
  const cut = over.filter(({ box }) => box.width > 0).map(({ box, point = 0 }) => {
    const [l, t, r, b] = [box.left - at.left, box.top - at.top, box.right - at.left, box.bottom - at.top].map(Math.round) as [number, number, number, number];
    const mid = Math.round((t + b) / 2);
    const way = point
      ? [[l + point, t], [r - point, t], [r, mid], [r - point, b], [l + point, b], [l, mid], [l + point, t]]
      : [[l, t], [r, t], [r, b], [l, b], [l, t]];
    return `${way.map(([x, y]) => `${x}px ${y}px`).join(', ')}, 0 0`;
  });
  return cut.length ? `clip-path:polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${cut.join(', ')});` : '';
}

/** Where a window's inside stands on the screen: what the drawn frame covers. */
function insideOf(box: HTMLElement): { left: number; top: number; width: number; height: number } {
  const r = box.getBoundingClientRect();
  return { left: r.left + (box.clientLeft || 0), top: r.top + (box.clientTop || 0), width: box.clientWidth, height: box.clientHeight };
}

/**
 * The style of what lies beside a window, in its layer, exactly over it. The frame's pieces and the light move there and not inside the
 * window's box: inside, every step of a movement made the browser paint the whole window again.
 */
function besideStyle(box: HTMLElement): string {
  const at = insideOf(box);
  const over = OVER.flatMap(([selector, point]) => [...(box.parentNode as HTMLElement).querySelectorAll<HTMLElement>(selector)].map((e) => ({ box: e.getBoundingClientRect(), point })));
  return `left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px;${holes(over, at)}`;
}

/** Calls `moved` whenever the window may have moved or grown, until the function it returns is called. */
function follow(box: HTMLElement, moved: () => void): () => void {
  if (typeof ResizeObserver !== 'function') return () => undefined;
  const watch = new ResizeObserver(moved);
  watch.observe(box);
  // the layer too: a centred window moves without changing its size
  watch.observe(box.parentNode as HTMLElement);
  return () => watch.disconnect();
}

/** What takes a window's opening frame or its light away, while either is there. */
const passing = new WeakMap<HTMLElement, () => void>();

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

/** The light of a window whose frame has arrived. It goes when its pass is over, when the window closes, or when the window changes its width. */
function lightOf(box: HTMLElement, pieces: Piece[]): void {
  const top = pieces.find((p) => p.part === 'top');
  if (!top) return;
  const w = box.clientWidth;
  const light = el('wm-light', besideStyle(box));
  // the engraved line: the middle of the carved cord, the dark groove of the plain metal edge
  light.style.setProperty('--wm-line', `${top.cord ? top.thick / 2 - 2 : 1}px`);
  light.style.setProperty('--wm-wide', top.cord ? '4px' : '2px');
  const keys = passKeys(w);
  const timing = { duration: TIMING.light - TIMING.open, fill: 'both' as const };
  const edge = el('wm-edge');
  const glint = el('wm-glint');
  edge.append(glint);
  light.append(edge);
  const crest = pieces.find((p) => p.part === 'crest');
  const shine = crest && el('wm-crest', crest.style);
  if (shine) light.append(shine);
  (box.parentNode as HTMLElement).append(light);
  const runs = [glint.animate?.(keys.glint, timing), shine?.animate?.(keys.crest, timing)];

  // a dialogue box grows as its words are typed: the light keeps to its top. Another width is another way, and ends it
  const unfollow = follow(box, () => {
    const now = insideOf(box);
    if (now.width !== w) return off();
    light.style.setProperty('left', `${now.left}px`);
    light.style.setProperty('top', `${now.top}px`);
  });
  const off = (): void => {
    window.clearTimeout(timer);
    unfollow();
    for (const run of runs) run?.cancel?.();
    light.remove();
    passing.delete(box);
  };
  const timer = window.setTimeout(off, TIMING.light - TIMING.open);
  passing.set(box, off);
}

// ---------------------------------------------------------------- windows

/** A layer's own CSS animations start over when it is moved to its leftover. The function it returns puts each where it was, and stops one that was over. */
function animationsOf(layer: HTMLElement): () => void {
  const all = (): [string, HTMLElement | null, CSSAnimation][] => ((layer.getAnimations?.({ subtree: true }) ?? []) as CSSAnimation[])
    .filter((a) => a.animationName && !a.animationName.startsWith('wm-'))
    .map((a) => { const e = a.effect as KeyframeEffect; return [`${a.animationName} ${e.pseudoElement ?? ''}`, e.target as HTMLElement | null, a]; });
  const was = all().map(([name, on, a]) => [name, on, a.currentTime] as const);
  return () => {
    for (const [name, on, a] of all()) {
      const then = was.find((w) => w[0] === name && w[1] === on);
      if (then) a.currentTime = then[2];
      else a.cancel();
    }
  };
}

const boxOf = (layer: Layer): HTMLElement | null => layer.el.querySelector<HTMLElement>('.ui-window');

/** The frame of a window that is still opening: the drawn one is held off then and cannot be read. */
const framed = new WeakMap<HTMLElement, Piece[]>();

/** The windows that are still on their way out: more than one when a box and the window under it close together. */
const leaving = new Set<HTMLElement>();
function dropLeaving(): void {
  for (const ghost of leaving) ghost.remove();
  leaving.clear();
}

/** How a window holds the world back: a docked one dims the game's canvas (kit.css), any other shades all round itself (theme.css), a dialogue box does neither. */
const holdOf = (box: HTMLElement): 'canvas' | 'shade' | undefined => {
  if (!(box.parentNode as HTMLElement).classList.contains('panel-layer')) return undefined;
  return box.classList.contains('dock-window') ? 'canvas' : 'shade';
};

/** The window that closed in this same turn: how it held the world back, and how long its own shade had been going, ms. Undefined over the bare valley. */
let gaveWay: { hold: 'canvas' | 'shade'; gone?: number } | undefined;

/** What takes the shade of a change of window off it; it gives how long a shade on its way out had been going, ms. */
const shaded = new WeakMap<HTMLElement, () => number | undefined>();

/** One window for another: the world behind goes from what the old one let through to what the new one does, and is never lighter on the way. */
function carryShade(box: HTMLElement, was: NonNullable<typeof gaveWay>): void {
  const now = holdOf(box);
  if (!now || (was.hold === 'canvas' && now === 'canvas' && was.gone === undefined)) return;
  const layer = box.parentNode as HTMLElement;
  const from = performance.now() - (was.gone ?? 0);
  const parts: HTMLElement[] = [];
  let unfollow = (): void => undefined;
  if (now === 'shade') {
    const r = box.getBoundingClientRect();
    const shade = el(`wm-shade ${was.hold === 'shade' || was.gone !== undefined ? 'wm-shade-held' : 'wm-shade-in'}`);
    parts.push(shade);
    const place = (at: DOMRect): void => shade.setAttribute('style', holes([{ box: at }], { left: 0, top: 0 }));
    place(r);
    box.classList.add('wm-shaded');
    unfollow = follow(box, () => place(box.getBoundingClientRect()));
  } else parts.push(el('wm-shade wm-shade-out', was.gone ? `animation-delay:-${Math.round(was.gone)}ms` : ''));
  for (const part of parts) layer.prepend(part);
  const off = (): number | undefined => {
    window.clearTimeout(timer);
    unfollow();
    for (const part of parts) part.remove();
    box.classList.remove('wm-shaded');
    shaded.delete(box);
    return now === 'canvas' ? performance.now() - from : undefined;
  };
  const timer = window.setTimeout(off, Math.max(0, TIMING.shade - (was.gone ?? 0)));
  shaded.set(box, off);
}

/** A layer went onto the page. The window is dressed once its content is in, before the first paint; no input waits. */
export function windowOpened(layer: Layer): void {
  dropLeaving();
  const was = gaveWay;
  gaveWay = undefined;
  queueMicrotask(() => {
    const box = boxOf(layer);
    // closed before it was dressed: the leftover keeps the frame it has
    if (!box?.isConnected || box.closest('.wm-leaving') || still()) return;
    if (was) {
      // it stands there whole from the first picture, and only its frame builds itself. The mark stays until it closes: taken off, the fade would start then
      box.classList.add('wm-change');
      carryShade(box, was);
    }
    const pieces = piecesOf(getComputedStyle(box, '::after'));
    if (!pieces.length) return;
    framed.set(box, pieces);
    const frame = frameOf(pieces, 'in', besideStyle(box));
    box.classList.add('wm-building');
    (box.parentNode as HTMLElement).append(frame);
    const unfollow = follow(box, () => frame.setAttribute('style', besideStyle(box)));
    const timer = window.setTimeout(() => {
      unfollow();
      passing.delete(box);
      // the light is made only now: the opening itself carries no work for it
      lightOf(box, pieces);
      frame.remove();
      box.classList.remove('wm-building');
    }, TIMING.open);
    passing.set(box, () => {
      window.clearTimeout(timer);
      unfollow();
      passing.delete(box);
    });
  });
}

/**
 * A layer was taken off: its window plays its way out as a leftover that takes no press, key or focus and is no layer of the page.
 * False, and the caller removes the layer as ever, when there is nothing to play, or when another window stands over it.
 */
export function windowClosed(layer: Layer, playClose: boolean): boolean {
  const box = boxOf(layer);
  if (!box) return false;
  passing.get(box)?.();
  const gone = shaded.get(box)?.();
  const hold = holdOf(box);
  if (hold) {
    gaveWay = { hold, gone };
    // a window that takes its place, by the strip, a key or the menu, opens in the same turn
    window.setTimeout(() => { gaveWay = undefined; }, 0);
  }
  // one tab for another is a change of content, not a closing
  if (!playClose || still()) return false;
  const scrolled = [...layer.el.querySelectorAll<HTMLElement>('*')].filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => [e, e.scrollTop, e.scrollLeft] as const);
  const pieces = box.classList.contains('wm-building') ? (framed.get(box) ?? []) : piecesOf(getComputedStyle(box, '::after'));
  const beside = pieces.length ? besideStyle(box) : '';
  const carryOn = animationsOf(layer.el);
  layer.el.remove();
  // the mark of a change of window holds its fades off, and this one fades out
  box.classList.remove('wm-change');
  const ghost = el('wm-leaving');
  ghost.setAttribute('inert', '');
  ghost.append(layer.el);
  // the window strip goes at once, but keeps its room: the window must not jump as it leaves
  if (layer.menu) layer.menu.setAttribute('style', 'visibility:hidden');
  layer.el.querySelector('.wm-frame')?.remove();
  if (pieces.length) {
    box.classList.add('wm-building');
    layer.el.append(frameOf(pieces, 'out', beside));
  }
  // the box on top closes first: what closes after it stays under it
  const [over] = [...leaving].slice(-1);
  if (over) over.before(ghost);
  else document.body.append(ghost);
  for (const [e, top, left] of scrolled) [e.scrollTop, e.scrollLeft] = [top, left];
  carryOn();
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
  // a long card may stand scrolled: the rim goes round what is seen of it
  const rim = el('wm-rim', card.scrollTop ? `top:${card.scrollTop}px;bottom:${-card.scrollTop}px` : '');
  card.append(rim);
  window.setTimeout(() => rim.remove(), TIMING.rim);
}
