import Phaser from 'phaser';
import { SMOKE_MAX_PUFFS, type FireSmoke } from './fire-smoke';
import { NOISE_SIZE, SMOKE_FLOATS, SMOKE_FS, SMOKE_VS, smokeTexels, writeSmokeQuad } from './fire-smoke-shader';

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Context = Phaser.Renderer.WebGL.DrawingContext;
type Matrix = Phaser.GameObjects.Components.TransformMatrix;
type Layout = Phaser.Renderer.WebGL.Wrappers.WebGLVertexBufferLayoutWrapper;
type Suite = {
  program: Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper;
  vao: Phaser.Renderer.WebGL.Wrappers.WebGLVAOWrapper;
};

const MAX_QUADS = 65536 / 4;
const BYTES_PER_QUAD = 4 * SMOKE_FLOATS * Float32Array.BYTES_PER_ELEMENT;
const devices = new WeakMap<Renderer, SmokeDevice>();
const batches = new WeakMap<Phaser.Scene, FireSmokeBatch[]>();

class SmokeDevice {
  readonly layout;
  readonly program;
  readonly textures;
  private capacity = SMOKE_MAX_PUFFS * 8;

  constructor(renderer: Renderer) {
    const { gl } = renderer;
    const WebGL = Phaser.Renderer.WebGL;
    const VertexLayout = WebGL.Wrappers.WebGLVertexBufferLayoutWrapper as unknown as
      new (renderer: Renderer, layout: Partial<Layout['layout']>) => Layout;
    this.layout = new VertexLayout(renderer, {
      count: this.capacity * 4, usage: gl.DYNAMIC_DRAW,
      layout: [
        { name: 'inPosition', size: 2, type: gl.FLOAT, normalized: false },
        { name: 'inLocal', size: 4, type: gl.FLOAT, normalized: false },
        { name: 'inSmoke', size: 4, type: gl.FLOAT, normalized: false },
        { name: 'inWet', size: 1, type: gl.FLOAT, normalized: false },
      ] as unknown as Layout['layout']['layout'],
    });
    const indices = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) {
      const vertex = i * 4, at = i * 6;
      indices[at] = vertex;
      indices[at + 1] = vertex + 1;
      indices[at + 2] = vertex + 2;
      indices[at + 3] = vertex + 2;
      indices[at + 4] = vertex + 1;
      indices[at + 5] = vertex + 3;
    }
    // Index allocation unbinds ELEMENT_ARRAY_BUFFER on the active VAO.
    renderer.glWrapper.updateVAO({});
    const index = renderer.createIndexBuffer(indices.buffer, gl.STATIC_DRAW);
    this.program = new WebGL.ProgramManager(renderer, [this.layout as unknown as typeof this.layout.layout], index);
    this.program.setBaseShader('FireSmoke', SMOKE_VS, SMOKE_FS);
    this.program.setUniform('uNoise', 0);

    const noise = smokeTexels();
    const rgba = new Uint8Array(noise.length * 4);
    for (let i = 0; i < noise.length; i++) {
      rgba[i * 4] = noise[i]!;
      rgba[i * 4 + 3] = 255;
    }
    this.textures = [renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, gl.REPEAT,
      gl.RGBA, rgba, NOISE_SIZE, NOISE_SIZE, false, true, false)];
  }

  draw(renderer: Renderer, context: Context, cameraMatrix: Matrix, entries: readonly FireSmokeDraw[], opacity: number): void {
    const program = this.program;
    const suite = program.getCurrentProgramSuite() as Suite | null;
    if (!suite) return;
    const buffer = this.layout.buffer;
    const needed = Math.min(MAX_QUADS, entries.length * SMOKE_MAX_PUFFS);
    if (needed > this.capacity) {
      this.capacity = Math.min(MAX_QUADS, Math.max(needed, this.capacity * 2));
      buffer.resize(this.capacity * BYTES_PER_QUAD);
    }
    const vertices = buffer.viewF32!;
    let at = 0;
    for (let i = 0; i < entries.length && at < vertices.length; i++) {
      const entry = entries[i]!;
      const { smoke, darkness } = entry;
      for (let j = 0; j < smoke.puffCount && at < vertices.length; j++) {
        const puff = smoke.puffs[j]!;
        if (puff.cover) at = writeSmokeQuad(vertices, at, puff, cameraMatrix, darkness, smoke.pigment);
      }
    }
    if (!at) return;
    buffer.update(at * Float32Array.BYTES_PER_ELEMENT);
    renderer.setProjectionMatrixFromDrawingContext(context);
    program.setUniform('uProjectionMatrix', renderer.projectionMatrix.val);
    program.setUniform('uOpacity', opacity);
    program.applyUniforms(suite.program);
    renderer.drawElements(context, this.textures, suite.program, suite.vao, at / (4 * SMOKE_FLOATS) * 6, 0, renderer.gl.TRIANGLES);
  }
}

/** The smoke of every fire at one depth is one draw: by night they share it, by day each fire's row has its own, so what stands between two fires covers only the one behind it. */
export class FireSmokeBatch extends Phaser.GameObjects.Extern {
  readonly entries: FireSmokeDraw[] = [];

  constructor(scene: Phaser.Scene) {
    super(scene);
    scene.children.add(this);
    this.setVisible(false);
  }

  override addedToScene(): void {}
  override removedFromScene(): void {}

  renderWebGL(renderer: Renderer, batch: FireSmokeBatch, context: Context, parentMatrix?: Matrix): void {
    const { camera } = context;
    if (renderer.contextLost || !camera || !batch.visible) return;
    renderer.renderNodes.startStandAloneRender();
    let device = devices.get(renderer);
    if (!device) {
      device = new SmokeDevice(renderer);
      devices.set(renderer, device);
    }
    camera.addToRenderList(batch);
    const { calc } = Phaser.GameObjects.GetCalcMatrix(batch, camera, parentMatrix, !context.useCanvas);
    device.draw(renderer, context, calc, batch.entries, camera.alpha);
  }

  override destroy(fromScene?: boolean): void {
    const all = batches.get(this.scene);
    if (all) all.splice(all.indexOf(this), 1);
    this.entries.length = 0;
    super.destroy(fromScene);
  }
}

/** An empty batch is taken again before a new one is made. */
function batchAt(scene: Phaser.Scene, depth: number): FireSmokeBatch {
  let all = batches.get(scene);
  if (!all) batches.set(scene, all = []);
  let free: FireSmokeBatch | undefined;
  for (const batch of all) {
    if (!batch.entries.length) free ??= batch;
    else if (batch.depth === depth) return batch;
  }
  if (!free) all.push(free = new FireSmokeBatch(scene));
  if (free.depth !== depth) free.setDepth(depth);
  free.setVisible(true);
  return free;
}

/** The source owns visibility and weather, and the scene owns the draw. */
export class FireSmokeDraw {
  private batch?: FireSmokeBatch;
  depth = 0;
  darkness = 0;

  constructor(private readonly scene: Phaser.Scene, readonly smoke: FireSmoke) {}

  get visible(): boolean {
    return this.batch !== undefined;
  }

  show(depth: number, darkness: number, visible: boolean): this {
    if (depth !== this.depth) this.leave();
    this.depth = depth;
    this.darkness = darkness;
    return this.setVisible(visible);
  }

  setVisible(visible: boolean): this {
    if (!visible) this.leave();
    else if (!this.batch) (this.batch = batchAt(this.scene, this.depth)).entries.push(this);
    return this;
  }

  private leave(): void {
    const batch = this.batch;
    if (!batch) return;
    this.batch = undefined;
    batch.entries.splice(batch.entries.indexOf(this), 1);
    if (!batch.entries.length) batch.setVisible(false);
  }

  destroy(): void {
    this.leave();
  }
}
