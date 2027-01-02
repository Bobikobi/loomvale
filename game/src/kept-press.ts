/**
 * A press a moment early is kept: act, jump and throw pressed while her hands are still busy (a jump, a lift, a throw, the end of a work) are played the moment
 * she is free, once. While the server still answers for a thing taken in passing (an account) a press waits for that answer: an act as long as it takes, a jump or a throw for a second. Only the last press is kept. No Phaser: the world asks it once a frame, and only while a press waits is there anything to do.
 */

/** How long before her hands are free a press still counts, in game ms. */
export const PRESS_KEPT_MS = 300;
/** How long a jump or a throw waits for the server's answer, in game ms: later than this it would come as a surprise. An act waits it out, for it knows what it was pressed on. */
export const ANSWER_KEPT_MS = 1000;

/** What is kept: the buttons act, jump and throw, and the mouse's own throw. */
export type KeptButton = 'a' | 'jump' | 'b' | 'mouse';

/** Her hands: `busy` with something that ends by itself, `owed` the server's answer to a thing taken in passing, `free`, or `away` (a window, a door, a fall, a waking, sleep): a press never goes through those. */
export type Hands = 'busy' | 'owed' | 'free' | 'away';

type Way = readonly [number, number];

export interface Kept {
  button: KeptButton;
  /** where a throw aims: the mouse's tile, or the way the thumb dragged, in tiles from her */
  tile?: readonly [number, number];
  /** what an act pressed while an answer was owed was offered then: it is played on that alone */
  on?: string;
  /** A click is an act on one picture, even if the key would offer another. */
  act?: () => void;
  /** how long a throw's button was held when it was let go before her hands were free; undefined while it is still held */
  heldMs?: number;
}

/** An axis counts as pushed from `IN` and until it falls under `OUT`: a thumb that wobbles between the two has pressed nothing new. */
const IN = 0.5;
const OUT = 0.3;
const side = (v: number, was: number): number => (Math.abs(v) >= IN ? Math.sign(v) : Math.abs(v) < OUT || Math.sign(v) !== was ? 0 : was);

export class KeptPress {
  private press: (Kept & { at: number; age: number | undefined }) | undefined;
  private way: Way = [0, 0];

  /** `now` is the scene's clock, `way` the direction held at the press. A newer press takes the place of an older one. */
  keep(button: KeptButton, now: number, way: Way, tile?: readonly [number, number], on?: string, act?: () => void): void {
    this.press = { button, at: now, age: undefined, ...(tile ? { tile } : {}), ...(on === undefined ? {} : { on }), ...(act ? { act } : {}) };
    this.way = [Math.abs(way[0]) < OUT ? 0 : Math.sign(way[0]), Math.abs(way[1]) < OUT ? 0 : Math.sign(way[1])];
  }

  /** The aim moved while the throw waits and is still held. */
  aim(button: 'b' | 'mouse', tile: readonly [number, number]): void {
    const p = this.press;
    if (p?.button === button && p.heldMs === undefined) p.tile = tile;
  }

  /** The button rose: a kept throw remembers how long it was held. */
  release(button: KeptButton, now: number): void {
    const p = this.press;
    if (p?.button === button && p.heldMs === undefined) p.heldMs = now - p.at;
  }

  /** Takes back a throw that waits; true when there was one. */
  dropThrow(): boolean {
    if (this.press?.button !== 'b' && this.press?.button !== 'mouse') return false;
    this.drop();
    return true;
  }

  drop(): void {
    this.press = undefined;
  }

  get waits(): boolean {
    return this.press !== undefined;
  }

  /** One frame of `ms`, `longest` being the longest a frame may count: the press to play now, given once, or nothing. */
  frame(ms: number, longest: number, now: number, hands: Hands, way: Way): Kept | undefined {
    const p = this.press;
    if (!p) return undefined;
    // the first frame began before the press: it is not counted, so a press on the bar itself is never lost to the frame it fell in
    p.age = p.age === undefined ? 0 : p.age + ms;
    // a direction pressed since wins over an old act; a jump or a throw goes the new way
    const pushed: Way = [side(way[0], this.way[0]), side(way[1], this.way[1])];
    const turned = (pushed[0] !== 0 && pushed[0] !== this.way[0]) || (pushed[1] !== 0 && pushed[1] !== this.way[1]);
    this.way = pushed;
    // frames that never came (a tab behind, the title) are not the end of an action
    const stale = now - p.at > Math.max(PRESS_KEPT_MS, p.age) + 2 * longest;
    const late = (hands === 'busy' && p.age > PRESS_KEPT_MS) || (hands === 'owed' && p.button !== 'a' && p.age > ANSWER_KEPT_MS);
    // an act that knows what it was pressed on is not undone by a turn: it finds that thing or nothing
    if (hands === 'away' || stale || late || (turned && p.button === 'a' && p.on === undefined && !p.act)) {
      this.press = undefined;
      return undefined;
    }
    if (hands !== 'free') return undefined;
    this.press = undefined;
    return p;
  }
}
