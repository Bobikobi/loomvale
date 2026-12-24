/**
 * The air over the player now, for whichever door is open: one object the readers share. It is filled on the scene's own slow beat; the
 * region's dials are read from its card once and kept, so a beat makes nothing new.
 */
import { cardAt, dayOf, type Bundle } from '@game/kernel';
import type { RegionCardDef, WeatherName } from '@game/schema';

import { newSteadyAir, steadyAir, steadyCard, type SteadyAir, type SteadyCard } from './air';

/** What the air is asked for: where the player stands, the tick, and the day's word. */
export interface UnderSky {
  readonly tick: number;
  readonly pos: readonly number[];
  sky(): WeatherName | undefined;
}

export class DayAir {
  /** the air as the last `read` left it */
  readonly now: SteadyAir = newSteadyAir();
  /** the region card the player stands under */
  region: RegionCardDef | undefined;
  /** the day's word, the picked one when a still or a test holds it */
  word: WeatherName | undefined;
  /** the share the hour's banks have: the region's on a day of fog, 1 on any other */
  fogLook = 1;
  private readonly cards = new Map<RegionCardDef | undefined, SteadyCard>();

  constructor(private readonly b: Bundle) {}

  /** Reads the air at the player's place and tick into `now`. `sky` and `cloud` are what a still or a test holds. */
  read(s: UnderSky, sky?: WeatherName | null, cloud?: number | null): SteadyAir {
    this.region = cardAt(this.b, s.pos[0]!, s.pos[1]!);
    this.word = sky ?? s.sky();
    const card = this.cardOf(this.region);
    this.fogLook = this.word === 'fog' ? card['look.fog'] : 1;
    return steadyAir(this.word, dayOf(this.b, s.tick), card, this.now, cloud ?? undefined);
  }

  /** The rain a day's word brings over a tile, by its region's dials: what `now.rain` is there on such a day (the wet ground asks it of days gone by). */
  rainOf(word: WeatherName, x: number, y: number): number {
    return word === 'rain' ? this.cardOf(cardAt(this.b, x, y))['look.rain'] : 0;
  }

  private cardOf(own: RegionCardDef | undefined): SteadyCard {
    let card = this.cards.get(own);
    if (!card) {
      const { card: id, cards } = this.b.map;
      card = steadyCard(cards?.find((c) => c.id === id), own);
      this.cards.set(own, card);
    }
    return card;
  }
}
