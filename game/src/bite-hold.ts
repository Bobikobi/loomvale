/**
 * The wolf's bite as a hold, in time: it catches the arm the player throws up, holds it, lets go and comes down, and the player steps back out of it. Here are only the moments, the sounds that
 * fall on them and the rule for when it plays; the drawings of the two bodies come later and take a step's number as their frame, so another drawing changes no time. Pure: no Phaser. The kernel
 * decides the bite, as for the leap (bite-plan.ts): 0 is the jaws' contact, the tick of the kernel's `hurt`. Nothing plays it yet.
 */

/** One step of the hold: the part of the motion it belongs to and when it begins, ms from the contact. */
export interface HoldStep {
  part: HoldPart;
  at: number;
}

/** start: the player draws back. leap: the wolf is in the air. pull: it hangs on the arm and drags it down. hold: nobody moves. loose: the jaws open and it falls away. down: its front paws land. back: the player stands up straight again. */
export type HoldPart = 'start' | 'leap' | 'pull' | 'hold' | 'loose' | 'down' | 'back';

/** The steps in order. They are uneven on purpose: quick into the bite, a rest of 100 ms at its deepest, and out again in even paces of the wolf's hind paws. */
export const HOLD_STEPS: readonly HoldStep[] = [
  { part: 'start', at: -120 },
  { part: 'leap', at: -100 },
  { part: 'leap', at: -60 },
  { part: 'leap', at: -25 },
  { part: 'pull', at: 0 },
  { part: 'pull', at: 80 },
  { part: 'pull', at: 120 },
  { part: 'pull', at: 150 },
  { part: 'pull', at: 180 },
  { part: 'hold', at: 210 },
  { part: 'loose', at: 310 },
  { part: 'loose', at: 350 },
  { part: 'down', at: 390 },
  { part: 'back', at: 440 },
  { part: 'back', at: 490 },
];

/** From here on both bodies stand and their own idles go on, ms from the contact. */
export const HOLD_END_MS = 540;

/** When a part begins, ms from the contact. */
export function holdPartAt(part: HoldPart): number {
  return HOLD_STEPS.find((s) => s.part === part)!.at;
}

/** The hold is begun at this moment or not at all: a player who lets go of the key later gets the bite of a walking one. */
export const HOLD_FROM_MS = holdPartAt('start');

/** The step on screen `t` ms from the contact, as its number; undefined before the hold begins and once both stand. */
export function holdStepAt(t: number): number | undefined {
  if (t < HOLD_FROM_MS || t >= HOLD_END_MS) return undefined;
  let i = 0;
  while (i + 1 < HOLD_STEPS.length && HOLD_STEPS[i + 1]!.at <= t) i++;
  return i;
}

/** The sounds of the bite and their moments, ms from the contact: the jaws shut on the kernel's own tick, and the paws thud where the wolf comes down (in the leap that lets go at once it lands far sooner). */
export const HOLD_SOUNDS = { snap: 0, thud: holdPartAt('down') } as const;

/** What the hold asks of the moment it would begin in. */
export interface HoldAsk {
  /** a key that moves the player is held, or the body still travels */
  walking: boolean;
  /** the wolf comes from the side, on the row of the player's feet: from above or below there is no such bite */
  beside: boolean;
  /** the body does something of its own: falls, jumps, strikes, throws, lifts, carries a large stone overhead */
  busy: boolean;
  /** the player asked for less motion */
  still: boolean;
  /** the wolf keeps its den and never leaves its place, so it does not leap either */
  den: boolean;
  /** the pair is drawn for the body on screen: its race, its look and what it wears */
  drawn: boolean;
}

/** Whether the bite is drawn as a hold. A player who walks on is never held (DECISIONS 2026-12-23, a wolf's bite plays the hit clip): the walk goes on, with the flinch, the tint and the shake of today. */
export function mayHold(ask: HoldAsk): boolean {
  return ask.beside && ask.drawn && !ask.walking && !ask.busy && !ask.still && !ask.den;
}

/**
 * Whether a hold under way goes on `t` ms from the contact. Whatever the player does ends it in that frame (a step, a turn, a jump, a dodge, a blow), so it never takes the keys away. It ends too when
 * nothing was bitten: `hurt` is true once the kernel told the bite, false once a report made after the contact came back without it, and undefined until then. A frame draws the wolves before it makes
 * its report, so at the contact the answer is still on its way, and a slow frame must not drop a bite that lands.
 */
export function holdGoesOn(t: number, acted: boolean, hurt: boolean | undefined): boolean {
  return !acted && t < HOLD_END_MS && (t < 0 || hurt !== false);
}
