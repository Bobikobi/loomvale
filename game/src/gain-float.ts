import type { Bundle, GameEvent } from '@game/kernel';
import { h, sprite } from './ui/dom';

/**
 * The float of one unit of work: the item's own picture and "+1" rise from the thing worked and fade (GAME_RULES G14). `ms` is its
 * life, `full` the share of it that it stands at full strength, `rise` its climb and `step` the room between two at once, in CSS
 * pixels; `icon` is the picture's scale (1 is 16 px). How high, how long and how large are the owner's to judge on a clip.
 */
export const GAIN_FLOAT = { ms: 1000, full: 0.45, rise: 30, step: 28, icon: 1.5 } as const;

/** Where a float leaves from: a tile's middle, and how many tiles over its ground. */
export interface GainAt {
  x: number;
  y: number;
  lift: number;
}

/** The lowest and the highest a float starts over the ground, in tiles: over a herb, and beside a tall trunk rather than up in its crown. */
export const GAIN_LIFT = { least: 0.6, most: 1.5 } as const;

export function gainLift(tiles: number): number {
  return Math.max(GAIN_LIFT.least, Math.min(GAIN_LIFT.most, tiles));
}

/** One sample of a float's flight: how far it has climbed and how strong it still is. With reduced motion it stands and fades. */
export function gainFloatAt(ageMs: number, stack: number, reducedMotion: boolean): { up: number; alpha: number } | undefined {
  if (ageMs < 0 || ageMs >= GAIN_FLOAT.ms) return undefined;
  const p = ageMs / GAIN_FLOAT.ms;
  // quick at first and slower as it goes, so the number is read while it nearly stands
  const climb = reducedMotion ? 0 : 1 - (1 - p) * (1 - p);
  return { up: stack * GAIN_FLOAT.step + climb * GAIN_FLOAT.rise, alpha: p < GAIN_FLOAT.full ? 1 : (1 - p) / (1 - GAIN_FLOAT.full) };
}

/** What ends a unit: its gain, a dig that found nothing, a find the bag had no room for (it lies on the ground), or a fall. */
const ENDS: ReadonlySet<GameEvent['e']> = new Set<GameEvent['e']>(['gain', 'nothing', 'drop', 'fall']);

interface Label {
  el: HTMLElement;
  text: HTMLElement;
  /** the item whose picture it wears now */
  item: string;
}

interface Flying extends Label {
  at: GainAt;
  start: number;
  stack: number;
  x: number;
  y: number;
  alpha: number;
}

/** The floats of both doors: each says where a tile's point is on the page. The labels are kept and worn again, picture and all. */
export class GainFloatLayer {
  private readonly live: Flying[] = [];
  private readonly free: Label[] = [];
  private told: readonly GameEvent[] | undefined;
  private from: GainAt | undefined;

  constructor(
    private readonly bundle: Bundle,
    private readonly labels: HTMLElement,
    private readonly project: (at: GainAt) => { x: number; y: number },
  ) {}

  get active(): boolean {
    return this.live.length !== 0;
  }

  /** A unit begins at `at`. Its gain lands there when it is done, though the player has walked on by then (a server keeps a unit it has booked). */
  begin(at: GainAt): void {
    this.from = at;
  }

  /** The unit under way was taken back: nothing lands for it. */
  drop(): void {
    this.from = undefined;
  }

  /** The gains of the unit that is done leave from the thing worked; a gain that no work gave is the toasts' to tell. */
  play(events: readonly GameEvent[], now: number): void {
    const at = this.from;
    if (!at || !events.some((e) => ENDS.has(e.e))) return;
    this.from = undefined;
    if (!events.some((e) => e.e === 'gain')) return;
    this.told = events;
    let stack = 0;
    for (const e of events) {
      if (e.e !== 'gain') continue;
      const label = this.take(e.item);
      label.text.textContent = `+${e.qty}`;
      this.live.push({ ...label, at, start: now, stack: stack++, x: NaN, y: NaN, alpha: NaN });
    }
  }

  /** Whether this very batch's gains were floated, so the toasts need not say them again. */
  has(events: readonly GameEvent[]): boolean {
    return this.told === events;
  }

  update(now: number, reducedMotion: boolean): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i]!;
      const look = gainFloatAt(now - f.start, f.stack, reducedMotion);
      if (!look) {
        this.recycle(f);
        this.live.splice(i, 1);
        continue;
      }
      const page = this.project(f.at);
      const x = Math.round(page.x);
      const y = Math.round(page.y - look.up);
      if (f.x !== x || f.y !== y) {
        f.x = x;
        f.y = y;
        f.el.style.transform = `translate(${x}px, ${y}px)`;
      }
      if (f.alpha !== look.alpha) {
        f.alpha = look.alpha;
        f.el.style.opacity = String(look.alpha);
      }
      f.el.hidden = false;
    }
  }

  clear(): void {
    for (const f of this.live) this.recycle(f);
    this.live.length = 0;
    this.told = undefined;
    this.from = undefined;
  }

  /** A free label, the one that wears this item's picture already when there is one. */
  private take(item: string): Label {
    const same = this.free.findIndex((l) => l.item === item);
    const label = same >= 0 ? this.free.splice(same, 1)[0]! : (this.free.pop() ?? this.make());
    if (label.item !== item) {
      label.item = item;
      label.el.replaceChildren(sprite(this.bundle, this.bundle.items[item]?.sprite, GAIN_FLOAT.icon), label.text);
    }
    return label;
  }

  private make(): Label {
    // the toast band says the same to a screen reader (toasts.ts `said`)
    const el = h('span', { class: 'gain-float', 'aria-hidden': 'true', hidden: true });
    this.labels.append(el);
    return { el, text: h('span'), item: '' };
  }

  private recycle({ el, text, item }: Label): void {
    el.hidden = true;
    this.free.push({ el, text, item });
  }
}
