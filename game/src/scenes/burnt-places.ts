import * as Phaser from 'phaser';
import { burntPlacesAt, burntStage, groundKey, ownFireTakesWood, type Bundle, type BurntStage, type PublicState } from '@game/kernel';
import { type AirSource } from '../air-core';
import { RICH, T } from '../config';
import { type EffectLayer } from '../effect-layer';
import { CAMPFIRE_SPLIT, COLD_LOGS_FRAME, EFFECTS } from '../effects';
import { fireSpot } from '../fires';
import { litInPainted } from '../idle-air';
import { kitImage } from '../kitart';
import { ASH_WISP } from '../painted-air';
import { windSample, type WindAt } from '../wind-field';

type Stage = Exclude<BurntStage, 'gone'>;
const LOOK = {
  logs: { width: 0.88, height: 0.88, dry: 0xffffff, wet: 0xffffff },
  heap: { width: 0.76, height: 0.51, dry: 0xb8b4ab, wet: 0xd3d1cb },
  thin: { width: 0.64, height: 0.29, dry: 0xa39e94, wet: 0xc5c2bb },
  patch: { width: 0.72, height: 0.16, dry: 0x483931, wet: 0x483931 },
} as const;

/** One still per site. The latest fire already draws its own black logs and smoke. */
export class BurntPlaces {
  private readonly shown = new Map<string, { img: Phaser.GameObjects.Image; stage: Stage; wet: boolean; air: AirSource }>();
  private readonly wind = windSample();
  readonly wisps: AirSource[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly effects: EffectLayer, private readonly bundle: Bundle) {}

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
        const img = this.image(x, bottom - 1);
        const air: AirSource = { key: `ash:${key}`, x, y: bottom - 2, ground: bottom, spec: ASH_WISP, rate: { every: 1700, cap: 1 }, emitting: true };
        site = { img, stage, wet, air };
        this.shown.set(key, site);
        this.dress(img, stage, wet);
      } else if (site.stage !== stage || site.wet !== wet) {
        site.stage = stage;
        site.wet = wet;
        this.dress(site.img, stage, wet);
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

  private image(x: number, y: number): Phaser.GameObjects.Image {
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

  private dress(img: Phaser.GameObjects.Image, stage: Stage, wet: boolean): void {
    const look = LOOK[stage];
    img.setScale(this.effects.scale * look.width, this.effects.scale * look.height);
    if (stage === 'logs') img.clearTint();
    else img.setTint(wet ? look.wet : look.dry).setTintMode(Phaser.TintModes.FILL);
  }
}
