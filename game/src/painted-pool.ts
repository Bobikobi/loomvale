/**
 * The lights' pools on a painted land, drawn as light (figure presence, #16, rounds three and four; the numbers are light.ts's PAINTED_POOL and PAINTED_LIGHTS).
 *
 * One light map holds every light's stepped, dithered pool as a colour per art pixel, each channel the share of that light's gain (a light that overlaps another keeps the brighter of the two:
 * the map is composed with a MAX blend, so two pools never sum and never leave a seam). The map is then laid over the scene `passes` times with the blend `dst x (1 + src)`, so every pixel
 * under a pool shows the picture's own colour times the light's gain. A pixel the map leaves at 0 is multiplied by exactly 1: nothing outside a pool changes by one level.
 *
 * Round four: each light is filled on the CPU into a box of its own (a canvas texture, one texel an art pixel), not stamped from one shared grey texture, for two reasons. The colour of the
 * light is the row's (a torch is redder than a lantern), so the gain is baked per channel into the texel; and a standing piece takes the light by what faces it: where the pool's box lies over
 * the land's standing mask (standing.ts), a pixel of a piece takes the step's level times the facing share (its silhouette's outward direction against the direction to the light, three
 * dithered steps), a pixel of ground takes the step's level as it is. A box is filled again only when its light moves to another art pixel, its flame steps or its gain changes; the whole
 * map is drawn again only then, and `counters` say how often (the cost bar's X1).
 *
 * The map is a render texture only as large as the view, its corner stepping by SNAP world units (as the light layer's do).
 *
 * A sprite with a normal map (a caster, pool-casters.ts; the depth track, #1204) is not part of any box: after the boxes are laid, each caster's own rectangle is filled once
 * from all the lights together and laid over the map, its opaque pixels taking its place and its clear ones leaving the ground's light. A body that moves fills its own few
 * hundred texels and refills no light's box.
 */
import * as Phaser from 'phaser';

import { sunKey } from './cast';
import { GpuBodyLight, compareTexels } from './gpu-body-light';
import { type GradeRow, type GradeTop, gradeTopOf } from './grade-shader';
import { type TexelBox, boxRound } from './light-box';
import { PoolGl, flatTiles, poolRendererOf } from './pool-gl';
import { BodyGl, SHARED, bodyCardOf } from './pool-body-gl';
import { type BoxCard, BoxGl, cardOf, holdLand, sameLand } from './pool-box-gl';
import { type BoxInputs, type BoxTexels, fillBoxAll, fillBoxQuick, layShare } from './pool-box';
import { HER_SHADOW, type HerLight, type HerSun, herSuns } from './her-shadow';

import { CASTER_LIGHT, FLAME_LEVELS, type Hand, PAINTED_LIGHTS, PAINTED_POOL, type PaintedLightKind, flameLevel, lampOf, lightBoxKey, lightDepth, lightNow, momentLevel, noonBound, paintedPoolTexel, poolGain, poolGroundDistance, poolGroundTexel, poolRadiusArt, poolTexelValue, waterGain } from './light';
import { flameBase, type ContactFoot, contactFoot, keepKeyOf, type BodyLight, type ReadyLight, bodyTexels, type CasterCover, type CasterLight, type CasterRaster, type CasterView, type SheetMaps, keyHead, casterKey, casterLut, casterShadeHeight, casterSlots, contactFeet, contactGrid, contactGridAll, coverCaster, type HerShade, herShade, hasRim, rimOf, bodyKeep, standsIn, lightBody, liftTable, rasterCaster, readyLights, shadeGroups, shadeLut, shadePatch, steadyKeyFor, steadyLights, type SteadyBounds, pieceLevel } from './pool-casters';
import { type Standing, FACE_SHARE } from './standing';
import { SQUASH } from './ring';

/** Art pixels a world unit: the pool's grid, which the scene reads too (which bodies a light reaches, pool-casters.ts `bodiesInReach`). */
export const POOL_ART = 4;
const ART = POOL_ART;
/** The map's corner steps by this many world units. */
const SNAP = 32;
const MAP_KEY = 'fx-pool-map';
const BOX_KEY = 'fx-pool-box';
/** The targets the card lights the bodies into (pool-body-gl.ts): one a body, and the three all bodies share. */
const BODY_KEY = 'fx-pool-body';
/**
 * A body's target is never smaller than BODY_FLOOR texels a side and grows in steps of BODY_STEP above it. A target belongs to a place in the list of bodies, and the place changes
 * hands as she walks: while a target fitted the body it was made for, the next body there was larger than it more often than not (26 targets made on a walk of 20 s in the woods,
 * each a new framebuffer in a walking frame).
 */
const BODY_FLOOR = 128;
const BODY_STEP = 32;
/** The frame of a body's target that the light map stamps: the body's own rectangle from the target's corner, set at each fill, so a roomy target costs the map no texel more. */
const BODY_FRAME = 'lit';
const CASTER_KEY = 'fx-pool-caster';
const CONTACT_KEY = 'fx-pool-contact';
const HER_KEY = 'fx-pool-her';

/** The light the renderer gives a body drawn `lift` times brighter by its twin: the base times it (the knee holds the body under white from that). */
function liftedBase(base: readonly number[], lift: number | undefined): readonly number[] {
  return lift && lift !== 1 ? base.map((v) => v * lift) : base;
}
/** The light a body drawn at its own colours shows them by (PoolCaster.drawn). */
const WHITE: readonly number[] = [1, 1, 1];
/** A body's texels before the processor has a canvas for it. */
const NO_TEXELS = new Uint32Array(0);
/** the first GPU body fills of a run compared with the CPU's (drawn) before the GPU's are taken as they come; the first fill of each kind is compared too (gpuKinds) */
const GPU_CHECKS = 3;

/** One light: its pool's centre on the ground, world units (whole art pixels), and its kind (a row of PAINTED_LIGHTS). */
export interface PoolLight {
  x: number;
  y: number;
  kind: PaintedLightKind;
  /** a number that tells one light's flame from another's (the same kind of light does not flicker in step) */
  seed?: number;
  /** the step its flame stands at now, when the flame is a living one that is drawn (flame-life.ts): the light then rises and falls with what is seen, and not by a wander of its own */
  level?: number;
  /** a living flame's own strength now, over its share (flame-life.ts burn): the pool alone takes it, with a step of the flame. No still piece is lit again for it and no shadow is cast again */
  gain?: number;
  /** how far the flame's lean lays the pool aside, whole art px along x (BoxInputs.off): the light itself stays where it is, and so do the shadows */
  lean?: number;
  /** the one she holds: it lights her and her ground and what stands there, and of her own only the torch casts a shadow (her-shadow.ts) */
  held?: boolean;
  /** a held light's flame and her sole (light.ts heldLight) */
  hand?: Hand;
  /** The held pool's weather gain and the number of existing radius steps it may lose. */
  weatherGain?: number;
  weatherReach?: number;
  /** a share of the row's strength, 0 to 1 (a fire's last wood dims it); 1 when left out */
  share?: number;
  /** the part of `share` that is a fire's wood, in steps, 1 at a full fire and when left out: the shadows are laid thinner by it and not cast again (her-shadow.ts HerLight.wood) */
  wood?: number;
  /** how high over its pool's centre the light stands, world px, as the bodies read it (a lamp's head on its post); a flame's height (CASTER_LIGHT.groundHigh) when left out */
  high?: number;
  /** the scene piece whose own light it is (a lit window's house): it lights that piece bounded, from its glass (pool-casters.ts readyLights) */
  of?: number;
  /** a lit window's glass, half its width and height (art px of the piece): its own light stops at the glass's top and lifts its frame no more than the wall beside it */
  glass?: readonly [number, number];
  /** a moment's light (moment-light.ts): the ground and the grass take it, no body does, and nothing casts a shadow or a contact in it. Last in the list, one at most */
  brief?: boolean;
}

/** A sprite the brief light must not touch and no other light reaches: its shape is taken out of the map as it is drawn, without a fill. */
export interface UnlitBody {
  key: string;
  frame: string | number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

/**
 * A thing in the air between its place and her hand (scenes/stones.ts takenLit). The map holds the light of whatever lies under each pixel, so without this the thing took her own light where it
 * passed her body and the dark ground's beside it. It takes one light, that of the ground under it, over its whole shape.
 */
export interface AirBody {
  image: Phaser.GameObjects.Image;
  /** the row of the ground under it, world px */
  ground: number;
  /** the column of the same foot, when different from the picture */
  groundX?: number;
  /** lying on the ground, behind the bodies */
  grounded?: boolean;
  groundPose?: GroundAirPose;
  /** it passes before her: laid after every body; else just before hers */
  before: boolean;
}

/** Lying things keep their bounds and their key until their pose or drawing changes. */
class GroundAirPose {
  readonly bounds = new Phaser.Geom.Rectangle();
  private x = NaN;
  private y = NaN;
  private width = NaN;
  private height = NaN;
  private rotation = NaN;
  private scaleX = NaN;
  private scaleY = NaN;
  private originX = NaN;
  private originY = NaN;
  private flipX?: boolean;
  private flipY?: boolean;
  private groundX?: number;
  private ground = NaN;
  private texture?: string;
  private frame?: string | number;
  private alpha = -1;
  private fixed = '';
  private drawn = '';

  constructor(body: AirBody) {
    this.refresh(body);
  }

  refresh(body: AirBody): void {
    const i = body.image;
    if (this.x !== i.x || this.y !== i.y || this.width !== i.width || this.height !== i.height
      || this.rotation !== i.rotation || this.scaleX !== i.scaleX || this.scaleY !== i.scaleY
      || this.originX !== i.originX || this.originY !== i.originY || this.flipX !== i.flipX || this.flipY !== i.flipY) {
      // A seat can change after registration. The next stamp then takes the new foot and bounds.
      if (this.fixed) body.ground = i.y + (1 - i.originY) * i.displayHeight;
      i.getBounds(this.bounds);
      this.x = i.x;
      this.y = i.y;
      this.width = i.width;
      this.height = i.height;
      this.rotation = i.rotation;
      this.scaleX = i.scaleX;
      this.scaleY = i.scaleY;
      this.originX = i.originX;
      this.originY = i.originY;
      this.flipX = i.flipX;
      this.flipY = i.flipY;
      this.fixed = '';
    }
    if (!this.fixed || this.ground !== body.ground || this.groundX !== body.groundX) {
      this.ground = body.ground;
      this.groundX = body.groundX;
      this.fixed = `@${i.x},${i.y},${i.rotation},${i.scaleX},${i.scaleY},${i.originX},${i.originY},${i.flipX},${i.flipY},${body.groundX},${body.ground},true,${body.before}`;
      this.drawn = '';
    }
  }

  key(i: Phaser.GameObjects.Image, alpha: number): string {
    const texture = i.texture.key;
    const frame = i.frame.name;
    if (!this.drawn || this.texture !== texture || this.frame !== frame || this.alpha !== alpha) {
      this.texture = texture;
      this.frame = frame;
      this.alpha = alpha;
      this.drawn = `;a${texture}#${frame},${alpha}${this.fixed}`;
    }
    return this.drawn;
  }
}

export function groundAirBody(image: Phaser.GameObjects.Image): AirBody {
  const body: AirBody = { image, ground: image.y + (1 - image.originY) * image.displayHeight, before: false, grounded: true };
  body.groundPose = new GroundAirPose(body);
  return body;
}

/** A lit window's glass as the casters read it: its half size, art px, and how far its middle stands over the light's height and right of its x as rounded to the art grid. */
function glassOf(l: PoolLight, landOx: number): readonly [number, number, number, number] | undefined {
  const x = (l.x - landOx) * ART;
  return l.glass && l.high !== undefined ? [l.glass[0], l.glass[1], l.high * ART - Math.round(l.high * ART), x - Math.round(x)] : undefined;
}

/** What the lights need to know of the world to be drawn. */
export interface PoolWorld {
  /** the flat ground's light now, per channel (painted.groundLight()) */
  base: readonly number[];
  /** the night's depth, 0 to 1: the depth of the lights she holds (a lamp, a window and a fire keep their own hours in their share: light.ts lightDepth) */
  night: number;
  /** the flat ground's light at noon: no lamp's or window's pool lights the ground past it (light.ts poolGain, noonBound); left out, no bound */
  noon?: readonly number[];
  /** the game clock in ms, which the flames read */
  clock: number;
  /** the land's standing mask and facing field, and the world position of its corner (art px of the mask are the land's art px); undefined: no piece takes the light by its facing */
  standing?: { data: Standing; ox: number; oy: number };
  /** the sprites lit by their own normal maps, back to front (pool-casters.ts); left out, every sprite is lit as a flat card */
  casters?: readonly PoolCaster[];
  /** while a brief light burns: the bodies in it that are no caster (UnlitBody), back to front */
  unlit?: readonly UnlitBody[];
  /** lying pickups, gains, and pictures in flight, each lit as one thing at its foot (AirBody); left out, none */
  air?: readonly AirBody[];
  /** the frame's grade now, while one is on (the evening's runs into the first night hours): a lit body is held under white after it too (pool-casters.ts kneeTexel) */
  grade?: GradeRow;
  /** the cast layer's edge blur now (a Gaussian's sigma in art px, painted.ts edgeBlur): her shadows in the pool are softened by its bands as every shadow of the land; left out, none */
  shadowBlur?: number;
  /** the most light the renderer gives a body by its map (the ambient and the whole sun, painted.bodyLight()): what the knee reads a body's drawn colour by; left out, `base` */
  bodyTop?: readonly number[];
  /** the lit rooms seen through open doors (painted-doors.ts litRooms); left out, none */
  rooms?: readonly PoolRoom[];
  /** what is multiplied over the bodies before the pool is laid (the rain's wash), per channel: a flame's pixel is lifted over it too; left out, nothing */
  veil?: readonly number[];
}

/**
 * How far a pool's light reaches into a lit room behind an open door: at the sill it lifts the floor by at most `lift` (a ratio per channel, warm as the lamp), a little less each art row,
 * none from `rows` up. It lies over all that the ground's light gives by Maru's own door (about 1.7, 1.5, 1.2 at the sill, none 13 rows up), so a door with no lamp beside it is drawn as it was;
 * beside a lamp the floor is amber, the opening stands a little brighter than the wall beside it, and the wall under the lintel keeps the room's own light.
 */
export const ROOM_SPILL = { lift: [2.7, 2.1, 1.55], rows: 22 } as const;

/** The most the pool's map may hold in a lit room `r` art rows above its sill, 0 to 1 per channel, when the room is lit by `share` (a room half lit holds the pool back half as much). */
export function roomCeil(r: number, share: number): [number, number, number] {
  const near = Math.max(0, 1 - r / ROOM_SPILL.rows);
  const at = (c: 0 | 1 | 2): number => {
    const t = (1 + (ROOM_SPILL.lift[c] - 1) * near) ** (1 / PAINTED_POOL.passes) - 1;
    return t + (1 - t) * (1 - Math.min(1, Math.max(0, share)));
  };
  return [at(0), at(1), at(2)];
}

/**
 * A lit room seen through an open door, world px. Its own light is drawn there already and it lies behind the wall, so a pool on the ground outside lights it no further than ROOM_SPILL.
 * `share` is how lit the room is. `of` is the house's sprite: the box is held down after the house is lit and before any body nearer than it.
 */
export interface PoolRoom {
  x: number;
  y: number;
  w: number;
  h: number;
  share: number;
  of: object;
}

/** A sprite the pool lights by its normal map: `key` names its look now (texture, frame, flip), `view` where it stands, `maps` its sheet's pixels. */
export interface PoolCaster {
  key: string;
  view: CasterView;
  maps: SheetMaps;
  /** the sprites drawn in front of it over its bounds, each with a key that names its frame and where it stands (they keep the ground's light) */
  covers?: readonly (CasterCover & { key: string })[];
  /** a piece that never moves (a plate piece): lit at its lights' steady level, so a flame's flicker does not light it again (steadyLights) */
  steady?: boolean;
  /** A joint already baked into the ground. */
  seated?: boolean;
  /** how it rests as the cast layer knows it (cast.ts Rest): only a standing or a round piece casts its own shadow in the pool, by its height; a lying or embedded one's sprite height is its footprint */
  rest?: string;
  /** a lamp's post: its own lamp lights it bounded, from the flame and by how pale each pixel is drawn (pool-casters.ts readyLights, light.ts OWN_LIGHT) */
  post?: boolean;
  /** a thing of the painting that is built or lies there, no plant: it takes the pool's light whole, as the ground and the walls do (light.ts CASTER_LIGHT.built); left out, a living body's share */
  built?: boolean;
  /** a painted heap: it throws no shadow from a light in the hand (her-shadow.ts herSuns) */
  heap?: boolean;
  /** a tree on spread roots: its shadow starts from an oval foot; left out, from its whole foot, so a straight front keeps its corners dark (pool-casters.ts herShade `oval`) */
  roots?: boolean;
  /** a painted piece's scene index when the lights it draws (its lit windows, light `of`) light it as their own, bounded (pool-casters.ts readyLights); left out, none does */
  piece?: number;
  /** the figure: while the pool gives her a contact shade, her day's contact patch is off (painted.ts stepContact; the manager's ruling of 12.12, one pipeline at night) */
  her?: boolean;
  /** she is seen through what stands before her (cover-open.ts): her light is laid after every other body's, so the thing's own does not lie on her in the opening. Only the order of the stamps: no key reads it */
  over?: boolean;
  /** her feet in world px (the sprite's place, as the cast layer reads it): the pool lays her night shadows from there (pool-casters.ts herShade, ruling A of 12.12) */
  at?: readonly [number, number];
  /** while a gait's sheet shows: how many art px under her foot row (`view.footY`) the ground lies, the lowest row of her standing feet (painted.ts gaitGround). Her shades and her contact lie there */
  below?: number;
  /** how many art px grass that cuts its legs lifts its shades and its contact over its ground (grass-rise.ts); left out, none. Never a part of its place: the body is not lit again for it */
  rise?: number;
  /** shown at its drawn colours, not darkened by the hour (a light's own piece: kitart.ts selfLit, unlit by the pipeline): the knee reads its light from white, not from the night's */
  drawn?: boolean;
  /** its night lift by its twin (light.ts twinLift, body-twins.ts): the knee holds it under white from the base times this, and the pool's light takes over it (bodyMean); left out, 1 */
  lift?: number;
  /** the world's thing it stands for: once the pool lays its night shadow (`PaintedPool.laid`), the cast layer lays none of its own (contact step 3, #1204) */
  by?: object;
}

/** One caster's own texture: a canvas as large as the largest rectangle it has needed, clear outside the body. */
interface CasterTex {
  /** the whole key its lights would have given it when it was last lit or kept (a proof rig's count of the refills the reach key saved) */
  lastFull?: string;
  /** the hash of its whole mask for the place's head (herShadesOf) */
  hashOf?: { head: string; n: number; count: number; text: string };
  /** the mask without the parts that cast nothing, kept for the place's head (herShadesOf) */
  castOf?: { head: string; count: number; w: number; h: number; by: Uint8Array; mask: Uint8Array };
  /** its feet's read of the whole mask, for the place's head (contactFor) */
  footOf?: { head: string; count: number; w: number; h: number; foot: ContactFoot | null };
  /** the canvas the processor fills, made at its first fill there; `u32` is empty until then */
  tex?: Phaser.Textures.CanvasTexture;
  img?: ImageData;
  u32: Uint32Array;
  /** the target the card lights it into (pool-body-gl.ts), made at its first fill there and kept by its place in the list (`bodyTargetOf`); `cut` is its frame BODY_FRAME */
  card?: Phaser.Textures.DynamicTexture;
  cut?: Phaser.Textures.Frame;
  /** what the map stamps: the canvas or the card's target, whichever was filled last */
  key: string;
  w: number;
  h: number;
  raster?: CasterRaster;
  /** the body's frame, place, covers and lights its texels were filled for (fillCaster keeps them while this holds) */
  shown?: string;
  /** the body's frame, place and covers its raster was laid for, and its opaque pixels before the covers took theirs: a body that has not moved is not laid again when only the light changes (a flame's step) */
  place?: string;
  full?: Uint8Array;
  /** a steady piece: the place (covers left out) and lights its texels were filled for, and the pixels left of its body after what stands in front took theirs (`covered`): when the covers move but take the same pixels, the texture stays */
  coveredBase?: string;
  covered?: Uint8Array;
  /** the place whose covers the raster's mask has taken out already (a steady piece reads its shade share from the covered body, as the fill does) */
  coveredAt?: string;
  /** a steady piece: the light over it when its texels were filled (pool-casters.ts pieceLevel) */
  level?: { mean: number; peak: number };
  /** how much the held texture is turned as a whole in this drawing (turnOf): 1, as it was filled */
  turn?: number;
}

/** One caster's contact shade (pool-casters.ts contactShade) as a texture: grey, the share of the lift each texel keeps; `shown` the body's place and the light's turn it was made for. */
interface ContactTex {
  tex: Phaser.Textures.CanvasTexture;
  key: string;
  w: number;
  h: number;
  shown: string;
  at: [number, number];
  /** false: the body casts no contact now (lying, or out of every pool) */
  on: boolean;
  /** the place it was last asked for (a proof rig's count of the asks a covers-only move did not make it lay again) */
  seen?: string;
  /** the grid it was laid from, for a proof rig's check */
  grid?: { x: number; y: number; w: number; h: number; keep: Uint8Array };
}

interface BlendPair {
  gain: number;
  max: number;
  min: number;
  /** a texel written as it is, its alpha too (the bodies' card keeps numbers in all four bytes) */
  copy: number;
}
const BLENDS = new WeakMap<object, BlendPair | null>();

/** The custom blends, made once per renderer: `dst x (1 + src)`, a per-channel MAX, a per-channel MIN and the source as it is. null where the renderer is not WebGL. (addBlendMode returns one less than the index it made.) */
function blendsOf(renderer: Phaser.Renderer.WebGL.WebGLRenderer): BlendPair | null {
  if (BLENDS.has(renderer)) return BLENDS.get(renderer) ?? null;
  const gl = renderer.gl as WebGLRenderingContext | undefined;
  let pair: BlendPair | null = null;
  if (gl) {
    const two = gl as unknown as { MAX?: number; MIN?: number };
    const ext = two.MAX === undefined ? (gl.getExtension('EXT_blend_minmax') as { MAX_EXT: number; MIN_EXT: number } | null) : null;
    const max = two.MAX ?? ext?.MAX_EXT;
    const min = two.MIN ?? ext?.MIN_EXT;
    if (max !== undefined && min !== undefined) {
      renderer.addBlendMode([gl.DST_COLOR, gl.ONE], gl.FUNC_ADD);
      const gain = renderer.blendModes.length - 1;
      renderer.addBlendMode([gl.ONE, gl.ONE], max);
      const most = renderer.blendModes.length - 1;
      renderer.addBlendMode([gl.ONE, gl.ONE], min);
      const least = renderer.blendModes.length - 1;
      renderer.addBlendMode([gl.ONE, gl.ZERO], gl.FUNC_ADD);
      pair = { gain, max: most, min: least, copy: renderer.blendModes.length - 1 };
    }
  }
  BLENDS.set(renderer, pair);
  return pair;
}

/** The blend of light on a surface, `dst x (1 + src)`: what is lit brightens in its own colour and black stays black. undefined on the canvas renderer. */
export const gainBlend = (scene: Phaser.Scene): number | undefined => blendsOf(scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer)?.gain;

/** The largest box any light needs: the biggest reach and flicker of the table, round. */
function boxSize(): number {
  let r = 0;
  for (const row of Object.values(PAINTED_LIGHTS)) r = Math.max(r, row.reach * (1 + row.flicker.radius));
  return 2 * Math.ceil(poolRadiusArt() * r) + 2;
}

/** One pool's level at every texel of a box of `size`, in 255ths of the core's light (light.ts paintedPoolTexel, the smooth curve; a `brief` light's own, momentLevel), for the full radius `R`, made once per radius. */
const STAMPS = new Map<string, Uint8Array>();
function stampOf(size: number, R: number, brief = false): Uint8Array {
  const key = `${size},${R}${brief ? ',m' : ''}`;
  let s = STAMPS.get(key);
  if (!s) {
    s = new Uint8Array(size * size);
    const c = size / 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) s[y * size + x] = Math.round((brief ? momentLevel(poolGroundDistance(x, y, c), R) : paintedPoolTexel(x, y, c, R)) * 255);
    STAMPS.set(key, s);
  }
  return s;
}

/** For every texel of a box: the unit vector from the texel to the box's centre (where the light is), whole numbers of -127 to 127 (made once per size). */
const TOWARD = new Map<number, [Int8Array, Int8Array]>();
function towardOf(size: number): [Int8Array, Int8Array] {
  let t = TOWARD.get(size);
  if (!t) {
    const ux = new Int8Array(size * size);
    const uy = new Int8Array(size * size);
    const c = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = c - (x + 0.5);
        const dy = c - (y + 0.5);
        const d = Math.hypot(dx, dy) || 1;
        ux[y * size + x] = Math.round((dx / d) * 127);
        uy[y * size + x] = Math.round((dy / d) * 127);
      }
    }
    t = [ux, uy];
    TOWARD.set(size, t);
  }
  return t;
}

/** Whether a box's share lays any texel outside its bounds (`shareBox`): the quick fill reads the share only inside them (a proof run's check). */
function shareOutside(b: Box): boolean {
  const sh = b.share;
  const sb = b.shareBox;
  if (!sh || !sb) return false;
  const size = Math.round(Math.sqrt(sh.length));
  for (let i = 0; i < sh.length; i++) {
    if (!sh[i]) continue;
    const x = i % size;
    const y = (i - x) / size;
    if (x < sb.x0 || x >= sb.x1 || y < sb.y0 || y >= sb.y1) return true;
  }
  return false;
}

/** The colour a share `f` of a light's core takes in the box, per channel: poolTexelValue(f) x the light's gain on that channel, 1/255 steps of f up to the most a facing pixel or a caster's lit side takes (FACE_SHARE, CASTER_LIGHT). */
const LUT_MAX = Math.max(FACE_SHARE[2], CASTER_LIGHT.high, CASTER_LIGHT.built.high);
const LUT_N = Math.ceil(255 * LUT_MAX) + 1;
/** The steady pieces (PoolCaster.steady) lit again in one frame at most: a safety net for nightfall or a land coming into view, not a pace (a flame's flicker lights none of them). */
const STEADY_FILLS = 2;
/** A steady piece that waited this many drawings takes its turn before the ones whose light changed most: one whose shade or cover moved while its light did not waits no longer */
const STEADY_WAIT = 20;
/** Under this much light (pieceLevel, 0 to about 1) a held texture is too dark to be turned: it says nothing about how the piece looks lit */
const DARK_LEVEL = 0.004;
/** What a waiting piece's texture is turned by: the light over it now against the light it was filled for, at most twice as bright (one stamp more) and never so far that its brightest part passes a light's core. */
const turnOf = (now: { mean: number }, then: { mean: number; peak: number } | undefined): number => (then === undefined || then.mean < DARK_LEVEL ? 1 : Math.min(now.mean / then.mean, 2, Math.max(1, 1 / then.peak)));
/** A grey tint of `v`, 0 to 1. */
const grey = (v: number): number => Math.round(255 * v) * 0x010101;
/** The steady pieces whose covers alone moved that take their mask back here in one drawing: the others keep the light they have and are first in the next. A piece that throws a shade had its mask back before (the shades' pass) and is not counted. */
const COVER_LOOKS = 4;
/** The lift each texel byte gives a pixel through the map's passes (pool-casters.ts liftTable). */
const LIFT = liftTable(PAINTED_POOL.passes);
/** What a share of her shadow leaves of each texel byte's added light (pool-casters.ts shadeLut). */
const SHADE = shadeLut(PAINTED_POOL.passes);
/** A fast 32-bit hash of the first `n` bytes of a mask (FNV-1a over words); the key's guard only: a hit is confirmed by `sameMask`. */
function maskHash(m: Uint8Array, n: number): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < n; i++) h = Math.imul(h ^ m[i]!, 0x01000193);
  return (h >>> 0).toString(36);
}

/** Whether the first `n` bytes of two masks are the same. */
function sameMask(a: Uint8Array, b: Uint8Array, n: number): boolean {
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** how many shadows the pool keeps made (herShadesOf): every standing piece of a view, from two lights each, with room */
const SHADES_KEPT = 512;

/** The grade's part of the pool's key: a lit body's texels are held under white after it, so they are filled again when it moves (it moves with the game minute in the evening). */
function gradeKey(g: GradeRow | undefined): string {
  if (!g || g.k <= 0) return '';
  const n = [g.k, g.gamma, g.contrast, g.sat, g.pool, ...g.mat, ...g.shadow, ...g.light, ...g.hue, ...g.chroma, ...g.water];
  return `;g${n.map((x) => Math.round(x * 1000)).join(',')}`;
}
function lutOf(gain: readonly number[]): Uint8Array {
  const lut = new Uint8Array(LUT_N * 3);
  for (let i = 0; i < LUT_N; i++) {
    const v = poolTexelValue(i / 255, false);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round(255 * Math.min(1, v * gain[c]!));
  }
  return lut;
}

/** One light's box: its canvas texture, the pixels written to it, and what it shows now. */
/** the most screen px per art px the light map is laid at (night-pool-smooth): 3 on desktop and phone today; past it the map would grow by its square */
const UP_MAX = 4;

type PoolBoxGl = BoxGl<Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper, Phaser.Renderer.WebGL.DrawingContext>;

interface Box extends BoxTexels {
  /** the box's canvas, or the target the card draws it into (pool-box-gl.ts): that one has a `card` and keeps no texels here */
  tex: Phaser.Textures.CanvasTexture | Phaser.Textures.DynamicTexture;
  key: string;
  img?: ImageData;
  card?: BoxCard<Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper>;
  u32: Uint32Array;
  shown: string;
  /** the light's centre in art px of the map (set by update) */
  at: readonly [number, number];
  /** the pieces' shadows in this light (contact step 3): per texel the most share of them, laid into the box as it is filled; `clean` the texel before it, where a share lies */
  share?: Uint8Array;
  shareKey?: string;
  clean?: Uint32Array;
  /** the light it holds (orderBoxes): its kind, whether she holds it, and where it stands in the world, art px */
  kind?: PaintedLightKind;
  held?: boolean;
  wx?: number;
  wy?: number;
  /** the land's field it was filled from, or was last compared with, and where the box's middle lay on it, art px (soak) */
  land?: { st: Standing; x: number; y: number };
  /** a copy of the land under it as it was filled; a box of the card keeps its own (BoxCard.held) */
  under?: Standing;
  /** how often its land was given up, for one that changed (soak) or for another light's (orderBoxes): `shown` can be the same after it, and her shadow's patch over it is made of its texels */
  soaks: number;
  /** its light left the view: when it comes back, the land under it is compared at once and not in its turn (update) */
  away?: boolean;
}

/** Whether box `b` was last laid for light `l`: the same kind at the same place; the one she holds is the same light wherever she goes. */
const holdsLight = (b: Box, l: PoolLight): boolean =>
  b.kind === l.kind && b.held === (l.held === true) && (b.held || (b.wx === Math.round(l.x * ART) && b.wy === Math.round(l.y * ART)));

/** What `prepare` may spend of one frame, in ms: a quarter of a 60 Hz frame. */
export const PREPARE_MS = 4;

/** Whether the pool throws `cs`'s shade: a thing that stands or a round one, and not a log or a stone set in the ground. */
const castsShade = (cs: PoolCaster): boolean => !cs.view.lying && (cs.rest === undefined || cs.rest === 'standing' || cs.rest === 'round' || cs.rest === 'rooted');

export class PaintedPool {
  /** how often each pass did its work: a still view of an unchanged hour adds none (bar X1) */
  /** a proof rig's lever: each refill the share key saves is made again to the side and compared (counters.keepWrong) */
  verifyKeep = false;
  /** a proof rig's tally: which cover (by its sheet) changed under a steady piece, per refill that its change caused */
  readonly coverWho: Record<string, number> = {};
  /** each steady piece's shade key (the shades' own keys) as the last frame saw it */
  private readonly shadeSeen = new Map<number, string>();
  private readonly steadyWas = new Map<number, { place: string; light: string; shade: string }>();
  readonly counters = { glDraw: 0, boxCard: 0, patchCard: 0, cardBytes: 0, cardTiles: 0, redraw: 0, crop: 0, tint: 0, resize: 0, rasterLaid: 0, frames: 0, fill: 0, casters: 0, casterKept: 0, casterMs: 0, covered: 0, steadyFill: 0, steadyWait: 0, steadyTurned: 0, steadyDark: 0, coverLook: 0, whyNew: 0, whyPlace: 0, whyLight: 0, whyShade: 0, whyOther: 0, placeFrame: 0, placeBounds: 0, placeCovers: 0, placeCoversHer: 0, placeCoversBlade: 0, keepMs: 0, keepCalls: 0, keepSaved: 0, keepChecked: 0, keepWrong: 0, contactFill: 0, contactMs: 0, herFill: 0, herCast: 0, herCastHer: 0, herReuse: 0, shapeChecked: 0, shapeWrong: 0, coverSkip: 0, liveCoverSkip: 0, liveCoverChecked: 0, liveCoverWrong: 0, liveCoverTried: 0, liveCoverMs: 0, coverChecked: 0, coverWrong: 0, rdCasters: 0, rdHer: 0, rdOrigin: 0, rdLightAt: 0, rdLightGain: 0, rdGrade: 0, rdSuns: 0, rdRest: 0, rdNone: 0, contactSaved: 0, lutMade: 0, lutKept: 0, lutChecked: 0, lutWrong: 0, reachSaved: 0, reachChecked: 0, reachWrong: 0, contactChecked: 0, contactWrong: 0, rasterSaved: 0, rasterChecked: 0, rasterWrong: 0, boxChecked: 0, boxWrong: 0, shadeMs: 0, boxMs: 0, fillSteadyMs: 0, fillBodyMs: 0, layMs: 0, renderMs: 0, gpuFill: 0, gpuMs: 0, cardBody: 0, cardBodyMs: 0, cardBodyBytes: 0, cardBodySheetBytes: 0, cardBodyDraws: 0, cardBodySheets: 0, cardBodySendMost: 0, cardBodySendMs: 0, cardBodyWaitMost: 0, cardBodyHeld: 0, cardBodyDropped: 0, cardBodyNoPage: 0, cardBodyNoSize: 0, cardBodyWaits: 0, cardBodyLarge: 0, cardBodyFull: 0, bodyTargets: 0, bodyCanvases: 0 };
  /** the last frame's lights as they were drawn: kind, radius, strength, flame level (for the flicker bar) */
  readonly lastLights: { kind: PaintedLightKind; radius: number; strength: number; level: number; x: number; y: number; held?: boolean; hand?: Hand; wood?: number }[] = [];
  /** a measure's lever: no facing (a pixel of a piece takes the step's level as the ground does) */
  noFacing = false;
  private readonly scene: Phaser.Scene;
  private readonly depth: number;
  private blends: BlendPair | null = null;
  private map: Phaser.GameObjects.RenderTexture | undefined;
  private images: Phaser.GameObjects.Image[] = [];
  private boxes: Box[] = [];
  private casterTex: (CasterTex | undefined)[] = [];
  /** the caster each texture last held (its casterKey): a caster keeps its texture while it is listed, whatever comes and goes before it in the list */
  private casterSlot: string[] = [];
  private contactTex: ContactTex[] = [];
  /** a measure's lever (`hold=nocontact`): no contact shade at night, the before of step 1 */
  noContact = false;
  /** `hold=oldbox`: a box is filled by the whole loop (pool-box.ts fillBoxAll), the way before the quick fill */
  oldBox = false;
  /** `hold=oldcontact`: a contact shade asks every foot of the body (pool-casters.ts contactGridAll), the way before */
  oldContact = false;
  /** the pool laid the figure's contact shade in its last drawing (PoolCaster.her) */
  herContact = false;
  /** a measure's lever (`hold=noherpool`): her night shadows are left to the cast layer's own image, the before of ruling A */
  noHerShade = false;
  /** the pool laid her night shadows in its last drawing (her body lit by it, the lever off): the cast layer then lays none of its own (world.ts her.suns) */
  herShadow = false;
  /** a measure's lever (`hold=nopiecepool`): every standing thing but her casts by night in the cast layer's one plane, the before of contact step 3 */
  noPieceShade = false;
  /** a measure's lever (`hold=norim`): a painted piece's rim takes the body's light as before the lamp line (pool-casters.ts rimOf), the before of its pairs */
  noRim = false;
  /** hold=noglass: a lamp's lit glass shows as any surface by night, the before of the glass pairs (a measure's lever) */
  noGlass = false;
  /**
   * a measure's lever (`hold=gpubody`): bodies lit by the GPU body light (gpu-body-light.ts) and read back. Off by default: the readback waits for the GPU, about
   * 4-5 ms a body, so the town at night costs 40.0 ms of caster time a frame against the CPU's 18.3 (DECISIONS 2026-12-18). Kept for the in-context draw that follows.
   */
  gpuBodyOn = false;
  /** a trial's lever (`hold=poolgl`), off: the map's black is laid by the pool's own draw in the game's context (pool-gl.ts) and not by the engine's fill; why it was given up, once it was */
  glDraws = false;
  glOff = '';
  private gl?: PoolGl;
  /** the lights' boxes and her shadow's patch are drawn on the card (pool-box-gl.ts), value for value the processor's (off: `hold=noboxgl`); why it was given up, once it was */
  boxOnCard = true;
  boxGlOff = '';
  private boxGl?: PoolBoxGl;
  private boxDevice?: ReturnType<typeof cardOf>;
  /**
   * a trial's lever (`hold=bodycard`), off: the bodies are lit on the card in the game's own context (pool-body-gl.ts), all the bodies of a drawing in one run and nothing read back;
   * why it was given up, once it was
   */
  bodyOnCard = false;
  bodyGlOff = '';
  private bodyGl?: BodyGl<Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper, Phaser.Renderer.WebGL.DrawingContext>;
  private bodyDevice?: ReturnType<typeof bodyCardOf>;
  private bodyShared: Partial<Record<keyof typeof SHARED, Phaser.Renderer.WebGL.DrawingContext>> = {};
  private bodyWarmed = false;
  /** a measure: the milliseconds each thing the bodies' card makes ahead took, by its name (warmBodyCard: p1, s1, s2, then pool-body-gl.ts WARM_STEPS), each made in a frame of its own */
  readonly bodyWarmMs: Record<string, number> = {};
  /** a measure's lever (`hold=gpucheck`): every GPU fill compared with the CPU's (drawn), the tally in `gpuParity` */
  gpuCheckAll = false;
  /** the GPU body light, once asked for; why the pool went back to the CPU for good, once it has */
  private gpuBody?: GpuBodyLight;
  gpuBodyOff = '';
  /** the GPU fills compared with the CPU's so far, and the tally of those compares */
  private gpuChecked = 0;
  /** the kinds of fill (gpuKindOf: rim, flame, glass, shade kept, grade, own light, window) already checked: the first fill of each new kind is checked too */
  private readonly gpuKinds = new Set<string>();
  readonly gpuParity = { fills: 0, compared: 0, maxDiff: 0, over2: 0, cpuOnly: 0, gpuOnly: 0, covered: 0 };
  /** the evening's grade the bodies' knee reads this frame (its row: the GPU body light reads the row, the CPU its `top`) */
  private gradeRow?: GradeRow;
  /** what a flame's pixel is lifted from now (flameBase), and its key: only a sheet with a flame is filled again for it */
  private flame: readonly number[] = WHITE;
  private flameKey = '';
  /** the light map at art resolution, as it was drawn before night-pool-smooth (each art px a square block of screen px): a measure's lever only, `hold=poolart`, for the cost of the smooth draw */
  artMap = false;
  /** a measure's lever (`hold=nopoolpasses`, hold-levers.ts): the full-view passes are not drawn; the light map and the bodies' light are */
  noPasses = false;
  /** a measure's lever (`hold=wholelights`, light-box.ts): the map is blackened whole at each drawing, not only where the passes read it */
  wholeMap = false;
  /** each light's glass colour this frame (its colour over its brightest channel) and how far it burns (its share of the hour), by the lights' order (glassTexel) */
  private glassLit: { tint: readonly number[]; burn: number }[] = [];
  /** the boxes the last drawing laid, a brief light's with them */
  private boxesLaid = 0;
  /** the things (PoolCaster.by) whose night shadows the pool laid in its last drawing, each in the light's own box that casts it: the cast layer lays none of their own (contact step 3, #1204) */
  readonly laid = new Set<object>();
  /** the shadows' texels laid over the map (pool-casters.ts shadePatch) */
  private herTex: ({ tex: Phaser.Textures.CanvasTexture | Phaser.Textures.DynamicTexture; key: string; w: number; h: number; shown: string; at: [number, number] } | undefined)[] = [];
  /** the last shades on the land's grid, by the body's place and frame, the sun and the blur: a flame's step draws the pool again but casts no shadow again */
  private herShades = new Map<string, HerShade | undefined>();
  /** the shadows made, by what makes them (the body's mask, the sun, the blur) and not by where the body stands: a shadow moves with its body unchanged (herShade), so a walk's recurring poses and suns cast once */
  private readonly herShapes = new Map<string, { mask: Uint8Array; lying: boolean; sh: HerShade | undefined; by?: CasterTex; head?: string }>();
  /** the pieces' lights at their steady level, as the shadows read them (pieceLights): a flame's step moves no piece's shadow, it only scales the light the shadow takes away (the manager, 13.12) */
  private steadySuns: HerLight[] = [];
  private bodyLight: BodyLight | undefined;
  /** the rim texels of the painted piece being filled (pool-casters.ts rimOf), reused */
  private rim: Uint8Array | undefined;
  private readonly size = boxSize();
  private w = 0;
  private h = 0;
  /** the map's texels to an art pixel: the camera's screen pixels to one (contact.ts PAINTED_SCREEN_PX_PER_ART_PX), so the ground's light is smooth at screen resolution while the bodies keep their art pixels (night-pool-smooth) */
  private up = 1;
  private drawn = '';
  /** the steady pieces that waited for their turn in the last drawing, by texture (casterSlots): how many drawings they have waited, and whether they have no light of their own meanwhile */
  private steadyOwed = new Map<number, { waited: number; dark: boolean }>();
  /** whether a steady piece still waits for its first light: the pool does not show all it was given */
  get darkOwed(): boolean {
    for (const o of this.steadyOwed.values()) if (o.dark) return true;
    return false;
  }
  /** whether its map stands drawn: without it (a night's first frame, a piece still waiting its turn) the next update fills what it lacks */
  get mapStands(): boolean {
    return this.drawn !== '';
  }
  /** the last `update` had a light to lay */
  private live = false;
  /** a proof rig's tally per body (its sheet): [fills, fill ms, contact calls, contact ms] */
  readonly bodyWho: Record<string, number[]> = {};
  /** a proof rig's switch: on each redraw, count which part of the draw key moved (rd* counters) */
  why = false;
  private drawnParts: string[] = [];

  constructor(scene: Phaser.Scene, depth: number) {
    this.scene = scene;
    this.depth = depth;
    this.blends = blendsOf(scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer);
    if (!this.blends) return;
    this.map = scene.add.renderTexture(0, 0, 4, 4).setOrigin(0).setVisible(false);
    this.map.saveTexture(MAP_KEY);
    for (let i = 0; i < PAINTED_POOL.passes; i++) {
      this.images.push(scene.add.image(0, 0, MAP_KEY).setOrigin(0).setScale(1 / ART).setDepth(depth).setBlendMode(this.blends.gain).setVisible(false));
    }
  }

  /** the shapes `air` is laid by, made at the first thing taken at night and used again: on no display list, drawn into the map alone */
  private readonly visibleAir: AirBody[] = [];
  private readonly airBounds = new Phaser.Geom.Rectangle();
  private readonly airKeys: string[] = [];
  private airKey = '';
  private readonly airShapes: Phaser.GameObjects.Image[] = [];

  /** The shape of a thing in the air, filled with the one light it takes, where the map has it. */
  private airStamp(i: number, a: Phaser.GameObjects.Image, ox: number, oy: number, up: number, tint: number): Phaser.GameObjects.Image {
    const s = (this.airShapes[i] ??= this.scene.make.image({}, false).setTintMode(Phaser.TintModes.FILL));
    const k = ART * up;
    s.setTexture(a.texture.key, a.frame.name).setOrigin(a.originX, a.originY).setFlip(a.flipX, a.flipY);
    if (a.isCropped) {
      const { x, y, width, height } = (a as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop;
      s.setCrop(x, y, width, height);
    } else if (s.isCropped) s.setCrop();
    return s.setPosition((a.x - ox) * k, (a.y - oy) * k)
      .setScale(a.scaleX * k, a.scaleY * k).setRotation(a.rotation).setAlpha(a.alpha).setTint(tint);
  }

  /** How many lights the pool laid in the last frame (the counters, B14): none while its passes are hidden. */
  get litCount(): number {
    return this.images[0]?.visible ? this.lastLights.length : 0;
  }

  /** A sprite switched how it takes the hour. Drop fills for its sheet, including cached poses off screen. */
  invalidateSheetLighting(sheet: string): void {
    const prefix = `${sheet}#`;
    for (let slot = 0; slot < this.casterSlot.length; slot++) {
      if (!this.casterSlot[slot]?.startsWith(prefix)) continue;
      const ct = this.casterTex[slot];
      if (!ct) continue;
      // `place` and `full` go too: a raster laid while the sheet's glow, glass or colour maps were not all there would else be taken back as it was (rasterFor, fillCaster)
      ct.shown = undefined;
      ct.coveredBase = undefined;
      ct.place = undefined;
      ct.full = undefined;
      this.drawn = '';
    }
  }

  /** The passes laid over the scene (B16: each is a blend over the whole frame while it is visible). */
  get passes(): readonly Phaser.GameObjects.Image[] {
    return this.images;
  }

  /** The number of passes laid over the scene, and the map's size in texels (for the cost report). */
  report(): { passes: number; map: [number, number]; blend: BlendPair | null; boxes: number; box: number } {
    return { passes: this.images.length, map: [this.w, this.h], blend: this.blends, boxes: this.boxes.length, box: this.size };
  }

  private boxFor(i: number): Box {
    let b = this.boxes[i];
    if (b) return b;
    const key = `${BOX_KEY}-${i}`;
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const card = this.boxCard();
    const tex0 = card && this.targetOf(key, this.size, this.size);
    if (card && tex0) {
      b = { tex: tex0, key, card: card.card(), u32: new Uint32Array(0), shown: '', at: [0, 0], soaks: 0 };
      this.boxes[i] = b;
      return b;
    }
    const tex = this.scene.textures.createCanvas(key, this.size, this.size);
    if (!tex) throw new Error('painted pool: a light box was refused');
    // the ground's light is read between its texels when the map lays it at screen resolution: a smooth slope, no art-pixel blocks (night-pool-smooth, the owner 14.12)
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const img = tex.getContext().createImageData(this.size, this.size);
    b = { tex, key, img, u32: new Uint32Array(img.data.buffer), shown: '', at: [0, 0], soaks: 0 };
    this.boxes[i] = b;
    return b;
  }

  /**
   * Puts the boxes in the order of this frame's lights, so box `k` is light `k`'s for whoever reads it after: each light finds the box it was laid in, whatever came or went before it in the
   * list. The scene lists only the lights whose pools reach the view, so a lamp that leaves moves every light after it one place, and their boxes were all filled again in that frame. A light
   * with no box takes the one that has waited longest: the boxes past the lights lie in the order their lights left, so a lamp that comes back soon finds its own as it was.
   */
  private orderBoxes(lights: readonly PoolLight[]): void {
    const n = lights.length;
    for (let k = 0; k < n; k++) this.boxFor(k);
    let same = true;
    for (let k = 0; k < n && same; k++) same = holdsLight(this.boxes[k]!, lights[k]!);
    if (same) {
      for (let k = n; k < this.boxes.length; k++) this.boxes[k]!.away = true;
      return;
    }
    const rest = this.boxes.slice();
    const own = lights.map((l) => {
      const i = rest.findIndex((b) => holdsLight(b, l));
      return i < 0 ? undefined : rest.splice(i, 1)[0];
    });
    const out = own.map((had, k) => {
      const b = had ?? rest.pop()!;
      const l = lights[k]!;
      if (!had) {
        b.away = false;
        // the land of the light it held says nothing of this one's: it is filled at its laying and asks for no compare before
        if (b.land) {
          b.land = undefined;
          b.shown = '';
          b.soaks++;
        }
      }
      b.kind = l.kind;
      b.held = l.held === true;
      b.wx = Math.round(l.x * ART);
      b.wy = Math.round(l.y * ART);
      return b;
    });
    for (const b of rest) b.away = true;
    this.boxes = [...out, ...rest];
  }

  /** A target the card draws into, read between its texels as the canvases are; undefined, its name free again and the card given up, when it could not be made. */
  private targetOf(key: string, w: number, h: number): Phaser.Textures.DynamicTexture | undefined {
    try {
      const tex = this.scene.textures.addDynamicTexture(key, w, h, false);
      if (!tex) throw new Error(`a target was refused (${key})`);
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      return tex;
    } catch (e) {
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.leaveCard(e);
      return undefined;
    }
  }

  /** The boxes' card, made at the first ask; undefined leaves the boxes to the processor. */
  private boxCard(): PoolBoxGl | undefined {
    if (!this.boxOnCard || this.boxGlOff || this.verifyKeep || !this.blends) return undefined;
    if (!this.boxGl) {
      try {
        const r = poolRendererOf(this.scene.renderer);
        if (!r) throw new Error('no WebGL2 context');
        this.boxDevice = cardOf(r, this.blends.max);
        this.boxGl = new BoxGl(this.boxDevice, this.size, SHADE, towardOf(this.size));
      } catch (e) {
        this.leaveCard(e);
      }
    }
    return this.boxGlOff ? undefined : this.boxGl;
  }

  /** The card's shared pictures made ahead of the boxes; true when it made them now, which is a frame's work. */
  private warmCard(): boolean {
    try {
      return this.boxCard()?.warm() ?? false;
    } catch (e) {
      this.leaveCard(e);
      return false;
    }
  }

  /** The boxes go back to the processor for good: `freshCard` drops what the card drew before the next drawing. */
  private leaveCard(e: unknown): void {
    this.boxGlOff = String(e);
    console.warn('the night pool fills its boxes on the processor:', this.boxGlOff);
  }

  /**
   * Before a drawing: a context that was lost and came back sends the boxes to the processor for good (their targets came back empty, and what lost it once may lose it again), and once the
   * card is given up, for that or for an error, what it drew is dropped, so this drawing fills every box on the processor. The drawing the error came in is left as it is: a light may be
   * missing in that one frame, once in a page's life.
   */
  private freshCard(): void {
    const card = this.boxGl;
    if (!card) return;
    if (!this.boxGlOff && card.renewed()) this.leaveCard('the context was lost');
    // a proof rig compares the processor's two fills (`fill`): it finds nothing to compare in a box of the card
    if (!this.boxGlOff && this.verifyKeep) this.leaveCard('a rig checks the fills');
    if (!this.boxGlOff) return;
    this.dropCard();
    const n = this.boxes.length;
    for (const b of this.boxes) this.scene.textures.remove(b.key);
    this.boxes = [];
    // made again at once: a light without a box casts no shadow (herShadesOf), and this drawing would lie without its shadows until something moved
    for (let i = 0; i < n; i++) this.boxFor(i);
    for (const t of this.herTex) if (t) this.scene.textures.remove(t.key);
    this.herTex = [];
    this.drawn = '';
  }

  private dropCard(): void {
    this.boxGl?.destroy();
    this.boxDevice?.destroy();
    this.boxGl = undefined;
    this.boxDevice = undefined;
  }

  /** A target the card lights bodies into, read by its texel as a body's canvas is. Throws when it could not be made. */
  private bodyTarget(key: string, w: number, h: number): Phaser.Textures.DynamicTexture {
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const tex = this.scene.textures.addDynamicTexture(key, w, h, false);
    if (!tex?.drawingContext) throw new Error(`a target was refused (${key})`);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.counters.bodyTargets++;
    return tex;
  }

  /** The target the card lights the body at place `c` into, at least `w` x `h`: made at the place's first fill on the card, and again only when a body there is larger than it. */
  private bodyTargetOf(c: number, ct: CasterTex, w: number, h: number): Phaser.Textures.DynamicTexture {
    const had = ct.card;
    if (had && had.width >= w && had.height >= h) return had;
    const side = (n: number, was: number): number => Math.max(BODY_FLOOR, was, Math.ceil(n / BODY_STEP) * BODY_STEP);
    const tex = this.bodyTarget(`${BODY_KEY}-${c}`, side(w, had?.width ?? 0), side(h, had?.height ?? 0));
    ct.card = tex;
    ct.cut = tex.add(BODY_FRAME, 0, 0, 0, w, h)!;
    return tex;
  }

  /** The bodies' card (pool-body-gl.ts) once everything of it is made (warmBodyCard); undefined leaves the bodies to the processor. */
  private bodyCard(): BodyGl<Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper, Phaser.Renderer.WebGL.DrawingContext> | undefined {
    return this.bodyWarmed && !this.bodyGlOff && !this.verifyKeep ? this.bodyGl : undefined;
  }

  /**
   * Makes the next of what the bodies' card needs before its first body, one thing a call and so one a frame: its three shared targets, then its three programs and its page
   * (BodyGl.warm). Each is timed once into `bodyWarmMs`. Asked every drawing from the pool's first, and the pool is made at the first hour a light of the night has, so the lamps find
   * all of it made; a page that opens at night has the processor light its bodies for the seven drawings this takes. True when it made something now.
   */
  private warmBodyCard(): boolean {
    if (this.bodyWarmed || !this.bodyOnCard || this.bodyGlOff || this.verifyKeep || !this.blends) return false;
    const t0 = performance.now();
    try {
      const shared = this.bodyShared;
      const k = (['p1', 's1', 's2'] as const).find((k) => !shared[k]);
      let made: string | undefined = k;
      if (k) shared[k] = this.bodyTarget(`${BODY_KEY}-${k}`, SHARED[k][0], SHARED[k][1]).drawingContext!;
      else {
        if (!this.bodyGl) {
          const r = poolRendererOf(this.scene.renderer);
          if (!r) throw new Error('no WebGL2 context');
          this.bodyDevice = bodyCardOf(r, this.blends.copy, PAINTED_POOL.passes, LUT_MAX);
          this.bodyGl = new BodyGl(this.bodyDevice, { p1: shared.p1!, s1: shared.s1!, s2: shared.s2! });
        }
        made = this.bodyGl.warm();
        this.bodyWarmed = this.bodyGl.warmedUp;
      }
      if (!made) return false;
      this.bodyWarmMs[made] = performance.now() - t0;
      return true;
    } catch (e) {
      // given up while it was being made: nothing was drawn by it, so what it had made goes at once
      this.leaveBodyCard(e);
      this.dropBodyCard();
      return false;
    }
  }

  /** The bodies go back to the processor for good: `freshBodyCard` drops what the card drew before the next drawing. */
  private leaveBodyCard(e: unknown): void {
    this.bodyGlOff = String(e);
    console.warn('the night pool lights its bodies on the processor:', this.bodyGlOff);
  }

  /**
   * Before a drawing, as `freshCard` for the boxes: a context that was lost and came back, a proof rig that compares the processor's fills, or an error in the last drawing sends the bodies
   * to the processor for good. What the card drew is dropped then, and each body it had lit is met as a new one: filled again at the pool's own pace (STEADY_FILLS a drawing for the
   * pieces), as at a first look. The drawing the error came in is left as it is; an error at a drawing's start (a sheet's next pictures) drops the card before that drawing asks anything.
   */
  private freshBodyCard(again = false): void {
    const card = this.bodyGl;
    if (!card) return;
    if (!this.bodyGlOff && card.renewed()) this.leaveBodyCard('the context was lost');
    if (!this.bodyGlOff && this.verifyKeep) this.leaveBodyCard('a rig checks the fills');
    if (!this.bodyGlOff) {
      // the drawing's start carries the next pictures of a sheet on its way to the card
      try {
        card.begin(again);
        this.countBodyCard();
        return;
      } catch (e) {
        this.leaveBodyCard(e);
      }
    }
    this.dropBodyCard();
    for (let c = 0; c < this.casterTex.length; c++) {
      const ct = this.casterTex[c];
      if (!ct?.card) continue;
      this.scene.textures.remove(ct.card.key);
      if (ct.tex) this.scene.textures.remove(ct.tex.key);
      this.casterTex[c] = undefined;
    }
    this.drawn = '';
  }

  private dropBodyCard(): void {
    this.bodyGl?.destroy();
    this.bodyDevice?.destroy();
    this.bodyGl = undefined;
    this.bodyDevice = undefined;
    this.bodyShared = {};
    this.bodyWarmed = false;
    for (const k of ['p1', 's1', 's2']) if (this.scene.textures.exists(`${BODY_KEY}-${k}`)) this.scene.textures.remove(`${BODY_KEY}-${k}`);
  }

  /** The bodies asked of the card in this drawing, drawn in one run before the map stamps them, under the evening's grade `top` (the one every body of a drawing is lit under). */
  private flushBodies(top: GradeTop | undefined): void {
    const card = this.bodyGl;
    if (!card || this.bodyGlOff) return;
    const c = this.counters;
    if (card.waiting) {
      const t0 = performance.now();
      try {
        card.flush(top && this.gradeRow ? { row: this.gradeRow, top } : undefined);
      } catch (e) {
        this.leaveBodyCard(e);
      }
      c.cardBodyMs += performance.now() - t0;
    }
    this.countBodyCard();
  }

  /** What the card sent, holds and left to the processor, as it stands now: read after a drawing's run and after its start, where a sheet's pictures go with no body to draw. */
  private countBodyCard(): void {
    const card = this.bodyGl;
    if (!card) return;
    const c = this.counters;
    const { sent, refused } = card;
    [c.cardBodyBytes, c.cardBodySheetBytes, c.cardBodyDraws, c.cardBodySheets, c.cardBodyHeld, c.cardBodyDropped] = [sent.bytes, sent.sheetBytes, sent.draws, sent.sheets, sent.held, sent.dropped];
    [c.cardBodySendMost, c.cardBodySendMs, c.cardBodyWaitMost] = [sent.sendMost, sent.sendMs, sent.waitMost];
    [c.cardBodyNoPage, c.cardBodyNoSize, c.cardBodyWaits, c.cardBodyLarge, c.cardBodyFull] = [refused.page, refused.size, refused.waits, refused.large, refused.full];
  }

  /** Fills a box with one light's pool: the step's colour per texel, a piece of the land's standing mask taking it by its facing (pool-box.ts; `oldBox` the whole loop). */
  private fill(b: Box, R: number, lut: Uint8Array, water: Uint8Array, standing: PoolWorld['standing'], artX: number, artY: number, brief = false, off = 0): void {
    const size = this.size;
    const [ux, uy] = towardOf(size);
    const c = size / 2;
    const p: BoxInputs = { size, stamp: stampOf(size, R, brief), off, lut, water, ux, uy, st: standing?.data, x0: artX - c, y0: artY - c, shade: SHADE };
    if (b.card) {
      // given up in this very drawing: the next one starts over on the processor (freshCard)
      if (this.boxGlOff || !this.boxGl) return;
      try {
        if (this.boxGl.fill((b.tex as Phaser.Textures.DynamicTexture).drawingContext!, b.card, p, b.share, b.shareBox)) {
          this.counters.boxCard++;
          this.counters.fill++;
        } else {
          // the context is lost: nothing was drawn, so it is asked for again
          b.shown = '';
          this.drawn = '';
        }
      } catch (e) {
        this.leaveCard(e);
      }
      return;
    }
    if (this.oldBox) fillBoxAll(b, p);
    else if (this.verifyKeep) {
      // a proof rig's check: the whole loop on copies of the texels (and of `clean`, which a fill writes only in places), compared texel by texel with the quick fill
      const was = { u32: new Uint32Array(b.u32.length), share: b.share, clean: b.clean?.slice() };
      fillBoxAll(was, p);
      fillBoxQuick(b, p);
      this.counters.boxChecked++;
      if (was.u32.some((v, i) => v !== b.u32[i]) || (was.clean !== undefined && was.clean.some((v, i) => v !== b.clean![i])) || shareOutside(b)) this.counters.boxWrong++;
    } else fillBoxQuick(b, p);
    const tex = b.tex as Phaser.Textures.CanvasTexture;
    tex.getContext().putImageData(b.img!, 0, 0);
    tex.refresh();
    // a canvas's upload sets its filter back to the game's (NEAREST, antialias off): the ground's light is read smooth again (night-pool-smooth)
    b.tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.counters.fill++;
  }

  /** The map's black laid by the pool's own instanced draw (pool-gl.ts, `hold=poolgl`), in tiles; false leaves it to the engine: the lever off, no WebGL2, a lost context, or a throw (then for good). */
  private blacken(map: Phaser.GameObjects.RenderTexture, box: TexelBox): boolean {
    if (!this.glDraws || this.glOff) return false;
    try {
      if (!this.gl) {
        const r = poolRendererOf(this.scene.renderer);
        if (!r) throw new Error('no WebGL2 context');
        this.gl = new PoolGl(r);
      }
      const context = (map.texture as Phaser.Textures.DynamicTexture).drawingContext;
      if (!context || !this.gl.draw(context, flatTiles(box, 4, 3, [0, 0, 0, 1], this.gl.rects))) return false;
      this.counters.glDraw++;
      return true;
    } catch (e) {
      this.glOff = String(e);
      console.warn('the night pool leaves its draws to the engine:', this.glOff);
      return false;
    }
  }

  /** Sizes the light map to `view`; true when it was made again (its last drawing is gone with it). */
  private sizeMap(map: Phaser.GameObjects.RenderTexture, view: { width: number; height: number }): boolean {
    const w = (Math.ceil(view.width / SNAP) + 1) * SNAP * ART;
    const h = (Math.ceil(view.height / SNAP) + 1) * SNAP * ART;
    // screen px per art px, at most UP_MAX and never past the GPU's largest texture (a high zoom or a large screen falls back toward art px, the lit ground never lost)
    const maxTex = (this.scene.renderer as { getMaxTextureSize?: () => number }).getMaxTextureSize?.() ?? 4096;
    const up = this.artMap ? 1 : Math.max(1, Math.min(UP_MAX, Math.round(this.scene.cameras.main.zoom / ART), Math.floor(maxTex / Math.max(w, h))));
    if (w === this.w && h === this.h && up === this.up) return false;
    this.w = w;
    this.h = h;
    this.up = up;
    map.resize(w * up, h * up);
    map.saveTexture(MAP_KEY);
    for (const img of this.images) img.setTexture(MAP_KEY).setScale(1 / (ART * up));
    this.drawn = '';
    this.counters.resize++;
    return true;
  }

  /** The shades caster `cs` throws from the lights `pl` (pieceLights), its raster laid. */
  private pieceShades(ct: CasterTex, cs: PoolCaster, pl: readonly HerLight[], blur: number): { li: number; key: string; sh: HerShade }[] {
    const r = ct.raster!;
    // a plant narrower than a footprint is deep (a tiny bush) sweeps each of its rows as deep as that row is wide: laid as a block it was a dark square on the ground (#1204)
    const wide = cs.view.bw * ART;
    const small = wide < HER_SHADOW.depth && !cs.built;
    // its height, feet to top, in world px: how far a light's height throws it (her-shadow.ts heightLength)
    const ps = herSuns(cs.view.groundX ?? cs.view.bx + cs.view.bw / 2, cs.view.footY, pl, 1, Math.max(1, casterShadeHeight(cs.view, r.foot, r.y, r.h)) / ART, wide, cs.heap);
    return this.herShadesOf(ct, ps, blur, false, cs.view.groundX === undefined ? undefined : r.foot, cs.rest === 'round', cs.rise ? -cs.rise : 0, cs.roots, small);
  }

  /** Light `k`'s box, filled again only when its place, reach, gain or the shades in it (`own`) changed; `standing` the land's mask when the pieces take the light by their facing. */
  private layBox(k: number, l: PoolLight, R: number, gain: readonly number[], base: readonly number[], noon: readonly number[] | undefined, own: readonly { key: string; sh: HerShade }[], standing: PoolWorld['standing'], landOx: number, landOy: number): Box {
    const b = this.boxFor(k);
    const artX = Math.round((l.x - landOx) * ART);
    const artY = Math.round((l.y - landOy) * ART);
    const shareKey = own.length ? `${artX},${artY}:${own.map((e) => e.key).join('+')}` : '';
    if (shareKey !== (b.shareKey ?? '')) {
      b.shareKey = shareKey;
      if (!own.length) {
        b.share = undefined;
        b.shareBox = undefined;
      } else {
        const size = this.size;
        const sh = (b.share ??= new Uint8Array(size * size));
        if (!b.card) b.clean ??= new Uint32Array(size * size);
        b.shareBox = layShare(sh, size, artX - size / 2, artY - size / 2, own.map((e) => e.sh));
      }
    }
    const shown = lightBoxKey(l.kind, R, gain, artX, artY, standing !== undefined, shareKey, l.lean);
    if (shown !== b.shown) {
      b.shown = shown;
      // still water's table follows the light's gain and the ground's light, which the gain is made of: it is worked out at a fill and asks for none of its own
      this.fill(b, R, lutOf(gain), lutOf(waterGain(gain, base, noonBound(l.kind) ? noon : undefined)), standing, artX, artY, l.brief, l.lean);
      const c = this.size / 2;
      const st = standing?.data;
      if (st && !b.card && (b.land?.st !== st || b.land.x !== artX || b.land.y !== artY)) b.under = holdLand(b.under, st, artX - c, artY - c, this.size);
      b.land = st && { st, x: artX, y: artY };
    }
    return b;
  }

  /**
   * Whether the land under box `k` is another than the one it was filled from: a unit of the land came since, or its still water was read (painted.ts standingSlices makes a new field for
   * both). The box is then filled again at its next laying, or a steady lamp would keep the ground's colours on a wall or on the water. undefined when there was nothing to compare: the
   * field is the one it knows. Each new field is compared once a box, and nearly always the land under a box is the same in it.
   */
  private soak(k: number, standing: PoolWorld['standing']): boolean | undefined {
    const b = this.boxes[k];
    const st = standing?.data;
    if (b) b.away = false;
    if (!b?.land || !st || b.land.st === st) return undefined;
    const c = this.size / 2;
    const { x, y } = b.land;
    const under = b.card ? b.card.held : b.under;
    if (under && sameLand(under, st, x - c, y - c)) {
      b.land.st = st;
      return false;
    }
    // no land it knows: its next laying fills it and copies the land anew
    b.land = undefined;
    b.soaks++;
    b.shown = '';
    return true;
  }

  /**
   * Makes ahead what the first frame of `lights` would make in one step (244 and 336 ms at 17:00 in the town square, 22.12): the map at its size, each piece's raster, its shades and its
   * contact, each light's box. It works for `ms` a frame and ends with the piece it is on, through the same caches `update` reads, so a thing made here is found there and one it did not
   * foresee is made there as ever: it draws nothing and changes no picture. True when nothing is left to make. Only while no light is laid (`update` owns the slots and the boxes then).
   */
  prepare(view: { x: number; y: number; width: number; height: number }, lights: readonly PoolLight[], world: PoolWorld, ms = PREPARE_MS): boolean {
    const map = this.map;
    if (!map || !this.blends || this.live || !lights.length) return true;
    this.freshCard();
    // prepared in the frame the pool was put out in (`update` ran first): no new room for a sheet's pictures
    this.freshBodyCard(true);
    const t0 = performance.now();
    // the frame's share is over once it is spent and something was made in it: reading what is made already never ends a frame's work with nothing done
    const c = this.counters;
    const made = (): number => c.fill + c.herCast + c.contactFill + c.rasterLaid;
    const was = made();
    const spent = (): boolean => made() !== was && performance.now() - t0 >= ms;
    if (this.sizeMap(map, view)) return false;
    if (this.warmCard()) return false;
    if (this.warmBodyCard()) return false;
    // one more than the lights: a moment's light finds its box made
    for (let k = 0; k <= lights.length; k++) {
      if (this.boxes[k]) continue;
      this.boxFor(k);
      if (performance.now() - t0 >= ms) return false;
    }
    const landOx = world.standing?.ox ?? 0;
    const landOy = world.standing?.oy ?? 0;
    const casters = world.casters ?? [];
    const keys = casters.map((c) => casterKey(c.key, c.view, c.covers, ART, landOx, landOy, c.seated));
    const slots = casters.length ? casterSlots(keys, this.casterSlot) : [];
    const pl = this.pieceLights(lights);
    const rows = lights.map((l) => lightNow(PAINTED_LIGHTS[l.kind], 0));
    const all: CasterLight[] = lights.map((l, k) => ({ x: Math.round((l.x - landOx) * ART), y: Math.round((l.y - landOy) * ART), R: rows[k]!.radius, held: false, high: l.high === undefined ? undefined : Math.round(l.high * ART), of: l.of, glass: glassOf(l, landOx) }));
    const shades: { li: number; key: string; sh: HerShade }[] = [];
    for (const [i, cs] of casters.entries()) {
      // a body that walks is somewhere else by then
      if (!cs.steady) continue;
      const ct = this.rasterFor(slots[i]!, cs, keys[i]!, landOx, landOy);
      if (ct) {
        if (!this.noPieceShade && castsShade(cs)) shades.push(...this.pieceShades(ct, cs, pl, world.shadowBlur ?? 0));
        if (!this.noContact && !cs.seated) this.contactFor(slots[i]!, ct, all);
      }
      if (spent()) return false;
    }
    const standing = this.noFacing ? undefined : world.standing;
    this.orderBoxes(lights);
    for (let k = 0; k < lights.length; k++) {
      const l = lights[k]!;
      const gain = poolGain(world.base, lightDepth(l, world.night) * rows[k]!.strength, lampOf(l.kind, l.held), noonBound(l.kind) ? world.noon : undefined);
      const looked = this.soak(k, standing) !== undefined;
      this.layBox(k, l, rows[k]!.radius, gain, world.base, world.noon, shades.filter((e) => e.li === k), standing, landOx, landOy);
      // a compare is done once for each new field, so it may end the frame's work as a fill does
      if (spent() || (looked && performance.now() - t0 >= ms)) return false;
    }
    return true;
  }

  /**
   * Lays the pools. `lights` the lights now (empty hides everything), `world` what they read of the world, `view` the camera's world view. Does nothing but the early return on a frame where no
   * light moved to another art pixel, the corner did not step, no flame stepped and the gain did not change.
   */
  update(view: Phaser.Geom.Rectangle, lights: readonly PoolLight[], world: PoolWorld): void {
    this.counters.frames++;
    const map = this.map;
    if (!map || !this.blends) return;
    this.freshCard();
    this.freshBodyCard();
    this.warmBodyCard();
    // a lamp, a window or a fire lays its pool by its own hours, the lights she holds by the night (lightDepth); a light at no depth is not in the frame at all, so it casts
    // no shadow (herSuns reads lastLights), takes no box and moves no key: a torch before the night is down, beside a lamp lit by its hours
    if (lights.some((l) => !(lightDepth(l, world.night) > 0))) lights = lights.filter((l) => lightDepth(l, world.night) > 0);
    const on = lights.length > 0;
    // the lights the bodies, their shadows and their contacts read: all but a moment's, which is the last
    const lasting = lights.length && lights[lights.length - 1]!.brief ? lights.slice(0, -1) : lights;
    this.live = on;
    for (const img of this.images) img.setVisible(on && !this.noPasses);
    if (!on) {
      // every light has left: the land may change before they come back, all in one frame
      for (const b of this.boxes) b.away = true;
      this.drawn = '';
      this.steadyOwed.clear();
      this.herContact = false;
      this.herShadow = false;
      this.laid.clear();
      return;
    }
    const ox = Math.floor(view.x / SNAP) * SNAP;
    const oy = Math.floor(view.y / SNAP) * SNAP;
    this.sizeMap(map, view);
    const { w, h, up } = this;
    this.lastLights.length = 0;
    this.glassLit.length = 0;
    const at: (readonly [number, number])[] = [];
    this.flame = flameBase(world.base, world.veil);
    this.flameKey = this.flame.map((v) => Math.round(v * 255)).join('.');
    const gains: number[][] = [];
    const radii: number[] = [];
    for (let k = 0; k < lights.length; k++) {
      const l = lights[k]!;
      const row = PAINTED_LIGHTS[l.kind];
      const level = l.level ?? flameLevel(row, world.clock, l.seed ?? k);
      const now = lightNow(row, level, l.weatherReach);
      at.push([Math.round((l.x - ox) * ART), Math.round((l.y - oy) * ART)]);
      radii.push(Math.round(now.radius));
      const lamp = lampOf(l.kind, l.held);
      gains.push(poolGain(world.base, lightDepth(l, world.night) * now.strength * (l.gain ?? 1) * (l.weatherGain ?? 1), lamp, noonBound(l.kind) ? world.noon : undefined));
      if (l.brief) continue;
      const most = Math.max(...lamp);
      this.glassLit.push({ tint: lamp.map((v) => v / most), burn: l.share ?? 1 });
      // without a flame's own gain: her shadow is cast from these, and a step of the flame casts none again
      this.lastLights.push({ kind: l.kind, radius: now.radius, strength: now.strength * (l.share ?? 1) * (l.weatherGain ?? 1), level, x: l.x, y: l.y, held: l.held, hand: l.hand, wood: l.wood });
    }
    const faceOn = !this.noFacing && world.standing !== undefined;
    const landOx = world.standing?.ox ?? 0;
    const landOy = world.standing?.oy ?? 0;
    const casters = world.casters ?? [];
    const rooms = world.rooms ?? [];
    const casterKeys = casters.map((c) => casterKey(c.key, c.view, c.covers, ART, landOx, landOy, c.seated));
    const lightsKey = `${ox},${oy};${faceOn ? 1 : 0};${lasting.map((l, k) => `${l.kind}${l.held ? '!' : ''},${at[k]!.join(',')},${radii[k]},${gains[k]!.map((g) => Math.round(g * 255)).join('.')}`).join(';')}${gradeKey(world.grade)};${(world.bodyTop ?? world.base).map((v) => Math.round(v * 255)).join('.')};${this.flameKey}`;
    // her night shadows, each from the light that casts it (her-shadow.ts herSuns, on this frame's lights): laid in that light's box (ruling A)
    const her = this.noHerShade ? -1 : casters.findIndex((c) => c.her && c.at);
    // past the early return every light left lays its pool (a lamp's in the evening before the night is down too), so her shadows are cast from them (herSuns reads the night as a gate only)
    const dark = 1;
    const suns: readonly HerSun[] = her >= 0 ? herSuns(casters[her]!.at![0], casters[her]!.at![1], this.lastLights, dark) : [];
    const lifts = casters.some((c) => c.lift && c.lift !== 1) ? `;l${casters.map((c) => c.lift ?? 1).join(',')}` : '';
    const roomsKey = rooms.map((r) => `;r${r.x},${r.y},${r.w},${r.h},${Math.round(r.share * 255)}`).join('');
    const b0 = lasting.length;
    const unlit = b0 < lights.length ? (world.unlit ?? []) : [];
    const brief = b0 < lights.length ? `;m${at[b0]!.join(',')},${radii[b0]},${gains[b0]!.map((g) => Math.round(g * 255)).join('.')}:${unlit.map((u) => `${u.key}#${u.frame}@${u.x},${u.y},${u.scaleX},${u.scaleY},${u.rotation}`).join('|')}` : '';
    const air = this.visibleAir;
    air.length = 0;
    let airChanged = false;
    if (world.air?.length) for (let n = 0; n < world.air.length; n++) {
      const a = world.air[n]!;
      const i = a.image;
      if (!i.visible || !i.active || i.alpha <= 0) continue;
      if (a.groundPose) a.groundPose.refresh(a);
      else if (a.grounded) a.groundPose = new GroundAirPose(a);
      const pose = a.groundPose;
      const b = pose ? pose.bounds : i.getBounds(this.airBounds);
      const right = b.x + b.width;
      const bottom = b.y + b.height;
      if (right <= view.x || bottom <= view.y || b.x >= view.x + view.width || b.y >= view.y + view.height) continue;
      const leftArt = (b.x - ox) * ART;
      const rightArt = (right - ox) * ART;
      const topArt = (b.y - oy) * ART;
      const bottomArt = (bottom - oy) * ART;
      const footArtX = ((a.groundX ?? i.x) - ox) * ART;
      const footArtY = (a.ground - oy) * ART;
      let reached = false;
      for (let k = 0; k < lights.length; k++) {
        const xy = at[k]!;
        const x = xy[0];
        const y = xy[1];
        const cx = x + (lights[k]!.lean ?? 0);
        // Include the texel's half width on either side of the rounded light grid.
        const dx = Math.max(0, leftArt - cx - 0.5, cx - rightArt - 0.5);
        const dy = Math.max(0, topArt - y - 0.5, y - bottomArt - 0.5) / SQUASH;
        const radius2 = radii[k]! ** 2;
        if (dx * dx + dy * dy < radius2) {
          reached = true;
          break;
        }
        // A gain or a flight can carry its foot's light past the pool's edge.
        const footX = footArtX - x;
        const footY = (footArtY - y) / SQUASH;
        if (!a.grounded && k < lasting.length && footX * footX + footY * footY < radius2) {
          reached = true;
          break;
        }
      }
      if (!reached) continue;
      const alpha = Math.round(i.alpha * 255);
      const key = pose ? pose.key(i, alpha) : `;a${i.texture.key}#${i.frame.name}@${i.x},${i.y},${alpha},${i.rotation},${i.scaleX},${i.scaleY},${i.originX},${i.originY},${i.flipX},${i.flipY},${a.groundX},${a.ground},${a.grounded},${a.before}`;
      if (key !== this.airKeys[air.length]) {
        this.airKeys[air.length] = key;
        airChanged = true;
      }
      air.push(a);
    }
    if (airChanged || this.airKeys.length !== air.length) {
      this.airKeys.length = air.length;
      this.airKey = this.airKeys.join('');
    }
    // the ground's row under her gait: her idle may arrive in the middle of a walk and move it under the same frame
    const ground = her >= 0 && casters[her]!.below !== undefined ? `;d${casters[her]!.below}` : '';
    const rises = casters.some((c) => c.rise) ? `;u${casters.map((c) => c.rise ?? 0).join(',')}` : '';
    const key = `${casterKeys.join('|')}${lifts}${ground}${rises}${brief};${lightsKey}${lasting.some((l) => l.lean) ? `;o${lasting.map((l) => l.lean ?? 0).join(',')}` : ''};h${suns.map((s) => `${s.light}:${sunKey(s)}:${s.alpha}`).join('+')}b${world.shadowBlur ?? 0}${this.noPieceShade ? '' : `;p${lasting.map((l) => l.high ?? '').join(',')}`}${this.noRim ? ';norim' : ''}${this.noGlass ? ';noglass' : ''}${roomsKey}${this.airKey}`;
    // the boxes first: a light without one casts no shadow (herShadesOf), and its first drawing would lie without its shadows until something moved
    this.orderBoxes(lights);
    // the land changed after a steady light's box was filled: one box a frame is compared, and filled again where it did, though nothing else asks for a drawing. A light that comes back into
    // view is compared in that same frame, or it would be seen with its old land until its turn
    let soaked = false;
    let looked = false;
    if (faceOn) {
      for (let k = 0; k < lights.length; k++) {
        if (looked && !this.boxes[k]!.away) continue;
        const wet = this.soak(k, world.standing);
        if (wet !== undefined) looked = true;
        if (wet) soaked = true;
      }
    }
    if (key === this.drawn && !soaked) {
      // a frame with nothing to draw makes the box a moment's light will take (`prepare` did, unless the page began at night or more lights came)
      if (!brief && !this.boxes[lights.length]) this.boxFor(lights.length);
      return;
    }
    this.drawn = key;
    if (this.why) {
      // a proof rig's tally of what moved in the key since the last drawing (a part can move together with another)
      const parts = [
        casterKeys.join('|'),
        her >= 0 ? casterKeys[her]! : '',
        `${ox},${oy};${faceOn ? 1 : 0}`,
        lights.map((l, k) => `${l.kind}${l.held ? '!' : ''},${at[k]!.join(',')},${l.lean ?? 0}`).join(';'),
        lights.map((l, k) => `${radii[k]},${gains[k]!.map((g) => Math.round(g * 255)).join('.')}`).join(';'),
        `${gradeKey(world.grade)};${(world.bodyTop ?? world.base).map((v) => Math.round(v * 255)).join('.')}`,
        suns.map((s) => `${s.light}:${sunKey(s)}:${s.alpha}`).join('+'),
        `${world.shadowBlur ?? 0}${lights.map((l) => l.high ?? '').join(',')}${this.noRim ? 'r' : ''}${this.noGlass ? 'g' : ''}${roomsKey}`
      ];
      const was = this.drawnParts;
      const names = ['rdCasters', 'rdHer', 'rdOrigin', 'rdLightAt', 'rdLightGain', 'rdGrade', 'rdSuns', 'rdRest'] as const;
      let any = false;
      for (let i = 0; i < parts.length; i++) {
        if (parts[i] !== was[i]) {
          this.counters[names[i]!]++;
          any = true;
        }
      }
      if (!any) this.counters.rdNone++;
      this.drawnParts = parts;
    }
    // her contact and her shadows are the last drawing's: none when no body is lit
    this.herContact = false;
    this.herShadow = false;
    this.laid.clear();
    const t0 = performance.now();
    // with no still piece in this drawing none waits for its light
    if (!casters.length) this.steadyOwed.clear();
    const slots = casters.length ? casterSlots(casterKeys, this.casterSlot) : [];
    const shades: { li: number; key: string; sh: HerShade; of: number }[] = [];
    const herRaster = her >= 0 ? this.rasterFor(slots[her]!, casters[her]!, casterKeys[her]!, landOx, landOy) : undefined;
    const herDrop = herRaster ? this.dropOf(herRaster, casters[her]!) : 0;
    if (herRaster && suns.length) for (const e of this.herShadesOf(herRaster, suns, world.shadowBlur ?? 0, true, undefined, false, herDrop - (casters[her]!.rise ?? 0))) shades.push({ ...e, of: her });
    if (!this.noPieceShade) {
      const pl = this.pieceLights(lasting);
      for (let c = 0; c < casters.length; c++) {
        const cs = casters[c]!;
        if (c === her || !castsShade(cs)) continue;
        const ct = this.rasterFor(slots[c]!, cs, casterKeys[c]!, landOx, landOy);
        if (!ct) continue;
        const made = this.pieceShades(ct, cs, pl, world.shadowBlur ?? 0);
        for (const e of made) shades.push({ ...e, of: c });
        // the cast layer leaves it to the pool only when the pool made it a shadow: a piece lit by her held light alone, or a post at its own lamp, keeps the layer's
        if (cs.by && made.length) this.laid.add(cs.by);
      }
    }
    const tA = performance.now();
    this.counters.shadeMs += tA - t0;
    for (let k = 0; k < lights.length; k++) {
      // the pieces' shadows in this light, laid into it as it is filled: from the steady lights, so a flame's step fills the box again but composes no shadow (the manager, 13.12)
      this.layBox(k, lights[k]!, radii[k]!, gains[k]!, world.base, world.noon, shades.filter((e) => e.li === k && e.of !== her), faceOn ? world.standing : undefined, landOx, landOy).at = at[k]!;
    }
    this.counters.boxMs += performance.now() - tA;
    // black only where the passes will read the map (their crop below), an art px round it to spare: outside it an earlier drawing's light may stay, and nothing reads it
    const b = this.wholeMap ? undefined : boxRound(at, this.size / 2 + 2, w, h);
    const black = b ? { x: b.x * up, y: b.y * up, w: b.w * up, h: b.h * up } : { x: 0, y: 0, w: w * up, h: h * up };
    // under `hold=poolgl` the pool lays it itself, at once: the engine's own commands of this drawing (the stamps) come after it, at map.render()
    if (!this.blacken(map, black)) {
      if (b) map.fill(0x000000, 1, black.x, black.y, black.w, black.h);
      else map.fill(0x000000, 1);
    }
    for (let k = 0; k < lights.length; k++) map.stamp(this.boxes[k]!.key, undefined, at[k]![0] * up, at[k]![1] * up, { scale: up, blendMode: this.blends.max });
    this.boxesLaid = lights.length;
    // the bodies only the moment's light would reach: black where they are drawn, so the passes leave them as they are
    const takeOut = (): void => {
      for (const u of unlit) map.stamp(u.key, u.frame, (u.x - ox) * ART * up, (u.y - oy) * ART * up, { tint: 0x000000, scaleX: u.scaleX * ART * up, scaleY: u.scaleY * ART * up, rotation: u.rotation, originX: u.originX, originY: u.originY });
    };
    // what is in the air, each in the one light of the ground under it: the brightest of the lights there, as the boxes' blend keeps it
    const layAir = (take: (a: AirBody) => boolean): void => {
      for (const [i, a] of air.entries()) {
        if (!take(a)) continue;
        const lit = [0, 0, 0];
        for (let k = 0; k < lasting.length; k++) {
          const t = poolGroundTexel(((a.groundX ?? a.image.x) - ox) * ART - at[k]![0], (a.ground - oy) * ART - at[k]![1], radii[k]!, gains[k]!);
          for (let c = 0; c < 3; c++) lit[c] = Math.max(lit[c]!, t[c]!);
        }
        map.draw(this.airStamp(i, a.image, ox, oy, up, (lit[0]! << 16) | (lit[1]! << 8) | lit[2]!));
      }
    };
    // holds the pool down in a lit room behind an open door (roomCeil). Stamps and not `fill`: a fill takes the blend of the stamp before it. '__WHITE' is the engine's own 4 x 4 texture
    const least = this.blends.min;
    const cut = (r: PoolRoom): void => {
      const x = Math.round((r.x - ox) * ART) * up;
      const y = Math.round((r.y - oy) * ART);
      const rows = Math.round(r.h * ART);
      const wide = (Math.round(r.w * ART) * up) / 4;
      const deep = Math.min(rows, ROOM_SPILL.rows);
      const lay = (from: number, n: number, up1: number): void => {
        const [cr, cg, cb] = roomCeil(up1, r.share).map((v) => Math.round(v * 255)) as [number, number, number];
        map.stamp('__WHITE', undefined, x, (y + from) * up, { tint: (cr << 16) | (cg << 8) | cb, scaleX: wide, scaleY: (n * up) / 4, originX: 0, originY: 0, blendMode: least });
      };
      if (rows > deep) lay(0, rows - deep, ROOM_SPILL.rows);
      for (let k = 0; k < deep; k++) lay(rows - 1 - k, 1, k);
    };
    if (!casters.length) {
      takeOut();
      for (const r of rooms) cut(r);
      if (air.length) layAir(() => true);
    }
    if (casters.length) {
      const all: CasterLight[] = lasting.map((l, k) => ({ x: Math.round((l.x - landOx) * ART), y: Math.round((l.y - landOy) * ART), R: radii[k]!, held: l.held === true, hand: l.hand, high: l.high === undefined ? undefined : Math.round(l.high * ART), of: l.of, glass: glassOf(l, landOx) }));
      const luts = this.lutsFor(this.lutHeld, gains.slice(0, lasting.length));
      // the grade read once for every body's knee, at its strongest (round the figure)
      const top = world.grade && world.grade.k > 0 ? gradeTopOf(world.grade, 1) : undefined;
      this.gradeRow = top ? world.grade : undefined;
      // the pieces that never move read the lights at their steady level: their key holds no flicker and no camera corner, so they are lit again only when a light comes, goes,
      // moves, changes its burn stage or the hour's light steps (steadyLights); at most STEADY_FILLS a frame, the rest keep their texture until the next frame
      const tail = `${faceOn ? 1 : 0}${gradeKey(world.grade)};${(world.bodyTop ?? world.base).map((v) => Math.round(v * 255)).join('.')}`;
      const steady = casters.some((cs) => cs.steady) ? steadyLights(lasting.map((l, k) => ({ kind: l.kind, x: all[k]!.x, y: all[k]!.y, held: l.held, hand: l.hand, share: l.share, high: all[k]!.high, of: l.of, glass: glassOf(l, landOx) })), world.base, world.night, tail, world.noon) : undefined;
      const steadyLuts = steady ? this.lutsFor(this.steadyLutHeld, steady.gains) : undefined;
      // a body that moves reads the lights as they burn now: its key holds only the lights that can reach it (steadyKeyFor), as they burn now, so a flame stepping or a light moving out of
      // its reach lights it no more than a still one (the same fill, the same texels)
      const live = casters.some((cs) => !cs.steady)
        ? {
            all,
            tail,
            parts: all.map((L, k) => `${lights[k]!.kind}${L.held ? '!' : ''}${L.hand ? `h${L.hand.high}.${L.hand.ahead}` : ''},${L.x},${L.y}${L.high === undefined ? '' : `^${L.high}`}${L.of === undefined ? '' : `@${L.of}`}${L.glass === undefined ? '' : `[${L.glass.join('x')}]`},${L.R},${gains[k]!.map((g) => Math.round(g * 255)).join('.')}`),
          }
        : undefined;
      let steadyLeft = STEADY_FILLS;
      let coverLooks = COVER_LOOKS;
      const owed = this.steadyOwed;
      this.steadyOwed = new Map();
      // each steady piece's box, and the light over it now from the lights' steady level, so a flame's step turns none of them
      const boxes = casters.map((cs): SteadyBounds | undefined => {
        if (!cs.steady || !steady) return undefined;
        const v = cs.view;
        const x0 = Math.floor((v.bx - landOx) * ART);
        const y0 = Math.floor((v.by - landOy) * ART);
        return { x0, x1: x0 + Math.ceil(v.bw * ART) + 1, y0, y1: y0 + Math.ceil(v.bh * ART) + 1, foot: Math.round((v.footY - landOy) * ART), rows: cs.maps.rows };
      });
      const most = steady ? steady.gains.map((g) => Math.max(...g)) : [];
      const levels = boxes.map((b, c) => (b ? pieceLevel(b, casters[c]!.view.lying === true, steady!.all, most) : undefined));
      // the turns: first the pieces with no light, then those that waited STEADY_WAIT drawings, the longest first, then those whose light changed most since they were lit. In the list's own order the
      // same few took every turn, and by the wait alone each of a wood's trees held its old light for a quarter of a second and then jumped (25.12)
      const order = casters.map((_, c) => c);
      if (steady) {
        const ranks = order.map((c): number => {
          if (!boxes[c]) return 0;
          const o = owed.get(slots[c]!);
          const had = this.casterTex[slots[c]!];
          // no light of its own to stand with: its slot is empty, or holds a piece that has left
          if (!had?.raster || had.place === undefined || keyHead(had.place) !== keyHead(casterKeys[c]!) || o?.dark) return 1e9 + (o?.waited ?? 0);
          if (o && o.waited >= STEADY_WAIT) return 1e6 + o.waited;
          // under one light the wait decides, so pieces whose covers alone change each get their turn
          return (had.level ? Math.abs(levels[c]!.mean - had.level.mean) : 0) + (o?.waited ?? 0) * 1e-6;
        });
        order.sort((a, b) => ranks[b]! - ranks[a]! || a - b);
      }
      const laid: { c: number; cs: PoolCaster; ct: CasterTex }[] = [];
      // every standing body's night shadows on the land's grid, each from the light that casts it, laid in that light's box (ruling A; for every caster since contact step 3). Read from the
      // body's raster alone, so a body standing in another's shadow is filled once, with it (bodyKeep). Hers from the lights as they burn now; a piece's from their steady level and the light's height
      for (const c of order) {
        const cs = casters[c]!;
        let ct: CasterTex | undefined;
        let turn = 1;
        // the shades its feet stand in (read from where it stands, as rasterCaster lays it), and their part of its key; never its own
        const v = cs.view;
        const at = { x: Math.floor((v.bx - landOx) * ART), w: Math.ceil(v.bw * ART) + 1, foot: Math.round((v.footY - landOy) * ART), sole: v.sole };
        const on = shades.filter((e) => e.of !== c && standsIn(at, e.sh));
        // her standing sheet can come in under the same frame: the raster kept for it takes the new soles, and the shades' part of the key names them
        const kept = this.casterTex[slots[c]!]?.raster;
        if (kept) kept.sole = v.sole;
        const shadeKey = on.length ? `;s${v.sole === undefined ? '' : `${v.sole}/`}${on.map((e) => `${e.li}:${e.key}`).join('+')}` : '';
        if (cs.steady && steady) {
          const had = this.casterTex[slots[c]!];
          const baseKey = casterKey(cs.key, cs.view, undefined, ART, landOx, landOy);
          // only what stands before it moved (her next frame): its own raster is taken back here, so a cover that takes the very pixels it took costs no turn below. A few pieces a drawing: the others wait
          const moved = had?.raster?.count && had.full && had.place !== undefined && had.place !== casterKeys[c] && keyHead(had.place) === baseKey;
          const look = moved && steadyLeft > 0 && coverLooks > 0;
          if (look) {
            coverLooks--;
            this.counters.coverLook++;
            this.rasterFor(slots[c]!, cs, casterKeys[c]!, landOx, landOy);
          }
          // lit under the lights that can reach it only (steadyKeyFor): a torch moving through the wood does not light every piece of it again each step
          const lightKey = steadyKeyFor(steady, boxes[c]!, cs.view.lying);
          // the shades it stands in take its texture only through the share each light keeps per texel (bodyKeep), so a shade that moves without changing that share lights it no more than a
          // still one: the key holds the share's own hash once the piece's raster is laid for this place (until then, the shades' own keys, which can only light it again too often)
          // the body the fill will light: its covers taken out (a cover that moves without taking another pixel changes nothing the fill reads)
          if (had?.raster && had.full && had.place === casterKeys[c] && had.coveredAt !== casterKeys[c]) {
            had.raster.mask.set(had.full.subarray(0, had.raster.w * had.raster.h));
            if (cs.covers?.length) coverCaster(had.raster, cs.covers, ART, landOx, landOy);
            had.coveredAt = casterKeys[c];
          }
          const tk = on.length ? performance.now() : 0;
          const heldKey = on.length && had?.raster && had.place === casterKeys[c] ? keepKeyOf(bodyKeep(had.raster, steady.all.length, on)) : undefined;
          if (on.length) {
            this.counters.keepMs += performance.now() - tk;
            this.counters.keepCalls++;
          }
          const shadePart = heldKey ?? shadeKey;
          const sKey = `${lightKey}${shadePart}`;
          let fresh = had?.shown === this.shownOf(cs, casterKeys[c]!, sKey) && had.raster;
          // only its covers moved, and they take the very pixels they took: the texture it has is the one the fill would make (the fill reads the frame, the place, the lights, the shades and the pixels left)
          if (!fresh && had?.raster && had.covered && had.place === casterKeys[c] && had.coveredAt === casterKeys[c] && had.coveredBase === `${baseKey};${sKey}` && sameMask(had.covered, had.raster.mask, had.raster.w * had.raster.h)) {
            const before = this.verifyKeep ? Uint32Array.from(had.u32) : undefined;
            had.shown = this.shownOf(cs, casterKeys[c]!, sKey);
            this.counters.coverSkip++;
            if (before) {
              had.shown = undefined;
              const again = this.fillCaster(slots[c]!, cs, casterKeys[c]!, sKey, steady.all, steadyLuts!, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
              this.counters.coverChecked++;
              if (!again || again !== had || before.some((v, i) => v !== had.u32[i])) this.counters.coverWrong++;
            }
            fresh = had.raster;
          }
          // a proof rig's counters: the shade's own key moved since the last frame but the share it leaves the piece did not (a refill the old key made and this one does not); with `verifyKeep`
          // the texture is made again to the side and compared texel by texel with the one held (keepWrong must stay 0)
          const seenShade = this.shadeSeen.get(slots[c]!);
          this.shadeSeen.set(slots[c]!, shadeKey);
          if (fresh && heldKey !== undefined && seenShade !== undefined && seenShade !== shadeKey) {
            this.counters.keepSaved++;
            if (this.verifyKeep && had) {
              const before = Uint32Array.from(had.u32);
              const shown = had.shown;
              had.shown = undefined;
              const again = this.fillCaster(slots[c]!, cs, casterKeys[c]!, sKey, steady.all, steadyLuts!, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
              this.counters.keepChecked++;
              if (!again || again !== had || before.some((v, i) => v !== had.u32[i])) this.counters.keepWrong++;
              had.shown = shown;
            }
          }
          // the texture it has is this piece's own, lit where it stands: it stays while the piece waits, under the covers it was lit with (its slot may still hold a piece that has left: then none)
          const lit = !fresh && had?.raster?.count && had.place !== undefined && keyHead(had.place) === baseKey && had.coveredBase?.startsWith(`${baseKey};`) ? had : undefined;
          const waits = !fresh && (steadyLeft <= 0 || (lit !== undefined && moved && !look));
          // a piece that shows no pixel is never filled, so it is never fresh: it takes no turn, or two of them hold both turns of every frame and the pieces behind them stay unlit for ever
          if (!fresh && !waits && !this.rasterFor(slots[c]!, cs, casterKeys[c]!, landOx, landOy)) ct = undefined;
          else if (waits) {
            // over the frame's budget: the pool is drawn again next frame
            this.drawn = '';
            this.counters.steadyWait++;
            this.steadyOwed.set(slots[c]!, { waited: (owed.get(slots[c]!)?.waited ?? 0) + 1, dark: !lit });
            // a proof's count: it has no light, or that of other lamps (not only an older cover or shade)
            if (!lit || this.steadyWas.get(slots[c]!)?.light !== lightKey) this.counters.steadyDark++;
            ct = lit;
            // its light goes on with the player's: the texture it has, turned as a whole by the light over it now against the light it was filled for, so its turn brings no jump
            // (not a piece whose parts stand on rows of their own, nor one with a flame or lit glass: one number does not hold for all of it)
            if (lit && !cs.maps.rows && !cs.maps.glow && !cs.maps.glass) turn = turnOf(levels[c]!, lit.level);
          } else {
            if (!fresh) {
              steadyLeft--;
              this.counters.steadyFill++;
              // why it is lit again (a proof rig's counters): its place, the lights that reach it, the shades it stands in, or something else (the hour, a cover)
              const was = this.steadyWas.get(slots[c]!);
              this.counters[!was ? 'whyNew' : was.place !== casterKeys[c] ? 'whyPlace' : was.light !== lightKey ? 'whyLight' : was.shade !== shadePart ? 'whyShade' : 'whyOther']++;
              if (was && was.place !== casterKeys[c]) {
                // a proof rig's split of 'place': the frame, the body's rectangle and feet, or the things in front of it (the covers; `her` when the one that changed is her own sprite)
                const [h0, ...c0] = was.place.split('+');
                const [h1, ...c1] = casterKeys[c]!.split('+');
                if (h0 !== h1) this.counters[h0!.split(',')[0] !== h1!.split(',')[0] ? 'placeFrame' : 'placeBounds']++;
                else {
                  this.counters.placeCovers++;
                  const gone = c0.filter((k) => !c1.includes(k)).concat(c1.filter((k) => !c0.includes(k)));
                  const herTex = her >= 0 ? casters[her]!.key.split('#')[0]! : '\0';
                  for (const k of gone) this.coverWho[k.split('#')[0]!] = (this.coverWho[k.split('#')[0]!] ?? 0) + 1;
                  if (gone.some((k) => k.startsWith(herTex))) this.counters.placeCoversHer++;
                  else if (gone.some((k) => k.startsWith('painted:blades'))) this.counters.placeCoversBlade++;
                }
              }
              this.steadyWas.set(slots[c]!, { place: casterKeys[c]!, light: lightKey, shade: shadePart });
            }
            const tf = performance.now();
            ct = this.fillCaster(slots[c]!, cs, casterKeys[c]!, sKey, steady.all, steadyLuts!, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
            if (ct) ct.level = levels[c];
            this.counters.fillSteadyMs += performance.now() - tf;
          }
        } else {
          const tf = performance.now();
          const full = `${lightsKey}${shadeKey}`;
          const y0 = Math.floor((v.by - landOy) * ART);
          const part = live ? `${steadyKeyFor(live, { x0: at.x, x1: at.x + at.w, y0, y1: y0 + Math.ceil(v.bh * ART) + 1, foot: at.foot, rows: cs.maps.rows }, cs.view.lying)}${shadeKey}` : full;
          const had = this.casterTex[slots[c]!];
          const baseKey = casterKey(cs.key, cs.view, undefined, ART, landOx, landOy);
          let kept = had !== undefined && had.raster !== undefined && had.shown === this.shownOf(cs, casterKeys[c]!, part);
          // only its covers moved, and they take the very pixels they took: the texture it has is the one the fill would make (as a steady piece's; the fill reads the frame, the place, the lights, the shades and the pixels left)
          if (!kept && cs.covers?.length && had?.raster && had.full && had.covered && had.place === casterKeys[c] && had.coveredBase === `${baseKey};${part}`) {
            const tcs = this.why ? performance.now() : 0;
            this.counters.liveCoverTried++;
            if (had.coveredAt !== casterKeys[c]) {
              had.raster.mask.set(had.full.subarray(0, had.raster.w * had.raster.h));
              coverCaster(had.raster, cs.covers, ART, landOx, landOy);
              had.coveredAt = casterKeys[c];
            }
            if (sameMask(had.covered, had.raster.mask, had.raster.w * had.raster.h)) {
              const before = this.verifyKeep ? Uint32Array.from(had.u32) : undefined;
              had.shown = this.shownOf(cs, casterKeys[c]!, part);
              this.counters.liveCoverSkip++;
              if (before) {
                had.shown = undefined;
                const again = this.fillCaster(slots[c]!, cs, casterKeys[c]!, part, all, luts, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
                this.counters.liveCoverChecked++;
                if (!again || again !== had || before.some((v2, i) => v2 !== had.u32[i])) this.counters.liveCoverWrong++;
                had.shown = this.shownOf(cs, casterKeys[c]!, part);
              }
              kept = true;
            }
            if (this.why) this.counters.liveCoverMs += performance.now() - tcs;
          }
          const saved = kept && had!.lastFull !== undefined && had!.lastFull !== full;
          if (saved) this.counters.reachSaved++;
          const before = saved && this.verifyKeep ? Uint32Array.from(had!.u32) : undefined;
          ct = this.fillCaster(slots[c]!, cs, casterKeys[c]!, part, all, luts, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
          // a proof rig's check: lit again to the side, the body is the texture it kept, texel by texel
          if (before && had) {
            had.shown = undefined;
            const again = this.fillCaster(slots[c]!, cs, casterKeys[c]!, part, all, luts, world.bodyTop ?? world.base, top, landOx, landOy, on, baseKey);
            this.counters.reachChecked++;
            if (again !== ct || (again && before.some((v2, i) => v2 !== had.u32[i]))) this.counters.reachWrong++;
          }
          if (ct) ct.lastFull = full;
          this.counters.fillBodyMs += performance.now() - tf;
          if (this.why) {
            const bw = (this.bodyWho[cs.key.split('#')[0]!] ??= [0, 0, 0, 0]);
            bw[0]!++;
            bw[1]! += performance.now() - tf;
          }
        }
        if (!ct) continue;
        ct.turn = turn;
        laid.push({ c, cs, ct });
      }
      // stamped back to front, as the list came
      if (steady) laid.sort((a, b) => a.c - b.c);
      const bodies = laid.map((e) => e.ct);
      // the shadows over the boxes, before every contact and body: a body in front keeps its own light. Hers only while her body is lit by the pool
      const mine = laid.find((e) => e.c === her);
      if (mine) this.herShadow = true;
      const lay = mine ? shades.filter((e) => e.of === her) : [];
      const tl = performance.now();
      this.boxGl?.over(faceOn ? world.standing?.data : undefined);
      if (lay.length) this.layHer(lay, landOx, landOy, ox, oy);
      this.counters.layMs += performance.now() - tl;
      for (const { c, cs, ct } of laid) {
        // the ground under the feet keeps less of the lift, laid before any body so a body in front keeps its own light
        const tc = performance.now();
        const cn = this.noContact || cs.seated ? undefined : this.contactFor(slots[c]!, ct, all, c === her ? herDrop : 0);
        this.counters.contactMs += performance.now() - tc;
        if (this.why) {
          const bc = (this.bodyWho[cs.key.split('#')[0]!] ??= [0, 0, 0, 0]);
          bc[2]!++;
          bc[3]! += performance.now() - tc;
        }
        if (cn && cs.her) this.herContact = true;
        if (cn) map.stamp(cn.key, undefined, (cn.at[0] + (landOx - ox) * ART) * up, (cn.at[1] + (c === her ? herDrop : 0) - (cs.rise ?? 0) + (landOy - oy) * ART) * up, { scale: up, originX: 0, originY: 0, blendMode: Phaser.BlendModes.MULTIPLY });
      }
      takeOut();
      const last = laid.find((e) => e.cs.over)?.ct;
      if (last) bodies.push(...bodies.splice(bodies.indexOf(last), 1));
      // a house that is no body here, or waits for its turn to be lit (STEADY_FILLS), has no texture this frame: its room is held down after her shadow, which lays the boxes' light again,
      // and before the bodies, so whatever stands before it is still lit over it
      for (const r of rooms) if (!laid.some((e) => e.cs.by === r.of)) cut(r);
      const hers = mine?.ct;
      if (air.length) {
        layAir((a) => a.grounded === true);
        if (!hers) layAir((a) => !a.grounded && !a.before);
      }
      for (const ct of bodies) {
        if (air.length && ct === hers) layAir((a) => !a.grounded && !a.before);
        const x = (ct.raster!.x + (landOx - ox) * ART) * up;
        const y = (ct.raster!.y + (landOy - oy) * ART) * up;
        const dim = grey(Math.min(1, ct.turn ?? 1));
        const more = grey(Math.max(0, (ct.turn ?? 1) - 1));
        // a canvas is stamped whole (it fits its body); a target of the card by the body's rectangle in it
        const own = ct.key === ct.card?.key ? BODY_FRAME : undefined;
        map.stamp(ct.key, own, x, y, { scale: up, originX: 0, originY: 0, ...(dim === 0xffffff ? {} : { tint: dim }) });
        // brighter than it was filled: the same texels once more over themselves, before any nearer body is laid
        if (more) map.stamp(ct.key, own, x, y, { scale: up, originX: 0, originY: 0, tint: more, blendMode: Phaser.BlendModes.ADD });
        if (dim !== 0xffffff || more) this.counters.steadyTurned++;
        if (!rooms.length) continue;
        const by = laid.find((e) => e.ct === ct)?.cs.by;
        for (const r of rooms) if (by === r.of) cut(r);
      }
      if (air.length) layAir((a) => a.before);
      this.flushBodies(top);
      this.counters.casters += casters.length;
      this.counters.casterMs += performance.now() - t0;
    }
    const tr = performance.now();
    map.render();
    this.counters.renderMs += performance.now() - tr;
    this.counters.redraw++;
    if (this.boxGl) [this.counters.cardBytes, this.counters.cardTiles] = [this.boxGl.sent.bytes, this.boxGl.sent.tiles];
    // each pass draws only the box the pools lie in
    const R = this.size / 2 + 1;
    const x0 = Math.max(0, Math.min(...at.map((p) => p[0]!)) - R);
    const y0 = Math.max(0, Math.min(...at.map((p) => p[1]!)) - R);
    const x1 = Math.min(w, Math.max(...at.map((p) => p[0]!)) + R);
    const y1 = Math.min(h, Math.max(...at.map((p) => p[1]!)) + R);
    for (const img of this.images) img.setPosition(ox, oy).setCrop(x0 * up, y0 * up, Math.max(1, x1 - x0) * up, Math.max(1, y1 - y0) * up);
    this.counters.crop++;
    this.counters.tint++;
  }

  /**
   * Caster `c`'s raster for the place it stands in now (its frame, place and covers: `place`), laid only when that changed, without filling its texels: a shadow is read from it before the bodies
   * are filled, so a body standing in another's shadow is filled once (fillCaster then takes the same raster back). undefined when it shows no pixel.
   */
  private rasterFor(c: number, cs: PoolCaster, place: string, landOx: number, landOy: number): CasterTex | undefined {
    const had = this.casterTex[c];
    if (had?.raster && had.place === place && had.full) return had.raster.count ? had : undefined;
    // only its covers moved: the raster is the body's own (its frame, bounds and feet), so its whole mask is taken back and nothing is laid again
    if (had?.raster?.count && had.place !== undefined && had.full && keyHead(had.place) === keyHead(place)) {
      const n = had.raster.w * had.raster.h;
      had.raster.mask.set(had.full.subarray(0, n));
      this.counters.rasterSaved++;
      if (this.verifyKeep) this.checkRaster(had.raster, cs, landOx, landOy);
      Object.assign(had, { place, shown: undefined, coveredAt: undefined });
      return had;
    }
    const r = rasterCaster(cs.view, cs.maps, ART, landOx, landOy, had?.raster);
    this.counters.rasterLaid++;
    if (!r.count) {
      if (had) Object.assign(had, { raster: r, shown: undefined, place: undefined, full: undefined, coveredAt: undefined, coveredBase: undefined });
      return undefined;
    }
    const ct = this.casterTexFor(c, r.w, r.h);
    const n = r.w * r.h;
    if (!ct.full || ct.full.length < n) ct.full = new Uint8Array(Math.max(n, r.mask.length));
    ct.full.set(r.mask.subarray(0, n));
    Object.assign(ct, { raster: r, place, shown: undefined, coveredAt: undefined });
    return ct;
  }

  /** A proof rig's check (`verifyKeep`): a kept raster, its covers not yet taken out, laid again from where its body stands now must be the one held. */
  private checkRaster(held: CasterRaster, cs: PoolCaster, landOx: number, landOy: number): void {
    const a = rasterCaster(cs.view, cs.maps, ART, landOx, landOy);
    this.counters.rasterChecked++;
    if (a.x !== held.x || a.y !== held.y || a.w !== held.w || a.h !== held.h || a.foot !== held.foot || a.count !== held.count || !sameMask(a.mask, held.mask, a.w * a.h)) this.counters.rasterWrong++;
  }

  /** The lights as a piece's shadows read them: each at its steady reach and strength (no flicker) and its height (PoolLight.high, world px), in the order of `lights`. */
  private pieceLights(lights: readonly PoolLight[]): readonly HerLight[] {
    const out = this.steadySuns;
    out.length = 0;
    for (const l of lights) {
      const now = lightNow(PAINTED_LIGHTS[l.kind], 0);
      out.push({ x: l.x, y: l.y, radius: now.radius, strength: now.strength * (l.share ?? 1), held: l.held, hand: l.hand, kind: l.kind, wood: l.wood, ...(l.high === undefined ? {} : { high: l.high }) });
    }
    return out;
  }

  /** Her shadows on the land's grid, one per sun that has its light's box (pool-casters.ts herShade), kept by her place and frame, the sun and the blur: a flame's step casts none again. */
  private herShadesOf(ct: CasterTex, suns: readonly HerSun[], blur: number, mine = false, groundFoot?: number, round = false, drop = 0, oval = false, small = false): { li: number; key: string; sh: HerShade }[] {
    const r = ct.raster!;
    const out: { li: number; key: string; sh: HerShade }[] = [];
    // the body's mask as herShade reads it, and its hash, once for every sun of this call
    let mask = ct.full ?? r.mask;
    // a piece's parts that cast nothing throw no shade: the mask is read without them (a copy, for the few pieces that name one)
    if (r.noCast) {
      const at = ct.place === undefined ? undefined : ct.place.split('+', 1)[0]!;
      const kept = ct.castOf;
      if (at !== undefined && kept && kept.head === at && kept.count === r.count && kept.w === r.w && kept.h === r.h && kept.by === r.noCast) mask = kept.mask;
      else {
        const cut = mask.slice(0, r.w * r.h);
        for (let k = 0; k < cut.length; k++) if (r.noCast[k]) cut[k] = 0;
        mask = cut;
        if (at !== undefined) ct.castOf = { head: at, count: r.count, w: r.w, h: r.h, by: r.noCast, mask };
      }
    }
    let hash = '';
    // its whole mask is read as its frame and bounds lay it: the head of its place (what stands over it leaves the mask as it was)
    const head = ct.full ? ct.place?.split('+', 1)[0] : undefined;
    for (const sun of suns) {
      if (!this.boxes[sun.light]) continue;
      // the body's place holds its frame and its place (casterKey); no cover is taken out of the shadow: a body in front keeps its own light by being laid after it (or standing
      // in front of it, bodyKeep), and a window of the painting is the ground's own picture (its cut is opaque over its whole rectangle, so it would cut a square out of the shadow).
      // So the key leaves the covers out too: a cover that moves neither fills the light's box again nor lays the shadow's group again
      const key = `${head ?? ct.place};${sunKey(sun)}:${sun.alpha};${blur}${round ? ';round' : ''}${drop ? `;d${drop}` : ''}${sun.wood === undefined ? '' : `;w${sun.wood}`}`;
      let sh = this.herShades.get(key);
      if (!this.herShades.has(key)) {
        // the same mask under the same sun and blur gives the same shadow wherever the body stands: only its place moves (herShade lays x, y from the raster's)
        if (!hash) {
          // its whole mask is read as its frame and bounds lay it (the head of its place): what stands over it leaves the hash as it was
          if (head !== undefined && ct.hashOf?.head === head && ct.hashOf.n === r.w * r.h && ct.hashOf.count === r.count) hash = ct.hashOf.text;
          else {
            hash = `${r.w}x${r.h}:${r.count}:${maskHash(mask, r.w * r.h)}`;
            if (head !== undefined) ct.hashOf = { head, n: r.w * r.h, count: r.count, text: hash };
          }
        }
        const shape = `${hash};${r.lying ? 1 : 0};g${groundFoot === undefined ? 'u' : groundFoot - r.y};${sun.sx},${sun.sy},${sun.length},${sun.alpha},${sun.thick ?? 0},${sun.soft ? 1 : 0},${sun.up ? 1 : 0}${sun.heel ? ',heel' : ''};${blur}${round ? ';round' : ''}${oval ? ';oval' : ''}${small ? ';small' : ''}`;
        const had = this.herShapes.get(shape);
        const n = r.w * r.h;
        // the same body (its slot) in the same frame and bounds as the shape was made from has the same mask: not read again, but by the proof rig's check below
        if (had && had.lying === !!r.lying && ((head !== undefined && had.by === ct && had.head === head && !this.verifyKeep) || sameMask(had.mask, mask, n))) {
          sh = had.sh && { ...had.sh, x: had.sh.x + r.x, y: had.sh.y + r.y };
          this.counters.herReuse++;
          // a proof rig's check: made again, it must be the shadow held, texel by texel
          if (this.verifyKeep) {
            const again = herShade(r, sun, mask, blur, groundFoot, round, oval, small);
            this.counters.shapeChecked++;
            if (!!again !== !!sh || (again && sh && (again.x !== sh.x || again.y !== sh.y || again.w !== sh.w || again.h !== sh.h || again.s.some((v, i) => v !== sh!.s[i])))) this.counters.shapeWrong++;
          }
        } else {
          sh = herShade(r, sun, mask, blur, groundFoot, round, oval, small);
          this.counters.herCast++;
          if (mine) this.counters.herCastHer++;
          if (this.herShapes.size >= SHADES_KEPT) this.herShapes.delete(this.herShapes.keys().next().value!);
          this.herShapes.set(shape, { mask: mask.slice(0, n), lying: !!r.lying, sh: sh && { ...sh, x: sh.x - r.x, y: sh.y - r.y }, by: ct, head });
        }
        // the shape is the frame's; only its place comes down to the ground
        if (sh && drop) sh = { ...sh, y: sh.y + drop };
        // the shape is cast whole: a fire's wood only thins it
        const { wood } = sun;
        if (sh && wood !== undefined) sh = { ...sh, s: sh.s.map((v) => Math.round(v * wood)) };
        // a land's standing pieces in view each keep theirs, and her walk's last few
        // the oldest goes first (a Map keeps its order), so a drawing never loses the shades of the pieces still to come
        if (this.herShades.size >= SHADES_KEPT) this.herShades.delete(this.herShades.keys().next().value!);
        this.herShades.set(key, sh);
      }
      if (sh) out.push({ li: sun.light, key, sh });
    }
    return out;
  }

  /**
   * The night shadows laid over the map, hers (ruling A of 12.12) and every standing thing's (contact step 3): each takes its share of the light that casts it away inside that light's box (pool-casters.ts shadePatch); the boxes' texels
   * there are composed again on the CPU and laid in place of the map's, before the contacts and the bodies, so a body in front keeps its own light.
   */
  private layHer(land: readonly { li: number; key: string; sh: HerShade }[], landOx: number, landOy: number, ox: number, oy: number): void {
    const map = this.map!;
    const dx = Math.round((landOx - ox) * ART);
    const dy = Math.round((landOy - oy) * ART);
    const shades = land.map(({ li, sh }) => ({ ...sh, x: sh.x + dx, y: sh.y + dy, k: li }));
    const boxes = this.boxes.slice(0, this.boxesLaid);
    const half = this.size / 2;
    const onCard = boxes.some((b) => b.card);
    // the card was given up in this very drawing: the next one lays every shadow on the processor (freshCard)
    if (onCard && this.boxGlOff) return;
    // composed per group of touching shades (shadeGroups), each in its own canvas: a group is composed again only when one of its shades or a box it lies in changed, so a fire's
    // flicker composes the shadows in that fire's light and leaves the ones under a steady lamp as they are (the manager, 13.12)
    // each group keeps its canvas while she walks: ordered by the lights its shades are of, not by where they come in the list
    const firstLight = (idx: readonly number[]) => Math.min(...idx.map((i) => land[i]!.li));
    const groups = shadeGroups(shades).sort((a, b) => firstLight(a) - firstLight(b) || land[a[0]!]!.key.localeCompare(land[b[0]!]!.key));
    for (const [g, idx] of groups.entries()) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const i of idx) {
        const sh = shades[i]!;
        x0 = Math.min(x0, sh.x);
        y0 = Math.min(y0, sh.y);
        x1 = Math.max(x1, sh.x + sh.w);
        y1 = Math.max(y1, sh.y + sh.h);
      }
      const under = boxes.map((b) => (b.at[0] - half < x1 && b.at[0] + half > x0 && b.at[1] - half < y1 && b.at[1] + half > y0 ? `${b.key}.${b.soaks}:${b.shown}@${b.at.join(',')}` : '')).filter((t) => t).join('|');
      // by the light's own box and not its place in the list: a light that came or went elsewhere lays no shadow again
      const shown = `${dx},${dy};${idx.map((i) => `${boxes[land[i]!.li]!.key}:${land[i]!.key}`).join('+')};${under}`;
      let t = this.herTex[g];
      if (t?.shown !== shown) {
        const own = idx.map((i) => shades[i]!);
        const patch = onCard ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0, u32: undefined } : shadePatch(boxes, this.size, own, SHADE);
        if (!patch) continue;
        if (!t || t.w < patch.w || t.h < patch.h) {
          const key = `${HER_KEY}-${g}`;
          if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
          const w = Math.max(patch.w, t?.w ?? 0) + 16;
          const h = Math.max(patch.h, t?.h ?? 0) + 16;
          const tex = onCard ? this.targetOf(key, w, h) : this.scene.textures.createCanvas(key, w, h);
          if (!tex) {
            this.herTex[g] = undefined;
            continue;
          }
          // the ground under the shadows, as the boxes: read between its texels at screen resolution
          tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
          t = this.herTex[g] = { tex, key, w, h, shown: '', at: [0, 0] };
        }
        if (patch.u32) {
          const tex = t.tex as Phaser.Textures.CanvasTexture;
          const ctx = tex.getContext();
          const img = ctx.createImageData(patch.w, patch.h);
          new Uint32Array(img.data.buffer).set(patch.u32);
          ctx.clearRect(0, 0, t.w, t.h);
          ctx.putImageData(img, 0, 0);
          tex.refresh();
          // read smooth again after the upload, as the boxes (fill)
          tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
        } else {
          try {
            const target = (t.tex as Phaser.Textures.DynamicTexture).drawingContext!;
            if (!this.boxGl!.patch(target, t.w, t.h, boxes.map((b) => ({ card: b.card!, at: b.at })), own)) {
              // the context is lost: nothing was drawn, so it is asked for again
              t.shown = '';
              this.drawn = '';
              return;
            }
            this.counters.patchCard++;
          } catch (e) {
            this.leaveCard(e);
            return;
          }
        }
        t.shown = shown;
        t.at = [patch.x, patch.y];
        this.counters.herFill++;
      }
      // the canvas is larger than the patch; outside it, and wherever no shade lies inside it, it is clear and the map keeps its own
      map.stamp(t.key, undefined, t.at[0] * this.up, t.at[1] * this.up, { scale: this.up, originX: 0, originY: 0 });
    }
  }

  /** The feet of a body's whole mask, read once for its frame and bounds (`head`, the head of its place); undefined where nothing is kept to read them from. */
  private footOf(ct: CasterTex, head: string | undefined): ContactFoot | null | undefined {
    const r = ct.raster!;
    if (head === undefined || !ct.full) return undefined;
    if (ct.footOf?.head !== head || ct.footOf.count !== r.count || ct.footOf.w !== r.w || ct.footOf.h !== r.h) ct.footOf = { head, count: r.count, w: r.w, h: r.h, foot: contactFoot(r, ct.full) ?? null };
    return ct.footOf.foot;
  }

  /** How many rows her shades and her contact come down from the lowest foot of her frame to the ground (up when it is under 0), while a gait's sheet shows (`PoolCaster.below`); 0 on every other sheet. */
  private dropOf(ct: CasterTex, cs: Pick<PoolCaster, 'below'>): number {
    if (cs.below === undefined) return 0;
    const r = ct.raster!;
    const foot = this.footOf(ct, ct.place?.split('+', 1)[0]) ?? contactFoot(r, ct.full ?? r.mask);
    return foot ? r.foot + cs.below - (r.y + foot.low) : 0;
  }

  /** Caster `c`'s contact shade under `lights`, made again only when its body's place or the light it leans from changed; undefined when it casts none. `drop`: its ground's rows under its lowest foot (dropOf). */
  private contactFor(c: number, ct: CasterTex, lights: readonly CasterLight[], drop = 0): ContactTex | undefined {
    const r = ct.raster!;
    // the feet are read from the body's whole mask and its raster, which its frame and bounds make (the head of its place): what stands in front of it changes neither, so a cover that
    // moves lays the contact no more than a still one
    const head = ct.place === undefined ? undefined : ct.place.split('+', 1)[0]!;
    const foot = this.footOf(ct, head);
    const feet = contactFeet(r, lights, ct.full, foot, drop);
    let t = this.contactTex[c];
    if (!feet) {
      if (t) t.on = false;
      return undefined;
    }
    const shown = `${head ?? ct.place};${feet.turn}`;
    if (t?.shown === shown) {
      t.on = true;
      if (t.seen !== ct.place) {
        this.counters.contactSaved++;
        // a proof rig's check: laid again from what this place reads, it is the shade held, texel by texel
        const held = t.grid;
        if (this.verifyKeep && held) {
          const again = (this.oldContact ? contactGridAll : contactGrid)(r, feet);
          this.counters.contactChecked++;
          if (again.x !== held.x || again.y !== held.y || again.w !== held.w || again.h !== held.h || again.keep.some((v, i) => v !== held.keep[i])) this.counters.contactWrong++;
        }
      }
      t.seen = ct.place;
      return t;
    }
    const shade = (this.oldContact ? contactGridAll : contactGrid)(r, feet);
    if (!t || t.w < shade.w || t.h < shade.h) {
      const key = `${CONTACT_KEY}-${c}`;
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      const w = Math.max(shade.w, t?.w ?? 0) + 8;
      const h = Math.max(shade.h, t?.h ?? 0) + 8;
      const tex = this.scene.textures.createCanvas(key, w, h);
      if (!tex) return undefined;
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      t = { tex, key, w, h, shown: '', at: [0, 0], on: true };
      this.contactTex[c] = t;
    }
    const img = t.tex.getContext().createImageData(t.w, t.h);
    const u32 = new Uint32Array(img.data.buffer);
    // white (keeps all) where the shade does not reach, so the stamp's whole rectangle multiplies by one
    u32.fill(0xffffffff);
    for (let j = 0; j < shade.h; j++) {
      for (let i = 0; i < shade.w; i++) {
        const v = shade.keep[j * shade.w + i]!;
        u32[j * t.w + i] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
    t.tex.getContext().putImageData(img, 0, 0);
    t.tex.refresh();
    t.shown = shown;
    t.seen = ct.place;
    t.grid = { x: shade.x, y: shade.y, w: shade.w, h: shade.h, keep: shade.keep };
    t.at = [shade.x, shade.y];
    t.on = true;
    this.counters.contactFill++;
    return t;
  }

  /** Caster `c`'s texture, at least `w` x `h` (made again, a little larger, when the body outgrows it). */
  private casterTexFor(c: number, w: number, h: number): CasterTex {
    const had = this.casterTex[c];
    if (had && had.w >= w && had.h >= h) return had;
    const key = `${CASTER_KEY}-${c}`;
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const cw = Math.max(w, had?.w ?? 0) + 8;
    const ch = Math.max(h, had?.h ?? 0) + 8;
    // what it is filled into is made by the road that fills it: the card's target at the body's first fill there (bodyTargetOf: it has its own size and stays with the place), the
    // processor's canvas here and now when the card is not asked (so a body laid ahead of the first lit drawing has its canvas ahead of it too, as it always had), or at a body's
    // first fill by the processor under the lever (canvasOf)
    const made: CasterTex = { key, u32: NO_TEXELS, w: cw, h: ch, raster: had?.raster, place: had?.place, full: had?.full, card: had?.card, cut: had?.cut };
    this.casterTex[c] = made;
    if (!this.bodyOnCard || this.bodyGlOff) this.canvasOf(c, made);
    return made;
  }

  /** The canvas the processor fills caster `c` into, made at its first fill there; the map stamps it from then on. */
  private canvasOf(c: number, ct: CasterTex): { tex: Phaser.Textures.CanvasTexture; img: ImageData; u32: Uint32Array } {
    const key = `${CASTER_KEY}-${c}`;
    ct.key = key;
    if (!ct.tex || !ct.img) {
      const tex = this.scene.textures.createCanvas(key, ct.w, ct.h);
      if (!tex) throw new Error('painted pool: a caster texture was refused');
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      ct.tex = tex;
      ct.img = tex.getContext().createImageData(ct.w, ct.h);
      ct.u32 = new Uint32Array(ct.img.data.buffer);
      this.counters.bodyCanvases++;
    }
    return { tex: ct.tex, img: ct.img, u32: ct.u32 };
  }

  /**
   * Asks the card for body `c`'s texels (pool-body-gl.ts): drawn with the drawing's other bodies before the map stamps them (flushBodies), into a target of its own. False where the
   * processor fills it: the lever off, the card given up, or a body that does not fit the card's page or its targets. Everything the card reads of the body is read here, as the
   * processor's fill reads it: the whole body's lights, then what stands in front taken out of its outline.
   */
  private cardBody(c: number, ct: CasterTex, cs: PoolCaster, r: CasterRaster, ready: readonly ReadyLight[], luts: readonly Uint8Array[], base: readonly number[], place: string, lightsKey: string, landOx: number, landOy: number, shades: readonly { li: number; sh: HerShade }[], baseKey: string | undefined): boolean {
    const card = this.bodyCard();
    if (!card) return false;
    let gone = -1;
    try {
      // a sheet the card does not hold yet (its pictures go as the drawings have room) or never will: the processor fills the body, before anything is made or taken out for the card
      if (!card.holds(cs.maps)) return false;
      const target = this.bodyTargetOf(c, ct, r.w, r.h);
      const ownAt = r.glass && r.c && !this.noGlass ? ready.findIndex((l) => l.own && !l.base) : -1;
      // her shade's keep before the covers: the texels the covers take keep nothing the outline shows
      const keep = shades.length ? bodyKeep(r, ready.length, shades) : undefined;
      gone = this.coverBody(ct, r, cs, place, lightsKey, landOx, landOy, baseKey);
      const asked = card.add(
        {
          v: cs.view,
          maps: cs.maps,
          r,
          ready,
          luts,
          base: cs.drawn ? WHITE : liftedBase(base, cs.lift),
          passes: PAINTED_POOL.passes,
          art: ART,
          landOx,
          landOy,
          covered: gone > 0,
          more: { twin: cs.lift, built: cs.built, rim: this.rimmed(cs), glass: ownAt >= 0 ? this.glassLit[ownAt] : undefined, poolBase: base, flameBase: this.flame, keep },
        },
        target.drawingContext!,
        target.width,
        target.height,
      );
      if (asked) {
        ct.key = target.key;
        // the map stamps the body's own rectangle: the rest of the target is cleared at every fill and is never read
        if (ct.cut!.cutWidth !== r.w || ct.cut!.cutHeight !== r.h) ct.cut!.setSize(r.w, r.h, 0, 0);
        this.counters.cardBody++;
        return true;
      }
    } catch (e) {
      this.leaveBodyCard(e);
    }
    // the processor lights the whole body and takes its covers out itself
    if (gone >= 0) {
      r.mask.set(ct.full!.subarray(0, r.w * r.h));
      this.counters.covered -= gone;
    }
    return false;
  }

  /** What a body's texture was filled for: its frame and place, the lights, whether it is a lamp's post and whether the rims are left the ground's light (the one key fillCaster stamps and the steady pieces are read fresh by). */
  private shownOf(cs: PoolCaster, place: string, lightsKey: string): string {
    return `${place};${lightsKey}${cs.lift && cs.lift !== 1 ? `;t${cs.lift}` : ''}${cs.post ? ';post' : ''}${cs.piece === undefined ? '' : `;own${cs.piece}`}${this.noRim ? ';norim' : ''}${this.noGlass ? ';noglass' : ''}${cs.maps.glow ? `;f${this.flameKey}` : ''}`;
  }

  /**
   * Fills caster `c`'s texture: each opaque pixel the share of the core's light it takes from all the lights (pool-casters.ts `lightBody`, the body kept at its pool level on the whole), coloured by each light
   * that reaches it at its own level there (`casterTexel`); every other texel clear. undefined when the body shows no pixel.
   */
  private fillCaster(c: number, cs: PoolCaster, place: string, lightsKey: string, lights: readonly CasterLight[], luts: readonly Uint8Array[], base: readonly number[], top: GradeTop | undefined, landOx: number, landOy: number, shades: readonly { li: number; sh: HerShade }[] = [], baseKey?: string): CasterTex | undefined {
    // a body whose frame, place, covers and lights are as they were keeps its texture: the pool is drawn again when any one body moves or a flame steps, not each body
    const shown = this.shownOf(cs, place, lightsKey);
    const had = this.casterTex[c];
    if (had?.shown === shown && had.raster) {
      this.counters.casterKept++;
      return had.raster.count ? had : undefined;
    }
    // laid again only when the body's frame or place changed (its covers come after it, below); else its uncovered pixels are taken back
    const same = had?.raster !== undefined && had.place !== undefined && had.full !== undefined && keyHead(had.place) === keyHead(place);
    const r = same ? had.raster! : rasterCaster(cs.view, cs.maps, ART, landOx, landOy, had?.raster);
    if (same) {
      r.mask.set(had.full!.subarray(0, r.w * r.h));
      if (this.verifyKeep) this.checkRaster(r, cs, landOx, landOy);
    }
    if (!r.count) {
      if (had) Object.assign(had, { raster: r, shown, place: undefined, full: undefined });
      return undefined;
    }
    const ct = this.casterTexFor(c, r.w, r.h);
    ct.raster = r;
    ct.shown = shown;
    if (!same) {
      const n = r.w * r.h;
      if (!ct.full || ct.full.length < n) ct.full = new Uint8Array(Math.max(n, r.mask.length));
      ct.full.set(r.mask.subarray(0, n));
    }
    ct.place = place;
    // the whole body lit first, then what stands in front of it taken out (it keeps the ground's light), so the body's shading is its whole body's
    const ready = readyLights(r, lights, cs.post === true, cs.piece);
    // the body lit on the card in the game's own context, with the drawing's other bodies (pool-body-gl.ts, `hold=bodycard`); else by the processor below
    if (this.cardBody(c, ct, cs, r, ready, luts, base, place, lightsKey, landOx, landOy, shades, baseKey)) return ct;
    const { tex, img, u32: out } = this.canvasOf(c, ct);
    // the body's texels lit on the GPU (gpu-body-light.ts), else on the CPU below: the GPU's are taken as they come once its first fills have matched the CPU's
    const gpu = this.gpuBodyFill(cs, r, ready, lights.length, luts, base, top, landOx, landOy, shades);
    if (gpu && !gpu.check) {
      this.coverBody(ct, r, cs, place, lightsKey, landOx, landOy, baseKey);
      // what stands in front keeps the ground's light: the GPU lit the whole body, the mask after the covers takes those texels out
      // the canvas may be larger than this raster (it is kept for a larger one): nothing of an earlier fill stays outside it
      out.fill(0);
      const src = new Uint32Array(gpu.px.buffer, gpu.px.byteOffset, r.w * r.h);
      for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) out[j * ct.w + i] = r.mask[j * r.w + i] ? src[j * r.w + i]! : 0;
      tex.getContext().putImageData(img, 0, 0);
      tex.refresh();
      return ct;
    }
    const body = (this.bodyLight = lightBody(r, ready, this.bodyLight, cs.lift, cs.built));
    // a lamp's lit glass shows at its own light's colour while that light burns (glassTexel): only on its own post, so no other light colours it
    const ownAt = r.glass && r.c && !this.noGlass ? ready.findIndex((l) => l.own && !l.base) : -1;
    const lit = ownAt >= 0 ? this.glassLit[ownAt] : undefined;
    // a built piece's rim is the painting's ground the cut kept round it: it keeps the ground's light (pool-casters.ts rimOf; a plant has none, hasRim), read before covers take their pixels out
    const rim = this.rimmed(cs) ? (this.rim = rimOf(r, this.rim)) : undefined;
    // a check counts the texels the covers take off a piece's rim: the CPU leaves the rim clear, so the GPU's own texels are the covers' less those
    const pre = gpu && rim && cs.covers?.length ? r.mask.slice(0, r.w * r.h) : undefined;
    let gone = this.coverBody(ct, r, cs, place, lightsKey, landOx, landOy, baseKey);
    if (pre) for (let k = 0; k < pre.length; k++) if (pre[k] && !r.mask[k] && rim![k]) gone--;
    out.fill(0);
    const n = lights.length;
    // her shadow on a body standing in it: the share each light keeps per texel (pool-casters.ts bodyKeep)
    const keep = shades.length ? bodyKeep(r, n, shades) : undefined;
    bodyTexels(r, body, luts, LUT_MAX, base, cs.drawn ? WHITE : liftedBase(base, cs.lift), LIFT, PAINTED_POOL.passes, top, { rim, lit, keep, flame: this.flame }, out, ct.w);
    tex.getContext().putImageData(img, 0, 0);
    tex.refresh();
    if (gpu) this.gpuBodyCheck(gpu.px, r, out, ct.w, gone);
    return ct;
  }

  /** Whether caster `cs` keeps the ground's light on its rim: asked by the CPU's fill, the card's and the name of what was checked. */
  private rimmed(cs: PoolCaster): boolean {
    return !this.noRim && hasRim(cs.maps, cs.built);
  }

  /** The caster colour tables last made for each light's gain, kept while the gain is the same three numbers (a steady piece's lights hold still; a flame's do not). */
  private readonly lutHeld: { g0: number; g1: number; g2: number; lut: Uint8Array }[] = [];
  private readonly steadyLutHeld: { g0: number; g1: number; g2: number; lut: Uint8Array }[] = [];

  /** `casterLut` for each gain, a table made again only when its light's gain is not what the table was made for. A proof switch (`verifyKeep`) makes each kept table again and compares it. */
  private lutsFor(held: { g0: number; g1: number; g2: number; lut: Uint8Array }[], gains: readonly (readonly number[])[]): Uint8Array[] {
    const out: Uint8Array[] = [];
    for (let k = 0; k < gains.length; k++) {
      const g = gains[k]!;
      const h = held[k];
      if (h && h.g0 === g[0] && h.g1 === g[1] && h.g2 === g[2]) {
        if (this.verifyKeep) {
          const fresh = casterLut(g, LUT_N);
          this.counters.lutChecked++;
          if (fresh.length !== h.lut.length || fresh.some((v, i) => v !== h.lut[i])) this.counters.lutWrong++;
        }
        this.counters.lutKept++;
        out.push(h.lut);
        continue;
      }
      const lut = casterLut(g, LUT_N);
      held[k] = { g0: g[0]!, g1: g[1]!, g2: g[2]!, lut };
      this.counters.lutMade++;
      out.push(lut);
    }
    held.length = gains.length;
    return out;
  }

  /**
   * What stands in front of a body taken out of its mask (coverCaster: it keeps the ground's light), and the covered mask kept for a steady piece (`baseKey`), so a
   * later frame whose covers and lights are the same can be read without laying it again. How many texels the covers took.
   */
  private coverBody(ct: CasterTex, r: CasterRaster, cs: PoolCaster, place: string, lightsKey: string, landOx: number, landOy: number, baseKey: string | undefined): number {
    const gone = cs.covers?.length ? coverCaster(r, cs.covers, ART, landOx, landOy) : 0;
    this.counters.covered += gone;
    ct.coveredAt = place;
    if (baseKey !== undefined) {
      const n = r.w * r.h;
      if (!ct.covered || ct.covered.length < n) ct.covered = new Uint8Array(Math.max(n, r.mask.length));
      ct.covered.set(r.mask.subarray(0, n));
      ct.coveredBase = `${baseKey};${lightsKey}`;
    } else ct.coveredBase = undefined;
    return gone;
  }

  /**
   * The body's texels from the GPU body light (gpu-body-light.ts), or undefined where the CPU fills it: the lever off (no `hold=gpubody`), no WebGL2 or float targets, a lost
   * context, a failed check, a throw or more lights than the shader takes. `check` is set while the GPU's texels are only compared with the CPU's (GPU_CHECKS first fills,
   * every fill under `hold=gpucheck`).
   */
  private gpuBodyFill(cs: PoolCaster, r: CasterRaster, ready: readonly ReadyLight[], n: number, luts: readonly Uint8Array[], base: readonly number[], top: GradeTop | undefined, landOx: number, landOy: number, shades: readonly { li: number; sh: HerShade }[]): { px: Uint8Array; check: boolean } | undefined {
    if (!this.gpuBodyOn || this.gpuBodyOff) return undefined;
    try {
      this.gpuBody ??= new GpuBodyLight();
      if (this.gpuBody.lost) throw new Error('gpu body light: context lost');
      // a lamp's lit glass and her shade's keep as the CPU fill reads them (the keep before the covers: the texels the covers take keep nothing the mask shows)
      const ownAt = r.glass && r.c && !this.noGlass ? ready.findIndex((l) => l.own && !l.base) : -1;
      const keep = shades.length ? bodyKeep(r, n, shades) : undefined;
      const grade = top && this.gradeRow ? { row: this.gradeRow, top } : undefined;
      const t0 = performance.now();
      const px = this.gpuBody.light(cs.view, cs.maps, r, ready, luts, LUT_MAX, cs.drawn ? WHITE : liftedBase(base, cs.lift), PAINTED_POOL.passes, ART, landOx, landOy, grade, {
        twin: cs.lift,
        built: cs.built,
        rim: this.rimmed(cs),
        glass: ownAt >= 0 ? this.glassLit[ownAt] : undefined,
        poolBase: base,
        flameBase: this.flame,
        keep,
      });
      if (!px) return undefined;
      this.counters.gpuFill++;
      this.counters.gpuMs += performance.now() - t0;
      const kind = [
        this.rimmed(cs) ? 'rim' : '',
        cs.maps.rows ? 'rows' : '',
        cs.maps.glow ? 'flame' : '',
        ownAt >= 0 ? 'glass' : '',
        keep ? 'keep' : '',
        grade ? 'grade' : '',
        ready.some((l) => l.own && !l.base) ? 'own' : '',
        ready.some((l) => l.own && l.base) ? 'window' : '',
      ].join(',');
      const check = this.gpuCheckAll || this.gpuChecked < GPU_CHECKS || !this.gpuKinds.has(kind);
      if (check) this.gpuKinds.add(kind);
      return { px, check };
    } catch (e) {
      this.gpuBodyOff = String(e);
      this.gpuBody?.dispose();
      this.gpuBody = undefined;
      console.warn('the night pool lights bodies on the CPU:', this.gpuBodyOff);
      return undefined;
    }
  }

  /** A GPU fill checked against the CPU's texels (drawn): the texels both lit within 2 levels, none the CPU lit and the GPU left clear, the GPU's own the covers' (less the rim's), else the GPU is left for good. */
  private gpuBodyCheck(px: Uint8Array, r: CasterRaster, out: Uint32Array, stride: number, gone: number): void {
    const c = compareTexels(px, r.w, r.h, out, stride);
    const g = this.gpuParity;
    g.fills++;
    g.compared += c.compared;
    g.maxDiff = Math.max(g.maxDiff, c.maxDiff);
    g.over2 += c.over2;
    g.cpuOnly += c.cpuOnly;
    g.gpuOnly += c.gpuOnly;
    g.covered += gone;
    this.gpuChecked++;
    if (c.over2 > 0 || c.cpuOnly > 0 || c.gpuOnly !== gone) {
      this.gpuBodyOff = `a check failed: max diff ${c.maxDiff}, ${c.over2} over 2, ${c.cpuOnly} CPU only, ${c.gpuOnly} GPU only for ${gone} covered`;
      console.warn('the night pool lights bodies on the CPU:', this.gpuBodyOff);
      this.gpuBody?.dispose();
      this.gpuBody = undefined;
    }
  }

  destroy(): void {
    this.gl?.destroy();
    this.gl = undefined;
    this.dropCard();
    this.dropBodyCard();
    this.gpuBody?.dispose();
    this.gpuBody = undefined;
    for (const img of this.images) img.destroy();
    this.images = [];
    for (const s of this.airShapes) s.destroy();
    this.airShapes.length = 0;
    this.map?.destroy();
    this.map = undefined;
    for (const b of this.boxes) this.scene.textures.remove(b.key);
    this.boxes = [];
    for (const t of this.casterTex) {
      if (t?.tex) this.scene.textures.remove(t.tex.key);
      if (t?.card) this.scene.textures.remove(t.card.key);
    }
    this.casterTex = [];
    for (const t of this.contactTex) this.scene.textures.remove(t.key);
    this.contactTex = [];
    for (const t of this.herTex) if (t) this.scene.textures.remove(t.key);
    this.herShades.clear();
    this.herShapes.clear();
    this.herTex = [];
    this.casterSlot = [];
  }
}

export { FACE_SHARE, FLAME_LEVELS };
