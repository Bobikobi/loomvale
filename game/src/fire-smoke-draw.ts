import Phaser from 'phaser';
import { SMOKE_LITE, SMOKE_MAX_PUFFS, type FireSmoke } from './fire-smoke';
import {
  NOISE_SIZE, SMOKE_BODY_FLOATS, SMOKE_BODY_FS, SMOKE_BODY_VS, SMOKE_FIELD_FS, SMOKE_FIELD_VS,
  SMOKE_DIRECT_FLOATS, SMOKE_DIRECT_FS, SMOKE_DIRECT_REACH, SMOKE_DIRECT_VS, SMOKE_PUFF_FLOATS, SMOKE_SCALE,
  extendSmokeBounds, projectSmokePuff, smokeFragments, smokeRectangle, smokeTexels, writeDirectSmokePuff, writeSmokePuff,
  type SmokeBox,
} from './fire-smoke-shader';

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Context = Phaser.Renderer.WebGL.DrawingContext;
type Matrix = Phaser.GameObjects.Components.TransformMatrix;
type Layout = Phaser.Renderer.WebGL.Wrappers.WebGLVertexBufferLayoutWrapper;
type Suite = {
  program: Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper;
  vao: Phaser.Renderer.WebGL.Wrappers.WebGLVAOWrapper;
};

const PUFF_CAPACITY = SMOKE_MAX_PUFFS * 8;
const BODY_CAPACITY = 128;
const devices = new WeakMap<Renderer, SmokeDevice>();
const batches = new WeakMap<Phaser.Scene, FireSmokeBatch[]>();
const box = (): SmokeBox => ({ left: 0, top: 0, right: 0, bottom: 0 });

class SmokeDevice {
  private readonly accumulation;
  private readonly composition;
  private readonly direct;
  private readonly noiseTextures;
  private readonly fieldTextures;
  private readonly target: Context;
  private readonly scissor: number[];
  private readonly size = [0, 0];
  private storage: WebGLTexture | null = null;
  private readonly puffBox = box();
  private readonly bounds = box();
  private readonly rect = box();
  private cursorX = 0;
  private cursorY = 0;
  private rowHeight = 0;
  private usedWidth = 0;
  private puffAt = 0;
  private bodyAt = 0;

  constructor(renderer: Renderer, context: Context) {
    const { gl } = renderer;
    const WebGL = Phaser.Renderer.WebGL;
    const VertexLayout = WebGL.Wrappers.WebGLVertexBufferLayoutWrapper as unknown as
      new (renderer: Renderer, layout: Partial<Layout['layout']>) => Layout;
    const layoutFor = (quads: number, attributes: [string, number][]) => new VertexLayout(renderer, {
      count: quads * 4, usage: gl.DYNAMIC_DRAW,
      layout: attributes.map(([name, size]) => ({ name, size, type: gl.FLOAT, normalized: false })) as
        unknown as Layout['layout']['layout'],
    });
    const indices = new Uint16Array(PUFF_CAPACITY * 6);
    for (let i = 0; i < PUFF_CAPACITY; i++) {
      const v = i * 4, at = i * 6;
      indices.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], at);
    }
    // Index allocation unbinds ELEMENT_ARRAY_BUFFER on the active VAO.
    renderer.glWrapper.updateVAO({});
    const index = renderer.createIndexBuffer(indices.buffer, gl.STATIC_DRAW);
    const makePass = (name: string, vs: string, fs: string, layout: Layout) => {
      const program = new WebGL.ProgramManager(renderer, [layout as unknown as typeof layout.layout], index);
      program.setBaseShader(name, vs, fs);
      return { program, buffer: layout.buffer };
    };
    this.accumulation = makePass('FireSmokeField', SMOKE_FIELD_VS, SMOKE_FIELD_FS,
      layoutFor(PUFF_CAPACITY, [['inPosition', 2], ['inLocal', 4], ['inPuff', 4]]));
    this.composition = makePass('FireSmokeBody', SMOKE_BODY_VS, SMOKE_BODY_FS,
      layoutFor(BODY_CAPACITY, [['inPosition', 2], ['inField', 2], ['inRect', 4], ['inLight', 2]]));
    this.direct = makePass('FireSmokeDirect', SMOKE_DIRECT_VS, SMOKE_DIRECT_FS,
      layoutFor(SMOKE_MAX_PUFFS, [['inPosition', 2], ['inLocal', 4], ['inSmoke', 4], ['inWet', 1]]));
    this.direct.program.setUniform('uNoise', 0);
    this.accumulation.program.setUniform('uNoise', 0);
    this.composition.program.setUniform('uField', 0);

    const noise = smokeTexels();
    const rgba = new Uint8Array(noise.length * 4);
    for (let i = 0; i < noise.length; i++) {
      rgba[i * 4] = noise[i]!;
      rgba[i * 4 + 3] = 255;
    }
    this.noiseTextures = [renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, gl.REPEAT,
      gl.RGBA, rgba, NOISE_SIZE, NOISE_SIZE, false, true, false)];

    // Keep the attachment in Phaser's resource lists, including across context restoration.
    const field = renderer.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE,
      gl.RGBA, undefined, 1, 1, false, true, false);
    this.fieldTextures = [field];
    this.target = context.getClone();
    this.target.useCanvas = false;
    this.target.texture = field;
    this.target.framebuffer = renderer.createFramebuffer(field, false, false);
    this.target.state.bindings = { framebuffer: this.target.framebuffer };
    // Phaser's scissor type describes flattened GL state, while the context stores it nested.
    const scissor = this.target.state.scissor as { enable: boolean; box: number[] };
    scissor.enable = true;
    this.scissor = scissor.box;
    this.scissor[0] = 0;
    this.target.setStencil(false);
    this.target.setColorWritemask(true, true, true, true);
    this.target.setClearColor(0, 0, 0, 0);
    const additive = renderer.blendModes.length;
    renderer.addBlendMode([gl.ONE, gl.ONE], gl.FUNC_ADD);
    this.target.setBlendMode(additive);
  }

  private prepareField(renderer: Renderer, width: number, height: number): void {
    const field = this.fieldTextures[0]!;
    const size = this.size;
    if (size[0] === width && size[1] === height && this.storage === field.webGLTexture) return;
    const { gl } = renderer;
    size[0] = this.target.width = width;
    size[1] = this.target.height = height;
    this.target.state.viewport = [0, 0, width, height] as unknown as Context['state']['viewport'];

    let halfFloat = gl.getExtension('OES_texture_half_float');
    gl.getExtension('EXT_color_buffer_half_float');
    renderer.glTextureUnits.bind(field, 0);
    const storageType = halfFloat?.HALF_FLOAT_OES ?? gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, storageType, null);
    if (halfFloat) {
      this.target.beginDraw();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        // Some WebGL 1 devices can sample half-floats but cannot blend into them.
        halfFloat = null;
        renderer.glTextureUnits.bind(field, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      renderer.glTextureUnits.bind(field, 0);
    }

    const linear = !halfFloat || !!gl.getExtension('OES_texture_half_float_linear');
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    this.storage = field.webGLTexture;
    const gain = halfFloat ? 1 : 8;
    this.accumulation.program.setUniform('uFieldSize', size);
    this.accumulation.program.setUniform('uWeight', 1 / gain);
    this.composition.program.setUniform('uFieldSize', size);
    this.composition.program.setUniform('uFieldGain', gain);
    this.composition.program.setUniform('uManualFilter', linear ? 0 : 1);
  }

  private reserve(width: number, height: number, puffs: number): boolean {
    if (this.puffAt / (4 * SMOKE_PUFF_FLOATS) + puffs > PUFF_CAPACITY ||
      this.bodyAt === BODY_CAPACITY * 4 * SMOKE_BODY_FLOATS) return false;
    if (this.cursorX + width > this.target.width) {
      if (this.cursorY + this.rowHeight + height > this.target.height) return false;
      this.cursorX = 0;
      this.cursorY += this.rowHeight;
      this.rowHeight = 0;
    }
    return this.cursorY + height <= this.target.height;
  }

  private addBody(context: Context, darkness: number, opacity: number, width: number, height: number): void {
    const vertices = this.composition.buffer.viewF32!;
    const rect = this.rect, x = this.cursorX, y = this.cursorY;
    let at = this.bodyAt;
    for (let i = 0; i < 4; i++) {
      const right = (i & 1) !== 0, bottom = (i & 2) !== 0;
      const sx = right ? Math.min(context.width, rect.right * SMOKE_SCALE) : rect.left * SMOKE_SCALE;
      const sy = bottom ? Math.min(context.height, rect.bottom * SMOKE_SCALE) : rect.top * SMOKE_SCALE;
      vertices[at++] = sx;
      vertices[at++] = sy;
      vertices[at++] = x + sx / SMOKE_SCALE - rect.left;
      vertices[at++] = y + sy / SMOKE_SCALE - rect.top;
      vertices[at++] = x + 0.5;
      vertices[at++] = y + 0.5;
      vertices[at++] = x + width - 0.5;
      vertices[at++] = y + height - 0.5;
      vertices[at++] = opacity;
      vertices[at++] = darkness;
    }
    this.bodyAt = at;
    this.cursorX += width;
    this.rowHeight = Math.max(this.rowHeight, height);
    this.usedWidth = Math.max(this.usedWidth, this.cursorX);
  }

  private flush(renderer: Renderer, context: Context, accumulate: Suite, compose: Suite): void {
    if (!this.bodyAt) return;
    const { gl } = renderer;
    const field = this.accumulation, body = this.composition;
    const scissor = this.scissor;
    const usedHeight = this.cursorY + this.rowHeight;
    scissor[1] = this.target.height - usedHeight;
    scissor[2] = this.usedWidth;
    scissor[3] = usedHeight;
    this.target.clear(gl.COLOR_BUFFER_BIT);
    field.buffer.update(this.puffAt * Float32Array.BYTES_PER_ELEMENT);
    field.program.applyUniforms(accumulate.program);
    renderer.drawElements(this.target, this.noiseTextures, accumulate.program, accumulate.vao,
      this.puffAt / (4 * SMOKE_PUFF_FLOATS) * 6, 0, gl.TRIANGLES);

    body.buffer.update(this.bodyAt * Float32Array.BYTES_PER_ELEMENT);
    body.program.applyUniforms(compose.program);
    renderer.drawElements(context, this.fieldTextures, compose.program, compose.vao,
      this.bodyAt / (4 * SMOKE_BODY_FLOATS) * 6, 0, gl.TRIANGLES);
    this.cursorX = this.cursorY = this.rowHeight = this.usedWidth = this.puffAt = this.bodyAt = 0;
  }

  private drawDirect(renderer: Renderer, context: Context, matrix: Matrix, entry: FireSmokeDraw, opacity: number): void {
    const { smoke, darkness } = entry;
    const { program, buffer } = this.direct;
    const suite = program.getCurrentProgramSuite() as Suite | null;
    if (!suite) return;
    const vertices = buffer.viewF32!;
    let at = 0;
    for (let i = 0; i < smoke.puffCount; i++) {
      const puff = smoke.puffs[i]!;
      if (puff.cover) at = writeDirectSmokePuff(vertices, at, puff, matrix, darkness, smoke.pigment);
    }
    if (!at) return;
    buffer.update(at * Float32Array.BYTES_PER_ELEMENT);
    program.setUniform('uProjectionMatrix', renderer.projectionMatrix.val);
    program.setUniform('uOpacity', opacity);
    program.applyUniforms(suite.program);
    renderer.drawElements(context, this.noiseTextures, suite.program, suite.vao,
      at / (4 * SMOKE_DIRECT_FLOATS) * 6, 0, renderer.gl.TRIANGLES);
  }

  draw(renderer: Renderer, context: Context, cameraMatrix: Matrix, entries: readonly FireSmokeDraw[], opacity: number): void {
    if (opacity <= 0) return;
    const accumulate = this.accumulation.program.getCurrentProgramSuite() as Suite | null;
    const compose = this.composition.program.getCurrentProgramSuite() as Suite | null;
    if (!accumulate || !compose) return;

    const width = Math.ceil(context.width / SMOKE_SCALE), height = Math.ceil(context.height / SMOKE_SCALE);
    this.prepareField(renderer, Math.max(this.size[0]!, width), Math.max(this.size[1]!, height));
    renderer.setProjectionMatrixFromDrawingContext(context);
    this.composition.program.setUniform('uProjectionMatrix', renderer.projectionMatrix.val);
    this.composition.program.setUniform('uRelief', 8 * Math.hypot(cameraMatrix.a, cameraMatrix.b) / (3 * SMOKE_SCALE));

    const bounds = this.bounds, rect = this.rect, puffBox = this.puffBox;
    const vertices = this.accumulation.buffer.viewF32!;
    for (const entry of entries) {
      const { smoke, darkness } = entry;
      if (!smoke.puffCount || smoke.cooling <= 0) continue;
      if (cameraMatrix.b || cameraMatrix.c) {
        // A rotated quad's bounding box does not give its raster coverage.
        this.drawDirect(renderer, context, cameraMatrix, entry, opacity);
        continue;
      }
      let fieldWork = 0, directWork = 0;
      bounds.left = bounds.top = Infinity;
      bounds.right = bounds.bottom = -Infinity;
      for (let i = 0; i < smoke.puffCount; i++) {
        const p = smoke.puffs[i]!;
        if (!p.cover) continue;
        projectSmokePuff(puffBox, p, cameraMatrix);
        extendSmokeBounds(bounds, puffBox, width, height);
        fieldWork += smokeFragments(puffBox, width, height);
        projectSmokePuff(puffBox, p, cameraMatrix, SMOKE_DIRECT_REACH);
        directWork += smokeFragments(puffBox, context.width, context.height, SMOKE_SCALE);
      }
      smokeRectangle(rect, bounds, width, height);
      const w = rect.right - rect.left, h = rect.bottom - rect.top;
      if (w <= 0 || h <= 0 || !directWork) continue;
      const bodyWork = smokeFragments(rect, context.width, context.height, SMOKE_SCALE);
      if (fieldWork + bodyWork > directWork) {
        this.flush(renderer, context, accumulate, compose);
        this.drawDirect(renderer, context, cameraMatrix, entry, opacity);
        continue;
      }
      if (!this.reserve(w, h, smoke.puffCount)) this.flush(renderer, context, accumulate, compose);
      const dx = this.cursorX - rect.left, dy = this.cursorY - rect.top;
      // The lite solver keeps every other birth and gives those puffs more ink.
      const tierWeight = smoke.tier <= SMOKE_LITE ? 1.5 : 1;
      for (let i = 0; i < smoke.puffCount; i++) {
        const p = smoke.puffs[i]!;
        if (!p.cover) continue;
        projectSmokePuff(puffBox, p, cameraMatrix);
        this.puffAt = writeSmokePuff(vertices, this.puffAt, p, cameraMatrix, puffBox, rect, dx, dy,
          tierWeight * p.cover, smoke.pigment);
      }
      this.addBody(context, darkness, opacity * smoke.cooling, w, h);
    }
    this.flush(renderer, context, accumulate, compose);
  }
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
      device = new SmokeDevice(renderer, context);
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
