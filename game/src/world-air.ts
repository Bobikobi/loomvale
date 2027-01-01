/** The pixel ground's fog, clouds and mist, and the air inputs shared with the painted land. */
import * as Phaser from 'phaser';
import type { Bundle, Slot } from '@game/kernel';
import { app } from './app';
import { ambientOf } from './ambient';
import { campSmokeCap, type AirSource, type campAir, type fireAir } from './air-core';
import { sunAt, sunTableOf } from './cast';
import { FOG_SPRITE, RICH, T } from './config';
import { FIRE_ANSWER_LOOK, type FireAnswer } from './fire-answer';
import type { FireStage } from './fires';
import { FOG_ATLAS, FOG_ATLAS_W, FOG_FEATHER, FOG_OFFSETS, FOG_TILE, fogPixels } from './fog';
import { READ, bankAt, cloudAt, sunDustAt } from './light';
import { type Clear, mistChanged, mistClears, mistFill, mistRadius, mistStep } from './mist';
import { AIR_SOURCE_PAD, type AirNow, type AirZone } from './painted-air';
import { bankFog } from './rain';
import { shownOf, type GameSession } from './session-surface';
import { AIR_DENSITY, BANK_AT, BANK_DRIFT, BANK_PERIOD, BANK_TILE, BANK_WEIGHT, CLOUD_BUCKETS, CLOUD_TILE, bankPixels, cloudBucket, cloudCover, cloudDrift, cloudRows, fogStrength } from './sky';

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
type Cameras = { main: Pick<Phaser.Cameras.Scene2D.Camera, 'worldView'> };

/** An emitter that only runs while its patch of the valley is on screen. */
export interface Local {
  emitter: Emitter;
  rect: Phaser.Geom.Rectangle;
}

export class WorldAir {
  constructor(
    private readonly scene: Pick<Phaser.Scene, 'add' | 'textures' | 'tweens'> & { cameras: Cameras },
    private readonly depth: { fog: number; flat: number; mist: number; motes: number },
  ) {}

  /** B2's mist: the whole map as one image of dots, redrawn only when the places it leaves clear change */
  mist!: Phaser.GameObjects.Image;
  /** the clear places the mist's texture holds, and the raster they were drawn into (kept, so a change makes again only the box it reaches) */
  mistDrawn: Clear[] | undefined;
  private mistPx: ImageData | undefined;
  /** the radius each clear place is drawn at: it moves toward what the save says, 2 tiles a second */
  private mistShown = new Map<number, number>();
  private mistReady = false;
  private fogs: Phaser.GameObjects.Image[] = [];
  /** the cloud shade over the ground by day, one patch repeated, and the fog banks that lie in the valley (sky.ts) */
  readonly clouds: Phaser.GameObjects.Image[] = [];
  /** the sun's table, read once for the sun dust */
  private sunTable: ReturnType<typeof sunTableOf> | undefined;
  /** the classic land's sun dust and its line on a cloudy late afternoon, with motion on */
  private sunDust: { line: Phaser.Geom.Line; dust: Emitter } | undefined;
  /** the sun is behind the day's weather (painted-sun.ts isOvercast, from the air) */
  overcast = false;
  /** the bucket whose patch the clouds show now (-1: none yet): a patch is baked a few rows a frame, so it can come after the day asks */
  private cloudShown = -1;
  /** the patches still to bake, the first the next: the one the sky asks for goes first, the others fill the idle frames (#843) */
  private cloudBake: { k: number; out: Uint8ClampedArray; y: number }[] = [];
  readonly banks: { img: Phaser.GameObjects.Image; key: string; tile: number; seed: number; drift: number; at: number; periods: number; moved: number }[] = [];
  /** the view's width the banks were last cut for, so a wider view rebuilds them instead of ending mid-screen */
  private bankView = 0;
  private fogMotes: Emitter[] = [];

  /** The mount is chosen before Phaser starts and stays with this world, including while its units stream in. */
  private get pixelAir(): boolean {
    return !app.painted;
  }

  /**
   * The fog of every empty slot, baked once into one texture (so the fog draws in one batch, not one per
   * slot): for each slot and each of its two layers, the fog tile (shifted by `offset`) over the slot and
   * FOG_FEATHER px past it, cut to a rounded shape whose edge thins out through a 4x4 ordered dither, the
   * way the night hole's edge steps. A frame of the texture is named `<slot id>:<offset>`. False when the
   * kit has no fog tile.
   */
  private bakeFog(empty: readonly Slot[]): boolean {
    if (this.scene.textures.exists(FOG_ATLAS)) return true;
    if (!this.scene.textures.exists(FOG_SPRITE)) return false;
    const src = this.scene.textures.get(FOG_SPRITE).getSourceImage() as CanvasImageSource;
    const tile = document.createElement('canvas');
    tile.width = tile.height = FOG_TILE;
    const tc = tile.getContext('2d');
    if (!tc) return false;
    tc.drawImage(src, 0, 0, FOG_TILE, FOG_TILE);
    const px = tc.getImageData(0, 0, FOG_TILE, FOG_TILE).data;
    // shelf-pack the patches, a row at a time
    const patches: { name: string; x: number; y: number; w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> }[] = [];
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (const s of empty) {
      for (const offset of FOG_OFFSETS) {
        const w = s.w * T + 2 * FOG_FEATHER;
        const h = s.h * T + 2 * FOG_FEATHER;
        if (x + w > FOG_ATLAS_W) {
          x = 0;
          y += rowH;
          rowH = 0;
        }
        patches.push({ name: `${s.id}:${offset}`, x, y, w, h, data: fogPixels(px, s.w * T, s.h * T, offset) });
        x += w;
        rowH = Math.max(rowH, h);
      }
    }
    const tex = this.scene.textures.createCanvas(FOG_ATLAS, FOG_ATLAS_W, Math.max(1, y + rowH));
    if (!tex) return false;
    const ctx = tex.getContext();
    for (const q of patches) {
      ctx.putImageData(new ImageData(q.data, q.w, q.h), q.x, q.y);
      tex.add(q.name, 0, q.x, q.y, q.w, q.h);
    }
    tex.refresh();
    return true;
  }

  buildFog(empty: readonly Slot[], locals: Local[]): void {
    if (!this.pixelAir) return;
    const baked = this.bakeFog(empty);
    for (const s of empty) {
      // two thin layers swaying against each other read as mist, not as clouds; each is baked with a soft,
      // dithered edge, so a slot's fog is a patch of mist and not a rectangle of the tile
      for (const [alpha, offset] of [[0.55, FOG_OFFSETS[0]], [0.45, FOG_OFFSETS[1]]] as const) {
        if (!baked) continue;
        const fog = this.scene.add.image(s.x * T - FOG_FEATHER, s.y * T - FOG_FEATHER, FOG_ATLAS, `${s.id}:${offset}`).setOrigin(0).setDepth(this.depth.fog).setAlpha(alpha);
        fog.setData('home', fog.x);
        this.fogs.push(fog);
        if (RICH.light) {
          this.scene.tweens.add({ targets: fog, alpha: alpha + 0.12, duration: 3400 + offset * 40 + (s.x % 3) * 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
      }
      if (RICH.light) {
        // a few pale specks drifting through the mist, while the slot is on screen
        const rect = new Phaser.Geom.Rectangle(s.x * T, s.y * T, s.w * T, s.h * T);
        const emitter = this.scene.add
          .particles(0, 0, 'fx-mote', {
            emitZone: { type: 'random', source: rect, quantity: 1 },
            speedX: { min: 2, max: 5 },
            speedY: { min: -1, max: 1 },
            lifespan: { min: 3000, max: 6000 },
            alpha: { values: [0, 0.5, 0] },
            frequency: 260,
            maxAliveParticles: 12,
            emitting: false,
          })
          .setDepth(this.depth.fog + 1);
        this.fogMotes.push(emitter);
        locals.push({ emitter, rect });
      }
    }
  }

  /** The day's drifting cloud patches and the three banks below the mist's veil. */
  buildAir(readOverrides: () => void): void {
    if (!RICH.light) return;
    // only the classic land draws motes along the sun's line
    if (!app.painted && RICH.motion) {
      const rate = ambientOf(RICH).dust;
      const line = new Phaser.Geom.Line(0, 0, 1, 1);
      const dust = this.scene.add
        .particles(0, 0, 'fx-mote', {
          emitZone: { type: 'random', source: line as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
          lifespan: { min: 2500, max: 4500 },
          speedX: { min: 1, max: 4 },
          speedY: { min: -3, max: 1 },
          alpha: { values: [0, 0.45, 0.45, 0] },
          frequency: rate.every,
          maxAliveParticles: rate.cap,
          emitting: false,
        })
        .setDepth(this.depth.motes);
      this.sunDust = { line, dust };
    }
    // the patches are baked at the world's own density, so a texel lands on a screen pixel and no shape is
    // drawn twice its size; a tile is then a quarter of its own pixels, which tileScale says
    // one patch per weight of sky, so a clear day has none, a still day one, and a heavy day many. They are baked in bands
    // of rows after the world is whole (bakeClouds), the day's own first: a clear day never draws its patch, so none is baked for it
    const side = CLOUD_TILE * AIR_DENSITY;
    const first = cloudBucket(cloudCover(0));
    for (const k of [first, ...CLOUD_BUCKETS.keys()].filter((k, i, all) => k > 0 && all.indexOf(k) === i)) {
      this.cloudBake.push({ k, out: new Uint8ClampedArray(side * side * 4), y: 0 });
    }
    readOverrides();
    // three by three copies of one patch: a tile sprite drew its overlapping edge twice and doubled the shade
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const img = this.scene.add.image(0, 0, '__DEFAULT').setOrigin(0).setScale(1 / AIR_DENSITY).setDepth(this.depth.flat - 0.3).setAlpha(0);
        this.clouds.push(img);
      }
    }
    if (!this.pixelAir) return;
    const banks = [
      { key: 'fx-bank-high', tile: BANK_TILE.high, drift: BANK_DRIFT.high, seed: 1.7 },
      { key: 'fx-bank-thin', tile: BANK_TILE.thin, drift: BANK_DRIFT.thin, seed: 3.1 },
      { key: 'fx-bank-low', tile: BANK_TILE.low, drift: BANK_DRIFT.low, seed: 4.3 },
    ];
    banks.forEach((b, i) => {
      const img = this.scene.add.image(0, 0, '__DEFAULT').setOrigin(0).setScale(1 / AIR_DENSITY).setAlpha(0);
      this.banks.push({ img, key: b.key, tile: b.tile, seed: b.seed, drift: b.drift, at: BANK_AT[i] ?? 0.5, periods: 0, moved: 0 });
    });
  }

  /** Puts the patch of bucket `k` at the front of the queue, if it is still to bake. */
  private wantCloud(k: number): void {
    const at = this.cloudBake.findIndex((j) => j.k === k);
    if (at > 0) this.cloudBake.unshift(...this.cloudBake.splice(at, 1));
  }

  /** Bakes the next patch a band of rows at a time, for up to `budget` ms, and gives it to the texture manager when it is whole. */
  private bakeClouds(budget: number): void {
    const job = this.cloudBake[0];
    if (!job) return;
    const side = CLOUD_TILE * AIR_DENSITY;
    const cover = CLOUD_BUCKETS[job.k] ?? 0;
    const t0 = performance.now();
    do {
      const to = Math.min(side, job.y + 8);
      cloudRows(job.out, side, cover, job.y, to);
      job.y = to;
    } while (job.y < side && performance.now() - t0 < budget);
    if (job.y < side) return;
    this.cloudBake.shift();
    const tex = this.scene.textures.createCanvas(`fx-cloud-${job.k}`, side, side);
    if (!tex) return;
    const img = tex.getContext().createImageData(side, side);
    img.data.set(job.out);
    tex.getContext().putImageData(img, 0, 0);
    tex.refresh();
  }

  /**
   * Cuts each bank to the view: whole periods of its own pattern, the view's width and one period of margin past
   * each end, so a wide screen never meets a vertical edge and the drift wraps without a seam.
   */
  private cutBanks(viewWidth: number): void {
    for (const b of this.banks) this.cutBank(b, viewWidth);
    this.bankView = viewWidth;
  }

  private cutBank(b: (typeof this.banks)[number], viewWidth: number): void {
    const need = viewWidth + 2 * BANK_PERIOD;
    const periods = Math.ceil(need / BANK_PERIOD) + 1;
    if (periods === b.periods) return;
    b.periods = periods;
    const px = periods * BANK_PERIOD * AIR_DENSITY;
    const ph = b.tile * AIR_DENSITY;
    const key = `${b.key}-${periods}`;
    if (!this.scene.textures.exists(key)) {
      const tex = this.scene.textures.createCanvas(key, px, ph);
      if (!tex) return;
      // one period goes in as pixels and the canvas copies it along itself, doubling: the same pixels as the whole bank
      // put at once, whose upload alone was a quarter of a second on a slow machine (#843)
      const period = BANK_PERIOD * AIR_DENSITY;
      const ctx = tex.getContext();
      const img = ctx.createImageData(period, ph);
      img.data.set(bankPixels(period, ph, b.seed, true, period));
      ctx.putImageData(img, 0, 0);
      for (let done = period; done < px; done *= 2) ctx.drawImage(tex.getCanvas() as CanvasImageSource, 0, 0, Math.min(done, px - done), ph, done, 0, Math.min(done, px - done), ph);
      tex.refresh();
    }
    b.img.setTexture(key);
  }

  /**
   * The air keeps the view and drifts on the valley's wind: the cloud patch is anchored in the world, so walking
   * under it moves it the other way, and a bank slides along its own length a little faster than the one above.
   */
  driftAir(time: number, delta: number): void {
    if (!this.pixelAir && this.clouds.length === 0) return;
    const view = this.scene.cameras.main.worldView;
    if (this.clouds.length > 0) {
      // the patch is anchored in the world and wraps at its own edge, so the copies hand the cloud on to each other
      const off = cloudDrift(time, RICH.motion);
      const dx = ((off.x % CLOUD_TILE) + CLOUD_TILE) % CLOUD_TILE;
      const dy = ((off.y % CLOUD_TILE) + CLOUD_TILE) % CLOUD_TILE;
      const left = Math.floor(view.x) - CLOUD_TILE + dx;
      const top = Math.floor(view.y) - CLOUD_TILE + dy;
      this.clouds.forEach((img, k) => img.setPosition(left + (k % 3) * CLOUD_TILE, top + Math.floor(k / 3) * CLOUD_TILE));
    }
    if (this.pixelAir && view.width !== this.bankView) this.cutBanks(view.width);
    for (const b of this.banks) {
      // a reader who asked for reduced motion keeps the banks and loses only their drift (G29)
      if (RICH.motion) b.moved += (b.drift * delta) / 1000;
      const drift = ((b.moved % BANK_PERIOD) + BANK_PERIOD) % BANK_PERIOD;
      b.img.setPosition(view.x - BANK_PERIOD + drift, view.y + view.height * b.at - b.tile / 2);
    }
  }

  /** The sun dust across the view, along the sun's line, on a cloudy late afternoon. */
  stepClassicSunDust(b: Bundle, minute: number, cloudDay: number): void {
    const sd = this.sunDust;
    if (!sd) return;
    this.sunTable ??= sunTableOf(b.params.light?.sun);
    const sun = sunAt(this.sunTable, minute);
    const on = sunDustAt(minute, sun.up, (cloudDay ?? 0) > 0, this.overcast) && (sun.sx !== 0 || sun.sy !== 0);
    if (sd.dust.emitting !== on) {
      if (on) sd.dust.start();
      else sd.dust.stop();
    }
    if (!on) return;
    const v = this.scene.cameras.main.worldView;
    const len = Math.hypot(v.width, v.height);
    const angle = Math.atan2(sun.sy, sun.sx);
    // the line crosses the view a third of the way up, over the ground in front of the player
    const cx = Math.round(v.centerX);
    const cy = Math.round(v.y + v.height * 0.62);
    const dx = (Math.cos(angle) * len) / 2;
    const dy = (Math.sin(angle) * len) / 2;
    sd.line.setTo(cx - dx, cy - dy, cx + dx, cy + dy);
  }

  buildMist(): void {
    this.mist = this.scene.add.image(0, 0, '__DEFAULT').setOrigin(0).setDepth(this.depth.mist).setVisible(false);
  }

  buildVeil(): Phaser.GameObjects.Container {
    return this.scene.add.container(0, 0, [this.mist, ...this.banks.map((b) => b.img), ...this.fogs, ...this.fogMotes]).setDepth(this.depth.mist).setVisible(this.pixelAir);
  }

  *primeBanks(cam: Cameras['main']): Generator<void> {
    // the banks are cut to the view now, one a slice: each is a texture the GPU has to be given
    for (const b of this.banks) {
      this.cutBank(b, cam.worldView.width);
      yield;
    }
    this.bankView = cam.worldView.width;
  }

  swayFog(time: number): void {
    // a slot's fog sways only while it is in view: off screen it is neither moved nor drawn
    const view = this.scene.cameras.main.worldView;
    if (this.pixelAir) this.fogs.forEach((fog, i) => {
      const home = fog.getData('home') as number;
      const seen = home + fog.width + 3 > view.x && home - 3 < view.right && fog.y + fog.height > view.y && fog.y < view.bottom;
      fog.setVisible(seen);
      if (seen) fog.x = home + Math.sin(time * 0.0004 + i) * (i % 2 === 0 ? 3 : -3);
    });
  }

  bakeNextCloud(session: Pick<GameSession, 'started'> | undefined, cloudDay: number): void {
    // the day's own patch is the one wanted: it gets the frame's spare ms, the others a few
    if (this.cloudBake.length > 0) this.bakeClouds(session?.started && this.cloudBake[0]!.k === cloudDay ? 10 : 3);
  }

  dropHiddenClouds(): void {
    // The first texture can draw for one frame. Once the painted cut hides it, the copies stay hidden.
    if (!this.pixelAir && this.clouds[0]?.visible === false) {
      this.clouds.length = 0;
      this.cloudBake.length = 0;
    }
  }

  shade(b: Bundle, k: number, minute: number, night: number, mist: number, fogLook: number): void {
    if (this.pixelAir || this.clouds.length > 0) {
      // the patch comes to the clouds once it is baked; until then they stay hidden rather than show another weight of sky
      if (k > 0 && this.cloudShown !== k) {
        if (this.scene.textures.exists(`fx-cloud-${k}`)) {
          this.cloudShown = k;
          for (const c of this.clouds) c.setTexture(`fx-cloud-${k}`);
        } else this.wantCloud(k);
      }
      // the night kept readable (the owner, 30.10): the cloud shade is gone by 20:00, so it never stacks on the night
      const clear = k === 0 || this.cloudShown !== k ? 0 : cloudAt(night);
      for (const c of this.clouds) c.setAlpha(this.overcast ? 0 : clear);
    }
    if (this.pixelAir) {
      // the banks keep their pale tone through the dark, so the night's one shade does not swallow them
      // and a bank cannot stack on it past the fog's cap at night (light.read)
      const fog = fogStrength(minute);
      const fogCap = (b.params.light?.read?.fog ?? READ.fog) / 100;
      this.banks.forEach((b, i) => b.img.setAlpha(bankAt(bankFog(fog, mist, fogLook), BANK_WEIGHT[i] ?? 0.9, night, fogCap)));
    }
  }

  /** Draws B2's mist for the places the save leaves clear (src/mist.ts); a new texture only when they change, and a growing one in steps. */
  drawMist(b: Bundle, s: GameSession, delta: number): Clear[] {
    const first = !this.mistReady;
    this.mistReady = true;
    const clears = mistClears(b, shownOf(s)).map((c) => {
      const at = c.y * 65536 + c.x;
      // a place mended while the scene runs opens from nothing; one already in the save (a reload) is drawn open
      const r = mistRadius(this.mistShown.get(at) ?? (first || c.rate === undefined ? c.r : 0), c.r, delta, c.rate);
      this.mistShown.set(at, r);
      return { ...c, r: mistStep(r) };
    });
    if (!this.pixelAir) return clears;
    const before = this.mistDrawn;
    if (before && before.length === clears.length && clears.every((c, i) => c.x === before[i]!.x && c.y === before[i]!.y && c.r === before[i]!.r)) return clears;
    this.mistDrawn = clears;
    const { width, height } = b.map;
    const name = 'fx-mist';
    const tex = this.scene.textures.exists(name) ? (this.scene.textures.get(name) as Phaser.Textures.CanvasTexture) : this.scene.textures.createCanvas(name, width * T, height * T);
    if (!tex) return clears;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const ctx = tex.getContext();
    // the first draw makes the whole raster; a change of the clear places makes again only the box its places reach (mist.ts mistChanged), over the raster kept from the draw before
    const px = (this.mistPx ??= new ImageData(width * T, height * T));
    const box = before ? mistChanged(before, clears, width, height, T) : undefined;
    if (before && !box) return clears;
    mistFill(px.data, clears, width, height, T, box);
    if (box) ctx.putImageData(px, 0, 0, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    else ctx.putImageData(px, 0, 0);
    tex.refresh();
    this.mist.setTexture(name).setVisible(true);
    return clears;
  }
}

/** Where the painted page's air births its leaves and butterflies: the grove's and the meadow's tiles in view (the classic door's emit zones, refreshed with them). */
export function airZones(meadow: AirZone | undefined, grove: AirZone | undefined): AirNow['zones'] {
  return meadow && grove ? { meadow, grove } : undefined;
}

/**
 * The rain the painted page draws smooth (painted-rain.ts): the day's share of the decided look, 0 on a dry day, in a room and with motion off (as the classic
 * door's emitters, `buildRain`, which stay cut on that page).
 */
export function rainAir(room: object | undefined, rainNow: number): number {
  return RICH.motion && !room ? Math.max(0, rainNow) : 0;
}

/** The parts of the fire the painted air reads or updates. */
interface SourceFire {
  spr: { x: number; y: number };
  air: ReturnType<typeof fireAir>;
  stage: FireStage;
  /** what is drawn of the fire now: `loop` is how high it burns */
  stageRise: { shown: { loop: number } };
  answer: FireAnswer;
  emberEvery: number;
  popSeq: number;
  popN: number;
  wild?: object;
}

/**
 * What the painted page's smooth air rises from now (painted-air.ts), at the points the classic door's emitters stand: the tended fires' smoke,
 * embers and pops, and the built camp fire's. Nothing with motion off, as there.
 */
export function airSources(
  out: AirSource[],
  flicker: boolean,
  fireAnswers: boolean,
  lean: number,
  cameras: Cameras,
  fireInView: (cameras: Cameras, x: number, y: number, pad: number) => boolean,
  fires: ReadonlyMap<string, SourceFire>,
  campLit: Iterable<string>,
  campFireAir: ReadonlyMap<string, { sources: ReturnType<typeof campAir> }>,
  ringFires: ReadonlyMap<string, { wild?: object }>,
): AirSource[] {
  const amb = ambientOf(RICH);
  const emberCap = flicker ? amb.fireEmbers : amb.fireSparks;
  const campSmoke = campSmokeCap(amb.fireSmoke);
  for (const f of fires.values()) {
    const { x, y } = f.spr;
    if (fireAnswers && !fireInView(cameras, x, y, AIR_SOURCE_PAD + T)) continue;
    const [smoke, ember, pop] = f.air;
    smoke.rate.cap = amb.fireSmoke;
    ember.rate.cap = emberCap;
    const burning = f.stage !== 'out' && f.stageRise.shown.loop > FIRE_ANSWER_LOOK.coolFrom[0];
    ember.emitting = burning;
    smoke.emitting = burning;
    if (fireAnswers) {
      smoke.drift = f.answer.smokeLean;
      smoke.gain = f.answer.smokeAmount;
      smoke.steam = f.answer.steam;
      ember.gain = f.answer.embers;
    }
    smoke.x = x + lean * 1.5;
    ember.x = x + (fireAnswers ? f.answer.flameLean / FIRE_ANSWER_LOOK.flameLean : lean) * 1.2;
    pop.x = x;
    ember.rate.every = f.emberEvery;
    pop.burst.seq = f.popSeq;
    pop.burst.n = f.popN;
    if (f.stage !== 'out' || (smoke.fireSmoke?.coolAge ?? Infinity) < FIRE_ANSWER_LOOK.smokeOutMs || smoke.fireSmoke?.puffCount) out.push(smoke);
    if (!f.wild) out.push(ember, pop);
  }
  for (const id of campLit) {
    const fire = campFireAir.get(id);
    if (!fire) continue;
    const [smoke, ember] = fire.sources;
    if (fireAnswers && !fireInView(cameras, smoke.x, smoke.ground, AIR_SOURCE_PAD + T)) continue;
    smoke.rate.cap = campSmoke;
    ember.rate.cap = amb.campEmbers;
    out.push(smoke);
    if (!ringFires.get(id)?.wild) out.push(ember);
  }
  return out;
}
