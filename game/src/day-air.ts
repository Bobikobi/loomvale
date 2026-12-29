/**
 * The air over the player now, for whichever door is open: one object the readers share. It is filled on the scene's own slow beat; the
 * region's dials are read from its card once and kept, so a beat makes nothing new.
 */
import { cardAt, dayOf, skyNumber, worldSky, type Bundle, type State } from '@game/kernel';
import type { RegionCardDef, WeatherName } from '@game/schema';

import { airCard, calmWindAt, coldOf, fallsOf, FULL_RAIN, newSteadyAir, rainAnswer, rainNow, rainWindInto, spellsOf, steadyAir, steadyCard, type AirCard, type RainWind, type SkyDay, type Spell, type SteadyAir, type SteadyCard, warmOf } from './air';
import type { WindWeather } from './wind-field';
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

/** How many looks back over the last hour a window's mist is read from. */
const LOOKS = 8;

export class DayAir {
  /** the air as the last `read` left it */
  readonly now: SteadyAir = newSteadyAir();
  /**
   * The day's wind strength as the last `read` left it (0 still, 1 the valley's gust as drawn): the day's own wind, its rain's, or a storm's as far as its
   * dark has come. 0 on a map whose cards write no `air`. The wind's sound reads it.
   */
  windStrength = 0;
  /**
   * The same wind for what is drawn, one number with its side: over 0 it blows the valley's way (to the right), under 0 to the left. It is 1 on every day without rain, so a dry day is drawn as it
   * always was, never under that strength in a rain but where it passes through 0 to change side, and a storm's whole strength at its darkest.
   */
  windPush = 1;
  readonly wind: WindWeather = { strength: 0, direction: 0, gustiness: 0 };
  private readonly rainWind: RainWind = { strength: 0, turn: 0 };
  /** today's and tomorrow's words and draws, kept for the day */
  private winds?: { day: number; sky: number | undefined; word: WeatherName | undefined; region: RegionCardDef | undefined; today: SkyDay; tomorrow: SkyDay; card: AirCard; ahead: readonly Spell[] };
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

  private readonly before: SteadyAir = newSteadyAir();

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
    this.readWind(s, day, sky == null);
    return this.now;
  }

  /**
   * How much mist a window with a fire behind it has now, 0 to 1, after `read` for the same moment: how cold it is outside, by how hard it rained over the last hour of the valley's clock. A rain that
   * comes gathers it over an hour and one that leaves lets it go over an hour; nothing is kept, so a reload finds the same window. The hour is a measured one (decisions/2026-12-28-mist-on-a-warm-rooms-window.md).
   * `sun`: the sun's height (air.ts `sunOf`); `held`: a still or a test holds the rain, and the mist is whole under it.
   */
  misted(s: UnderSky, sun: number, season: number, held: boolean): number {
    const card = this.airOf(this.region);
    if (this.word !== 'rain' || !card) return 0;
    // each look weighs the cold its own rain brought: by the rain of this moment alone, a spring night's mist would go with the last drops and not over its hour
    const wet = (rain: number) => coldOf(warmOf(card, sun, this.now.light, rain), season) * rainAnswer(rain);
    if (wet(1) <= 0) return 0;
    if (held || !this.plan) return wet(this.now.rain);
    const length = this.b.params.day_length_ms;
    const at = s.tick - this.plan.day * length;
    let fell = 0;
    for (let i = 0; i < LOOKS; i++) {
      this.before.rain = 0;
      rainNow(this.plan.spells, card, this.plan.draw, at - ((i + 0.5) / LOOKS) * (length / 24), length, this.before);
      fell += wet(this.before.rain) / LOOKS;
    }
    return fell;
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

  /** `moving`: the day's own rain and not a held one, which stands without a front, so a still of it is drawn as it was. */
  private readWind(s: UnderSky, day: number, moving: boolean): void {
    this.windStrength = 0;
    this.windPush = 1;
    this.wind.strength = this.wind.direction = this.wind.gustiness = 0;
    const card = this.airOf(this.region);
    if (!card) return;
    const { sky } = s.state;
    let kept = this.winds;
    if (!kept || kept.day !== day || kept.sky !== sky || kept.word !== this.word || kept.card !== card || kept.region !== this.region) {
      const today = worldSky(this.b, s.state, 0, 0, day);
      const [x = 0, y = 0] = s.pos;
      // the word is her own region's, the rain she will stand in; the draw is the map's, as today's plan has it
      const tomorrow = { word: worldSky(this.b, s.state, x, y, day + 1).word, draw: worldSky(this.b, s.state, 0, 0, day + 1).draw };
      this.winds = kept = { day, sky, region: this.region, word: this.word, today: { word: this.word ?? today.word, draw: today.draw }, tomorrow: { word: tomorrow.word, draw: tomorrow.draw }, card, ahead: spellsOf(tomorrow, card, this.b.params.day_length_ms) };
    }
    const length = this.b.params.day_length_ms;
    const at = s.tick - day * length;
    const rain = this.rainWind;
    rain.strength = rain.turn = 0;
    if (moving) {
      if (this.word === 'rain' && this.plan) rainWindInto(rain, this.plan.spells, this.plan.draw, card, at, length);
      // the wind of a rain that begins as the day turns is up before it
      rainWindInto(rain, kept.ahead, kept.tomorrow.draw, card, at - length, length);
    }
    const blown = Math.max(rain.strength, card['wind.storm'] * this.now.gloom);
    this.windStrength = Math.max(calmWindAt(card, kept.today, kept.tomorrow, at, length), blown);
    this.windPush = Math.max(1, blown) * (1 - 2 * rain.turn);
    this.wind.strength = Math.max(1, blown);
    this.wind.direction = card['wind.from'] + (Math.PI - 2 * card['wind.from']) * rain.turn;
    this.wind.gustiness = card['wind.gust'];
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
