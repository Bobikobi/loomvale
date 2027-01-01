import * as Phaser from 'phaser';
import { burntPlacesAt, burntStage, DEFAULT_LOG_LIES, groundKey, ownFireTakesWood, type Bundle, type BurntStage, type PublicState } from '@game/kernel';
import { type AirSource } from '../air-core';
import { RICH, T } from '../config';
import { type EffectLayer } from '../effect-layer';
import { OWN_FIRE_FIT, fireSpot } from '../fires';
import { litInPainted } from '../idle-air';
import { kitImage } from '../kitart';
import { ASH_WISP } from '../painted-air';
import { windSample, type WindAt } from '../wind-field';
import { COLD_WOOD, drawFireLies, logLiesKey } from './piles';

type Stage = Exclude<BurntStage, 'gone'>;
/** The drawn stages after the black logs. `see`: how much of the ground shows through is what seats the thin ash and the stain in it; whole, the stain reads as a hole. */
const LOOK = {
  heap: { ref: 'core/base-kit:props/burnt_heap', see: 1 },
  thin: { ref: 'core/base-kit:props/burnt_thin', see: 0.8 },
  patch: { ref: 'core/base-kit:props/burnt_patch', see: 0.45 },
} as const;
/** Wet ash is darker. */
const WET = 0xb4aea6;
/** How far over the site's foot row the middle of every drawn stage lies, world units: the heap's own middle, so the place does not wander as it wears away. */
const MIDDLE = 2;

type Site = { images: Phaser.GameObjects.Image[]; key: string; stage: Stage; wet: boolean; air: AirSource };

/** One still per site. The latest fire already draws its own black logs and smoke. */
export class BurntPlaces {
  private readonly shown = new Map<string, Site>();
  private readonly wind = windSample();
  readonly wisps: AirSource[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly effects: EffectLayer, private readonly bundle: Bundle, private readonly flat: number) {}

  refresh(state: PublicState, tick: number, rain: number, wind?: { windAtWorld: WindAt }): void {
    const places = burntPlacesAt(this.bundle, state, tick);
    if (!places?.length && !this.shown.size) return;
    const own = state.player.own;
    const ownKey = own && ownFireTakesWood(this.bundle, state, tick) ? groundKey(own.at) : undefined;
    const want = new Set<string>();
    this.wisps.length = 0;
    for (const { at, since, lie } of places ?? []) {
      const key = groundKey(at);
      const stage = burntStage(this.bundle, since, tick);
      if (key === ownKey || stage === 'gone') continue;
      want.add(key);
      const wet = rain > 0.2 && (stage === 'heap' || stage === 'thin');
      let site = this.shown.get(key);
      const picture = `${since}:${logLiesKey(lie)}`;
      if (!site || site.key !== picture || site.stage !== stage) {
        for (const image of site?.images ?? []) image.destroy();
        const { x, bottom, depth } = fireSpot(at, T, lie);
        const images = stage === 'logs'
          ? drawFireLies((n, lx, ly, depth, _ring, turn) => this.effects.laidLogs(n, lx, ly, depth, OWN_FIRE_FIT, turn),
            at, lie ?? DEFAULT_LOG_LIES, depth + 0.01)
          : [kitImage(this.scene, x, bottom - 1 - MIDDLE, LOOK[stage].ref)];
        const air: AirSource = { key: `${key}/ash`, x, y: bottom - 2, ground: bottom, spec: ASH_WISP, rate: { every: 1700, cap: 1 }, emitting: true };
        site = { images, key: picture, stage, wet, air };
        this.shown.set(key, site);
        this.dress(site, wet);
      } else if (site.wet !== wet) {
        this.dress(site, wet);
      }
      if (RICH.motion && wind && (stage === 'heap' || stage === 'thin') && rain < 0.5) {
        const gust = wind.windAtWorld(site.air.x, site.air.y, this.wind);
        if (gust.strength > 0.65) {
          site.air.drift = gust.x * 12;
          this.wisps.push(site.air);
        }
      }
    }
    for (const [key, { images }] of this.shown) {
      if (want.has(key)) continue;
      for (const image of images) image.destroy();
      this.shown.delete(key);
    }
  }

  destroy(): void {
    for (const { images } of this.shown.values()) for (const image of images) image.destroy();
    this.shown.clear();
    this.wisps.length = 0;
  }

  private dress(site: Site, wet: boolean): void {
    const { images, stage } = site;
    site.wet = wet;
    if (stage === 'logs') {
      for (const image of images) litInPainted(image.setTint(COLD_WOOD));
      return;
    }
    const img = images[0]!;
    img.setOrigin(0.5, 0.5).setAlpha(LOOK[stage].see).setDepth(this.flat);
    if (wet) img.setTint(WET);
    else img.clearTint();
  }
}
