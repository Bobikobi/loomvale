import * as Phaser from 'phaser';
import { BAKED_GLSL, COLOUR_WIDE, GROUND_GLSL, NOISE_GLSL } from './puddle-core';

/** rectangles of ground that take no puddle, at most (wet-view-core.ts NO_PUDDLE) */
const RECTS = 8;

/** The ground's height, where it may hold water, and its grain: some 53 readings of the ground picture a pixel, of numbers that never change, so they are drawn once a unit and read back as one. */
const BAKE_FS = `
precision highp float;
uniform sampler2D uPlate;
uniform vec4 uUnit;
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
  vec2 local = floor(vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uUnit.zw) + 0.5;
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

/** The ground units' fixed pictures for the wet ground, a texel an art px (4.6 MB for a unit of 1280 x 896): made on the GPU when a unit is first wet in view, one a frame, and let go with the unit. */
export class WetGround {
  private readonly made = new Map<string, Phaser.Textures.DynamicTexture>();
  private maker?: Phaser.GameObjects.Shader;
  private unit: [number, number, number, number] = [0, 0, 1, 1];
  private flip = false;
  private dry: number[] = [];
  private left = 1;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Before a frame's units are asked for: one may be made, and the pictures of units that streamed out go. */
  frame(): void {
    this.left = 1;
    for (const unit of this.made.keys()) if (!this.scene.textures.exists(unit)) this.drop(unit);
  }

  /** The key of a unit's picture, made now if this frame has made none; undefined when it must wait for the next. `dry`: the land's rectangles without puddles. */
  of(u: { key: string; x: number; y: number; w: number; h: number }, dry: readonly (readonly [number, number, number, number])[]): string | undefined {
    const key = keyOf(u.key);
    if (this.made.has(u.key)) return key;
    if (this.left <= 0 || (this.scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost) return undefined;
    const tex = this.scene.textures.addDynamicTexture(key, u.w, u.h, false);
    if (!tex) return undefined;
    this.left--;
    // its bytes are numbers, never a colour between two
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.unit = [u.x, u.y, u.w, u.h];
    this.flip = !!(this.scene.textures.get(u.key).source[0]!.glTexture as unknown as { flipY?: boolean }).flipY;
    this.dry = Array.from({ length: RECTS }, (_, i) => [...(dry[i] ?? [-1e4, -1e4, -1e4, -1e4])]).flat();
    this.maker ??= new Phaser.GameObjects.Shader(
      this.scene,
      {
        name: 'painted-wet-ground',
        fragmentSource: BAKE_FS,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          set('uPlate', 0);
          set('uUnit', this.unit);
          set('uFlip', this.flip ? 1 : 0);
          set('uDry[0]', this.dry);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      0,
      0,
      u.w,
      u.h,
      [u.key],
    ).setOrigin(0);
    this.maker.setSize(u.w, u.h).setTextures([u.key]);
    // over nothing the usual blend writes a texel as it is, its alpha too
    tex.clear();
    tex.draw(this.maker);
    tex.render();
    this.made.set(u.key, tex);
    return key;
  }

  drop(unit: string): void {
    const tex = this.made.get(unit);
    if (!tex) return;
    this.made.delete(unit);
    this.scene.textures.remove(tex);
  }

  /** The pictures were lost (a new context) or the land was: each is made again when it is asked for. */
  clear(): void {
    for (const unit of this.made.keys()) this.drop(unit);
  }

  destroy(): void {
    this.clear();
    this.maker?.destroy();
    this.maker = undefined;
  }
}
