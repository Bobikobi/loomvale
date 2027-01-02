import * as Phaser from 'phaser';
import { BAKED_GLSL, COLOUR_WIDE, GROUND_GLSL, MIRROR, NOISE_GLSL } from './puddle-core';
import { blitConfig } from './painted-wet-cells';
import { TARGET_SLACK } from './water-rects';
import { BAKE_ROWS, bakeRows } from './wet-view-core';

/** rectangles of ground that take no puddle, at most (wet-view-core.ts NO_PUDDLE) */
const RECTS = 8;
/** art px to a world px */
const ART = 4;

/** The ground's height, where it may hold water, and its grain: some 53 readings of the ground picture a pixel, of numbers that never change, so they are drawn once a unit and read back as one. */
const BAKE_FS = `
precision highp float;
uniform sampler2D uPlate;
uniform vec4 uUnit;
uniform vec2 uRows; // the first of the rows drawn now, and how many
uniform float uFlip; // the ground picture is stored flipped
uniform vec4 uDry[${RECTS}];
varying vec2 outTexCoord;
${NOISE_GLSL}
vec3 plateAt(vec2 local) {
  vec2 uv = clamp(local / uUnit.zw, 0.0, 1.0);
  return texture2D(uPlate, vec2(uv.x, uFlip > 0.5 ? 1.0 - uv.y : uv.y)).rgb;
}
${GROUND_GLSL}
${BAKED_GLSL}
void main () {
  vec2 local = floor(vec2(outTexCoord.x * uUnit.z, uRows.x + (1.0 - outTexCoord.y) * uRows.y)) + 0.5;
  vec2 art = uUnit.xy + local;
  vec3 luma = vec3(0.299, 0.587, 0.114);
  vec3 here = plateAt(local);
  vec3 near = (here * 2.0 + plateAt(local + vec2(3.0, 0.0)) + plateAt(local - vec2(3.0, 0.0)) + plateAt(local + vec2(0.0, 3.0)) + plateAt(local - vec2(0.0, 3.0))) / 6.0;
  // water: on stone and earth, never on what is painted green, on a stair, the bridge or the sand
  // the painting's grass is often golden, red as high as green: it is told from stone and earth by how far green stands over both others
  vec3 soft = softAt(local);
  vec3 wide = wideAt(local);
  vec3 hue = mix(soft, wide, ${COLOUR_WIDE.toFixed(2)});
  float open = (1.0 - smoothstep(-0.06, 0.02, hue.g - hue.r)) * (1.0 - smoothstep(0.09, 0.16, 2.0 * hue.g - hue.r - hue.b));
  float margin = dryMargin(art);
  for (int k = 0; k < ${RECTS}; k++) {
    open *= besideDry(art, uDry[k], margin);
  }
  gl_FragColor = bake(shoreHigh(art, groundHigh(dot(soft, luma), dot(wide, luma))), open, dot(here - near, luma));
}
`;

const keyOf = (unit: string): string => `painted:wet-ground:${unit}`;

interface Unit {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
type Rects = readonly (readonly [number, number, number, number])[];
/** `plate`: the ground picture it was read from; a unit streamed out and back in has a new one under the old name */
interface Made {
  tex: Phaser.Textures.Texture;
  plate: Phaser.Textures.Texture;
}
type Store = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper & { update: (...a: unknown[]) => void };
interface CopyGL {
  gl: WebGLRenderingContext;
  glTextureUnits: { bind(t: unknown, unit: number): void };
  glWrapper: { updateBindingsFramebuffer(s: { bindings: { framebuffer: unknown } }): void };
  createTextureFromSource(source: null, w: number, h: number, scaleMode: number, forceClamp: boolean, flipY: boolean): Store;
}
/** What is drawn into the band now: rows of a unit, from its ground picture. */
interface Rows {
  unit: Unit;
  from: number;
  rows: number;
  flip: boolean;
  dry: readonly number[];
}

const BAND_KEY = 'painted:wet-band';
export const MIRROR_KEY = 'painted:puddle-mirror';

/** A target that holds colour alone: with a stencil, which nothing here uses, the page would wait for the card's word that the pair is whole. */
export function colourTarget(scene: Phaser.Scene, key: string, w: number, h: number): Phaser.Textures.DynamicTexture | undefined {
  const { config } = scene.game.renderer as unknown as { config: { stencil: boolean } };
  const was = config.stencil;
  config.stencil = false;
  try {
    return scene.textures.addDynamicTexture(key, w, h, false) ?? undefined;
  } finally {
    config.stencil = was;
  }
}

/**
 * What the wet ground draws into, made once as the land loads (`?wet=1` only) and kept to its end: a target's framebuffer makes the page wait for the card, and so does a program's first draw,
 * tens of ms when the card is busy, so neither is left for the first rain. A unit's picture is a plain storage, and a band drawn here is copied into it on the card.
 */
export class WetTargets {
  readonly mirror?: Phaser.Textures.DynamicTexture;
  /** the art pixels in view, worked out once a frame (painted-wet-cells.ts) */
  cells?: Phaser.Textures.DynamicTexture;
  /** times the cells' target was made, for a counter: once, but for a view that grew past its slack */
  cellsMade = 0;
  private readonly band?: Phaser.Textures.DynamicTexture;
  private readonly maker: Phaser.GameObjects.Shader;
  private now: Rows = { unit: { key: '', x: 0, y: 0, w: 1, h: 1 }, from: 0, rows: 1, flip: false, dry: new Array<number>(RECTS * 4).fill(-1e4) };

  /** `width`: the widest ground unit's; `wet`: the wet ground's shader, to be built */
  constructor(
    private readonly scene: Phaser.Scene,
    width: number,
    wet: Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
  ) {
    this.mirror = colourTarget(scene, MIRROR_KEY, MIRROR, MIRROR);
    this.band = colourTarget(scene, BAND_KEY, width, BAKE_ROWS);
    this.maker = this.program();
    this.draw(this.now, '__WHITE');
    const cam = scene.cameras.main;
    this.fitCells({ w: Math.ceil((cam.width / cam.zoom) * ART) + 4, h: Math.ceil((cam.height / cam.zoom) * ART) + 4 });
    // the wet ground's two programs are built by a pixel of each
    for (const [config, into] of [[wet, this.cells], [blitConfig(() => [0, 0, 1, 1]), this.band]] as const) {
      const first = new Phaser.GameObjects.Shader(scene, config, 0, 0, 1, 1, Array<string>(config === wet ? 5 : 1).fill('__WHITE')).setOrigin(0);
      into?.draw(first);
      into?.render();
      first.destroy();
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** The cells' target holds a view of this size from now on; says whether it is another one. */
  fitCells({ w, h }: { w: number; h: number }): boolean {
    const was = this.cells;
    if (was && was.width >= w && was.height >= h) return false;
    // a view that grows by steps (a zoom out) makes few of them
    const next = colourTarget(this.scene, `painted:wet-cells-${this.cellsMade + 1}`, Math.max(w + TARGET_SLACK, was?.width ?? 0), Math.max(h + TARGET_SLACK, was?.height ?? 0));
    if (!next) return false;
    this.cellsMade++;
    this.cells = next;
    if (was) this.scene.textures.remove(was);
    return true;
  }

  /** An empty picture of w x h under `key`, its bytes numbers: read as they are, never a colour between two. */
  storage(key: string, w: number, h: number): Phaser.Textures.Texture | undefined {
    const { gl, renderer } = this.card();
    if (!gl || !this.band || w > this.band.width) return undefined;
    const store = renderer.createTextureFromSource(null, w, h, Phaser.ScaleModes.NEAREST, true, false);
    // a new texture sets its filter, which would lay the empty storage a second time: it was made with that filter
    const up = store.update;
    store.update = () => undefined;
    try {
      const tex = this.scene.textures.addGLTexture(key, store);
      if (!tex) store.destroy();
      return tex ?? undefined;
    } finally {
      store.update = up;
    }
  }

  /** A few rows of a unit worked out and copied to their place in its picture. */
  lay(into: Phaser.Textures.Texture, now: Rows): void {
    const { gl, renderer } = this.card();
    if (!gl || !this.band) return;
    this.draw(now, now.unit.key);
    const { unit, from, rows } = now;
    renderer.glTextureUnits.bind(into.source[0]!.glTexture, 0);
    renderer.glWrapper.updateBindingsFramebuffer({ bindings: { framebuffer: (this.band.drawingContext as unknown as { framebuffer: unknown }).framebuffer } });
    // both are stored bottom row first
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, unit.h - from - rows, 0, this.band.height - rows, unit.w, rows);
  }

  private card(): { gl?: WebGLRenderingContext; renderer: CopyGL } {
    const renderer = this.scene.game.renderer as unknown as CopyGL;
    return { gl: renderer.gl, renderer };
  }

  private draw(now: Rows, plate: string): void {
    if (!this.band) return;
    this.now = now;
    this.maker.setSize(now.unit.w, now.rows).setTextures([plate]);
    // over nothing the usual blend writes a texel as it is, its alpha too
    this.band.clear();
    this.band.draw(this.maker);
    this.band.render();
  }

  private program(): Phaser.GameObjects.Shader {
    return new Phaser.GameObjects.Shader(
      this.scene,
      {
        name: 'painted-wet-ground',
        fragmentSource: BAKE_FS,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const { unit, from, rows, flip, dry } = this.now;
          set('uPlate', 0);
          set('uUnit', [unit.x, unit.y, unit.w, unit.h]);
          set('uRows', [from, rows]);
          set('uFlip', flip ? 1 : 0);
          set('uDry[0]', dry);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      0,
      0,
      1,
      1,
      ['__WHITE'],
    ).setOrigin(0);
  }

  destroy(): void {
    this.maker.destroy();
    for (const t of [this.mirror, this.band, this.cells]) if (t) this.scene.textures.remove(t);
  }
}

/**
 * The ground units' fixed pictures for the wet ground, a texel an art px (4.6 MB for a unit of 1280 x 896), made on the GPU and let go with the unit or once the land is dry. The work is
 * spread, one piece a frame: the empty picture, then its rows in bands. A unit's key is given out when its picture is whole.
 */
export class WetGround {
  private readonly made = new Map<string, Made>();
  private job?: Made & { unit: Unit; row: number; flip: boolean };
  private dry: number[] = [];
  private left = 1;
  /** pictures finished, and the most bytes held at once, for a counter */
  bakes = 0;
  mostBytes = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly targets: WetTargets,
  ) {}

  /** Before a frame's units are asked for: one piece of work may be done, and the pictures of units that streamed out go. */
  frame(): void {
    this.left = 1;
    const gone = (name: string, m: Made): boolean => !this.scene.textures.exists(name) || this.scene.textures.get(name) !== m.plate;
    for (const [name, m] of this.made) if (gone(name, m)) this.drop(name);
    const job = this.job;
    if (job && gone(job.unit.key, job)) this.drop(job.unit.key);
  }

  /** Whether this frame did its piece of the work, or may do none. */
  get busy(): boolean {
    return this.left <= 0;
  }

  get held(): number {
    return this.made.size + (this.job ? 1 : 0);
  }

  /** The key of a unit's picture once it is whole; until then a piece of the work is done, if this frame has done none. `dry`: the land's rectangles without puddles. */
  of(u: Unit, dry: Rects): string | undefined {
    if (this.made.has(u.key)) return keyOf(u.key);
    if (this.left > 0 && !(this.scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost) this.work(u, dry);
    return undefined;
  }

  /** The next piece: of the picture under way, whichever unit's it is, or else the empty picture of `u`. */
  private work(u: Unit, dry: Rects): void {
    const job = this.job;
    if (!job) {
      const tex = this.targets.storage(keyOf(u.key), u.w, u.h);
      if (!tex) return;
      this.left--;
      const plate = this.scene.textures.get(u.key);
      this.dry = Array.from({ length: RECTS }, (_, i) => [...(dry[i] ?? [-1e4, -1e4, -1e4, -1e4])]).flat();
      this.job = { unit: { ...u }, tex, plate, row: 0, flip: !!(plate.source[0]!.glTexture as unknown as { flipY?: boolean }).flipY };
      let bytes = u.w * u.h * 4;
      for (const m of this.made.values()) bytes += m.tex.source[0]!.width * m.tex.source[0]!.height * 4;
      this.mostBytes = Math.max(this.mostBytes, bytes);
      return;
    }
    this.left--;
    const { key: name, h } = job.unit;
    const rows = bakeRows(h, job.row);
    this.targets.lay(job.tex, { unit: job.unit, from: job.row, rows, flip: job.flip, dry: this.dry });
    job.row += rows;
    if (job.row < h) return;
    this.made.set(name, { tex: job.tex, plate: job.plate });
    this.bakes++;
    this.job = undefined;
  }

  drop(name: string): void {
    const under = this.job?.unit.key === name ? this.job : undefined;
    const tex = this.made.get(name)?.tex ?? under?.tex;
    if (!tex) return;
    this.made.delete(name);
    if (under) this.job = undefined;
    this.scene.textures.remove(tex);
  }

  /** The pictures were lost (a new context) or are not needed (a dry land): each is made again when it is asked for. */
  clear(): void {
    for (const name of this.made.keys()) this.drop(name);
    const job = this.job;
    if (job) this.drop(job.unit.key);
  }

  destroy(): void {
    this.clear();
  }
}
