/**
 * The shadow pass (STYLE section 4): every caster's own alpha, sheared away from the sun and
 * laid on the ground. The scene registers images and sprites; the pass reads their texture,
 * frame and place each frame, so a node that grows, a fire whose flame steps and a body that
 * walks all keep their shadow without a second list.
 *
 * The shadows of a layer are painted opaque into one canvas a little larger than the camera's
 * view, then drawn at the table's alpha in the squares (`CELL`) a shadow reaches. Overlaps are
 * therefore one shadow, not two. The contact line under the feet is separate, at the decided 45%.
 *
 * A layer is painted only when what it shows has moved: the sun's shear, the canvas's corner
 * (it steps by `SNAP`, so the camera scrolls inside it), or one of its casters' texture, mirror
 * or place. A software renderer (a test runner with no GPU) pays a whole canvas upload per
 * paint: two paints and two uploads in every frame slowed its frames past the length a step is
 * drawn in, so a step on the desktop door showed only its landing frame. So nothing that changes
 * every frame is painted into a layer:
 * - a thing that walks (`moving`: the player, a wolf) casts through its own small image, one
 *   texture per frame and sun shear, made once and then only placed. Where it crosses another
 *   shadow the two darken, the one exception to "overlaps are one shadow";
 * - a thing on a beat (`rest`: a sway, a flicker, a blink) casts the shadow of its first frame,
 *   so the beat does not repaint the layer.
 */
import { isSmallBird } from './painted-blades-core';
import * as Phaser from 'phaser';
import { shadowAtLift } from './bite-plan';

import { ownShadowAt } from './free-place';
import { inViews, spriteInViews } from './in-view';
import { type CastBox, type Mask, type Rest, type Shadow, type Sun, type SunTable, type BandDraw, BandPainter, FALLOFF, SHADOW, bandOf, clipCastless, cutOfSolid, downsampleAlpha, dropOf, footRows, growthShadow, maskOfAlpha, mirrorMask, shadowBox, shadowOf, solidOfRgba, sunAt, sunKey } from './cast';
import { bodyLight, litSide } from './light';
import { followKit } from './kit-smooth';
import { daySun, warmEdge, warmPixel } from './day-light';
import { readsWhole, sheetAlpha, solidOfAlpha } from './sheet-alpha';
import { type HerSun, composeShadows } from './her-shadow';

/**
 * By night the sun is down, and a body inside a light's pool casts from that light (STYLE 4 "Night"): the scene
 * answers, for the feet at (x, y), the light's own sun, or undefined outside every pool, where nothing casts.
 */
export type NightSun = (x: number, y: number) => Sun | undefined;

export type CastLayerName = 'under' | 'standing';

/**
 * A painted land's plane tint: the day's shade by day; by night the shade of the strongest pool its shadows lie in (the light that pool adds, taken
 * away: painted.ts shadowTintOf). Before, the night drew the planes at the day's tint, white with the sun down, and every shared shadow and contact
 * vanished at night while hers, drawn on its own, showed (track #1204 contact step 0). One tint for the plane: two pools of different strength in
 * one view share the stronger one's depth, as the classic door's one night alpha does.
 */
export function planeTint(dayUp: boolean, dayTint: number, add: readonly number[] | undefined, nightTint: ((add: readonly number[]) => number) | undefined): number {
  return !dayUp && add && nightTint ? nightTint(add) : dayTint;
}

/**
 * How a caster's shadow is drawn: `drawn` from the frame it shows, in its layer; `rest` from its first frame,
 * in its layer (a thing on a beat); `moving` from the frame it shows, through its own image (a thing that walks).
 */
export type CastMode = 'drawn' | 'rest' | 'moving';

/** One thing that casts: a world image or sprite, and how strongly it casts now. */
export interface Caster {
  readonly image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  readonly layer: CastLayerName;
  /** a person who only walks now and then is `moving` for the walk and `rest` again where they stand (the next update hides the shadow of the other mode) */
  mode: CastMode;
  enabled: boolean;
  /** a body (the player, the people): STYLE 4's body light, one step on each side, baked per sun key */
  readonly body: boolean;
  /** how it meets the ground (cast.ts Rest): standing on its feet, lying along the ground, or sunk into it */
  rest: Rest;
  /** the size its picture is shown at, as a share of the size its texture is drawn at (a boulder at 0.7 of its item picture): its shadow is cut to it; absent, whole */
  share?: number;
  /** Growth steps hold both the cast's size and the centre of each piece. */
  growthScale?: number;
  growthAt?: [number, number];
  grownShadow?: { whole: Shadow; size: number; shadow: Shadow };
  /** by night, the shadows this caster casts from the lights near it, at its feet (world px): one thing's own answer, so nothing else casts from a light and no layer repaints when a light moves (her.ts) */
  suns?: (x: number, y: number) => readonly HerSun[];
  /** Frame centre and bottom before a fixed caster's image was re-anchored to a hinge. */
  restAt?: readonly [number, number];
  /** how far the body is raised off the ground now, world px: the image is drawn that much higher, the shadow stays on the ground and gives up size and strength (a leap); below 0 the picture is drawn lower over the same ground (a wolf that sinks) */
  lift?: number;
  /** grass hides the feet now (painted.ts stepGrassCut): by day its shadow lays no sharp band at them, or the band shows as a dark box with ruled edges under a foot that is not seen */
  feetHid?: boolean;
  /** An airborne body's registered ground point, independent of its current silhouette. */
  ground?: readonly [number, number];
  /** grass cuts the legs: how far over its ground its shadow lies, world px (grass-rise.ts); its picture and its key stay */
  rise?: number;
  /** the boxes of a piece's parts that cast nothing (painted-stand.ts, cast: false) */
  castless?: readonly CastBox[];
  /** the draw it gave its plane last, with what that draw was made from (CastLayer.lay): the same numbers give the same draw, with nothing worked out again */
  laid?: Laid;
}

/** A caster's part of its mask's key: the same picture shown at another size has another mask. */
const shareKey = (c: Caster): string => (c.share === undefined ? '' : `*${c.share}`);

/** A moving caster's own shadow: its image, its contact line, and the texture both show now. */
interface Own {
  readonly image: Phaser.GameObjects.Image;
  readonly contact: Phaser.GameObjects.Graphics;
  key: string;
}

/**
 * Where the two shadow layers sit, between the ground and the things that stand on it. Both
 * are below `DEPTH.puff` (3.5), the shallowest thing `world.ts` lets cast, so with the sun in
 * the south (GK2 B) a caster is drawn over its own shadow and a thing standing north, nearer
 * the sun, covers the shadow that falls behind it.
 */
export const CAST_DEPTH = { under: 1.5, standing: 2.5, contact: 0.1 } as const;

const INK = `#${SHADOW.ink.toString(16).padStart(6, '0')}`;
const UNDER_KEY = 'cast-under';
const STANDING_KEY = 'cast-standing';

/** Frames whose alpha is too faint to cast: a hidden thing, a ghost, a growing node. */
const MIN_ALPHA = 0.02;
/** the least time between two cuts of the clouds' lift into a plane's canvas (a drift of 1.8 units a second moves under half a unit in it) */
const LIFT_EVERY_MS = 250;

/** A band's blur (layer px) under this is no blur: the contact stays the canvas's own sharp pixel. */
const BLUR_MIN = 0.6;
/** A band's blur at or over this is made at half the canvas's size (paintBands). */
const BLUR_HALF = 1.2;
/** A canvas of at most this many pixels (a moving caster's own shadow) is banded in plain arrays (paintBands). */
const SMALL_BANDS = 256 * 256;

/** How far the softest band's blur reaches past its runs, in layer px: the room an own texture keeps round its shadow and the squares a plane draws past its runs. */
function bandMargin(blur: number): number {
  return Math.ceil(FALLOFF.bands[FALLOFF.bands.length - 1]!.blur * blur * 3) + 1;
}

/**
 * A canvas texture whose canvas lives on the graphics card: its 2D context is made before Phaser's, which asks for one kept in memory (`willReadFrequently`) and gets this
 * one instead. The cast's canvases are only drawn and uploaded, never read, so their blurs run on the card and the upload is a copy on the card (the bands of L15
 * cost the pass a copy back to memory each on 08.12, and the pass doubled).
 */
function cardCanvas(scene: Phaser.Scene, key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  el.getContext('2d');
  const tex = scene.textures.addCanvas(key, el);
  if (!tex) throw new Error(`cast: the texture ${key} exists`);
  return tex;
}

/**
 * A picture painted once and not touched again, on a canvas that lives on the graphics card (cardCanvas): painted first and added as an image. A canvas texture would read it back as
 * it is added and send it again on refresh. Its filter is not set here: the game runs without antialias, so the engine sets nearest as it makes the texture, and a second
 * `setFilter` sends the whole picture once more (cover-upload.ts has the same rule for a canvas).
 */
function cardPicture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): void {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  paint(el.getContext('2d')!);
  if (!scene.textures.addImage(key, el as unknown as HTMLImageElement)) throw new Error(`cast: the texture ${key} exists`);
}

/** One caster's shadow as this frame lays it: which layer, the shadow's runs, and where its feet stand on the layer. */
interface Draw {
  layer: CastLayerName;
  shadow: Shadow;
  /** the frame's left edge and the feet row (the sprite's lowest solid row, footRows), in layer pixels from the layer's corner */
  x: number;
  y: number;
  /** how many rows under the feet everything but the contact is laid (cast.ts dropOf) */
  drop: number;
}

/** A caster's draw in a plane, what it was made from, and its part of the plane's key. Never written to once made: a caster whose numbers move gets a new one. */
export interface Laid extends Draw {
  readonly tex: string;
  readonly frame: Phaser.Textures.Frame;
  readonly density: number;
  readonly flip: boolean;
  readonly rest: Rest;
  /** the sun as the cache is keyed by it: the day's shear, and by night the caster's own light */
  readonly shear: string;
  readonly own: string;
  readonly left: number;
  readonly feet: number;
  readonly height: number;
  readonly ox: number;
  readonly oy: number;
  /** laid on a painted land (the shadow starts a little under the feet there) */
  readonly painted: boolean;
  readonly key: string;
}

/** One of the two layers: its canvas, the cells that draw it, its contact lines, and what it shows now. */
interface Plane {
  readonly key: string;
  readonly tex: Phaser.Textures.CanvasTexture;
  readonly depth: number;
  /** one image per `CELL` square a shadow reaches, each a frame of the one canvas; the rest of the pool is hidden */
  readonly cells: Phaser.GameObjects.Image[];
  used: number;
  readonly contact: Phaser.GameObjects.Graphics;
  /** what the plane shows now: the sun, the canvas and the blur (empty: nothing that holds), and each draw's key in order; a frame that would paint the same leaves it as it is */
  painted: string;
  readonly keys: string[];
  /** a copy of the canvas before the clouds' lift: the lift is cut again from it when the clouds drift, with no shadow painted again (only a plane that has a lift keeps one) */
  base?: HTMLCanvasElement;
  /** the lift's key the canvas shows now */
  liftKey: string;
  /** when the lift was last cut again (ms): a drift makes the key change a few times a second, and each cut is a whole canvas upload */
  liftAt?: number;
  /** the corner the canvas lies at, world units */
  at: { x: number; y: number };
}

/**
 * A weather's lift of the shadows (painted-sun.ts): where a cloud lies a shadow gives up part of its alpha. `key` says what the lift shows now (empty: none); `paint` cuts it out of a plane's
 * canvas laid at world (x, y) at `density` pixels a unit; `at` is the share of a shadow's depth a point loses, 0 to 1 (for the moving casters' own shadows).
 */
export interface ShadowLift {
  key(): string;
  paint(ctx: CanvasRenderingContext2D, x: number, y: number, density: number): void;
  at(x: number, y: number): number;
}

/**
 * The layers' corner steps by this many world pixels, and the canvas reaches one step past the view: the
 * camera scrolls inside it, so a layer whose casters stand still is not painted again while the player walks.
 */
const SNAP = 64;

/**
 * A layer is drawn in squares of this many world pixels, only those a shadow reaches. One quad the size of the
 * view, blended in every frame for each layer, is a cost a software renderer feels on a large screen; the
 * squares cover the shadows and little else, and the canvas they cut is still one, so overlaps stay one shadow.
 */
const CELL = 32;

export class CastLayer {
  private readonly scene: Phaser.Scene;
  private readonly sun: SunTable;
  private readonly density: number;
  /** a texture's own density (1 at 16 art px a tile, 4 at 64): the mask is brought onto the layer's grid by it */
  private readonly densityOf: (key: string) => number;
  private readonly planes: Record<CastLayerName, Plane>;
  private readonly casters: Caster[] = [];
  /** alpha masks by `texture#frame`, on the layer's grid, built once and kept: a sprite's shape does not move */
  private readonly masks = new Map<string, Mask | null>();
  /** the solid bits of a whole texture source, by the source, for the frames cut from it; null when the browser refuses the pixels */
  /** the shadow of each mask (and its mirror) under the sun of `shadowsSun`; a new shear empties it */
  private readonly shadows = new Map<string, Shadow>();
  private shadowsSun = '';
  /** each moving caster's own image */
  private readonly owns = new Map<Caster, Own>();
  /** the moving casters' textures under the sun of `shadowsSun`, by key, with the corner of each shadow's box */
  private readonly ownTex = new Map<string, { x: number; y: number }>();
  /** each body's light: an image over it holding only the pixels the light moved a step */
  private readonly bodies = new Map<Caster, Phaser.GameObjects.Image>();
  /** the body-light textures made so far, by texture and lit side */
  private readonly bodyTex = new Set<string>();
  /** the lights' suns by night, when the scene has a light layer */
  night: NightSun | undefined;
  /** a painted land's own-shadow contact line under a sparrow or a crow, as the classic door lays one (`?birdcontact=1`, read once when the scene's casters are built; off by default: the manager judges it at 1:1) */
  smallContact = false;

  /** a painted scene's shadow (painted.ts): white shapes multiplied in at this tint, so it takes the sun away and leaves the colour of what it falls on */
  multiply: { tint: number; blur: number; lift?: ShadowLift; day?: (minute: number) => number } | undefined;
  /** the colour of the shade's soft edge now (day-light.ts), undefined where it is plain */
  private warm: [number, number, number] | undefined;
  /** the tint a shadow of a lamp's takes: what the light it adds leaves of the ground's flat light (by night, when the sun's own tint is none); set by a painted land */
  nightTint: ((add: readonly number[]) => number) | undefined;
  /** by night, whether the scene lays a caster's shadow elsewhere (the night pool lays each standing thing's in the light's own box, painted-pool.ts `laid`, contact step 3): the layer lays none of its own then */
  pooled: ((img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite) => boolean) | undefined;
  /** whether a caster the pool lays still counts toward the plane's one night alpha and tint (on: handing a shadow to the pool changes no other shadow); off is a measure's lever, `hold=nopooledalpha` */
  pooledAlpha = true;
  seated: ((img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite) => boolean) | undefined;
  /**
   * The share (0 to 1) of the light a cover already takes at a world point: a moving caster's own shadow weakens by it, so under a wood's cover the figure's shadow is not a second
   * shade laid on the first. Unset leaves every shadow whole.
   */
  weaken: ((x: number, y: number) => number) | undefined;
  /** a moving caster's own shadow is laid at this depth instead of its layer's (a measuring lever: S4's positive control lifts her shadow over what stands in front of her) */
  ownDepth: number | undefined;
  /** the one flat shadow of 20.10 (a measure's before, `hold=flatcast`): every run at the full depth and the layer's blur, every caster standing */
  flat = false;
  /** how many own shadow textures were made (each is one canvas upload): a walk among lights makes a few and then reuses them */
  ownMade = 0;
  /** counts the layers' paints, for whoever keeps a copy of them */
  version = 0;
  /** the layers' canvas now, in world units: a shader lying over them reads the shadow from it */
  private box: { x: number; y: number; w: number; h: number } | undefined;
  /** the per-frame scratch of `update`, reused so the shadow pass allocates nothing a frame: the casters placed and lit, the two layers' draws, and the view's area */
  private readonly placedSet = new Set<Caster>();
  private readonly litSet = new Set<Caster>();
  private readonly draws: Record<CastLayerName, Laid[]> = { under: [], standing: [] };
  private readonly movedPlanes: Record<CastLayerName, boolean> = { under: false, standing: false };
  private readonly areaRect = new Phaser.Geom.Rectangle(0, 0, 0, 0);
  /** the scratch canvases of the bands (paintBands): the bands laid, one band's runs, and the same blurred */
  private readonly bandCanvases: CanvasRenderingContext2D[] = [];
  /** the plain-array bands of a moving caster's own shadow (paintBands) */
  private readonly smallBands = new BandPainter();

  constructor(scene: Phaser.Scene, sun: SunTable, density = 1, densityOf: (key: string) => number = () => 1) {
    this.scene = scene;
    this.sun = sun;
    this.density = Math.max(1, Math.round(density));
    this.densityOf = densityOf;
    const plane = (key: string, depth: number): Plane => {
      if (scene.textures.exists(key)) scene.textures.remove(key);
      const tex = cardCanvas(scene, key, 1, 1);
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      return {
        key,
        tex,
        depth,
        cells: [],
        used: 0,
        contact: scene.add.graphics().setDepth(depth + CAST_DEPTH.contact).setVisible(false),
        painted: '',
        keys: [],
        liftKey: '',
        at: { x: 0, y: 0 },
      };
    };
    this.planes = { under: plane(UNDER_KEY, CAST_DEPTH.under), standing: plane(STANDING_KEY, CAST_DEPTH.standing) };
  }

  /** Registers one thing that casts; the scene keeps the returned caster to turn it off. */
  add(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, layer: CastLayerName, mode: CastMode = 'drawn', body = false, rest: Rest = 'standing', share = 1): Caster {
    const caster: Caster = { image, layer, mode, enabled: true, body, rest, ...(share === 1 ? {} : { share }) };
    this.casters.push(caster);
    return caster;
  }

  /** Takes one caster out for good, for an image the scene is about to destroy (a loose stone that changed): its own shadow pieces go with it, and a plane that showed it is painted again on the next update. Never per frame. */
  remove(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const at = this.casters.findIndex((c) => c.image === image);
    if (at < 0) return;
    const caster = this.casters[at]!;
    this.casters.splice(at, 1);
    const own = this.owns.get(caster);
    if (own) {
      own.image.destroy();
      own.contact.destroy();
      this.owns.delete(caster);
    }
    const body = this.bodies.get(caster);
    if (body) {
      body.destroy();
      this.bodies.delete(caster);
    }
  }

  /** The caster an image was registered as, for a node that is ready or taken. */
  of(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): Caster | undefined {
    return this.casters.find((c) => c.image === image);
  }

  /** Each moving caster's own shadow as it shows now, with the caster: it reaches past the caster's frame, so what stands in front of the caster is asked about its box too. */
  eachOwnShadow(fn: (caster: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, shadow: Phaser.GameObjects.Image) => void): void {
    for (const [caster, own] of this.owns) if (own.image.visible) fn(caster.image, own.image);
  }

  /** Drops every caster, for a rescan after the scene adds or removes a kind of thing. */
  clear(): void {
    this.casters.length = 0;
    for (const p of Object.values(this.planes)) p.painted = '';
    for (const own of this.owns.values()) {
      own.image.destroy();
      own.contact.destroy();
    }
    this.owns.clear();
    for (const img of this.bodies.values()) img.destroy();
    this.bodies.clear();
  }

  /** Where the layers' canvas lies in the world, once something was laid. */
  canvasBox(): { x: number; y: number; w: number; h: number } | undefined {
    return this.box;
  }

  /**
   * Lays the shadows of this minute into the two layers, around the view of the camera. Every
   * caster's runs are painted opaque, so two shadows that meet are one shape; the layer is
   * then drawn once at the table's alpha. A layer is painted only when what it shows moved.
   */
  update(minute: number, view?: Phaser.Geom.Rectangle): void {
    const weight = this.multiply?.day?.(minute) ?? 0;
    const day = daySun(sunAt(this.sun, minute), weight);
    this.warm = day.up ? warmEdge(weight) : undefined;
    if (!day.up && !this.night && !this.casters.some((c) => c.suns)) {
      this.hide();
      return;
    }
    // by night every caster has its own sun, the light whose pool it stands in; the cache is then keyed per sun
    const shear = day.up ? `${sunKey(day)}${this.warm ? `w${this.warm.join('.')}` : ''}` : 'night';
    const stale = shear !== this.shadowsSun ? [...this.ownTex.keys()] : [];
    if (shear !== this.shadowsSun) {
      this.shadows.clear();
      this.ownTex.clear();
      this.shadowsSun = shear;
    }
    const placed = this.placedSet;
    placed.clear();
    const v = view ?? this.scene.cameras.main.worldView;
    // the corner on a step of SNAP world pixels and the canvas a step wider than the view, so the view always
    // lies inside it and a shadow keeps its pixels however the camera scrolls
    const ox = Math.floor(v.x / SNAP) * SNAP;
    const oy = Math.floor(v.y / SNAP) * SNAP;
    const ww = (Math.ceil(v.width / SNAP) + 1) * SNAP;
    const wh = (Math.ceil(v.height / SNAP) + 1) * SNAP;
    const area = this.areaRect.setTo(ox, oy, ww, wh);
    this.box = { x: ox, y: oy, w: ww, h: wh };
    const draws = this.draws;
    draws.under.length = 0;
    draws.standing.length = 0;
    const head = `${shear}|${ox},${oy},${ww},${wh}|${this.multiply?.blur ?? 0}${this.flat ? '|flat' : ''}`;
    const moved = this.movedPlanes;
    moved.under = head !== this.planes.under.painted;
    moved.standing = head !== this.planes.standing.painted;
    const lit = this.litSet;
    lit.clear();
    let nightAlpha = 0;
    let nightAdd: readonly number[] | undefined;
    let nightAdded = 0;
    const fit = this.fit;
    for (const caster of this.casters) {
      if (!caster.enabled || caster.growthScale === 0) continue;
      const img = caster.image;
      if (!img.visible || img.alpha <= MIN_ALPHA) continue;
      fit.caster = undefined;
      // a plain caster (no body light, no lights of its own, not laid by the night pool) that lies outside the canvas casts nothing and feeds neither the plane's alpha nor its tint,
      // so it is passed over before the night's sun is looked up for it (a pure read of every light) and before its key is built: the same shadows, fewer calls
      const pooled = !day.up && this.pooled?.(img) === true;
      if (!caster.body && (day.up || (this.night && !caster.suns && !pooled))) {
        const reached = this.reaches(caster, img, area);
        if (this.verify) this.checkReach(caster, img, area, reached);
        if (!reached) {
          this.counters.passed++;
          continue;
        }
      }
      // by night a caster with its own lights (her) casts from each; the rest cast from the one light whose pool holds them, when the scene has a light layer
      // (hers are looked up at her place, as the night pool does: her ground is only where the shadow lies, so its direction does not turn as a gait starts or stops)
      const sunAt = (caster.suns ? undefined : caster.ground) ?? caster.restAt ?? caster.growthAt;
      const sunX = sunAt ? sunAt[0] : img.x;
      const sunY = sunAt ? sunAt[1] : img.y;
      const mine = !day.up ? caster.suns?.(sunX, sunY) : undefined;
      if (!day.up && !mine && this.night) this.counters.nightSuns++;
      const sun = mine ? mine[0] : day.up ? day : this.night?.(sunX, sunY);
      if (!sun) continue;
      const own = day.up ? '' : `@${mine ? mine.map((m) => `${sunKey(m)}:${m.alpha}`).join('+') : sunKey(sun)}`;
      if (caster.body && this.placeBody(caster, sun)) lit.add(caster);
      if (!day.up && !mine && pooled) {
        if (!this.pooledAlpha) continue;
        // the pool lays its shadow, but the plane's one alpha and tint stay what they were with it: handing a shadow to the pool changes no other shadow (the bounded rule, DECISIONS 2026-12-14)
        const added = sun.add ? sun.add[0]! + sun.add[1]! + sun.add[2]! : 0;
        if (added > nightAdded) {
          nightAdd = sun.add;
          nightAdded = added;
        }
        nightAlpha = Math.max(nightAlpha, sun.alpha);
        continue;
      }
      // a thing on a beat casts its first frame, so the beat leaves the layer as it is (a caster passed the reach test above has these already)
      if (fit.caster !== caster && !this.reaches(caster, img, area)) continue;
      const frame = fit.frame!;
      const box = fit.box;
      const density = box[0]!;
      const height = box[2]!;
      const left = box[3]!;
      const feet = box[4]!;
      const tex = img.texture.key;
      const flip = img.flipX;
      const rest: Rest = this.flat ? 'standing' : caster.rest;
      if (caster.mode === 'moving') {
        const maskKey = `${tex}#${frame.name}${shareKey(caster)}`;
        // feet in deep grass: the sharp band at the feet is left out (cast.ts Sun.bare), under a key of its own; the rest of the shadow stays as it lies in the open
        const hid = day.up && caster.feetHid === true && !!this.multiply;
        const from = hid ? `${own}:b` : own;
        const shadow = this.shadowUnder(maskKey, frame, density, flip, hid ? { ...sun, bare: true } : sun, mine, from, rest);
        if (!shadow) continue;
        // by night the own shadow takes away the light its pool adds (hers per light, a wandering animal's from its pool); by day the plane's tint
        const added = mine ? mine[0]!.add : sun.add;
        this.placeOwn(caster, shadow, `${maskKey}${flip ? '~' : ''}${from}${rest === 'standing' ? '' : `:${rest}`}`, left, feet, mine ? mine.reduce((a, m) => Math.max(a, m.alpha), 0) * this.sun.alpha : sun.alpha, added && this.nightTint ? this.nightTint(added) : undefined);
        placed.add(caster);
        continue;
      }
      const seated = this.seated?.(img) === true;
      const from = seated ? `${own}:seat` : own;
      let laid = caster.laid;
      if (
        !laid || laid.left !== left || laid.feet !== feet || laid.frame !== frame || laid.tex !== tex || laid.ox !== ox || laid.oy !== oy || laid.shear !== shear || laid.own !== from ||
        laid.flip !== flip || laid.rest !== rest || laid.height !== height || laid.density !== density || laid.painted !== !!this.multiply
      ) laid = caster.laid = this.lay(caster, frame, density, height, left, feet, ox, oy, shear, seated ? { ...sun, seated } : sun, mine, from, rest);
      if (!laid) continue;
      const list = draws[caster.layer];
      if (this.planes[caster.layer].keys[list.length] !== laid.key) moved[caster.layer] = true;
      list.push(laid);
      // a plane is drawn at one alpha: by night, the strongest of the gated lights its shadows come from
      const added = sun.add ? sun.add[0]! + sun.add[1]! + sun.add[2]! : 0;
      if (added > nightAdded) {
        nightAdd = sun.add;
        nightAdded = added;
      }
      nightAlpha = Math.max(nightAlpha, sun.alpha);
    }
    fit.caster = undefined;
    fit.frame = undefined;
    for (const [caster, img] of this.bodies) if (!lit.has(caster) && img.visible) img.setVisible(false);
    const alpha = day.up ? day.alpha : nightAlpha;
    const tint = this.multiply ? planeTint(day.up, this.multiply.tint, nightAdd, this.nightTint) : 0;
    for (const name of ['under', 'standing'] as const) {
      const p = this.planes[name];
      // a plane with no shadow now and none at its last paint is empty, on its canvas and on the card (the paint that took its last shadow off cleared and sent it, and the clouds' lift
      // only cuts): a new sun, canvas or blur and a drifted cloud change nothing on it, so it is not painted, lifted or sent again. Nothing draws it either: it has no cells.
      // `version` still counts where a paint or a lift would have counted it: the copies of the shadows also hold the walls' shade, and their readers take it by this number.
      if (!draws[name].length && !p.keys.length) {
        const lift = this.multiply?.lift;
        if (moved[name]) {
          p.painted = head;
          if (lift) p.liftKey = lift.key();
          this.version++;
        } else if (lift && lift.key() !== p.liftKey && performance.now() - (p.liftAt ?? 0) >= LIFT_EVERY_MS) {
          p.liftKey = lift.key();
          p.liftAt = performance.now();
          this.version++;
        }
      } else if (moved[name] || p.keys.length !== draws[name].length) {
        this.paint(p, draws[name], ww * this.density, wh * this.density, ox, oy);
        p.painted = head;
        p.keys.length = 0;
        for (const d of draws[name]) p.keys.push(d.key);
      } else if (this.multiply?.lift && this.multiply.lift.key() !== p.liftKey && performance.now() - (p.liftAt ?? 0) >= LIFT_EVERY_MS) this.relift(p, this.multiply.lift);
      for (let i = 0; i < p.used; i++) {
        const cell = p.cells[i]!;
        if (this.multiply) cell.setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(tint).setAlpha(1);
        else cell.setAlpha(alpha);
      }
      p.contact.setPosition(ox, oy).setVisible(!this.multiply);
    }
    for (const [caster, own] of this.owns) if (!placed.has(caster)) this.hideOwn(own);
    // the last shear's textures go once nothing shows them
    for (const key of stale) if (!this.ownTex.has(key)) this.dropTexture(key);
  }

  /** A standing caster's draw in its plane, made from its numbers of this frame; undefined when it casts nothing. */
  private lay(
    caster: Caster, frame: Phaser.Textures.Frame, density: number, height: number, left: number, feet: number, ox: number, oy: number,
    shear: string, sun: Sun, mine: readonly HerSun[] | undefined, own: string, rest: Rest,
  ): Laid | undefined {
    this.counters.laid++;
    const tex = caster.image.texture.key;
    const flip = caster.image.flipX;
    const clip = caster.castless;
    const maskKey = `${tex}#${frame.name}${shareKey(caster)}${clip ? '^c' : ''}`;
    const size = caster.growthScale ?? 1;
    const whole = this.shadowUnder(maskKey, frame, size === 1 ? density : this.densityOf(tex), flip, sun, mine, own, rest, clip);
    if (!whole) return undefined;
    let shadow = whole;
    if (size !== 1) {
      let kept = caster.grownShadow;
      if (kept?.whole !== whole || kept.size !== size) {
        kept = caster.grownShadow = { whole, size, shadow: growthShadow(whole, size) };
      }
      shadow = kept.shadow;
    } else caster.grownShadow = undefined;
    const painted = !!this.multiply;
    const x = Math.round((left - ox) * this.density);
    // the shadow's row 0 on the sprite's lowest row, not on the frame's edge under it (footRows)
    const y = footRows(Math.round((feet - oy) * this.density), shadow).shadow;
    // the standard's shadow starts a little under the feet, by 3% of the piece's height (in the layer's rows: the frame's height at its density), all but its contact, which
    // stays on the feet (cast.ts dropOf); a lying or sunk thing's shadow keeps its rows where the thing lies, so it is not moved
    const drop = painted && (rest === 'standing' || rest === 'rooted') ? Math.trunc(height * this.density * 0.03) : 0;
    const key = `${maskKey}${flip ? '~' : ''}${own}${rest === 'standing' ? '' : `:${rest}`}${size === 1 ? '' : `*${size}`}@${x},${y}${drop ? `+${drop}` : ''}`;
    return { layer: caster.layer, shadow, x, y, drop, tex, frame, density, flip, rest, shear, own, left, feet, height, ox, oy, painted, key };
  }

  /** The shadow a caster lays, under its one sun or its own several; undefined when it lays nothing. */
  private shadowUnder(maskKey: string, frame: Phaser.Textures.Frame, density: number, flip: boolean, sun: Sun, mine: readonly HerSun[] | undefined, own: string, rest: Rest, clip?: readonly CastBox[]): Shadow | undefined {
    const shadow = mine ? this.shadowOfMany(maskKey, frame, density, flip, mine, own, rest, clip) : this.shadowFor(maskKey, frame, density, flip, sun, own, rest, clip);
    // a sunk thing casts nothing past itself but keeps its contact (the classic door's line under it)
    return shadow && (shadow.spans.length > 0 || shadow.contact.length > 0) ? shadow : undefined;
  }

  /**
   * Removes an own shadow's texture and lets go of every image that still names it. A hidden image keeps the key of the texture it showed last: when that key came round again
   * (the same sun and the same frame, a day later or in a measure that jumps the clock) the texture was made new under the old key, the image's key matched and it was never set to
   * the new texture, so it was drawn from a destroyed frame and Phaser's render step died on a null source (found 14.11, round 5 R1; born with the pass on 24.10).
   */
  private dropTexture(key: string): void {
    for (const own of this.owns.values()) if (own.key === key) own.key = '';
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
  }

  /** Turns the pass off, for the night and for a scene that is leaving. */
  hide(): void {
    for (const p of Object.values(this.planes)) {
      for (const cell of p.cells) cell.setVisible(false);
      p.used = 0;
      p.contact.clear().setVisible(false);
      p.painted = '';
    }
    for (const own of this.owns.values()) this.hideOwn(own);
    for (const img of this.bodies.values()) img.setVisible(false);
  }

  /**
   * A body's light (STYLE 4): an image over the body showing its frame with the lit side a step lighter and the far
   * side a step darker, from a copy of its texture baked once per side. False at noon, when no side is lit.
   */
  private placeBody(caster: Caster, sun: Sun): boolean {
    const side = litSide(sun.sx);
    const img = caster.image;
    if (!side) return false;
    // a mirrored sprite shows its texture's right on the left, so its lit side in the texture is the other one
    const texSide = img.flipX ? (side === 'left' ? 'right' : 'left') : side;
    const key = this.bodyTexture(img.texture.key, texSide);
    if (!key) return false;
    let over = this.bodies.get(caster);
    if (!over) {
      over = this.scene.add.image(0, 0, key);
      this.bodies.set(caster, over);
    }
    if (over.texture.key !== key || over.frame.name !== img.frame.name) over.setTexture(key, img.frame.name);
    over
      .setPosition(img.x, img.y)
      .setOrigin(img.originX, img.originY)
      .setScale(img.scaleX, img.scaleY)
      .setFlipX(img.flipX)
      .setAngle(img.angle)
      .setDepth(img.depth + 0.0005)
      .setAlpha(img.alpha)
      .setVisible(true);
    if (img.isTinted) over.setTint(img.tintTopLeft);
    else over.clearTint();
    return true;
  }

  /** The body-light copy of a texture, every frame lit from one side; made once and kept. Undefined when the pixels are refused. */
  private bodyTexture(tex: string, side: 'left' | 'right'): string | undefined {
    const key = `body:${tex}:${side}`;
    if (this.bodyTex.has(key)) return key;
    const texture = this.scene.textures.get(tex);
    const source = texture.getSourceImage() as CanvasImageSource & { width: number; height: number };
    try {
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return undefined;
      ctx.drawImage(source, 0, 0);

      const out = ctx.createImageData(canvas.width, canvas.height);
      const names = texture.getFrameNames();
      const frames = names.length > 0 ? names.map((n) => texture.get(n)) : [texture.get()];
      for (const f of frames) {
        const sub = ctx.getImageData(f.cutX, f.cutY, f.cutWidth, f.cutHeight);
        const lit = new Uint8ClampedArray(sub.data.length);
        // the body's own pixels, at the frame's density: STYLE 4's 4 art px are 4 of the sprite's pixels at 64 a tile
        bodyLight(sub.data, f.cutWidth, f.cutHeight, side, lit, Math.max(1, Math.round((4 * this.densityOf(tex)) / 4)));
        for (let y = 0; y < f.cutHeight; y++) out.data.set(lit.subarray(y * f.cutWidth * 4, (y + 1) * f.cutWidth * 4), ((f.cutY + y) * canvas.width + f.cutX) * 4);
      }
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      const made = this.scene.textures.createCanvas(key, canvas.width, canvas.height) as Phaser.Textures.CanvasTexture;
      made.getContext().putImageData(out, 0, 0);
      for (const f of frames) if (f.name !== '__BASE') made.add(f.name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
      made.refresh();
      // the overlay is sampled as the figure under it (kit-smooth.ts): smooth on a smooth figure, nearest otherwise
      followKit(this.scene.game, key);
      this.bodyTex.add(key);
      return key;
    } catch {
      return undefined;
    }
  }

  destroy(): void {
    for (const p of Object.values(this.planes)) {
      for (const cell of p.cells) cell.destroy();
      p.cells.length = 0;
      p.contact.destroy();
    }
    this.clear();
    for (const key of [UNDER_KEY, STANDING_KEY, ...this.ownTex.keys()]) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    this.ownTex.clear();
  }

  /**
   * Lays a moving caster's shadow through its own image: the texture of this frame and shear is made the
   * first time it is needed and kept, so a walk only places an image and swaps among a few textures.
   */
  private placeOwn(caster: Caster, shadow: Shadow, shadowKey: string, left: number, feet: number, alpha: number, tint?: number): void {
    const key = `cast:${shadowKey}@${this.shadowsSun}${this.multiply ? `~b${this.multiply.blur}${this.flat ? 'f' : ''}` : ''}`;
    let corner = this.ownTex.get(key);
    if (!corner) {
      const box = shadowBox(shadow);
      // on a painted land the own shadow is laid in its bands of height (L15), with room round it for the softest band's edge
      const pad = this.multiply ? bandMargin(this.multiply.blur) : 0;
      // no new picture while neither the body nor its shadow is in a view (a long evening shadow arrives first): asked again every frame, so it is made on the frame either comes in
      if (!this.ownInViews(caster, caster.ground ? 0 : shadow.base, box, pad, left, feet)) {
        const hidden = this.owns.get(caster);
        if (hidden) this.hideOwn(hidden);
        return;
      }
      this.dropTexture(key);
      cardPicture(this.scene, key, box.w + 2 * pad, box.h + 2 * pad, (ctx) => {
        if (this.multiply) this.paintBands(ctx, [{ x: pad - box.x, y: pad - box.y, shadow }], box.w + 2 * pad, box.h + 2 * pad, this.multiply.blur);
        else {
          ctx.fillStyle = INK;
          for (const span of shadow.spans) ctx.fillRect(span.x - box.x, span.y - box.y, span.w, 1);
        }
      });
      corner = { x: box.x - pad, y: box.y - pad };
      this.ownTex.set(key, corner);
      this.ownMade++;
    }
    const depth = this.ownDepth ?? CAST_DEPTH[caster.layer];
    let own = this.owns.get(caster);
    if (!own) {
      own = {
        image: this.scene.add.image(0, 0, key).setOrigin(0).setDepth(depth),
        contact: this.scene.add.graphics().setDepth(depth + CAST_DEPTH.contact),
        key: '',
      };
      this.owns.set(caster, own);
    }
    own.image.setDepth(depth);
    const scale = 1 / this.density;
    if (own.key !== key) {
      own.image.setTexture(key);
      own.contact.clear();
      own.contact.fillStyle(SHADOW.ink, SHADOW.contact);
      for (const [a, b] of shadow.contact) own.contact.fillRect(a * scale, scale, (b - a + 1) * scale, scale);
      own.key = key;
    }
    // the shape is on the layer's art grid (the shadow's rows), the place follows the body at the screen pixel (free-place.ts ownShadowAt; the owner, 15.12)
    // an airborne body registers its ground row, so its shadow lies on that row itself and not a silhouette's base below it
    const { x, y } = ownShadowAt(left, feet, caster.ground ? 0 : shadow.base, this.density, this.scene.cameras.main.zoom);
    const gx = caster.ground?.[0] ?? caster.image.x;
    const weak = this.multiply && this.weaken ? 1 - Math.min(1, Math.max(0, this.weaken(gx, feet))) : 1;
    // under a cloud the moving shadow fades with the painted ones (the lift is read at its foot)
    const keep = weak * (this.multiply?.lift ? 1 - this.multiply.lift.at(gx, feet) : 1);
    // raised off the ground the shadow stays on it, smaller and lighter, about its own middle (shadowAtLift)
    const up = caster.lift ? shadowAtLift(caster.lift) : { size: 1, strength: 1 };
    const leftEdge = x + corner.x * scale;
    const topEdge = y + corner.y * scale;
    const sx = (caster.ground ? caster.ground[0] - leftEdge : own.image.width * scale / 2) * (1 - up.size);
    const sy = (caster.ground ? caster.ground[1] - (caster.rise ?? 0) - topEdge : own.image.height * scale / 2) * (1 - up.size);
    own.image.setPosition(leftEdge + sx, topEdge + sy).setScale(scale * up.size).setAlpha((this.multiply ? keep : alpha) * up.strength).setVisible(true);
    if (this.multiply) own.image.setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(tint ?? this.multiply.tint);
    own.contact.setPosition(x, y).setVisible((!this.multiply || (this.smallContact && isSmallBird(caster.image.texture.key))) && (caster.lift ?? 0) <= 0);
  }

  private ownInViews(caster: Caster, base: number, box: { x: number; y: number; w: number; h: number }, pad: number, left: number, feet: number): boolean {
    const cameras = this.scene.cameras.cameras;
    if (spriteInViews(cameras, caster.image)) return true;
    const scale = 1 / this.density;
    const at = ownShadowAt(left, feet, base, this.density, this.scene.cameras.main.zoom);
    const x = at.x + (box.x - pad) * scale, y = at.y + (box.y - pad) * scale;
    // a lifted caster's shadow is drawn in toward its ground point (shadowAtLift), so that point is part of where it can lie
    const [gx, gy] = caster.ground ? [caster.ground[0], caster.ground[1] - (caster.rise ?? 0)] : [x, y];
    return inViews(cameras, Math.min(x, gx), Math.min(y, gy), Math.max(x + (box.w + 2 * pad) * scale, gx), Math.max(y + (box.h + 2 * pad) * scale, gy));
  }

  private hideOwn(own: Own): void {
    if (!own.image.visible && !own.contact.visible) return;
    own.image.setVisible(false);
    own.contact.setVisible(false);
  }

  /** Paints one layer's shadows and contact lines, uploads its canvas once, and lays the cells its shadows reach. */
  private paint(p: Plane, draws: readonly Draw[], cw: number, ch: number, ox: number, oy: number): void {
    if (p.tex.width !== cw || p.tex.height !== ch) {
      p.tex.setSize(cw, ch);
      // the squares made before the canvas changed size keep the picture coordinates of the old size: lay them again on the new one (found 12.11 on the column: after a zoom change
      // a shadow was cut at a square's edge, the square showing another part of the canvas)
      for (const n of p.tex.getFrameNames(false)) {
        const f = p.tex.get(n);
        f.setCutPosition(f.cutX, f.cutY);
      }
    }
    const ctx = p.tex.getContext();
    ctx.clearRect(0, 0, cw, ch);
    p.contact.clear();
    p.contact.fillStyle(SHADOW.ink, SHADOW.contact);
    const scale = 1 / this.density;
    // a painted land's shadow is laid in bands of height, each at its strength and blur (L15); the classic door's stays one flat ink, its contact line under the feet
    if (this.multiply) this.paintBands(ctx, draws, cw, ch, this.multiply.blur);
    else {
      ctx.fillStyle = INK;
      for (const d of draws) for (const span of d.shadow.spans) ctx.fillRect(d.x + span.x, d.y + span.y, span.w, 1);
    }
    // the contact line under the feet: the decided 45%, one layer pixel deep, on the row under the feet row
    for (const d of draws) for (const [a, b] of d.shadow.contact) p.contact.fillRect((d.x + a) * scale, (d.y + 1) * scale, (b - a + 1) * scale, scale);
    const lift = this.multiply?.lift;
    p.at = { x: ox, y: oy };
    if (lift) {
      // the canvas before the lift is kept, so a cloud that drifts cuts the lift again without painting the shadows again
      const base = (p.base ??= document.createElement('canvas'));
      base.width = cw;
      base.height = ch;
      base.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
      p.liftKey = lift.key();
      if (p.liftKey) lift.paint(ctx, ox, oy, this.density);
    } else if (p.base) p.base = undefined;
    this.version++;
    // the canvas was painted after it was made, so it is uploaded now
    p.tex.refresh();
    // the squares a shadow reaches, each drawn as a frame of the canvas (the canvas is a whole number of them)
    const cell = CELL * this.density;
    const cols = Math.ceil(cw / cell);
    const rows = Math.ceil(ch / cell);
    const hit = new Set<number>();
    // a blurred band reaches past its runs: the squares take its soft edge too
    const m = this.multiply ? bandMargin(this.multiply.blur) : 0;
    for (const d of draws) {
      const box = shadowBox(d.shadow, d.drop, this.flat);
      const x0 = Math.max(0, Math.floor((d.x + box.x - m) / cell));
      const x1 = Math.min(cols - 1, Math.floor((d.x + box.x + box.w - 1 + m) / cell));
      const y0 = Math.max(0, Math.floor((d.y + box.y - m) / cell));
      const y1 = Math.min(rows - 1, Math.floor((d.y + box.y + box.h - 1 + m) / cell));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) hit.add(cy * cols + cx);
    }
    let used = 0;
    for (const n of hit) {
      const cx = n % cols;
      const cy = Math.floor(n / cols);
      const name = `${cx},${cy}`;
      if (!p.tex.has(name)) p.tex.add(name, 0, cx * cell, cy * cell, cell, cell);
      let img = p.cells[used];
      if (!img) {
        img = this.scene.add.image(0, 0, p.key, name).setOrigin(0).setDepth(p.depth);
        p.cells.push(img);
      }
      img.setTexture(p.key, name).setPosition(ox + cx * CELL, oy + cy * CELL).setScale(scale).setVisible(true);
      used++;
    }
    for (let i = used; i < p.cells.length; i++) p.cells[i]!.setVisible(false);
    p.used = used;
  }

  /**
   * Lays shadows in bands of the height that throws them (L15, FALLOFF): each band's runs filled white on a scratch canvas, blurred by the band's share of the layer's
   * `blur`, then laid at the band's strength. The farthest band goes first and each nearer one takes the place of what lies under it (cut out, then laid), so where two
   * bands or two casters meet the ground holds the nearer, stronger one: overlaps stay one shadow, as with the one flat cast before.
   */
  private paintBands(ctx: CanvasRenderingContext2D, draws: readonly BandDraw[], w: number, h: number, blur: number): void {
    const bands = FALLOFF.bands;
    const nb = this.flat ? 1 : bands.length;
    const runs: number[][] = [];
    const box: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let b = 0; b < nb; b++) {
      runs.push([]);
      box.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    }
    for (const d of draws) {
      const spans = d.shadow.spans;
      const zs = d.shadow.z;
      const as = d.shadow.a;
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i]!;
        const b = this.flat ? 0 : bandOf(zs?.[i] ?? 0);
        const x = d.x + sp.x;
        const y = d.y + sp.y + dropOf(b, d.drop ?? 0, this.flat);
        runs[b]!.push(x, y, sp.w, as?.[i] ?? 1);
        const bx = box[b]!;
        if (x < bx.x0) bx.x0 = x;
        if (y < bx.y0) bx.y0 = y;
        if (x + sp.w > bx.x1) bx.x1 = x + sp.w;
        if (y + 1 > bx.y1) bx.y1 = y + 1;
      }
    }
    // the bands are laid straight on the canvas, which lives on the graphics card as its scratch canvases do (cardCanvas): nothing is copied back to memory
    // a moving caster's own small shadow is banded in plain arrays and put on its canvas at once: on the graphics card each band's blur and laying are a round trip of
    // their own (1.2 ms an own shadow, a dozen of them at each step of the sun, 08.12), in arrays a few hundred microseconds
    if (w * h <= SMALL_BANDS) {
      const a = this.smallBands.paint(draws, w, h, blur, this.flat);
      const img = ctx.createImageData(w, h);
      const px = new Uint32Array(img.data.buffer);
      // little-endian RGBA: white, the strength in the top byte
      for (let i = 0; i < w * h; i++) {
        const v = a[i]!;
        if (v <= 0) px[i] = 0;
        else {
          let rgb = 0xffffff;
          if (this.warm && v < 0.5) {
            const [r, g, b] = warmPixel(v, this.warm);
            rgb = r | (g << 8) | (b << 16);
          }
          px[i] = (((v >= 1 ? 255 : (v * 255 + 0.5) | 0) << 24) | rgb) >>> 0;
        }
      }
      ctx.putImageData(img, 0, 0);
      return;
    }
    const acc = ctx;
    const hard = this.scratch(0, w, h);
    const soft = this.scratch(1, w, h);
    acc.clearRect(0, 0, w, h);
    // the first band laid has nothing under it to cut out
    let first = true;
    for (let b = nb - 1; b >= 0; b--) {
      const list = runs[b]!;
      if (list.length === 0) continue;
      const r = this.flat ? blur : bands[b]!.blur * blur;
      const s = this.flat ? 1 : bands[b]!.s;
      if (r < BLUR_MIN) {
        // a sharp band (the contact) is filled straight onto the bands: its runs cut out what lies under them and are laid at the band's strength
        acc.fillStyle = '#ffffff';
        if (!first && s < 1) {
          acc.globalCompositeOperation = 'destination-out';
          for (let i = 0; i < list.length; i += 4) acc.fillRect(list[i]!, list[i + 1]!, list[i + 2]!, 1);
        }
        acc.globalCompositeOperation = 'source-over';
        // a run laid at a share of the band's strength (Shadow.a) keeps it
        for (let i = 0; i < list.length; i += 4) {
          acc.globalAlpha = s * list[i + 3]!;
          acc.fillRect(list[i]!, list[i + 1]!, list[i + 2]!, 1);
        }
        acc.globalAlpha = 1;
        first = false;
        continue;
      }
      const m = Math.ceil(r * 3) + 1;
      const bx = box[b]!;
      const x0 = Math.max(0, bx.x0 - m);
      const y0 = Math.max(0, bx.y0 - m);
      const x1 = Math.min(w, bx.x1 + m);
      const y1 = Math.min(h, bx.y1 + m);
      if (x1 <= x0 || y1 <= y0) continue;
      const bw = x1 - x0;
      const bh = y1 - y0;
      hard.clearRect(x0, y0, bw, bh);
      hard.fillStyle = '#ffffff';
      for (let i = 0; i < list.length; i += 4) {
        hard.globalAlpha = list[i + 3]!;
        hard.fillRect(list[i]!, list[i + 1]!, list[i + 2]!, 1);
      }
      hard.globalAlpha = 1;
      // the band blurred: a soft one at half its size (a quarter of the pixels and half the radius, the same softness for a fraction of the cost), laid back up smoothed
      const half = r >= BLUR_HALF;
      const sw = half ? Math.ceil(bw / 2) : bw;
      const sh = half ? Math.ceil(bh / 2) : bh;
      soft.clearRect(0, 0, sw + 2, sh + 2);
      soft.imageSmoothingEnabled = true;
      soft.filter = `blur(${half ? r / 2 : r}px)`;
      soft.drawImage(hard.canvas, x0, y0, bw, bh, 0, 0, sw, sh);
      soft.filter = 'none';
      acc.imageSmoothingEnabled = true;
      if (!first) {
        acc.globalCompositeOperation = 'destination-out';
        acc.drawImage(soft.canvas, 0, 0, sw, sh, x0, y0, bw, bh);
      }
      acc.globalCompositeOperation = 'source-over';
      acc.globalAlpha = s;
      acc.drawImage(soft.canvas, 0, 0, sw, sh, x0, y0, bw, bh);
      acc.globalAlpha = 1;
      first = false;
    }
    acc.globalAlpha = 1;
    acc.globalCompositeOperation = 'source-over';
    if (this.warm) this.warmBands(acc, w, h, this.warm);
  }

  /**
   * The warm soft edge on bands already laid, on the graphics card (nothing is read back): a copy laid twice by adding holds white at min(1, 2a); the bands are filled with the
   * edge's colour and that copy laid on top of them, which gives warmPixel() at every strength.
   */
  private warmBands(ctx: CanvasRenderingContext2D, w: number, h: number, edge: readonly [number, number, number]): void {
    const core = this.scratch(2, w, h);
    core.clearRect(0, 0, w, h);
    core.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, w, h);
    core.globalCompositeOperation = 'lighter';
    core.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, w, h);
    core.globalCompositeOperation = 'source-over';
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = `rgb(${edge[0]}, ${edge[1]}, ${edge[2]})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(core.canvas, 0, 0, w, h, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A scratch canvas of the bands (paintBands), at least `w` x `h`, kept between paints. */
  private scratch(i: number, w: number, h: number): CanvasRenderingContext2D {
    let c = this.bandCanvases[i];
    if (!c) {
      const el = document.createElement('canvas');
      c = this.bandCanvases[i] = el.getContext('2d')!;
    }
    if (c.canvas.width < w) c.canvas.width = w;
    if (c.canvas.height < h) c.canvas.height = h;
    return c;
  }

  /** The canvas as it was painted, the lift cut out of it again for the clouds' new place. */
  private relift(p: Plane, lift: ShadowLift): void {
    if (!p.base) return;
    const ctx = p.tex.getContext();
    ctx.save();
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(p.base, 0, 0);
    ctx.restore();
    p.liftKey = lift.key();
    p.liftAt = performance.now();
    if (p.liftKey) lift.paint(ctx, p.at.x, p.at.y, this.density);
    this.version++;
    p.tex.refresh();
  }

  /** What the update's loop counts, to be read by a test or a measure: casters passed over outside the canvas before their sun, and sun lookups made. */
  readonly counters = { passed: 0, nightSuns: 0, reachChecked: 0, reachWrong: 0, laid: 0 };
  /** A proof switch (the measure's `VERIFY`): each reach answer is made again the way the loop made it before (the frame, the box, the same `inView`) and compared, and the numbers left in `fit` with it. */
  verify = false;

  private checkReach(caster: Caster, img: Caster['image'], area: Phaser.Geom.Rectangle, reached: boolean): void {
    const c = this.counters;
    c.reachChecked++;
    const still = caster.mode === 'rest' ? (img.getData('rest') as string | undefined) : undefined;
    const frame = still !== undefined ? img.texture.get(still) : caster.mode === 'rest' && img.texture.has('0') ? img.texture.get('0') : img.frame;
    let want = false;
    let same = true;
    if (frame) {
      const density = this.densityOf(img.texture.key) / (caster.growthScale ?? caster.share ?? 1);
      const width = frame.cutWidth / density;
      const height = frame.cutHeight / density;
      const left = (caster.restAt?.[0] ?? caster.growthAt?.[0] ?? img.x) - width / 2;
      const y = caster.growthAt?.[1] ?? img.y;
      const feet = (caster.ground?.[1] ?? caster.restAt?.[1] ?? ((this.multiply ? y + (1 - img.originY) * height : y) + (caster.lift ?? 0))) - (caster.rise ?? 0);
      want = this.inView(left, feet - height, width, height, area);
      const f = this.fit;
      if (want && reached) same = f.caster === caster && f.frame === frame && f.box[0] === density && f.box[1] === width && f.box[2] === height && f.box[3] === left && f.box[4] === feet;
    }
    if (want !== reached || !same) c.reachWrong++;
  }

  /** The scratch the reach test leaves for the loop: the frame and the box of the caster it was made for. */
  /** Borrowed by the draw loop for the last successful reach. The numbers stay unboxed. */
  private readonly fit: { caster: Caster | undefined; frame: Phaser.Textures.Frame | undefined; box: Float64Array } = {
    caster: undefined,
    frame: undefined,
    box: new Float64Array(5), // density, width, height, left, feet
  };

  /** The frame a caster casts from: a thing on a beat casts its first frame (or its resting one), the rest the frame they show. */
  private frameOf(caster: Caster, img: Caster['image']): Phaser.Textures.Frame | undefined {
    const still = caster.mode === 'rest' ? (img.getData('rest') as string | undefined) : undefined;
    return still !== undefined ? img.texture.get(still) : caster.mode === 'rest' && img.texture.has('0') ? img.texture.get('0') : img.frame;
  }

  /**
   * Whether a caster's frame reaches the canvas, by the same frame, density, feet and box the loop takes below, so a caster that does not is the one the loop would drop at its
   * `inView` test (a caster with no frame is dropped there too). When it does reach, the numbers are left in `fit` for the loop.
   */
  private reaches(caster: Caster, img: Caster['image'], area: Phaser.Geom.Rectangle): boolean {
    const frame = this.frameOf(caster, img);
    if (!frame) return false;
    const density = this.densityOf(img.texture.key) / (caster.growthScale ?? caster.share ?? 1);
    const width = frame.cutWidth / density;
    const height = frame.cutHeight / density;
    const y = caster.growthAt?.[1] ?? img.y;
    const feet = (caster.ground?.[1] ?? caster.restAt?.[1] ?? ((this.multiply ? y + (1 - img.originY) * height : y) + (caster.lift ?? 0))) - (caster.rise ?? 0);
    const left = (caster.restAt?.[0] ?? caster.growthAt?.[0] ?? img.x) - width / 2;
    if (!this.inView(left, feet - height, width, height, area)) return false;
    const fit = this.fit;
    const box = fit.box;
    fit.caster = caster;
    fit.frame = frame;
    box[0] = density;
    box[1] = width;
    box[2] = height;
    box[3] = left;
    box[4] = feet;
    return true;
  }

  private inView(x: number, y: number, w: number, h: number, view: Phaser.Geom.Rectangle): boolean {
    return x + w >= view.x - 8 && x <= view.right + 8 && y + h >= view.y - 8 && y <= view.bottom + 8;
  }

  /** A mask's shadows under several suns laid as one (her lights by night, her-shadow.ts), kept by the suns' keys. */
  private shadowOfMany(maskKey: string, frame: Phaser.Textures.Frame, density: number, flip: boolean, suns: readonly HerSun[], own: string, rest: Rest = 'standing', clip?: readonly CastBox[]): Shadow | null {
    const key = `${flip ? `${maskKey}~` : maskKey}${own}:${rest}`;
    const hit = this.shadows.get(key);
    if (hit) return hit;
    const each: Shadow[] = [];
    for (const s of suns) {
      const one = this.shadowFor(maskKey, frame, density, flip, s, `@${sunKey(s)}`, rest, clip);
      if (one) each.push(one);
    }
    if (each.length === 0) return null;
    const shadow = composeShadows(each, suns.map((s) => s.alpha), suns);
    this.shadows.set(key, shadow);
    return shadow;
  }

  /** A mask's shadow under this sun, mirrored for a flipped sprite, kept until the shear moves. */
  private shadowFor(maskKey: string, frame: Phaser.Textures.Frame, density: number, flip: boolean, sun: Sun, own = '', rest: Rest = 'standing', clip?: readonly CastBox[]): Shadow | null {
    const key = `${flip ? `${maskKey}~` : maskKey}${own}:${rest}`;
    const hit = this.shadows.get(key);
    if (hit) return hit;
    let mask = this.maskFor(maskKey, frame, density, clip);
    if (!mask || mask.feet < 0) return null;
    if (flip) mask = mirrorMask(mask);
    const shadow = shadowOf(mask, sun, rest);
    this.shadows.set(key, shadow);
    return shadow;
  }

  /**
   * One mask per texture frame, read once from its alpha and brought onto the layer's grid;
   * null when the browser refuses the pixels.
   */
  private maskFor(key: string, frame: Phaser.Textures.Frame, density: number, clip?: readonly CastBox[]): Mask | null {
    const hit = this.masks.get(key);
    if (hit !== undefined) return hit;
    let mask: Mask | null = null;
    try {
      const source = frame.source.image as CanvasImageSource | null;
      if (source && frame.cutWidth > 0 && frame.cutHeight > 0) {
        const whole = this.solidOf(source, frame);
        const solid = whole && clip ? clipCastless(whole, frame.cutWidth, frame.cutHeight, clip) : whole;
        if (solid) {
          const grid = downsampleAlpha(solid, frame.cutWidth, frame.cutHeight, density / this.density);
          mask = maskOfAlpha(grid.alpha, grid.w, grid.h);
        }
      }
    } catch {
      mask = null;
    }
    this.masks.set(key, mask);
    return mask;
  }

  /** The frame's solid bits: cut from the whole source's alpha, read once and shared with the strips (sheet-alpha.ts), or read on a canvas of the frame's own when the source is large. */
  private solidOf(source: CanvasImageSource, frame: Phaser.Textures.Frame): Uint8Array | null {
    const size = source as unknown as { width: number; height: number };
    if (readsWhole(source) && frame.cutX + frame.cutWidth <= size.width && frame.cutY + frame.cutHeight <= size.height) {
      const sheet = sheetAlpha(source);
      return sheet ? solidOfAlpha(cutOfSolid(sheet.alpha, sheet.w, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight)) : null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = frame.cutWidth;
    canvas.height = frame.cutHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, frame.cutWidth, frame.cutHeight);
    return solidOfRgba(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width * canvas.height);
  }
}
