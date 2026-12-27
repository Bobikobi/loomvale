import * as Phaser from 'phaser';
import { BAKED_GLSL, COLOUR_WIDE, GROUND_GLSL, NOISE_GLSL } from './puddle-core';
import { bakeRows } from './wet-view-core';

/** rectangles of ground that take no puddle, at most (wet-view-core.ts NO_PUDDLE) */
const RECTS = 8;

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
  for (int k = 0; k < ${RECTS}; k++) {
    vec4 r = uDry[k];
    vec2 d = max(r.xy - art, art - r.zw);
    open *= smoothstep(-2.0, 8.0, max(d.x, d.y));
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
  tex: Phaser.Textures.DynamicTexture;
  plate: Phaser.Textures.Texture;
}

/**
 * The ground units' fixed pictures for the wet ground, a texel an art px (4.6 MB for a unit of 1280 x 896), made on the GPU and let go with the unit or once the land is dry. The work is
 * spread, one piece a frame: the empty picture (its framebuffer alone costs ms), a few rows with the program, then the rest in bands. A unit's key is given out when its picture is whole.
 */
export class WetGround {
  private readonly made = new Map<string, Made>();
  private maker?: Phaser.GameObjects.Shader;
  private job?: Made & { unit: Unit; row: number; flip: boolean };
  private rows: [number, number] = [0, 1];
  private dry: number[] = [];
  private left = 1;
  /** pictures finished, and the most bytes held at once, for a counter */
  bakes = 0;
  mostBytes = 0;

  constructor(private readonly scene: Phaser.Scene) {}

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

  /** This frame has other heavy work: none is done here. */
  rest(): void {
    this.left = 0;
  }

  /** Whether a unit's picture is whole. */
  has(u: Unit): boolean {
    return this.made.has(u.key);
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
      const tex = this.scene.textures.addDynamicTexture(keyOf(u.key), u.w, u.h, false);
      if (!tex) return;
      this.left--;
      // its bytes are numbers, never a colour between two
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      tex.clear();
      tex.render();
      const plate = this.scene.textures.get(u.key);
      this.dry = Array.from({ length: RECTS }, (_, i) => [...(dry[i] ?? [-1e4, -1e4, -1e4, -1e4])]).flat();
      this.job = { unit: { ...u }, tex, plate, row: 0, flip: !!(plate.source[0]!.glTexture as unknown as { flipY?: boolean }).flipY };
      let bytes = u.w * u.h * 4;
      for (const m of this.made.values()) bytes += m.tex.width * m.tex.height * 4;
      this.mostBytes = Math.max(this.mostBytes, bytes);
      return;
    }
    this.left--;
    const { key: name, w, h } = job.unit;
    this.rows = [job.row, bakeRows(h, job.row, !this.maker)];
    this.maker ??= this.program(name);
    this.maker.setSize(w, this.rows[1]).setPosition(0, job.row).setTextures([name]);
    // over nothing the usual blend writes a texel as it is, its alpha too
    job.tex.draw(this.maker);
    job.tex.render();
    job.row += this.rows[1];
    if (job.row < h) return;
    this.made.set(name, { tex: job.tex, plate: job.plate });
    this.bakes++;
    this.job = undefined;
  }

  private program(first: string): Phaser.GameObjects.Shader {
    return new Phaser.GameObjects.Shader(
      this.scene,
      {
        name: 'painted-wet-ground',
        fragmentSource: BAKE_FS,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const { unit, flip } = this.job!;
          set('uPlate', 0);
          set('uUnit', [unit.x, unit.y, unit.w, unit.h]);
          set('uRows', this.rows);
          set('uFlip', flip ? 1 : 0);
          set('uDry[0]', this.dry);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      0,
      0,
      1,
      1,
      [first],
    ).setOrigin(0);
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
    this.maker?.destroy();
    this.maker = undefined;
  }
}
