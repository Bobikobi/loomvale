/**
 * The two passes of the still water on the Phaser scene (waterstill.ts has the shader and its numbers): the darks drawn by MULTIPLY, the lights by ADD,
 * both over the ground plate that carries the picture's own water. Built by the mount for a land whose scene has water and no river course.
 */
import * as Phaser from 'phaser';
import { SWEEP, sweepAxisOf } from './painted-shine-core';
import { type WaterField } from './waterfield';
import { type CamLook, type PxRect, type PxView, TARGET_SLACK, cameraView, cellRoutePays, fitView, partOf, targetSizeOf, visiblePart } from './water-rects';
import { cellsDue } from './hold-rows';
import { bedTile } from './waterbody';
import { STILL_CELL, STILL_FS, nightOf, seeFs, sheetAlphaOf, stillBake, stillLightOf, type StillScene } from './waterstill';

export const FIELD_KEY = 'painted:water-field';
export const BASE_KEY = 'painted:water-base';
export const RAMP_KEY = 'painted:water-ramp';
export const TONE_KEY = 'painted:water-tone';
const SEE_BED_KEY = 'painted:water-see-bed';

type Hour = Parameters<typeof stillLightOf>[0];

/**
 * The cell route's draw of what the target holds (one quad a rectangle and pass, the same geometry as the quads that work every screen pixel out): the texel of the cell under the pixel, read
 * NEAREST. `uCrop` is the part of the target the quad shows (x, y from the target's top, width, height, as shares); `uFlip` 1 reads the target upside down.
 */
export const CELL_BLIT_FS = `precision highp float;
uniform sampler2D uCells;
uniform vec4 uCrop;
uniform float uFlip;
varying vec2 outTexCoord;
void main () {
  vec2 q = vec2(uCrop.x + outTexCoord.x * uCrop.z, uCrop.y + (1.0 - outTexCoord.y) * uCrop.w);
  gl_FragColor = texture2D(uCells, vec2(q.x, uFlip > 0.5 ? 1.0 - q.y : q.y));
}
`;

/** whether a dynamic texture reads upside down at the texture coordinate a quad gives (found by the first browser run: a target is stored mirrored, so yes): the one place to turn it if a run shows the water flipped */
const TARGET_FLIPPED = true;

/** One rectangle of a unit on the cell route: the shaders that work its visible part out into the targets (off the display list), and the quads that draw it from them. */
interface CellPart {
  u: StillUnit;
  r: PxRect;
  /** the part of the unit's pictures the visible part of the rectangle covers, and the share of the target it sits in: set every frame before the draws read them */
  part: number[];
  crop: number[];
  heavy: Phaser.GameObjects.Shader[];
  blit: Phaser.GameObjects.Shader[];
  /** the screen route's quads over this rectangle, made the first frame a camera draws a cell as less than a pixel (cellRoutePays) and shown only while one does */
  screen?: Phaser.GameObjects.Shader[];
}

/** How far outside the view, in scene px, a unit's water has its shadows uploaded ahead (shadeUploads): about a third of a second of her walk. */
export const SHADE_AHEAD = 64;

/** What a unit's shadow picture on the card was uploaded from: the card's own texture (a new unit's, or one made again after a lost context, is another object) and the drawing it holds. */
export interface ShadeUp {
  on: unknown;
  drawn: number;
}

/** What shadeUploads chose. */
export interface ShadeWork {
  readonly now: readonly string[];
  readonly ahead?: string;
  readonly inView: number;
}
/** the answers with nothing to upload, one for each number of units in view, made once */
const IDLE: ShadeWork[] = [];

/** Whether any part lies within `by` scene px of the view: visiblePart's own rounding, without making the part. */
function shows(parts: readonly { r: PxRect }[], v: PxView, by: number): boolean {
  for (let i = 0; i < parts.length; i++) {
    const { r } = parts[i]!;
    if (Math.min(r.x + r.w, Math.ceil(v.x1 + by)) > Math.max(r.x, Math.floor(v.x0 - by)) && Math.min(r.y + r.h, Math.ceil(v.y1 + by)) > Math.max(r.y, Math.floor(v.y0 - by))) return true;
  }
  return false;
}

/**
 * Which units' shadow pictures are uploaded this frame. The canvases are drawn whole for every resident unit whenever a shadow moves (painted.ts copyShadeUnits); only the still water reads
 * them on the card, so only a unit whose water a camera shows has to be there. `now`: every unit with water in `view` whose picture on the card is behind its canvas (`view` undefined: every
 * unit with water), before anything draws with it. `ahead`: when `now` is empty, one unit whose water lies within SHADE_AHEAD of the view and is behind, so that a camera that brings two
 * units in at once does not pay for both in one frame. `inView`: the units with water in view.
 */
export function shadeUploads(units: ReadonlyMap<string, readonly { r: PxRect }[]>, view: PxView | undefined, drawn: number, up: ReadonlyMap<string, ShadeUp>, on: (key: string) => unknown): ShadeWork {
  let now: string[] | undefined;
  let ahead: string | undefined;
  let inView = 0;
  for (const key of units.keys()) {
    const parts = units.get(key)!;
    const seen = view ? shows(parts, view, 0) : parts.length > 0;
    if (seen) inView++;
    else if (ahead !== undefined || !view || !shows(parts, view, SHADE_AHEAD)) continue;
    const was = up.get(key);
    if (was && was.drawn === drawn && was.on === on(key)) continue;
    if (seen) (now ??= []).push(key);
    else ahead = key;
  }
  // a frame with nothing to upload makes nothing: it is most frames
  if (!now && ahead === undefined) return IDLE[inView] ??= { now: [], inView };
  return now ? { now, inView } : { now: [], ahead, inView };
}

/** A streamed land's still water baked by the exporter: its field, base and ramp as textures already made, and the field's grid. */
export interface StillBaked {
  grid: { w: number; h: number };
  seam: number;
  fieldKey: string;
  baseKey: string;
  rampKey: string;
}

/** One unit's quad of a streamed land: its rectangle in scene px, its own ground, tone and shadow copy. */
export interface StillUnit {
  x: number;
  y: number;
  w: number;
  h: number;
  plateKey: string;
  toneKey: string;
  shadeKey: string;
  /** the parts of the unit the shader can write (water-rects.ts), in scene px inside the unit and disjoint; none = the whole unit (the land laid whole, or the `fullwater` hold) */
  rects?: readonly PxRect[];
}

/** What a camera will draw this frame in scene px (StillWater.lookOf says when it is read): `at` the picture's corner in the world, `k` the scene px a world px. */
export function camView(cam: Phaser.Cameras.Scene2D.Camera, at: readonly [number, number], k: number): PxView {
  const sh = cam.shakeEffect;
  const shake = sh.isRunning ? Math.max(sh.intensity.x * cam.width, sh.intensity.y * cam.height) * cam.zoom * k : 0;
  LOOK.scrollX = cam.useBounds ? cam.clampX(cam.scrollX) : cam.scrollX;
  LOOK.scrollY = cam.useBounds ? cam.clampY(cam.scrollY) : cam.scrollY;
  LOOK.width = cam.width;
  LOOK.height = cam.height;
  LOOK.zoom = cam.zoom;
  return cameraView(LOOK, at, k, 1 + Math.ceil(shake));
}
const LOOK: CamLook = { scrollX: 0, scrollY: 0, width: 0, height: 0, zoom: 1 };

export class StillWater {
  /** the field, when the mount baked it (a land laid whole); a streamed land's exporter baked it into textures */
  readonly field?: WaterField;
  /** whether the scene has any water at all: a land with none builds no layer */
  readonly any: boolean;
  /** how many art pixels lie on a hard cut between two painted tones of the one body (waterseam.ts): 0 for a land without one */
  seam = 0;
  private readonly layers: Phaser.GameObjects.Shader[];
  private readonly units = new Map<string, Phaser.GameObjects.Shader[]>();
  private readonly world: Phaser.Scene;
  private readonly at: [number, number];
  private readonly scene: StillScene;
  private readonly scenePxPerWorld: number;
  private readonly depth: number;
  private readonly keys: { field: string; base: string; ramp: string };
  private readonly grid: { w: number; h: number };
  private readonly clock: () => number;
  private readonly ramp: () => boolean;
  private readonly lane: () => boolean;
  private readonly dark: () => boolean;
  private readonly speck: () => boolean;
  private visible = true;
  /** the cell route: the water is worked out once per effect cell, only where the camera sees it, into two targets (the darks, the lights) and drawn from them by quads of the rectangles' own geometry; `hold=nocellwater` brings back the quads that work it out at every screen pixel. Set before the units arrive. */
  cell = false;
  /** `hold=waterstale` (hold-rows.ts, a measure's lever): the cells are worked out into the targets on the first frame only; the quads that show them are placed every frame as ever */
  stale = false;
  /** `hold=seewater` (waterstill.ts SEE, a measure's lever): the stand-in bed's texture once seeThrough made it; the shaders made after that are the see-through text's */
  private see?: string;
  /** the target the cells were last worked out into, with something in it: under `stale` a new or resized target, or one still empty, is drawn again */
  private drawnInto: unknown = undefined;
  /** whether the last frame took the screen route over the cell route (a camera under one pixel a cell): for the tests and the counters */
  screenRoute = false;
  private screenMade = false;
  private readonly zooms: number[] = [];
  private readonly cells = new Map<string, CellPart[]>();
  private target?: { tex: Phaser.Textures.DynamicTexture[]; w: number; h: number; n: number };
  private listening = false;
  private readonly windDrift: [number, number] = [0, 0];

  /** Turns the water made from here on into `hold=seewater`'s: call it once, before the first unit is added. It makes the one small texture the lever adds. */
  seeThrough(): void {
    const { size, rgba } = bedTile();
    const c = this.world.textures.createCanvas(SEE_BED_KEY, size, size);
    if (!c) throw new Error(`painted: ${SEE_BED_KEY} was refused`);
    c.getContext().putImageData(new ImageData(rgba as unknown as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
    c.refresh();
    c.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.see = SEE_BED_KEY;
  }

  drift(offset: readonly [number, number]): void {
    this.windDrift[0] = offset[0];
    this.windDrift[1] = -offset[1];
  }

  private light: ReturnType<typeof stillLightOf> = { light: [1, 1, 1], hold: [1, 1, 1], sun: [1, 1, 1], dir: [-0.25, 0.3], sparkle: 0, warm: 0, noon: 0, lane: 0 };
  private fade = 0;
  private dashView = 0;
  /** how often the units' shadow canvases were drawn (shadeDrawn), and what each unit's picture on the card holds of it */
  private shadeDraws = 0;
  private readonly shadeUp = new Map<string, ShadeUp>();
  /** for a measure: the units with water in view at the last draw, and the units' shadow pictures uploaded so far */
  readonly shades = { inView: 0, uploads: 0 };

  /**
   * @param world the scene the mount lives in
   * @param x where the picture's corner lies in the world, `y` likewise
   * @param scene the mount's scene data
   * @param scenePxPerWorld the plate's world scale divisor, also the cell size of the existing field bake
   * @param clock the water's own clock in seconds (the mount's, which a measure can hold and seek)
   * @param shadeKey the texture holding the shadows on the water (scene pixels, the shadow in alpha)
   * @param lane whether the dashes crowd into the sun's lane at a low sun (round 12 proof, `sunlane`); read every frame, off by default
   * @param dark whether bright marks keep to the sun's lane and the shore and the sun's road is the right way up (round 13 proof, `darkmarks`); read every frame; on by default in the mount since the owner's yes (16.11)
   * @param speck whether the old water specks come back (hold `snow`: bright marks everywhere, glints one px, the road as shipped); read every frame
   * @param ramp whether the depth ramp (round 11 proof, waterfield.ts rampPixels) draws the depth; read every frame, off by default
   */
  constructor(world: Phaser.Scene, x: number, y: number, scene: StillScene, scenePxPerWorld: number, clock: () => number, shadeKey: string, depth: number, ramp: () => boolean = () => false, lane: () => boolean = () => false, dark: () => boolean = () => false, speck: () => boolean = () => false, baked?: StillBaked) {
    this.world = world;
    this.at = [x, y];
    this.scene = scene;
    this.scenePxPerWorld = scenePxPerWorld;
    this.depth = depth;
    this.clock = clock;
    this.ramp = ramp;
    this.lane = lane;
    this.dark = dark;
    this.speck = speck;
    this.keys = { field: baked?.fieldKey ?? FIELD_KEY, base: baked?.baseKey ?? BASE_KEY, ramp: baked?.rampKey ?? RAMP_KEY };
    this.layers = [];
    if (baked) {
      // a streamed land: the exporter baked the field, and each unit gets its own quads as it lands (addUnit)
      this.any = true;
      this.seam = baked.seam;
      this.grid = baked.grid;
      return;
    }
    const tex = world.textures;
    const read = (key: string, w: number, h: number): Uint8ClampedArray => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(tex.get(key).getSourceImage() as CanvasImageSource, 0, 0);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const plate = read('painted:ground', scene.width, scene.height);
    const bake = stillBake(scene, read('painted:water-bed', scene.width, scene.height), sheetAlphaOf(scene, read('painted:objects', scene.sheet.w, scene.sheet.h)), plate, scenePxPerWorld);
    this.field = bake.field;
    const f = bake.field;
    this.grid = { w: f.w, h: f.h };
    this.any = bake.any;
    if (!this.any) return;
    this.seam = bake.seam;
    const put = (key: string, rgba: Uint8ClampedArray, w: number, h: number): void => {
      const c = tex.createCanvas(key, w, h);
      if (!c) throw new Error(`painted: ${key} was refused`);
      c.getContext().putImageData(new ImageData(rgba as unknown as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
      c.refresh();
      c.setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    put(FIELD_KEY, bake.fieldRgba, f.w, f.h);
    put(BASE_KEY, bake.baseRgba, f.w, f.h);
    put(RAMP_KEY, bake.rampRgba, f.w, f.h);
    // at scene resolution, a cell on the cut holds light and dark pixels; a land with no cut gets one white pixel (the shader reads it by the scene's uv, so any size serves)
    if (bake.tone) put(TONE_KEY, bake.tone, scene.width, scene.height);
    else put(TONE_KEY, new Uint8ClampedArray([255, 255, 255, 255]), 1, 1);
    this.layers.push(...this.quads({ x: 0, y: 0, w: scene.width, h: scene.height, plateKey: 'painted:ground', toneKey: TONE_KEY, shadeKey }));
  }

  /** The two passes over the unit's rectangles (the whole unit when it names none): the darks by MULTIPLY, the lights by ADD. */
  private quads(u: StillUnit): Phaser.GameObjects.Shader[] {
    const out: Phaser.GameObjects.Shader[] = [];
    for (const r of u.rects ?? [{ x: u.x, y: u.y, w: u.w, h: u.h }]) out.push(...this.pair(u, r));
    return out;
  }

  /** The shader's config for one pass over a unit: `part` gives the part of the unit's own pictures it covers (read at every draw), in their texture coordinate, y up from the unit's bottom. */
  private configOf(pass: number, u: StillUnit, part: () => readonly number[]): Phaser.Types.GameObjects.Shader.ShaderQuadConfig {
    const { scene, scenePxPerWorld, grid: f } = this;
    // the quad's texture coordinate runs up from its bottom edge (as the textures, uploaded flipped), so a unit's share is counted from the scene's bottom: (0, 0, 1, 1) for the whole land
    const unit = [u.x / scene.width, (scene.height - u.y - u.h) / scene.height, u.w / scene.width, u.h / scene.height];
    return {
      name: `painted-water-${pass === 0 ? 'darks' : 'lights'}${this.see ? '-see' : ''}`,
      fragmentSource: this.see ? seeFs() : STILL_FS,
      setupUniforms: (set: (name: string, value: unknown) => void) => {
        if (this.see && pass === 1) set('uBed', 6);
        set('uField', 0);
        set('uShade', 1);
        set('uBase', 2);
        set('uBody', 3);
        set('uPlate', 4);
        set('uTone', 5);
        set('uRamp', this.ramp() ? 1 : 0);
        set('uSize', [scene.width, scene.height]);
        set('uGrid', [f.w, f.h]);
        set('uFieldCell', scenePxPerWorld);
        set('uArt', STILL_CELL);
        set('uTime', this.clock());
        set('uPass', pass);
        set('uWindDrift', this.windDrift);
        set('uLight', this.light.light);
        set('uNightK', nightOf(this.light.light));
        set('uHold', this.light.hold);
        set('uSun', this.light.sun);
        set('uL', this.light.dir);
        set('uSparkle', this.light.sparkle);
        set('uDash', this.dash);
        set('uDashView', this.dashView);
        set('uWarm', this.light.warm);
        set('uNoon', this.light.noon);
        set('uLane', this.lane() ? this.light.lane : 0);
        set('uDark', this.dark() ? 1 : 0);
        set('uMarks', this.dark() && !this.speck() ? 1 : 0);
        set('uFade', this.fade);
        set('uUnit', unit);
        set('uRect', part());
      },
    } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig;
  }

  /** The pictures a pass reads, in the order of its samplers; the stand-in bed is bound to the lights pass alone, which is the one that reads it. */
  private texturesOf(u: StillUnit, pass: number): string[] {
    const six = [this.keys.field, u.shadeKey, this.keys.base, this.keys.ramp, u.plateKey, u.toneKey];
    return this.see && pass === 1 ? [...six, this.see] : six;
  }

  /** The two passes over one rectangle of a unit: the darks by MULTIPLY, the lights by ADD. */
  private pair(u: StillUnit, r: PxRect): Phaser.GameObjects.Shader[] {
    const { scenePxPerWorld } = this;
    const [x, y] = this.at;
    // the rectangle's part of the unit's own pictures (plate, tone, shadows), in their texture coordinate, y up from the unit's bottom: (0, 0, 1, 1) when it is the whole unit
    const part = partOf(u, r);
    const make = (pass: number, blend: number, z: number): Phaser.GameObjects.Shader =>
      this.world.add
        .shader(this.configOf(pass, u, () => part), x + r.x / scenePxPerWorld, y + r.y / scenePxPerWorld, r.w / scenePxPerWorld, r.h / scenePxPerWorld, this.texturesOf(u, pass))
        .setOrigin(0)
        .setDepth(z)
        .setBlendMode(blend)
        .setVisible(this.visible);
    return [make(0, Phaser.BlendModes.MULTIPLY, this.depth), make(1, Phaser.BlendModes.ADD, this.depth + 0.01)];
  }

  /** The screen route's quads of one rectangle, hidden until a camera under one pixel a cell shows them (drawCells). */
  private makeScreen(c: CellPart): void {
    c.screen = this.pair(c.u, c.r);
    c.screen.forEach((q) => q.setVisible(false));
    this.screenMade = true;
  }

  /** A streamed land's unit: its quads over its rectangle (`key` names it for removeUnit). */
  addUnit(key: string, u: StillUnit): void {
    this.removeUnit(key);
    if (this.cell) {
      const parts = (u.rects ?? [{ x: u.x, y: u.y, w: u.w, h: u.h }]).map((r) => this.cellPart(u, r));
      this.cells.set(key, parts);
      // a unit that arrives while a camera is under one pixel a cell gets its screen quads at once, so it does not cost the frame its first draw
      if (this.screenMade) for (const c of parts) this.makeScreen(c);
      this.units.set(key, parts.flatMap((c) => c.blit));
      this.listen();
      return;
    }
    this.units.set(key, this.quads(u));
  }

  removeUnit(key: string): void {
    for (const s of this.units.get(key) ?? []) s.destroy();
    this.units.delete(key);
    this.shadeUp.delete(key);
    for (const c of this.cells.get(key) ?? []) for (const s of [...c.heavy, ...(c.screen ?? [])]) s.destroy();
    this.cells.delete(key);
  }

  /** The mount has drawn every resident unit's shadow canvas again: the frame's own draw uploads the ones whose water is seen, once the camera has moved (uploadShades). Hidden water uploads nothing until it shows. */
  shadeDrawn(): void {
    this.shadeDraws++;
  }

  private shadeTexture(key: string): Phaser.Textures.CanvasTexture {
    return this.world.textures.get(this.cells.get(key)![0]!.u.shadeKey) as Phaser.Textures.CanvasTexture;
  }

  /** Before the water draws: the shadow pictures it is about to read, brought up to their canvases (shadeUploads). `view` undefined: every unit's, for the screen route. */
  private uploadShades(view: PxView | undefined): void {
    const { now, ahead, inView } = shadeUploads(this.cells, view, this.shadeDraws, this.shadeUp, this.cardOf);
    this.shades.inView = inView;
    for (const key of now) this.uploadShade(key);
    if (ahead !== undefined) this.uploadShade(ahead);
  }

  private uploadShade(key: string): void {
    this.shadeTexture(key).refresh();
    this.shadeUp.set(key, { on: this.cardOf(key), drawn: this.shadeDraws });
    this.shades.uploads++;
  }

  /** The card's own texture under a unit's shadow picture: another object once it is made again. */
  private readonly cardOf = (key: string): unknown => this.shadeTexture(key).source[0]?.glTexture?.webGLTexture;

  private cellPart(u: StillUnit, r: PxRect): CellPart {
    const k = this.scenePxPerWorld;
    const [x, y] = this.at;
    const c: CellPart = { u, r, part: partOf(u, r), crop: [0, 0, 1, 1], heavy: [], blit: [] };
    for (const pass of [0, 1]) {
      c.heavy.push(new Phaser.GameObjects.Shader(this.world, this.configOf(pass, u, () => c.part), 0, 0, r.w, r.h, this.texturesOf(u, pass)).setOrigin(0));
      const blit = this.world.add
        .shader(this.blitConfig(() => c.crop), x + r.x / k, y + r.y / k, r.w / k, r.h / k, this.target ? [this.target.tex[pass]!.key] : [])
        .setOrigin(0)
        .setDepth(this.depth + pass * 0.01)
        .setBlendMode(pass === 0 ? Phaser.BlendModes.MULTIPLY : Phaser.BlendModes.ADD)
        .setVisible(false);
      c.blit.push(blit);
    }
    return c;
  }

  private blitConfig(crop: () => readonly number[]): Phaser.Types.GameObjects.Shader.ShaderQuadConfig {
    return {
      name: 'painted-water-cells',
      fragmentSource: CELL_BLIT_FS,
      setupUniforms: (set: (name: string, value: unknown) => void) => {
        set('uCells', 0);
        set('uCrop', crop());
        set('uFlip', TARGET_FLIPPED ? 1 : 0);
      },
    } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig;
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    // a camera that follows moves its scroll in its own pre-render, after the scene's: the view is read there (its follow event) while it follows, before the scene draws otherwise
    const cam = this.world.cameras.main;
    cam.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.drawFollowed, this);
    this.world.events.on(Phaser.Scenes.Events.PRE_RENDER, this.drawFixed, this);
    this.world.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      cam.off(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.drawFollowed, this);
      this.world.events.off(Phaser.Scenes.Events.PRE_RENDER, this.drawFixed, this);
      this.listening = false;
      // the rectangles' heavy shaders and the screen route's quads are not all on the display list that the scene frees
      for (const parts of this.cells.values()) for (const c of parts) for (const q of [...c.heavy, ...(c.screen ?? [])]) q.destroy();
      this.cells.clear();
      for (const t of this.target?.tex ?? []) this.world.textures.remove(t);
      this.target = undefined;
    });
  }

  /**
   * The targets, at least `size`: made at the first need and again when the view grows (the blit quads are pointed at the new ones, then the old ones are freed, GL texture and
   * framebuffer with them) or when they hold more than 4 times what the view needs (a second camera's wider view that has gone). A size is asked with 64 cells of slack, so a view
   * that grows or shrinks by a few cells does not make a target a frame.
   */
  private targetFor(size: { w: number; h: number }): NonNullable<StillWater['target']> {
    const t = this.target;
    if (t && t.w >= size.w && t.h >= size.h && t.w * t.h <= 4 * (size.w + TARGET_SLACK) * (size.h + TARGET_SLACK)) return t;
    const w = size.w + TARGET_SLACK;
    const h = size.h + TARGET_SLACK;
    const n = (t?.n ?? 0) + 1;
    const tex = [0, 1].map((p) => this.world.textures.addDynamicTexture(`painted:water-cells-${p}-${n}`, w, h, true)!);
    this.target = { tex, w: tex[0]!.width, h: tex[0]!.height, n };
    for (const parts of this.cells.values()) for (const c of parts) c.blit.forEach((b, p) => b.setTextures([tex[p]!.key]));
    for (const old of t?.tex ?? []) this.world.textures.remove(old);
    return this.target;
  }

  /**
   * The scene px every camera that draws this frame shows (a second camera, as the maze peek's, draws the same quads), a scene px of margin each side for the pixel rounding of the scroll
   * and as many more as a running camera shake can move the picture by (its offset is in world px). A union too wide for a texture falls back to the main camera's view alone, as does
   * `mainOnly` (the frame a second camera's screen quads were made in).
   */
  private viewNow(mainOnly = false): PxView {
    const { scene } = this;
    const max = (this.world.renderer as Phaser.Renderer.WebGL.WebGLRenderer).getMaxTextureSize();
    const main = this.world.cameras.main;
    const mv = fitView(this.lookOf(main), scene.width, scene.height, max);
    // the cameras' windows, cut to the picture, share one target (a window with no land in it adds nothing); a union too wide for a texture falls back to the main camera's window alone
    let u: PxView | undefined = mv.x1 > mv.x0 && mv.y1 > mv.y0 ? mv : undefined;
    // only the main camera is listened to: another camera is read from its scroll as it stands (a peek camera is set in the scene's update and does not follow; one that did would lag a frame)
    for (const c of this.world.cameras.cameras) {
      if (c === main || !c.visible || c.alpha <= 0) continue;
      const v = fitView(this.lookOf(c), scene.width, scene.height, Infinity);
      if (v.x1 > v.x0 && v.y1 > v.y0) u = u ? { x0: Math.min(u.x0, v.x0), y0: Math.min(u.y0, v.y0), x1: Math.max(u.x1, v.x1), y1: Math.max(u.y1, v.y1) } : v;
    }
    if (!u || mainOnly) return mv;
    const size = targetSizeOf(u);
    return size.w + TARGET_SLACK <= max && size.h + TARGET_SLACK <= max ? u : mv;
  }

  /**
   * What a camera will draw this frame in scene px, with a margin for the scroll's rounding and a running shake. A camera that does not follow is clamped to its bounds by its own pre-render,
   * after the scene's: the scroll is read as that clamp will leave it (Phaser's clampX / clampY; once more for a camera that follows, whose scroll the clamp has left already).
   */
  private lookOf(cam: Phaser.Cameras.Scene2D.Camera): PxView {
    return camView(cam, this.at, this.scenePxPerWorld);
  }

  private drawFollowed(): void {
    this.drawCells();
  }

  /** The scene's pre-render: the camera that follows draws from its own follow event, except while a pan runs (Phaser's pre-render follows only when no pan does), which needs this draw as well. */
  private drawFixed(): void {
    const cam = this.world.cameras.main;
    if (!(cam as unknown as { _follow?: unknown })._follow || cam.panEffect.isRunning) this.drawCells();
  }

  /** Before the camera draws: the visible part of every rectangle is worked out into the targets, one texel a cell, and the quads that show it are set to it. */
  private drawCells(): void {
    // hidden water draws nothing (setVisible hid the quads); a lost GL context draws nothing until it is restored, and the targets, redrawn whole every frame, come back with it
    if (!this.cell || !this.visible || !this.cells.size || (this.world.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost) return;
    const k = this.scenePxPerWorld;
    const [ax, ay] = this.at;
    // a camera that draws a cell as less than a pixel (the maze peek's, fitted to a whole frame of the map) takes the screen route for the frame: the same picture, worked out per pixel
    const zooms = this.zooms;
    zooms.length = 0;
    let low = false;
    for (const c of this.world.cameras.cameras) {
      // a camera under one pixel a cell makes the screen route's quads as soon as it exists, shown or not (the maze peek's starts at alpha 0): they are in the display list before the frame that needs them
      if (c.zoom < k) low = true;
      if (c === this.world.cameras.main || (c.visible && c.alpha > 0)) zooms.push(c.zoom);
    }
    let pays = cellRoutePays(zooms, k);
    let made = false;
    if (low) {
      for (const parts of this.cells.values()) {
        for (const c of parts) {
          if (c.screen) continue;
          this.makeScreen(c);
          made = true;
        }
      }
    }
    // quads made in this hook, after the frame's display list was sorted, would draw out of their place: a camera shown in the very frame they were made takes the cell route for that frame
    if (made) pays = true;
    this.screenRoute = !pays;
    for (const parts of this.cells.values()) {
      for (const c of parts) {
        c.screen?.forEach((q) => q.setVisible(!pays));
        if (!pays) c.blit.forEach((b) => b.setVisible(false));
      }
    }
    if (!pays) {
      this.uploadShades(undefined);
      return;
    }
    // the frame the quads were made in draws only the main camera's view into the targets: the wide union of a peek's fitted view would be made for one frame and kept for the whole peek (the screen route does not use it)
    const view = this.viewNow(made);
    const x0 = Math.floor(view.x0);
    const y0 = Math.floor(view.y0);
    const t = this.targetFor(targetSizeOf(view));
    this.uploadShades(view);
    const due = cellsDue(this.stale, this.drawnInto === t);
    let drew = false;
    if (due) for (const tex of t.tex) tex.clear();
    for (const parts of this.cells.values()) {
      for (const c of parts) {
        const s = visiblePart(c.r, view);
        c.blit.forEach((b) => b.setVisible(!!s));
        if (!s) continue;
        c.part = partOf(c.u, s);
        c.crop = [(s.x - x0) / t.w, (s.y - y0) / t.h, s.w / t.w, s.h / t.h];
        for (const pass of [0, 1]) {
          const h = c.heavy[pass]!;
          h.setPosition(s.x - x0, s.y - y0);
          h.setSize(s.w, s.h);
          if (due) {
            t.tex[pass]!.draw(h);
            drew = true;
          }
          c.blit[pass]!.setPosition(ax + s.x / k, ay + s.y / k).setSize(s.w / k, s.h / k);
        }
      }
    }
    if (due) for (const tex of t.tex) tex.render();
    if (drew) this.drawnInto = t;
  }

  /** The strength of the river's moving dashes of light (0 hides them). */
  dash = 0;

  /** Project the camera centre relative to the plate's origin, in sweep cycles. */
  setView(x: number, y: number): void {
    this.dashView = sweepAxisOf(x - this.at[0], y - this.at[1]) / SWEEP.span;
  }

  /** The hour: the flat ground light, the sun, the sun's road, and how much a shadow takes off the lights (`fade`, the mount's). */
  setHour(l: Hour, fade: number): void {
    this.light = stillLightOf(l);
    this.fade = fade;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    for (const s of this.layers) s.setVisible(on);
    // a unit on the cell route is shown, when the water is on, by the frame's own draw (drawCells), by what the cameras see
    for (const q of this.units.values()) for (const s of q) if (!on || !this.cell) s.setVisible(on);
    // the screen route's quads of the cell route are shown by the frame's own draw (drawCells) while a camera sees a cell as less than a pixel
    if (!on) for (const parts of this.cells.values()) for (const c of parts) c.screen?.forEach((q) => q.setVisible(false));
  }
}
