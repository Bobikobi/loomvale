import Phaser from 'phaser';
import { SMOKE_FULL, type FireSmoke } from './fire-smoke';
import { SHEET_HEIGHT, SHEET_WIDTH, SMOKE_LOOP, SMOKE_FS, SMOKE_VS, smokeTexels, WARP_SIZE } from './fire-smoke-shader';

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Context = Phaser.Renderer.WebGL.DrawingContext;
type Matrix = Phaser.GameObjects.Components.TransformMatrix;
type Layout = Phaser.Renderer.WebGL.Wrappers.WebGLVertexBufferLayoutWrapper;
type Suite = {
  program: Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper;
  vao: Phaser.Renderer.WebGL.Wrappers.WebGLVAOWrapper;
};

const FLOATS = 9;
const VERTICES = SMOKE_FULL * 2;
const devices = new WeakMap<Renderer, SmokeDevice>();

/** ShaderQuad's program, buffer and draw path, with a strip in place of its four vertices. */
class SmokeDevice {
  readonly layout;
  readonly program;
  readonly textures;
  readonly air = new Float32Array(4);

  constructor(renderer: Renderer) {
    const { gl } = renderer;
    const WebGL = Phaser.Renderer.WebGL;
    // Phaser 4.2's declarations still describe a removed program argument.
    const VertexLayout = WebGL.Wrappers.WebGLVertexBufferLayoutWrapper as unknown as
      new (renderer: Renderer, layout: Partial<Layout['layout']>) => Layout;
    this.layout = new VertexLayout(renderer, {
      count: VERTICES, usage: gl.DYNAMIC_DRAW,
      layout: [
        { name: 'inPosition', size: 2, type: gl.FLOAT, normalized: false },
        { name: 'inPlume', size: 4, type: gl.FLOAT, normalized: false },
        { name: 'inAir', size: 3, type: gl.FLOAT, normalized: false },
        // The declarations name one attribute here; the wrapper reads a list and fills in the offsets.
      ] as unknown as Layout['layout']['layout'],
    });
    const indices = Uint16Array.from({ length: VERTICES }, (_, i) => i);
    // Index buffer creation unbinds ELEMENT_ARRAY_BUFFER on the active VAO.
    // A flushed Phaser batch still has its VAO bound for reuse by later draws.
    renderer.glWrapper.updateVAO({});
    const index = renderer.createIndexBuffer(indices.buffer, gl.STATIC_DRAW);
    // Phaser 4.2 types name the layout descriptor here, but the VAO takes its wrapper, as in ShaderQuad.
    this.program = new WebGL.ProgramManager(renderer, [this.layout as unknown as typeof this.layout.layout], index);
    this.program.setBaseShader('FireSmoke', SMOKE_VS, SMOKE_FS);
    this.program.setUniform('uSheet', 0);
    this.program.setUniform('uWarp', 1);

    // Phaser retains the CPU pixels and restores the program, buffers, VAO
    // and two textures along with its other WebGL resources.
    const [sheet, warp] = smokeTexels();
    const texture = (pixels: Uint8Array, width: number, height: number, channels: number, repeat: boolean) => {
      const rgba = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        rgba[i * 4] = pixels[i * channels]!;
        rgba[i * 4 + 1] = channels === 2 ? pixels[i * 2 + 1]! : 0;
        rgba[i * 4 + 3] = 255;
      }
      return renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.REPEAT, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
        gl.RGBA, rgba, width, height, false, true, false);
    };
    this.textures = [texture(sheet, SHEET_WIDTH, SHEET_HEIGHT, 1, false), texture(warp, WARP_SIZE, WARP_SIZE, 2, true)];
  }

  draw(renderer: Renderer, context: Context, cameraMatrix: Matrix, smoke: FireSmoke, darkness: number, opacity: number): void {
    const program = this.program;
    const suite = program.getCurrentProgramSuite() as Suite | null;
    if (!suite) return;
    const buffer = this.layout.buffer;
    const vertices = buffer.viewF32!;
    const inverseLength = 1 / smoke.nodes[smoke.nodeCount - 1]!.distance;
    let at = 0;
    for (let i = 0; i < smoke.nodeCount; i++) {
      const { x, y, width, age, ink, feed, distance, nx, ny, cover } = smoke.nodes[i]!;
      for (let side = -1; side <= 1; side += 2) {
        const edgeX = x + side * width * nx;
        const edgeY = y + side * width * ny;
        vertices[at++] = cameraMatrix.getX(edgeX, edgeY);
        vertices[at++] = cameraMatrix.getY(edgeX, edgeY);
        vertices[at++] = side;
        vertices[at++] = age;
        vertices[at++] = ink;
        vertices[at++] = feed;
        vertices[at++] = ny;
        vertices[at++] = distance;
        vertices[at++] = cover;
      }
    }
    buffer.update(smoke.nodeCount * 2 * FLOATS * Float32Array.BYTES_PER_ELEMENT);
    renderer.setProjectionMatrixFromDrawingContext(context);
    this.air[0] = darkness;
    this.air[1] = smoke.glow;
    this.air[2] = smoke.wet;
    this.air[3] = smoke.pigment;
    program.setUniform('uProjectionMatrix', renderer.projectionMatrix.val);
    program.setUniform('uTime', (smoke.last / 1000 + smoke.phase) % SMOKE_LOOP);
    program.setUniform('uAir', this.air);
    program.setUniform('uOpacity', opacity);
    program.setUniform('uInvLength', inverseLength);
    program.setUniform('uCalm', smoke.calm);
    program.applyUniforms(suite.program);
    renderer.drawElements(context, this.textures, suite.program, suite.vao, smoke.nodeCount * 2, 0, renderer.gl.TRIANGLE_STRIP);
  }
}

/** One depth-sorted object, rendered through Phaser's managed WebGL state. */
export class FireSmokeStrip extends Phaser.GameObjects.Extern {
  darkness = 0;

  constructor(scene: Phaser.Scene, readonly smoke: FireSmoke) {
    super(scene);
    scene.children.add(this);
  }

  // The fire's owner steps the plume before rendering, so there is no Update List entry.
  override addedToScene(): void {}
  override removedFromScene(): void {}

  /** Phaser calls its render steps unbound: the strip is the argument, never `this`. */
  renderWebGL(renderer: Renderer, strip: FireSmokeStrip, context: Context, parentMatrix?: Matrix): void {
    const { camera } = context;
    if (renderer.contextLost || !camera || !strip.smoke.nodeCount) return;
    renderer.renderNodes.startStandAloneRender();
    let device = devices.get(renderer);
    if (!device) {
      device = new SmokeDevice(renderer);
      devices.set(renderer, device);
    }
    camera.addToRenderList(strip);
    const { calc } = Phaser.GameObjects.GetCalcMatrix(strip, camera, parentMatrix, !context.useCanvas);
    device.draw(renderer, context, calc, strip.smoke, strip.darkness, camera.alpha);
  }
}
