/**
 * What the drawn animals sound like: which kinds have a voice, when each calls, and what is heard when it runs or lifts off. Every sound comes from where its animal is drawn. Pure: the world scene
 * feeds it four times a second with the animals in reach alone, and hands what it says to the sound. A voice is silent until its recording is approved (recorded.ts `VOICES`); that is one row there.
 */
import { DISTANCES, rowInto, type DistanceId } from './distance';
import { pickSpot, type Placed } from './nature-schedule';

export type WildVoice = 'sparrow' | 'sparrow-lift' | 'crow' | 'crow-lift' | 'roe' | 'roe-run' | 'hare-run' | 'hare-thump';

interface WildCard {
  /** Its call: the hours of the day it calls in, [from, to), and the least and the most seconds between two calls of the whole kind. */
  call?: { songbird?: true; voice: WildVoice; row: DistanceId; hours: readonly (readonly [number, number])[]; gap: readonly [number, number] };
  /** What is heard when it runs or lifts off, and the warning it gives as it goes. */
  flee: { voice: WildVoice; row: DistanceId; alarm?: WildVoice };
}

/** The trout has no row: a fish that rises is heard at its rings (plops.ts). */
export const WILD_CARDS: Readonly<Record<string, WildCard>> = {
  'core/sparrow': { call: { songbird: true, voice: 'sparrow', row: 'sparrow', hours: [[5, 20]], gap: [8, 25] }, flee: { voice: 'sparrow-lift', row: 'sparrow' } },
  'core/crow': { call: { songbird: true, voice: 'crow', row: 'crow', hours: [[6, 20]], gap: [20, 70] }, flee: { voice: 'crow-lift', row: 'wings' } },
  // a fawn calls at the two ends of the day
  'core/roe': { call: { voice: 'roe', row: 'roe', hours: [[5, 8], [18, 22]], gap: [60, 180] }, flee: { voice: 'roe-run', row: 'landing' } },
  'core/hare': { flee: { voice: 'hare-run', row: 'hare', alarm: 'hare-thump' } },
};
/** How far a kind is heard at all: an animal farther off is not looked at. */
export const wildReach = (kind: string): number => {
  const card = WILD_CARDS[kind];
  return card ? Math.max(DISTANCES[card.flee.row].gone, card.call ? DISTANCES[card.call.row].gone : 0) : 0;
};

/** At most so many calls of drawn animals inside `CALL_S` seconds, about as long as one lasts. */
export const CALLS_AT_ONCE = 2;
export const CALL_S = 2;
/** Animals of a kind that go together make one sound: another of them within this many seconds is silent. */
export const TOGETHER_S = 1.5;

/** An animal as it is drawn, in tiles, its body's middle. */
export interface HeardAnimal {
  kind: string;
  at: readonly [number, number];
}

export interface WildSound extends Placed {
  voice: WildVoice;
  row: DistanceId;
}

export interface WildLook {
  /** the scene's clock, s */
  now: number;
  /** the hour of the day, fractional */
  hour: number;
  at: readonly [number, number];
  /** the animals drawn within their kind's reach */
  near: readonly HeardAnimal[];
  /** those of them that took to flight since the last look */
  fled: readonly HeardAnimal[];
  /** a wolf near holds the calls silent, as the night's voices; what runs from it is still heard */
  wolf: boolean;
  /** The weather cue for ordinary bird calls only. */
  birdsRest?: boolean;
  /** she is in a house: only an animal heard through its walls is chosen to call */
  indoors?: boolean;
}

const LONGEST_LOOK_S = 1;

export class WildCalls {
  private readonly waits = new Map<string, number>();
  private readonly lifted = new Map<string, number>();
  private calls: number[] = [];
  private last: number | undefined;

  constructor(private readonly draw: () => number = Math.random) {}

  /** A load or a jump of the clock: every kind waits afresh. */
  reset(): void {
    this.waits.clear();
    this.lifted.clear();
    this.calls = [];
    this.last = undefined;
  }

  /** What is heard since the last look. */
  look({ now, hour, at, near, fled, wolf, birdsRest = false, indoors = false }: WildLook): WildSound[] {
    const passed = this.last === undefined || now < this.last ? 0 : Math.min(LONGEST_LOOK_S, now - this.last);
    this.last = now;
    const out: WildSound[] = [];
    for (const [kind, { call, flee }] of Object.entries(WILD_CARDS)) {
      const gone = this.nearest(fled, kind, at);
      if (gone && gone.tiles < rowInto(flee.row, indoors).gone && now - (this.lifted.get(kind) ?? -Infinity) >= TOGETHER_S) {
        this.lifted.set(kind, now);
        if (flee.alarm) out.push({ voice: flee.alarm, row: flee.row, ...gone });
        out.push({ voice: flee.voice, row: flee.row, ...gone });
      }
      if (!call) continue;
      if ((birdsRest && call.songbird) || !call.hours.some(([from, to]) => hour >= from && hour < to)) {
        this.waits.delete(kind);
        continue;
      }
      const wait = (this.waits.get(kind) ?? this.gap(call.gap)) - passed;
      this.waits.set(kind, wait);
      if (wait > 0) continue;
      this.waits.set(kind, this.gap(call.gap));
      this.calls = this.calls.filter((t) => now - t < CALL_S);
      if (wolf || this.calls.length >= CALLS_AT_ONCE) continue;
      const from = pickSpot(near.filter((a) => a.kind === kind).map((a) => ({ x: a.at[0] - 0.5, y: a.at[1] - 0.5 })), at, rowInto(call.row, indoors), this.draw());
      if (!from) continue;
      this.calls.push(now);
      out.push({ voice: call.voice, row: call.row, ...from });
    }
    return out;
  }

  private gap([least, most]: readonly [number, number]): number {
    return least + this.draw() * (most - least);
  }

  private nearest(animals: readonly HeardAnimal[], kind: string, at: readonly [number, number]): Placed | undefined {
    let best: Placed | undefined;
    for (const a of animals) {
      if (a.kind !== kind) continue;
      const dx = a.at[0] - at[0];
      const tiles = Math.hypot(dx, a.at[1] - at[1]);
      if (!best || tiles < best.tiles) best = { tiles, dx, at: a.at };
    }
    return best;
  }
}
