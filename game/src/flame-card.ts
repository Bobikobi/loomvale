import Phaser from 'phaser';
import { EFFECTS } from './effects';
import { FLAME_NOISE_SIDE, FLAME_ROW_BYTES, FlameCardField } from './flame-card-field';
import { FLAME_CARD_FS, FLAME_DATA_HEIGHT, FLAME_DATA_WIDTH } from './flame-card-shader';
import { LIVE_FLAME, type FlameFieldStep, type FlameWood } from './flame-outline';

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Texture = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;
type Card = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

const DAY = 'BatchHandlerFlame';
const NIGHT = 'BatchHandlerFlameOver';
const ROLE = 'BatchHandler';
const cards = new WeakMap<Texture, FlameCard>();
const roles = new WeakMap<Card, string>();
const installed = new WeakSet<Renderer>();
const stages = new WeakMap<Renderer, readonly [CanvasRenderingContext2D, CanvasRenderingContext2D]>();
const noCover = [0, 0];
const dataStride = FLAME_DATA_WIDTH * 4;
export const FLAME_COVER_PIXELS = dataStride * 8;
const raw = { texturing: { flipY: false, premultiplyAlpha: false } };
const upperRows = LIVE_FLAME.woodRow + 1;
const lowerRows = LIVE_FLAME.height - upperRows;
const [woodWidth] = EFFECTS.campfire.frame;

function stage(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'copy';
  return ctx;
}

const addition = {
  name: 'FlameCard',
  additions: { fragmentHeader: FLAME_CARD_FS, fragmentProcess: 'fragColor = flameColour(fragColor);' },
  tags: ['FLAME_CARD'],
  disable: false,
};

function install(renderer: Renderer): void {
  if (installed.has(renderer)) return;
  installed.add(renderer);
  const Base = Phaser.Renderer.WebGL.RenderNodes.BatchHandlerQuad;
  const shaderAdditions = [...(Base.prototype.defaultConfig.shaderAdditions ?? [])];
  const sample = shaderAdditions.findIndex(a => a.tags?.includes('TEXTURE'));
  shaderAdditions.splice(sample + 1, 0, addition);
  for (const name of [DAY, NIGHT]) {
    class FlameBatch extends Base {
      private card: FlameCard | undefined;

      constructor(manager: Manager) {
        super(manager, { name, shaderName: 'FLAME', shaderAdditions, instancesPerBatch: 8 });
      }

      override batch(...args: Parameters<InstanceType<typeof Base>['batch']>): void {
        const card = cards.get(args[1]);
        if (card !== this.card) {
          if (this.instanceCount) this.run(args[0]);
          this.card = card;
        }
        super.batch(...args);
        const entry = this.currentBatchEntry;
        if (card && this.instanceCount > 0) {
          entry.texture[entry.unit] = card.noise;
          entry.texture[entry.unit + 1] = card.data;
        }
      }

      override setupUniforms(context: Phaser.Renderer.WebGL.DrawingContext): void {
        super.setupUniforms(context);
        const card = this.card;
        if (!card) return;
        const program = this.programManager;
        const unit = this.renderOptions.lighting ? 2 : 1;
        program.setUniform('uFlameNoise', unit);
        program.setUniform('uFlameData', unit + 1);
        program.setUniform('uFlameShape', card.field.shape);
        program.setUniform('uFlameAir', card.field.air);
        program.setUniform('uFlamePhase', card.field.phase);
        program.setUniform('uFlameMotion', card.field.motion);
        program.setUniform('uFlameCover', name === NIGHT ? card.coverSize : noCover);
      }
    }
    renderer.renderNodes.addNodeConstructor(name, FlameBatch);
    // Both nodes share one program, and it is made here with the options a flame's sprite draws with, not in the first frame of a fire.
    const node = renderer.renderNodes.getNode(name) as FlameBatch;
    node.updateRenderOptions({ multiTexturing: true });
    node.updateShaderConfig();
    node.finalizeTextureCount(1);
    node.programManager.getCurrentProgramSuite();
  }
}

/** Whether this renderer can draw the card. Every other machine keeps the picture as it was. */
const able = (renderer: Renderer): boolean => renderer?.type === Phaser.WEBGL && !!renderer.renderNodes && renderer.maxTextures >= 4 &&
  !!renderer.gl.getShaderPrecisionFormat(renderer.gl.FRAGMENT_SHADER, renderer.gl.HIGH_FLOAT)?.precision;

/** One set of tables for both existing world cards, and the unchanged live picture in its original GPU storage. */
export class FlameCard {
  readonly field: FlameCardField;
  readonly data: Texture;
  readonly noise: Texture;
  readonly coverSize = [0, 0];
  private readonly bytes = new Uint8Array(dataStride * FLAME_DATA_HEIGHT);
  private readonly rows = this.bytes.subarray(0, FLAME_ROW_BYTES);
  private readonly stage: readonly [CanvasRenderingContext2D, CanvasRenderingContext2D];
  private baked = 0;
  private cover = this.bytes.subarray(dataStride * 2, dataStride * 2);

  /** Makes the flame's program while the land loads. */
  static prepare(scene: Phaser.Scene): void {
    const renderer = scene.sys.renderer as Renderer;
    if (able(renderer)) install(renderer);
  }

  static make(scene: Phaser.Scene, texture: Phaser.Textures.CanvasTexture, seed: number, wood: FlameWood, time: number): FlameCard | undefined {
    const renderer = scene.sys.renderer as Renderer;
    const picture = texture.source[0]?.glTexture;
    if (!able(renderer) || !picture) return undefined;
    install(renderer);
    return new FlameCard(renderer, picture, seed, wood, time);
  }

  private constructor(private readonly renderer: Renderer, private readonly picture: Texture, seed: number, wood: FlameWood, time: number) {
    this.field = new FlameCardField(seed, wood);
    const existing = stages.get(renderer);
    this.stage = existing ?? [stage(LIVE_FLAME.width, upperRows), stage(woodWidth, lowerRows)];
    if (!existing) stages.set(renderer, this.stage);
    for (let x = 0; x < LIVE_FLAME.width; x++) this.bytes[dataStride + x * 4] = this.field.crest[x]!;
    const gl = renderer.gl;
    this.data = renderer.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE,
      gl.RGBA, this.bytes, FLAME_DATA_WIDTH, FLAME_DATA_HEIGHT, false, true, false);
    this.noise = renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, gl.REPEAT,
      gl.RGBA, this.field.warm(time), FLAME_NOISE_SIDE, FLAME_NOISE_SIDE, false, true, false);
    this.baked = this.field.bakes;
    cards.set(picture, this);
  }

  use(card: Card, night = false): void {
    const role = night ? NIGHT : DAY;
    if (roles.get(card) === role) return;
    roles.set(card, role);
    card.setRenderNodeRole(ROLE, role);
  }

  static clear(card: Card): void {
    if (roles.delete(card)) card.setRenderNodeRole(ROLE, null);
  }

  upload(canvas: HTMLCanvasElement, step: FlameFieldStep): void {
    this.field.step(step);
    this.rows.set(this.field.rows);
    const { renderer } = this;
    const gl = renderer.gl;
    if (renderer.contextLost) return;
    const [upper, lower] = this.stage;
    // Below the field's foot, layWood writes only inside the sheet's width. The remaining texels stay clear.
    upper.drawImage(canvas, 0, 0, LIVE_FLAME.width, upperRows, 0, 0, LIVE_FLAME.width, upperRows);
    lower.drawImage(canvas, LIVE_FLAME.left, upperRows, woodWidth, lowerRows, 0, 0, woodWidth, lowerRows);
    this.bind(this.picture);
    renderer.glWrapper.updateTexturing({ texturing: { flipY: this.picture.flipY, premultiplyAlpha: this.picture.pma } });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lowerRows, gl.RGBA, gl.UNSIGNED_BYTE, upper.canvas);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, LIVE_FLAME.left, 0, gl.RGBA, gl.UNSIGNED_BYTE, lower.canvas);
    this.send(0, this.rows);
    if (this.baked === this.field.bakes) return;
    this.baked = this.field.bakes;
    this.bind(this.noise);
    renderer.glWrapper.updateTexturing(raw);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FLAME_NOISE_SIDE, FLAME_NOISE_SIDE, gl.RGBA, gl.UNSIGNED_BYTE, this.field.noise!);
  }

  /** The old cover raster's bits are independent of the flame beat. They cut the field and the wood at that same grid. */
  setCover(mask: Uint8Array, w: number, h: number): void {
    const length = Math.ceil(w * h / 32) * 4;
    if (this.cover.length !== length) this.cover = this.bytes.subarray(dataStride * 2, dataStride * 2 + length);
    this.cover.fill(0);
    for (let i = 0; i < mask.length; i++) if (!mask[i]) this.cover[i >>> 3]! |= 1 << (i & 7);
    this.coverSize[0] = w;
    this.coverSize[1] = h;
    if (length && !this.renderer.contextLost) this.send(2, this.cover);
  }

  clearCover(): void {
    this.coverSize[0] = 0;
    this.coverSize[1] = 0;
  }

  private bind(texture: Texture): void {
    this.renderer.glTextureUnits.bind(texture, 0, false, true);
  }

  private send(row: number, bytes: Uint8Array): void {
    const { renderer } = this;
    const gl = renderer.gl;
    this.bind(this.data);
    renderer.glWrapper.updateTexturing(raw);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, bytes.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  }

  destroy(): void {
    cards.delete(this.picture);
    this.renderer.deleteTexture(this.data);
    this.renderer.deleteTexture(this.noise);
  }
}
