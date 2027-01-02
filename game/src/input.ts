/**
 * Keyboard and touch in one place. Directions are held: the walk reads them as
 * one vector (two arrows at once walk a diagonal, the phone's stick any angle),
 * and a menu reads the last one pressed. Buttons are presses that the app routes
 * to whatever is on top: a dialogue, a menu, or the world.
 */
import { QUICK_PLACES, type Gait } from '@game/kernel';

import { type Ask, type WalkMode, type WalkPace, stickGait, walkMode } from './walkfeel';

export type Dir = 'up' | 'down' | 'left' | 'right';
/** `esc` is B in a window; with none open it opens the menu and never throws (ui.ts `handle`). */
export type Button = 'a' | 'b' | 'esc' | 'bag' | 'journal' | 'menu' | 'up' | 'down' | 'jump' | 'turnLog' | `place${number}`;
export const WALK_TOGGLE_KEY = 'T';
export const TURN_LOG_KEY = 'R';

export const DIRS: Record<Dir, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** Inside this share of the pad's width from its center the stick reads nothing. */
export const STICK_DEAD = 0.12;
/** At this share of the pad's width from its center the stick walks at full speed. */
export const STICK_FULL = 0.4;

/** The stick's vector for a finger `dx, dy` from the center of a pad `width` wide: a length of 0 to 1. */
export function stickFrom(dx: number, dy: number, width: number): [number, number] {
  const r = Math.hypot(dx, dy);
  const dead = width * STICK_DEAD;
  if (r <= dead) return [0, 0];
  const speed = Math.min(1, (r - dead) / (width * STICK_FULL - dead));
  return [(dx / r) * speed, (dy / r) * speed];
}

export const KEY_DIR: Record<string, Dir> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

export const KEY_BUTTON: Record<string, Button> = {
  Space: 'a',
  Enter: 'a',
  KeyE: 'a',
  KeyZ: 'a',
  Escape: 'esc',
  KeyX: 'b',
  Backspace: 'b',
  KeyI: 'bag',
  KeyJ: 'journal',
  KeyM: 'menu',
  // the jump (DECISIONS 2026-11-22): one hop ahead, or across a gap of water
  KeyC: 'jump',
  [`Key${TURN_LOG_KEY}`]: 'turnLog',
  // the bar's places, on the top row and the number pad
  ...Object.fromEntries(Array.from({ length: QUICK_PLACES }, (_, i) => i + 1).flatMap((n): [string, Button][] => [[`Digit${n}`, `place${n}`], [`Numpad${n}`, `place${n}`]])),
};

/** The dialogue, menu or title screen that has the player's attention, or the crossing's card while only the sea lies under it. */
function topWindow(): Element | null {
  // words that end the page are over every window, one opened after them too (ui.ts `putNotice`)
  const ending = document.querySelector('#ui > .title-screen.notice');
  if (ending) return ending;
  const layers = document.querySelectorAll('#ui > .layer');
  return layers[layers.length - 1] ?? document.querySelector('#ui > .title-screen') ?? document.querySelector('#ui > .sea-card');
}

/** Whether the key is this control's own: the browser clicks a button or a summary on Enter and Space, a link on Enter. */
function clicksItself(el: HTMLElement | null, code: string): el is HTMLElement {
  if (code === 'Enter') return el?.tagName === 'BUTTON' || el?.tagName === 'SUMMARY' || el?.tagName === 'A';
  return code === 'Space' && (el?.tagName === 'BUTTON' || el?.tagName === 'SUMMARY');
}

/** What the player's hands are on: the keys, or the screen with its round buttons. */
export type Hand = 'keys' | 'touch';
/** The act button's name for each. */
const ACT_KEY: Record<Hand, string> = { keys: 'Space', touch: 'A' };

/** How long the thumb holds the stick before the walk becomes a run. */
export const RUN_HOLD_MS = 400;

export class Controls {
  private paused = false;
  private held: Dir[] = [];
  /** the buttons whose keys are down */
  private down = new Set<Button>();
  /** the phone's stick, with a length of 0 to 1; null while no finger is on it */
  private stick: readonly [number, number] | null = null;
  /** when the thumb began pushing the stick, in ms of the page clock; null while it rests */
  private pushedAt: number | null = null;
  /** Shift held: the keyboard's faster gait, since a key held down is also how a walk is made */
  private shift = false;
  /** the sneak button, a toggle */
  private sneaking = false;
  /** the walk key's toggle: the other of the two walks, until it is pressed again */
  private walkSwapped = false;
  /** the player's pace; undefined on a page that offers none (the 3D door), which keeps the brisk one */
  private pace: WalkPace | undefined;
  /** whether the figure as it shows has a calm walk drawn: one that has none goes the brisk way */
  private calmDrawn: () => boolean = () => true;
  /** whether a wolf hunts her: then the fast gait of the calm way is the run */
  private isHunted: () => boolean = () => false;
  private walkCueHandlers = new Set<(cue: string) => void>();
  private handlers = new Set<(b: Button) => boolean | void>();
  private upHandlers = new Set<(b: Button) => void>();

  /** the device of the last input; before any, the kind of screen */
  private lastHand: Hand = window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keys';
  private handHandlers = new Set<() => void>();

  /** whether the stick's last frame went at the fast gait: the run's hysteresis (walkfeel.ts `stickGait`) */
  private running = false;
  /** `old` keeps the walk as it was before #641 (the 400 ms hold); the standard follows the push (walkfeel.ts) */
  readonly mode: WalkMode;

  constructor(mode: WalkMode = walkMode(window.location?.search ?? '')) {
    this.mode = mode;
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
    window.addEventListener('pointerdown', (e) => {
      // a mouse goes with either: it changes nothing
      if (e.pointerType === 'touch') this.takeUp('touch');
    }, true);
    window.addEventListener('blur', () => {
      this.held = [];
      this.stick = null;
      this.pushedAt = null;
      this.running = false;
      this.shift = false;
      // the page hears no key rise while it is away: a button held is let go here, as a touch the phone takes away is
      const down = [...this.down];
      this.down.clear();
      for (const button of down) this.release(button);
    });
  }

  get hand(): Hand {
    return this.lastHand;
  }

  /** The key that acts, by the name it has on the device in hand: every line that tells the player to press it asks here. */
  get actKey(): string {
    return ACT_KEY[this.lastHand];
  }

  /** Hears when the player goes from the keys to the screen or back. */
  onHandChange(fn: () => void): void {
    this.handHandlers.add(fn);
  }

  private takeUp(hand: Hand): void {
    if (hand === this.lastHand) return;
    this.lastHand = hand;
    for (const fn of this.handHandlers) fn();
  }

  /** The direction being held right now, if any: the stick's leading axis, or the last key pressed. */
  direction(): Dir | null {
    if (this.paused) return null;
    if (this.stick) {
      const [x, y] = this.stick;
      if (x === 0 && y === 0) return null;
      return Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
    }
    return this.held[this.held.length - 1] ?? null;
  }

  /**
   * The walk's input: the stick as it is, or the held keys as eight directions, a diagonal as long as a straight
   * line (NEXT 22 a). Opposite keys cancel. A length of 1 is full speed.
   */
  vector(): [number, number] {
    if (this.paused) return [0, 0];
    if (this.stick) return [this.stick[0], this.stick[1]];
    const on = (d: Dir) => (this.held.includes(d) ? 1 : 0);
    const x = on('right') - on('left');
    const y = on('down') - on('up');
    const length = Math.hypot(x, y);
    return length === 0 ? [0, 0] : [x / length, y / length];
  }

  /**
   * What the hands ask of this frame in the standard walk (walkfeel.ts): the unit direction, the gait, and the share of the
   * gait's pace. The stick picks by tilt. In the calm way (`WalkPace`) a direction alone is the slow walk on both.
   */
  ask(): Ask {
    const none: Ask = { dir: [0, 0], share: 0, gait: 'walk' };
    if (this.paused) return none;
    if (this.stick) {
      const length = Math.hypot(this.stick[0], this.stick[1]);
      if (length === 0) {
        this.running = false;
        return none;
      }
      const calm = this.calm;
      const fast = this.fast(calm);
      const { gait, share } = stickGait(length, this.running, this.sneaking, this.shift, fast, calm);
      this.running = gait === fast;
      return { dir: [this.stick[0] / length, this.stick[1] / length], share, gait };
    }
    this.running = false;
    const [x, y] = this.vector();
    if (x === 0 && y === 0) return none;
    return { dir: [x, y], share: 1, gait: this.keyGait() };
  }

  /** The phone's stick: a vector of length 0 to 1, or null when the finger lifts. */
  setStick(v: readonly [number, number] | null): void {
    if (this.paused) return;
    const pushing = v !== null && (v[0] !== 0 || v[1] !== 0);
    if (!pushing) this.pushedAt = null;
    else if (this.pushedAt === null) this.pushedAt = performance.now();
    this.stick = v ? [v[0], v[1]] : null;
  }

  /** The sneak toggle: on, every step is a sneak until it is turned off (a thumb is busy steering). */
  setSneak(on: boolean): void {
    if (this.paused) return;
    this.sneaking = on;
  }

  /** Stops every game control while a modal outside the ordinary window stack has the screen. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) return;
    this.held = [];
    this.stick = null;
    this.pushedAt = null;
    this.running = false;
    this.shift = false;
  }

  get sneak(): boolean {
    return this.sneaking;
  }

  /** The words of the HUD's cue while the walk key has swapped the walk, '' while it has not. */
  onWalkCue(fn: (cue: string) => void): void {
    this.walkCueHandlers.add(fn);
    fn(this.walkCue());
  }

  private walkCue(): string {
    return this.walkSwapped ? (this.offersCalm ? 'Brisk walk' : 'Slow walk') : '';
  }

  private tellWalk(): void {
    for (const fn of this.walkCueHandlers) fn(this.walkCue());
  }

  get walkPace(): WalkPace | undefined {
    return this.pace;
  }

  /** The player's pace (settings.ts). A new choice ends the walk key's swap. */
  setWalkPace(pace: WalkPace): void {
    if (pace === this.pace) return;
    this.pace = pace;
    this.walkSwapped = false;
    this.tellWalk();
  }

  /** Who answers whether the figure as it shows has a calm walk of its own (figure-base.ts `calmWalkDrawn`). */
  setCalmDrawn(fn: () => boolean): void {
    this.calmDrawn = fn;
  }

  /** Who answers whether she is hunted (the running session, main.ts). */
  setHunted(fn: () => boolean): void {
    this.isHunted = fn;
  }

  /** Whether the calm way can be had here: `?walk=old` keeps the walk as it was, and the figure needs its own sheets. */
  get canCalm(): boolean {
    return this.mode !== 'old' && this.calmDrawn();
  }

  /** The calm way is this player's own. */
  get offersCalm(): boolean {
    return this.pace === 'calm' && this.canCalm;
  }

  /** The calm way is on now. */
  private get calm(): boolean {
    return !this.walkSwapped && this.offersCalm;
  }

  /** What Shift and the stick pushed fully give. */
  private fast(calm = this.calm): Gait {
    return calm && !this.isHunted() ? 'walk' : 'run';
  }

  private keyGait(): Gait {
    if (this.sneaking) return 'sneak';
    if (this.shift) return this.fast();
    return this.easyGait();
  }

  /** The keys' walk with nothing asked but a direction. */
  private easyGait(): Gait {
    if (this.calm) return 'slow_walk';
    return this.walkSwapped && !this.offersCalm ? 'slow_walk' : 'walk';
  }

  /** What she walks through a door in: the pace she goes at in the room behind it (`roomWalk`), hurried when she came hurrying. */
  doorGait(): 'walk' | 'slow_walk' {
    return this.calm && !this.shift && !this.running ? 'slow_walk' : 'walk';
  }

  /**
   * The walk indoors, where nobody runs or sneaks: the input (its length the share of the pace) and the gait. In the calm way she walks calmly until Shift or a full push asks
   * her to hurry, and the stick fills the walk as it does outside; else the normal pace at the push's own length.
   */
  roomWalk(): { input: [number, number]; gait: 'walk' | 'slow_walk' } {
    const input = this.vector();
    const length = Math.hypot(input[0], input[1]);
    if (length === 0 || !this.calm) {
      this.running = false;
      return { input, gait: 'walk' };
    }
    if (!this.stick) {
      this.running = false;
      return { input, gait: this.shift ? 'walk' : 'slow_walk' };
    }
    const { gait, share } = stickGait(length, this.running, false, this.shift, 'walk', true);
    this.running = gait === 'walk';
    return { input: [(input[0] / length) * share, (input[1] / length) * share], gait: this.running ? 'walk' : 'slow_walk' };
  }

  /**
   * The gait of the step being taken: a sneak when the toggle is on, a run when the thumb has pushed the stick
   * for `RUN_HOLD_MS` (or Shift is down), a walk otherwise.
   */
  gait(now: number): Gait {
    if (this.paused) return 'walk';
    if (!this.stick) return this.keyGait();
    if (this.sneaking) return 'sneak';
    if (this.shift) return 'run';
    return this.pushedAt !== null && now - this.pushedAt >= RUN_HOLD_MS ? 'run' : 'walk';
  }

  onButton(fn: (b: Button) => boolean | void): void {
    this.handlers.add(fn);
  }

  /** A button's key or touch rose: the app routes it like a press, but only the world listens for it now. */
  onButtonUp(fn: (b: Button) => void): void {
    this.upHandlers.add(fn);
  }

  press(button: Button): void {
    if (this.paused) return;
    for (const fn of this.handlers) if (fn(button) === true) return;
  }

  release(button: Button): void {
    if (this.paused) return;
    for (const fn of this.upHandlers) fn(button);
  }

  private typing(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    // a slider takes the arrows and no letter: every other key still reaches the game, so Escape closes the window it is in
    if (t?.tagName === 'INPUT' && (t as HTMLInputElement).type === 'range') return e.code.startsWith('Arrow');
    // so does a list, but for Escape: it chooses by letters, arrows, Enter and Space
    if (t?.tagName === 'SELECT') return e.code !== 'Escape';
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  private keyDown(e: KeyboardEvent): void {
    // the game's own keys only, and not while a name is typed: a phone's keyboard on the screen sends keys too
    if ((KEY_DIR[e.code] || KEY_BUTTON[e.code]) && !this.typing(e)) this.takeUp('keys');
    if (this.paused) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.shift = true;
    if (this.typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === `Key${WALK_TOGGLE_KEY}`) {
      if (!e.repeat) {
        this.walkSwapped = !this.walkSwapped;
        this.tellWalk();
      }
      e.preventDefault();
      return;
    }
    const dir = KEY_DIR[e.code];
    if (dir) {
      e.preventDefault();
      if (!this.held.includes(dir)) this.held.push(dir);
      if (dir === 'up' || dir === 'down') this.press(dir);
      return;
    }
    const button = KEY_BUTTON[e.code];
    if (!button) return;
    // a held key is one press: its repeats are kept from the browser too, or they would click the button a new window has just put in focus
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    // Enter and Space on a focused button (or link, or summary) are its own click, but only
    // in the window on top: a HUD button clicked earlier must not swallow A
    const focused = document.activeElement as HTMLElement | null;
    if (clicksItself(focused, e.code)) {
      if (topWindow()?.contains(focused)) return;
      focused.blur();
    }
    e.preventDefault();
    this.down.add(button);
    this.press(button);
  }

  private keyUp(e: KeyboardEvent): void {
    const button = KEY_BUTTON[e.code];
    if (button) this.down.delete(button);
    if (this.paused) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.shift = false;
    const dir = KEY_DIR[e.code];
    if (dir) {
      this.held = this.held.filter((d) => d !== dir);
      return;
    }
    if (button) this.release(button);
  }
}
