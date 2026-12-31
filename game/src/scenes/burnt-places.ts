import * as Phaser from 'phaser';
import { burntPlacesAt, burntStage, groundKey, ownFireTakesWood, type Bundle, type BurntStage, type PublicState } from '@game/kernel';
import { type AirSource } from '../air-core';
import { RICH, T } from '../config';
import { type EffectLayer } from '../effect-layer';
import { CAMPFIRE_SPLIT, COLD_LOGS_FRAME, EFFECTS } from '../effects';
import { fireSpot } from '../fires';
import { litInPainted } from '../idle-air';
import { kitImage, retex } from '../kitart';
import { ASH_WISP } from '../painted-air';
import { windSample, type WindAt } from '../wind-field';

type Stage = Exclude<BurntStage, 'gone'>;
/** The drawn stages after the black logs. `see`: how much of the ground shows through is what seats the thin ash and the stain in it; whole, the stain reads as a hole. */
const LOOK = {
  heap: { ref: 'core/base-kit:props/burnt_heap', see: 1 },
  thin: { ref: 'core/base-kit:props/burnt_thin', see: 0.75 },
  patch: { ref: 'core/base-kit:props/burnt_patch', see: 0.45 },
} as const;
/** Wet ash is darker. */
const WET = 0xb4aea6;
/** How far over the site's foot row the middle of every drawn stage lies, world units: the heap's own middle, so the place does not wander as it wears away. */
const MIDDLE = 3;
/** The black logs keep the size of the fire that burned there. */
const LOGS = 0.88;

type Site = { img: Phaser.GameObjects.Image; stage: Stage; wet: boolean; air: AirSource };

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
    for (const { at, since } of places ?? []) {
      const key = groundKey(at);
      const stage = burntStage(this.bundle, since, tick);
      if (key === ownKey || stage === 'gone') continue;
      want.add(key);
      const wet = rain > 0.2 && (stage === 'heap' || stage === 'thin');
      let site = this.shown.get(key);
      if (!site) {
        const { x, bottom } = fireSpot(at, T);
        const img = stage === 'logs' ? this.logs(x, bottom - 1) : kitImage(this.scene, x, bottom - 1 - MIDDLE, LOOK[stage].ref);
        const air: AirSource = { key: `ash:${key}`, x, y: bottom - 2, ground: bottom, spec: ASH_WISP, rate: { every: 1700, cap: 1 }, emitting: true };
        site = { img, stage, wet: false, air };
        this.shown.set(key, site);
        this.dress(site, stage, wet);
      } else if (site.stage !== stage || site.wet !== wet) {
        if (site.stage === 'logs' && stage !== 'logs') {
          site.img.destroy();
          site.img = kitImage(this.scene, site.air.x, site.air.ground - 1 - MIDDLE, LOOK[stage].ref);
        }
        this.dress(site, stage, wet);
      }
      if (RICH.motion && wind && (stage === 'heap' || stage === 'thin') && rain < 0.5) {
        const gust = wind.windAtWorld(site.air.x, site.air.y, this.wind);
        if (gust.strength > 0.65) {
          site.air.drift = gust.x * 12;
          this.wisps.push(site.air);
        }
      }
    }
    for (const [key, { img }] of this.shown) {
      if (want.has(key)) continue;
      img.destroy();
      this.shown.delete(key);
    }
  }

  destroy(): void {
    for (const { img } of this.shown.values()) img.destroy();
    this.shown.clear();
    this.wisps.length = 0;
  }

  private logs(x: number, y: number): Phaser.GameObjects.Image {
    const cold = this.effects.has('campfire') ? this.effects.campfireSheet(true) : undefined;
    if (cold && this.scene.textures.get(cold).has(COLD_LOGS_FRAME)) {
      const { frame: [w, h], pivot: [px, py] } = EFFECTS.campfire;
      const row = CAMPFIRE_SPLIT.row;
      const img = this.scene.add.image(x, y, cold, COLD_LOGS_FRAME)
        .setOrigin(px / w, py / h).setCrop(0, row, w, h - row).setDepth(y);
      litInPainted(img);
      return img;
    }
    return kitImage(this.scene, x, y, 'core/base-kit:props/campfire_unlit').setOrigin(0.5, 1).setDepth(y);
  }

  private dress(site: Site, stage: Stage, wet: boolean): void {
    const { img } = site;
    site.stage = stage;
    site.wet = wet;
    if (stage === 'logs') {
      img.setScale(this.effects.scale * LOGS);
      return;
    }
    const look = LOOK[stage];
    // it lies on the ground: a walker's feet are over it from every side
    retex(img, look.ref).setOrigin(0.5, 0.5).setAlpha(look.see).setDepth(this.flat);
    if (wet) img.setTint(WET);
    else img.clearTint();
  }
}
