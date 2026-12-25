/**
 * Which music plays (DECISIONS.md, 2026-10-30 "Music: the sampled real instruments by default"; SOUND.md sections 4
 * and 5): the routine piece, or one piece for each state that asks for its own, read from the game's own signals.
 * Pure: the scenes hand in what they know and play what comes back.
 */
import { hpCap, isTownTile, type Bundle, type PublicState } from '@game/kernel';
import type { SongId } from './index';

/** The five pieces: the routine, and the four states that have their own music. */
export type MusicState = 'routine' | 'night' | 'hunting' | 'combat' | 'near-death';

/** What the game knows that decides the music. */
export interface MusicSignals {
  /** the hour is the night's (the scene's shade, as the night song always followed) */
  night: boolean;
  /** the player stands off the town's cobbles */
  outsideTown: boolean;
  /** something is attacking the player: the predator's hunt, or the fight with it */
  attacked: boolean;
  /** the player is on a hunt of their own; never, while the game has no such state */
  hunting: boolean;
  /** the health bar now and its top, in milli-points */
  hp: number;
  hpCap: number;
  /** the bar's low mark, in percent of its top (the kernel's `hp_low_pct`) */
  lowPct: number;
}

/**
 * The state the signals ask for, most pressing first: near death, then a fight, then a hunt, then night outside
 * the town; the routine when none of them holds, so a state that ends falls back to it. A bar at 0 is a fall,
 * which the fall's own scene plays, not near death.
 */
export function musicState(s: MusicSignals): MusicState {
  if (s.hp > 0 && s.lowPct > 0 && s.hp * 100 < s.hpCap * s.lowPct) return 'near-death';
  if (s.attacked) return 'combat';
  if (s.hunting) return 'hunting';
  if (s.night && s.outsideTown) return 'night';
  return 'routine';
}

/** How long the signals must ask for another state before the music changes. */
export const HOLD_MS = 1_000;

/**
 * The state the music is on, so a signal that goes on and off within a second (a step over the town's edge, a bar
 * at its low mark) changes nothing. The first state of a session is taken at once.
 */
export class MusicHold {
  private now: MusicState | undefined;
  /** since when another state than the music's has been asked for, whichever it was */
  private since: number | undefined;

  /** Call every frame with the state asked for and the scene's clock in ms: answers only when the music is to change. */
  take(asked: MusicState, ms: number): { from: MusicState | undefined; to: MusicState } | undefined {
    if (asked === this.now) {
      this.since = undefined;
      return undefined;
    }
    this.since ??= ms;
    const from = this.now;
    if (from !== undefined && ms - this.since < HOLD_MS) return undefined;
    this.now = asked;
    this.since = undefined;
    return { from, to: asked };
  }

  /** The state whose music plays now, held through a flicker; undefined before the first. */
  get playing(): MusicState | undefined {
    return this.now;
  }

  /** A new session: its first state is taken at once. */
  reset(): void {
    this.now = undefined;
    this.since = undefined;
  }
}

/** The longest any change of music takes: a crossfade, never a cut. */
export const CROSSFADE_MS = 2_000;
/** A fight comes in fast, still as a crossfade. */
export const COMBAT_IN_MS = 500;

/** How long the change from one state's music to the next takes, in ms. */
export function crossfadeMs(from: MusicState | undefined, to: MusicState): number {
  if (from === to) return 0;
  return to === 'combat' ? COMBAT_IN_MS : CROSSFADE_MS;
}

/** The song id each state plays under: the routine is the valley's tune, a fight takes the hunt's old place. */
export const SONG_OF: Readonly<Record<MusicState, SongId>> = {
  routine: 'valley',
  night: 'night',
  hunting: 'hunting',
  combat: 'chase',
  'near-death': 'near-death',
};

/**
 * The fight and the hunt, the one place their signals are read. A fight is the predator's hunt of the player
 * (`player.chase`, from its seeing the player to the player's safety), or the valley's fight with it: that one runs
 * on the scene's own copy of the state (fight-on.ts) and can start before the wolf has seen the player, so the scene
 * says so (`fighting`: the player is striking at it). The game has no state for a hunt of the player's own (a thrown stone, a snare and a carcass
 * are single acts), so that one is never on.
 */
export function danger(state: PublicState, fighting = false): { attacked: boolean; hunting: boolean } {
  // a save from before the hunt has no chase at all: absent is no hunt, as null is
  return { attacked: fighting || state.player.chase != null, hunting: false };
}

/** The signals of a session's state, with the night as the scene sees it. */
export function signalsOf(bundle: Bundle, state: PublicState, night: boolean, fighting = false): MusicSignals {
  const { attacked, hunting } = danger(state, fighting);
  return {
    night,
    outsideTown: !isTownTile(bundle, state.player.at),
    attacked,
    hunting,
    hp: state.player.hp,
    hpCap: hpCap(bundle, state),
    lowPct: bundle.params.hp_low_pct,
  };
}
