/** Which recording a moment asks for, where one kind of moment has several: what is built, what is eaten, a fire that takes or is fed, a lamp that is lit or put out. Pure: no audio, no Phaser. */
import { type Bundle, fireOf, type GameEvent, logMsOf, type PublicState } from '@game/kernel';
import type { SfxId } from './audio/sfx';

/** The one searchable that has a drawer; a heap of branches, a hollow log and a hollow tree have none. */
export const DESK_SPOT = 'core/maru-desk';

/** What a build or a mend is of: the camp's part or the restored place. */
export function builtOf(events: readonly GameEvent[]): string | undefined {
  for (const e of events) {
    if (e.e === 'build') return e.camp;
    if (e.e === 'restore') return e.restore;
  }
  return undefined;
}

export type HammerId = Extract<SfxId, 'hammer' | 'hammer-light' | 'mallet'>;
const HAMMERS: Readonly<Record<string, HammerId>> = {
  'core/storage-chest': 'hammer-light', 'core/campfire': 'hammer-light',
  'core/arch-way': 'mallet', 'core/work-stone': 'mallet',
};
/** Heavy boards take the hammer, small ones a light one, stone a mallet. */
export const hammerOf = (what: string | undefined): HammerId => (what !== undefined && HAMMERS[what]) || 'hammer';

const CRISP: ReadonlySet<string> = new Set(['core/berry', 'core/bellberry', 'ceosisrael/fig']);
const DRUNK: ReadonlySet<string> = new Set(['core/herb-tea', 'core/bellberry-broth', 'core/herb-stew']);
/** Solid food by its texture. A drink, a stew and what is no food (a bandage) have no recording and keep the sound they had. */
export function eatCue(b: Pick<Bundle, 'items'>, item: string): { sfx: SfxId; detune?: number } {
  if (b.items[item]?.kind !== 'food' || DRUNK.has(item)) return { sfx: 'pluck', detune: -400 };
  return { sfx: CRISP.has(item) ? 'eat-crisp' : 'eat-soft' };
}

/** Whether this `fire` event lit a fire that was out: it then burns one log and no more. A log on a burning one adds to what is left. */
export function tookFire(b: Bundle, s: PublicState, id: string, until: number): boolean {
  const lit = fireOf(s, id)?.lit;
  return lit === undefined || until - lit <= logMsOf(b, s, id);
}

/** A wolf that is out this near, in tiles: the files of a fight are asked for. */
export const FIGHT_NEAR = 12;

/** No lamp sounds again so soon after the last one, ms: a walk along the gate at night puts it out and lights it again and again. */
export const LAMP_GAP_MS = 20_000;
/** A game that opens in the night lights her lamp in its first frames: that is no lighting of it, ms. */
export const LAMP_SETTLE_MS = 1_000;

/** Her lamp, looked at once a frame: it sounds as it is lit and as it is put out, and not for a lamp already lit when the game opens, nor in a fall. */
export class LampSound {
  private was: boolean | undefined;
  private last = -Infinity;
  private from = 0;

  reset(): void {
    this.was = undefined;
  }

  /** Not asked while the game is paused; a fall forgets it (`reset`). */
  turned(lit: boolean, now: number): 'lamp-light' | 'lamp-out' | undefined {
    const { was } = this;
    this.was = lit;
    if (was === undefined) this.from = now;
    if (was === undefined || was === lit || now - this.from < LAMP_SETTLE_MS || now - this.last < LAMP_GAP_MS) return undefined;
    this.last = now;
    return lit ? 'lamp-light' : 'lamp-out';
  }
}
