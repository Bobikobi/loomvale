/**
 * The air over the player now, for whichever door is open: one object the readers share. It is filled on the scene's own slow beat; the
 * region's dials are read from its card once and kept, so a beat makes nothing new.
 */
import { cardAt, dayOf, skyNumber, worldSky, type Bundle, type State } from '@game/kernel';
import type { RegionCardDef, WeatherName } from '@game/schema';

import { airCard, calmWindAt, fallsOf, FULL_RAIN, newSteadyAir, rainNow, spellsOf, steadyAir, steadyCard, type AirCard, type SkyDay, type Spell, type SteadyAir, type SteadyCard } from './air';
import { wholeDay, type Fall } from './wet-core';

const NO_FALLS: readonly Fall[] = [];

/** What the air is asked for: where the player stands, the tick, and the day's word. */
export interface UnderSky {
  readonly tick: number;
  readonly pos: readonly number[];
  sky(): WeatherName | undefined;
  /** the number of the player's day 0 in the world's sky: with the day it gives the draw that plans the rain, the same for every player */
  readonly state: Pick<State, 'sky'>;
}

export class DayAir {
  /** the air as the last `read` left it */
  readonly now: SteadyAir = newSteadyAir();
  /**
   * The day's wind strength as the last `read` left it (0 still, 1 the valley's gust as drawn): the day's own wind, or a storm's as far as its dark
   * has come. 0 on a map whose cards write no `air`. Only the wind's sound reads it; what is drawn leans by the light table's one wind.
   */
  windStrength = 0;
  /** today's and tomorrow's words and draws, kept for the day */
  private winds?: { day: number; sky: number | undefined; word: WeatherName | undefined; today: SkyDay; tomorrow: SkyDay };
  /** the region card the player stands under */
  region: RegionCardDef | undefined;
  /** the day's word, the picked one when a still or a test holds it */
  word: WeatherName | undefined;
  /** the share the hour's banks have: the region's on a day of fog, 1 on any other */
  fogLook = 1;
  private readonly cards = new Map<RegionCardDef | undefined, SteadyCard>();
  /** the whole cards, for the rain's plan; none on a map whose cards write no `air` */
  private readonly airs = new Map<RegionCardDef | undefined, AirCard | undefined>();
  /** the rain of the days the wet ground asked for */
  private readonly falls = new Map<string, readonly Fall[]>();
  /** the plan of the last rain day read, and what it was made from */
  private plan?: { day: number; sky: number | undefined; card: AirCard; draw: number; spells: readonly Spell[] };

  constructor(private readonly b: Bundle) {}

  /** Reads the air at the player's place and tick into `now`. `sky` and `cloud` are what a still or a test holds; a held rain is the approved one (`FULL_RAIN`), so a picture of it does not depend on the hour. */
  read(s: UnderSky, sky?: WeatherName | null, cloud?: number | null, gloom?: number | null): SteadyAir {
    this.region = cardAt(this.b, s.pos[0]!, s.pos[1]!);
    this.word = sky ?? s.sky();
    const card = this.cardOf(this.region);
    this.fogLook = this.word === 'fog' ? card['look.fog'] : 1;
    const day = dayOf(this.b, s.tick);
    steadyAir(this.word, day, card, this.now, cloud ?? undefined);
    if (this.word === 'rain' && sky == null) this.moveRain(s, day);
    // a storm held for a measure: its dark, and its rain up from the approved one to the downpour that comes with it
    if (this.word === 'rain' && gloom != null) {
      this.now.gloom = gloom;
      this.now.rain = card['look.rain'] * (FULL_RAIN + (1 - FULL_RAIN) * gloom);
    }
    this.windStrength = this.windOf(s, day);
    return this.now;
  }

  private moveRain(s: UnderSky, day: number): void {
    const card = this.airOf(this.region);
    if (!card) return;
    const length = this.b.params.day_length_ms;
    const { sky } = s.state;
    let plan = this.plan;
    if (!plan || plan.day !== day || plan.sky !== sky || plan.card !== card) {
      // one draw for the whole map: the same front passes over every region it rains in, so a step across a border does not jump into another rain
      const { draw } = worldSky(this.b, s.state, 0, 0, day);
      this.plan = plan = { day, sky, card, draw, spells: spellsOf({ word: 'rain', draw }, card, length) };
    }
    rainNow(plan.spells, card, plan.draw, s.tick - day * length, length, this.now);
  }

  private windOf(s: UnderSky, day: number): number {
    const card = this.airOf(this.region);
    if (!card) return 0;
    const { sky } = s.state;
    let kept = this.winds;
    if (!kept || kept.day !== day || kept.sky !== sky || kept.word !== this.word) {
      const today = worldSky(this.b, s.state, 0, 0, day);
      const tomorrow = worldSky(this.b, s.state, 0, 0, day + 1);
      this.winds = kept = { day, sky, word: this.word, today: { word: this.word ?? today.word, draw: today.draw }, tomorrow: { word: tomorrow.word, draw: tomorrow.draw } };
    }
    const length = this.b.params.day_length_ms;
    return Math.max(calmWindAt(card, kept.today, kept.tomorrow, s.tick - day * length, length), card['wind.storm'] * this.now.gloom);
  }

  private airOf(own: RegionCardDef | undefined): AirCard | undefined {
    if (!this.airs.has(own)) {
      const { card: id, cards } = this.b.map;
      const base = cards?.find((c) => c.id === id);
      this.airs.set(own, base?.air ? airCard(base, own) : undefined);
    }
    return this.airs.get(own);
  }

  /**
   * The world's word for any day over a tile, worked out here from what every client holds, so a guest and an account, and two players, read the same days back and stand on the same ground.
   * Undefined on a day from before the world had one sky: only the player's own key told that weather.
   */
  wordOn(day: number, x: number, y: number, state: Pick<State, 'sky'>): WeatherName | undefined {
    return skyNumber(state, day) < 0 ? undefined : worldSky(this.b, state, x, y, day).word;
  }

  /**
   * The rain of a day over a tile, by its region's dials and the day's draw, for the wet ground (wet-core.ts): the course `read` gives there on that day. `held`: a sky held for a still or a
   * test rains the day through, as `read` has it. The same list for the same day, word and region.
   */
  fallsOn(day: number, word: WeatherName, x: number, y: number, state: Pick<State, 'sky'>, held = false): readonly Fall[] {
    if (word !== 'rain') return NO_FALLS;
    const own = cardAt(this.b, x, y);
    const length = this.b.params.day_length_ms;
    const card = held ? undefined : this.airOf(own);
    const key = `${own?.id}:${card ? `${day}:${state.sky}` : 'held'}`;
    let falls = this.falls.get(key);
    if (!falls) {
      // the days a run of rain is read over, of every region of a land, are far fewer
      if (this.falls.size > 256) this.falls.clear();
      falls = card ? fallsOf({ word, draw: worldSky(this.b, state, 0, 0, day).draw }, card, length) : wholeDay(this.cardOf(own)['look.rain'], length);
      this.falls.set(key, falls);
    }
    return falls;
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
