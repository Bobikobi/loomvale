/**
 * The scene half of the effects (effects.ts): the one layer every effect of the world plays through (VALLEY_EFFECTS.md).
 *
 * - The pack's sheets: lays a sheet's sprite on a spot at the rich scale, steps its frames by the scene's own clock and clears it when
 *   its last frame has shown. A sheet that did not load plays nothing, and the caller falls back to what it drew before (`has`).
 * - The code-drawn parts of a moment (`MOMENTS`): bursts of the scene's own pixel textures, the water's rings, the soft light of a
 *   success, and a struck body's white flash. Each burst texture and flight has one emitter, made the first time it is asked for.
 *
 * Display only: nothing here reads back into the kernel.
 */
import * as Phaser from 'phaser';
import { prepareFlameSheet } from './flame-sheets';
import {
  ART_PER_TILE, BURST_FLIGHT, CAMPFIRE_SPLIT, COLD_LOGS_FRAME, EFFECTS, EFFECT_IDS, LAY, MOMENTS, cellOf, charCampfireLogs, frameAt, laidCampfireLogs, originOf, sheetSize,
  type BurstStyle, type BurstTexture, type EffectDef, type EffectId, type MomentId, type Part, type Spawn,
} from './effects';
import { mirrorFlame, shapeColdFlame } from './flame-bend';
import { FlameCard } from './flame-card';
import { FlameOutline, flameWood, LIVE_FLAME, type FlameWood } from './flame-outline';
import { keptInPainted } from './idle-air';
import { SUCCESS_LIGHT } from './jolt';
import type { WaterRing } from './painted-bursts';
import { RING_TOTAL_MS, ringPixels, ringsAt } from './ring';

interface Live {
  def: EffectDef;
  spr: Phaser.GameObjects.Sprite;
  born: number;
}

interface Ring {
  g: Phaser.GameObjects.Graphics;
  born: number;
}

interface Flash {
  /** the body that was struck, and a white copy of it laid over it */
  of: Phaser.GameObjects.Sprite;
  copy: Phaser.GameObjects.Sprite;
  born: number;
  ms: number;
}

/** Where a moment's parts are laid: a spot of the world (units), the ground's own bits there, and the body on it (for a flash). */
export interface MomentSpot {
  x: number;
  y: number;
  /** the bits the ground under the spot throws (effects.ts `groundBits`), none on water */
  ground?: BurstTexture;
  /** the foot line its bits sort by, when a body in front of the spot must not hide them; the spot's own when left out */
  row?: number;
  /** the figure standing on the spot, for a `flash` */
  body?: Phaser.GameObjects.Sprite;
}

export interface LayerDepths {
  /** over the world: sparks, chips, the ground's bits a moment throws, lights, the pack's sheets (a body hides what lies under it at its feet) */
  fx: number;
  /** on the water, under the effects: the rings */
  water: number;
}

/** How far out from the feet, in tiles, a moment throws what rises off the ground. */
const FEET_SPREAD = 0.35;

/** How far under a thrown bit's spot, in tiles, its ground row lies when the caller says none: the work's spots stand 0.6 down their tile, so it is just past the tile's foot, in front of the thing struck. */
const BITS_DROP = 0.45;

/** A new level's smooth light on a painted land (EffectLayer.levelLight). */
export interface LevelPicture {
  key: string;
  scale: number;
  depth: number;
  weight: number;
}

/** A level's picture at this share of its strength or more is the day's: from there down the night's pool has the light and the sparks stay as they are. */
const DAY_WEIGHT = 0.5;

/** The ring's colour (the core palette's paper, as `splashAt` drew it). */
const RING_RGB = 0xf5f4ef;

export class EffectLayer {
  private readonly live = new Set<Live>();
  private readonly rings = new Set<Ring>();
  private readonly flashes = new Set<Flash>();
  private readonly emitters = new Map<string, Phaser.GameObjects.Particles.ParticleEmitter>();
  private readonly depths: LayerDepths;
  /**
   * Set by a painted land (painted.ts): its own air throws every burst there, over the ground row the bits come down on, for the layer's
   * emitters are 16 px air and stay cut. False when it could not, and nothing is thrown.
   */
  thrower?: (texture: BurstTexture, style: BurstStyle, x: number, y: number, ground: number, n: number) => boolean;
  /**
   * Set by a painted land: the smooth light of a new level at a foot, its texture, its scale for one of `fx-glow`'s, its depth, and the share of its strength still laid (`weight`, 0 at night, when the
   * pool lights the ground instead). No other moment has one: a finished quest and a safe place keep the stepped disc, which a painted land hides.
   */
  levelLight?: (x: number, foot: number) => LevelPicture | undefined;
  /** Set by a painted land with the thrower: `n` rings of a kind on its water, smooth, for the layer's are squares of the 16 px grid. */
  ringer?: (kind: WaterRing, x: number, y: number, n: number) => void;
  /** every moment played, oldest first, with the parts it could lay (for a test and the e2e); cleared with the layer */
  readonly played: { id: MomentId; at: number; parts: Part['fx'][] }[] = [];

  /** `tile` is the world's units to a tile (16); an effect shows at `tile / 64` of its art pixels. `depth` is the fx depth, or all three. */
  constructor(private readonly scene: Phaser.Scene, depth: number | LayerDepths, private readonly tile: number) {
    this.depths = typeof depth === 'number' ? { fx: depth, water: depth - 1 } : depth;
  }

  private get depth(): number {
    return this.depths.fx;
  }

  /** Whether the effect's sheet is loaded. */
  has(id: EffectId): boolean {
    return this.scene.textures.exists(EFFECTS[id].texture);
  }

  /** The scale an effect shows at: the world's units to a tile over the art pixels to a tile. */
  get scale(): number {
    return this.tile / ART_PER_TILE;
  }

  /** Lays a one-shot effect on a spot of the world (units) at `now` (the scene clock); returns the sprite, or undefined when its sheet is missing. */
  play(id: EffectId, x: number, y: number, now: number, depth = this.depth): Phaser.GameObjects.Sprite | undefined {
    const def = EFFECTS[id];
    if (!this.has(id)) return undefined;
    const [ox, oy] = originOf(def);
    const spr = this.scene.add.sprite(x, y, def.texture, 0).setOrigin(ox, oy).setScale(this.scale).setDepth(depth);
    this.live.add({ def, spr, born: now });
    return spr;
  }

  /** The effect an event started, laid by its own spot on its tile. */
  playSpawn(spawn: Spawn, now: number, depth = this.depth, lay = LAY): Phaser.GameObjects.Sprite | undefined {
    const [lx, ly] = lay[spawn.id];
    return this.play(spawn.id, (spawn.tile[0] + lx) * this.tile, (spawn.tile[1] + ly) * this.tile, now, depth);
  }

  /** A looping effect (the camp fire): made once, shown and hidden by its owner, stepped by `loop`. A painted land keeps it, though its key is an effect's. */
  make(id: EffectId, x: number, y: number, depth: number): Phaser.GameObjects.Sprite | undefined {
    const def = EFFECTS[id];
    if (!this.has(id)) return undefined;
    const [ox, oy] = originOf(def);
    const spr = this.scene.add.sprite(x, y, def.texture, 0).setOrigin(ox, oy).setScale(this.scale).setDepth(depth);
    // the flame's tongues are a body drawn at the rich pixel size, not the 16 px air (painted.ts `hideAir`)
    keptInPainted.add(spr);
    return spr;
  }

  /** The frame of a looping effect at the scene clock `now`; `phase` sets where in the loop it starts so two never beat as one. */
  loop(spr: Phaser.GameObjects.Sprite, id: EffectId, now: number, phase = 0): void {
    const f = frameAt(EFFECTS[id], now + phase);
    if (f !== null && spr.frame.name !== String(f)) spr.setFrame(f);
  }

  private wood: FlameWood | undefined;
  private nextFlame = 0;

  /** The wood of the camp fire's drawings, read once: a live flame burns over it. */
  private campfireWood(): FlameWood {
    if (this.wood) return this.wood;
    const def = EFFECTS.campfire;
    const [fw, fh] = def.frame;
    const [w, h] = sheetSize(def);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(this.scene.textures.get(def.texture).getSourceImage() as CanvasImageSource, 0, 0);
    return (this.wood = flameWood(Array.from({ length: def.frames }, (_, i) => {
      const [col, row] = cellOf(def, i);
      return ctx.getImageData(col * fw, row * fh, fw, fh).data;
    })));
  }

  liveFlame(seed: number, time: number) {
    const { width: w, height: h } = LIVE_FLAME;
    // under the sheet's own key, so what leaves a camp fire's frames alone leaves this one alone too (world.ts readNear)
    const key = `${EFFECTS.campfire.texture}-live-${this.scene.sys.settings.key}-${this.nextFlame++}`;
    const tex = this.scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const ctx = tex.getContext();
    const image = ctx.createImageData(w, h);
    const outline = new FlameOutline(seed);
    const wood = this.campfireWood();
    const card = FlameCard.make(this.scene, tex, seed, wood, time);
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      card?.destroy();
      this.scene.textures.remove(key);
    });
    return { key, outline, wood, card, upload: (bytes: Uint8ClampedArray) => {
      image.data.set(bytes);
      ctx.putImageData(image, 0, 0);
      if (card) card.upload(tex.getCanvas(), outline.field);
      else tex.refresh();
    } };
  }

  /**
   * The sheet a camp fire's flame burns from, baked once: the pack's twelve drawings, then the same twelve with the flame mirrored on its unmirrored wood (flame-life.ts `drawing`). Cold: the flame cut back over
   * its ash, and the burnt logs beside it. The frame numbers and crops are the same in both, so a stage change only swaps the picture.
   */
  campfireSheet(cold: boolean): string {
    const def = EFFECTS.campfire;
    const key = `${def.texture}-${cold ? 'cold' : 'both'}`;
    const textures = this.scene.textures;
    if (textures.exists(key)) return key;
    const [w, h] = sheetSize(def);
    const tex = textures.createCanvas(key, w, h * 2);
    if (!tex) {
      prepareFlameSheet(textures.get(def.texture));
      return def.texture;
    }
    const ctx = tex.getContext();
    ctx.drawImage(textures.get(def.texture).getSourceImage() as CanvasImageSource, 0, 0);
    const [fw, fh] = def.frame;
    if (cold) {
      const logs = ctx.getImageData(0, 0, fw, fh);
      charCampfireLogs(logs.data);
      const [logsCol, logsRow] = cellOf(def, def.frames);
      ctx.putImageData(logs, logsCol * fw, logsRow * fh);
      tex.add(COLD_LOGS_FRAME, 0, logsCol * fw, logsRow * fh, fw, fh);
    }
    for (let i = 0; i < def.frames; i++) {
      const [col, row] = cellOf(def, i);
      const x = col * fw;
      const y = row * fh;
      let { data } = ctx.getImageData(x, y, fw, fh);
      const other = mirrorFlame(data, fw, fh, CAMPFIRE_SPLIT.row, def.pivot[0]);
      if (cold) data = shapeColdFlame(data, fw, fh, CAMPFIRE_SPLIT.row, def.pivot[0]);
      ctx.putImageData(new ImageData(data, fw, fh), x, y);
      const flipped = cold ? shapeColdFlame(other, fw, fh, CAMPFIRE_SPLIT.row, def.pivot[0]) : other;
      ctx.putImageData(new ImageData(flipped, fw, fh), x, y + h);
      tex.add(String(i), 0, x, y, fw, fh);
      tex.add(String(def.frames + i), 0, x, y + h, fw, fh);
    }
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    tex.refresh();
    prepareFlameSheet(tex);
    return key;
  }

  /** The logs of a fire laid by hand and not lit yet, one or two of them, on the spot and at the size they will burn at. Its owner destroys it. */
  laidLogs(n: number, x: number, y: number, depth: number, fit: number): Phaser.GameObjects.Image | undefined {
    const def = EFFECTS.campfire;
    if (!this.has('campfire')) return undefined;
    const key = `${def.texture}-laid-${n}`;
    const textures = this.scene.textures;
    if (!textures.exists(key)) {
      const [w, h] = def.frame;
      const tex = textures.createCanvas(key, w, h);
      if (!tex) return undefined;
      const ctx = tex.getContext();
      ctx.drawImage(textures.get(def.texture).getSourceImage() as CanvasImageSource, 0, 0, w, h, 0, 0, w, h);
      ctx.putImageData(new ImageData(laidCampfireLogs(ctx.getImageData(0, 0, w, h).data, n), w, h), 0, 0);
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      tex.refresh();
    }
    const [ox, oy] = originOf(def);
    const img = this.scene.add.image(x, y, key).setOrigin(ox, oy).setScale(this.scale * fit).setDepth(depth);
    keptInPainted.add(img);
    // wood that does not burn is as dark as the ground it lies on
    if (this.scene.lights?.active) img.setLighting(true);
    return img;
  }

  // ------------------------------------------------------------ the code-drawn parts

  /**
   * `n` bits of one of the scene's pixel textures thrown from a spot, by a flight (`BURST_FLIGHT`); a texture the scene did not make
   * throws nothing. The sparks of a fan do not fall: they are light, not matter. `ground` is the row the bits come down on and sort by where
   * the land sorts them (`thrower`): unless said, the foot of the tile a blow's spot stands in. A moment's spot is its feet line already, so it
   * says that line.
   */
  burst(texture: BurstTexture, x: number, y: number, n: number, style: BurstStyle = 'fan', depth = this.depth, ground = y + BITS_DROP * this.tile): boolean {
    if (!this.scene.textures.exists(texture)) return false;
    if (this.thrower) return this.thrower(texture, style, x, y, ground, n);
    const k = `${texture}|${style}|${depth}`;
    let emitter = this.emitters.get(k);
    if (!emitter) {
      const f = BURST_FLIGHT[style];
      emitter = this.scene.add
        .particles(0, 0, texture, {
          lifespan: { min: f.lifespan[0], max: f.lifespan[1] },
          speed: { min: f.speed[0], max: f.speed[1] },
          angle: { min: f.angle[0], max: f.angle[1] },
          gravityY: texture === 'fx-spark' && style === 'fan' ? 0 : f.gravityY,
          alpha: { start: 1, end: 0 },
          scale: { start: 1, end: f.scaleEnd },
          emitting: false,
        })
        .setDepth(depth);
      this.emitters.set(k, emitter);
    }
    emitter.explode(n, x, y);
    return true;
  }

  /** The rings of `ring.ts` spreading on water from a spot (world units), drawn on the pixel grid, stepped by `update`. */
  ring(x: number, y: number, now: number, kind: WaterRing = 'splash'): void {
    if (this.ringer) return this.ringer(kind, x, y, kind === 'splash' ? 2 : 1);
    const g = this.scene.add.graphics().setPosition(x, y).setDepth(this.depths.water);
    const r = { g, born: now };
    this.rings.add(r);
    this.drawRing(r, now);
  }

  private drawRing(r: Ring, now: number): void {
    r.g.clear();
    for (const shape of ringsAt(now - r.born)) {
      r.g.fillStyle(RING_RGB, shape.alpha);
      for (const [x, y] of ringPixels(shape)) r.g.fillRect(x, y, 1, 1);
    }
  }

  /** The soft light on a thing just made or a body that rose: it rises, holds and fades within `SUCCESS_LIGHT_MS`, then is gone. `weight` is a share of its strength. */
  light(x: number, y: number, scale = 2, key = 'fx-glow', weight = 1): Phaser.GameObjects.Image | undefined {
    if (!this.scene.textures.exists(key)) return undefined;
    const img = this.scene.add.image(x, y, key).setBlendMode(Phaser.BlendModes.ADD).setDepth(this.depth).setAlpha(0).setScale(scale);
    this.scene.tweens.chain({
      targets: img,
      tweens: [
        { alpha: SUCCESS_LIGHT.alpha * weight, duration: SUCCESS_LIGHT.rise },
        { alpha: SUCCESS_LIGHT.alpha * weight, duration: SUCCESS_LIGHT.hold },
        { alpha: 0, duration: SUCCESS_LIGHT.fade },
      ],
      onComplete: () => img.destroy(),
    });
    return img;
  }

  /** A struck body shows white for `ms`: a white copy follows its frame and place over it, fading, and goes (the body's own tint is untouched). */
  flash(body: Phaser.GameObjects.Sprite, ms: number, now: number): void {
    for (const f of this.flashes) if (f.of === body) {
      f.born = now;
      f.ms = ms;
      return;
    }
    const copy = this.scene.add.sprite(body.x, body.y, body.texture.key, body.frame.name).setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    const f = { of: body, copy, born: now, ms };
    this.flashes.add(f);
    this.follow(f, now);
  }

  private follow(f: Flash, now: number): void {
    const { of, copy } = f;
    if (copy.texture.key !== of.texture.key || copy.frame.name !== of.frame.name) copy.setTexture(of.texture.key, of.frame.name);
    copy
      .setPosition(of.x, of.y)
      .setOrigin(of.originX, of.originY)
      .setScale(of.scaleX, of.scaleY)
      .setFlip(of.flipX, of.flipY)
      .setDepth(of.depth + 0.01)
      .setVisible(of.visible)
      .setAlpha(0.85 * (1 - (now - f.born) / f.ms));
  }

  /**
   * A burst as a moment throws it. What rises off the ground (the `ground` flight) is thrown from both sides of the feet, a third of a tile
   * out, the larger half to the left: a body standing on the spot would hide it behind the legs (player eye on the clips, 27.11).
   */
  private thrown(texture: BurstTexture, x: number, y: number, n: number, style: BurstStyle, depth: number, ground: number): boolean {
    if (style !== 'ground') return this.burst(texture, x, y, n, style, depth, ground);
    const out = FEET_SPREAD * this.tile;
    const left = Math.ceil(n / 2);
    if (!this.burst(texture, x - out, y, left, style, depth, ground)) return false;
    if (n - left > 0) this.burst(texture, x + out, y, n - left, style, depth, ground);
    return true;
  }

  /** Lays a moment's parts on its spot and returns the ones it laid: a `ground` part on water, a flash with no body, a texture not made lay nothing. */
  moment(id: MomentId, spot: MomentSpot, now: number, motion: boolean): Part['fx'][] {
    const laid: Part['fx'][] = [];
    // the row its bursts stand on, and what rises there: a level's light by day washes them out, so they lie over it and wear their look for it (painted-bursts.ts `litSpark`)
    let row = spot.row ?? spot.y;
    let overLight = false;
    for (const part of MOMENTS[id].parts) {
      // a burst and a ring are motion: with the motion group off only the light and the flash play
      if (!motion && (part.fx === 'burst' || part.fx === 'ground' || part.fx === 'ring')) continue;
      if (part.fx === 'burst') {
        if (this.thrown(part.texture, spot.x, spot.y - part.up, part.n, overLight && part.style === 'rise' ? 'rise-lit' : part.style, this.depth, row + 0.5)) laid.push('burst');
      } else if (part.fx === 'ground') {
        if (spot.ground && this.thrown(spot.ground, spot.x, spot.y, part.n, part.style, this.depth, spot.y + 0.5)) laid.push('ground');
      } else if (part.fx === 'ring') {
        this.ring(spot.x, spot.y, now);
        laid.push('ring');
      } else if (part.fx === 'light') {
        const own = id === 'level' ? this.levelLight?.(spot.x, spot.y) : undefined;
        if (!own) {
          if (this.light(spot.x, spot.y - part.up, part.scale)) laid.push('light');
        } else if (own.weight <= 0 || this.light(spot.x, spot.y - part.up, part.scale * own.scale, own.key, own.weight)?.setDepth(own.depth)) {
          laid.push('light');
          if (own.weight >= DAY_WEIGHT) {
            row = Math.max(row, own.depth);
            overLight = true;
          }
        }
      } else if (spot.body) {
        this.flash(spot.body, part.ms, now);
        laid.push('flash');
      }
    }
    this.played.push({ id, at: now, parts: laid });
    if (this.played.length > 64) this.played.shift();
    return laid;
  }

  /** Steps every live one-shot to the frame its age asks for, and clears the ones that have played out. Called once a frame. */
  update(now: number): void {
    for (const e of this.live) {
      const f = frameAt(e.def, now - e.born);
      if (f === null) {
        e.spr.destroy();
        this.live.delete(e);
      } else if (e.spr.frame.name !== String(f)) e.spr.setFrame(f);
    }
    for (const r of this.rings) {
      if (now - r.born >= RING_TOTAL_MS) {
        r.g.destroy();
        this.rings.delete(r);
      } else this.drawRing(r, now);
    }
    for (const f of this.flashes) {
      if (now - f.born >= f.ms || !f.of.active) {
        f.copy.destroy();
        this.flashes.delete(f);
      } else this.follow(f, now);
    }
  }

  /**
   * Lays every flash on its body again, once the update has placed everything and before the display list is sorted: a moment is played while the kernel's events are heard, and the body may be
   * posed or moved after that in the same frame, where the copy of the bite that felled her stood beside her for one frame.
   */
  settle(now: number): void {
    for (const f of this.flashes) this.follow(f, now);
  }

  /** How many one-shots are playing now (for a test). */
  get playing(): number {
    return this.live.size;
  }

  /** The ids of the one-shots playing now, oldest first (for a test and the e2e). */
  playingIds(): EffectId[] {
    return [...this.live].map((e) => e.def.id);
  }

  /** How many rings and flashes are showing now (for a test and the e2e). */
  get showing(): { rings: number; flashes: number } {
    return { rings: this.rings.size, flashes: this.flashes.size };
  }

  /** Clears every one-shot, ring and flash (a new game or a loaded one); the emitters stay for the next. */
  clear(): void {
    for (const e of this.live) e.spr.destroy();
    this.live.clear();
    for (const r of this.rings) r.g.destroy();
    this.rings.clear();
    for (const f of this.flashes) f.copy.destroy();
    this.flashes.clear();
    this.played.length = 0;
  }

  /** Every effect's sheet the layer knows, for the loader. */
  static get all(): readonly EffectDef[] {
    return EFFECT_IDS.map((id) => EFFECTS[id]);
  }
}
