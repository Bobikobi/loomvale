import { expect, it, vi } from 'vitest';
import { FireSmokeBatch, FireSmokeDraw } from '../src/fire-smoke-draw';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { SMOKE_BODY_FLOATS, SMOKE_PUFF_FLOATS } from '../src/fire-smoke-shader';

const { buffers, upload } = vi.hoisted(() => ({ buffers: [] as Float32Array[], upload: vi.fn() }));
vi.mock('phaser', () => ({
  default: {
    GameObjects: {
      Extern: class {
        visible = true;
        depth = 0;
        setVisible(visible: boolean) { this.visible = visible; }
        setDepth(depth: number) { this.depth = depth; }
      },
      GetCalcMatrix: () => ({
        calc: { a: 3, b: 0, c: 0, d: 3, getX: (x: number) => x * 3, getY: (_: number, y: number) => y * 3 },
      }),
    },
    Renderer: {
      WebGL: {
        Wrappers: {
          WebGLVertexBufferLayoutWrapper: class {
            buffer = { viewF32: new Float32Array(65536), update: upload };
            constructor() { buffers.push(this.buffer.viewF32); }
          },
        },
        ProgramManager: class {
          setBaseShader() {}
          setUniform() {}
          applyUniforms() {}
          getCurrentProgramSuite() { return { program: {}, vao: {} }; }
        },
      },
    },
  },
}));

it('accumulates separate rectangles in one half-float framebuffer and draws them at their fire depth', () => {
  const scene = { children: { add: vi.fn() } };
  let quads = 0;
  for (const [x, depth] of [[100, 12], [105, 12], [110, 20], [130, 30]] as const) {
    const smoke = newFireSmoke(() => 0.5);
    smoke.x = x;
    smoke.y = 130;
    stepFireSmoke(smoke, 0, SMOKE_FULL);
    const draw = new FireSmokeDraw(scene as unknown as Phaser.Scene, smoke);
    draw.show(depth, 0.6, depth !== 30);
    if (depth === 12) quads += smoke.puffCount;
  }
  expect(scene.children.add).toHaveBeenCalledTimes(2);
  const [near, far] = scene.children.add.mock.calls.map(([b]) => b as FireSmokeBatch);
  expect([near!.depth, far!.depth]).toEqual([12, 20]);
  const target = {
    state: { scissor: { box: [0, 0, 0, 0] } },
    beginDraw: vi.fn(), clear: vi.fn(), setStencil: vi.fn(), setColorWritemask: vi.fn(),
    setClearColor: vi.fn(), setBlendMode: vi.fn(),
  };
  const context = {
    width: 1920, height: 1080, camera: { alpha: 1, addToRenderList: vi.fn() }, getClone: () => target,
  };
  const poolStamp = { indices: 'quad' as string | null };
  const defaultVao = { indices: null as string | null };
  let bound = poolStamp;
  const calls: string[] = [];
  const renderer = {
    gl: {
      TRIANGLES: 4, FRAMEBUFFER_COMPLETE: 1,
      getExtension: (name: string) => name === 'OES_texture_half_float' ? { HALF_FLOAT_OES: 0x8d61 } : {},
      texImage2D: vi.fn(), texParameteri: vi.fn(), checkFramebufferStatus: () => 1,
    },
    glWrapper: {
      updateVAO: ({ vao }: { vao?: null }) => {
        expect(vao).toBeUndefined();
        bound = defaultVao;
      },
    },
    glTextureUnits: { bind: vi.fn() },
    renderNodes: { startStandAloneRender: () => calls.push('flush') },
    createIndexBuffer: () => {
      bound.indices = null;
      return {};
    },
    createTexture2D: vi.fn(() => ({ webGLTexture: {} })),
    createFramebuffer: vi.fn(() => ({})),
    blendModes: [],
    addBlendMode: vi.fn(),
    projectionMatrix: { val: [] },
    setProjectionMatrixFromDrawingContext: vi.fn(),
    drawElements: vi.fn((ctx: unknown, ..._args: unknown[]) => calls.push(ctx === target ? 'field' : 'body')),
  };
  const render = (batch: FireSmokeBatch) => batch.renderWebGL(
    renderer as unknown as Parameters<FireSmokeBatch['renderWebGL']>[0], batch,
    context as unknown as Parameters<FireSmokeBatch['renderWebGL']>[2]);
  render(near!);
  expect(quads).toBeGreaterThan(30);
  expect(calls).toEqual(['flush', 'field', 'body']);
  expect(renderer.drawElements.mock.calls[0]?.[4]).toBe(quads * 6);
  expect(renderer.drawElements.mock.calls[1]?.[4]).toBe(12);
  expect(upload.mock.calls).toEqual([[quads * 4 * SMOKE_PUFF_FLOATS * 4], [2 * 4 * SMOKE_BODY_FLOATS * 4]]);
  const body = buffers[1]!;
  expect(body[6]).toBeLessThan(body[4 * SMOKE_BODY_FLOATS + 4]!);
  expect(renderer.gl.texImage2D.mock.calls[0]?.slice(3, 8)).toEqual([640, 360, 0, undefined, 0x8d61]);

  render(far!);
  render(near!);
  expect(renderer.drawElements.mock.calls.map(call => call[0])).toEqual([target, context, target, context, target, context]);
  expect(renderer.createFramebuffer).toHaveBeenCalledTimes(1);
  expect(renderer.createTexture2D).toHaveBeenCalledTimes(2);
  expect(renderer.gl.texImage2D).toHaveBeenCalledTimes(1);
  expect(context.camera.addToRenderList.mock.calls).toEqual([[near], [far], [near]]);
  expect(poolStamp.indices).toBe('quad');

  // The last isolated puff must fit the old quad's pixel budget.
  const smoke = far!.entries[0]!.smoke;
  smoke.puffCount = 1;
  smoke.cooling = 0.1;
  render(far!);
  expect(renderer.drawElements.mock.calls.slice(6).map(call => call[0])).toEqual([context]);
  expect(renderer.drawElements.mock.calls[6]?.[4]).toBe(6);
  expect(renderer.createFramebuffer).toHaveBeenCalledTimes(1);
});

it('gives each depth a draw of its own, and takes an empty one again', () => {
  const scene = { children: { add: vi.fn() } };
  const fire = () => new FireSmokeDraw(scene as unknown as Phaser.Scene, newFireSmoke(() => 0.5));
  const made = () => scene.children.add.mock.calls.map(([b]) => b as FireSmokeBatch);
  const north = fire().show(10, 0, true), south = fire().show(20, 0, true);
  expect(made().map(b => [b.depth, b.visible, b.entries.length])).toEqual([[10, true, 1], [20, true, 1]]);
  // night: one depth over the dark for both
  north.show(90, 1, true);
  south.show(90, 1, true);
  const lit = made().filter(b => b.visible);
  expect(lit.map(b => [b.depth, b.entries.length])).toEqual([[90, 2]]);
  south.setVisible(false);
  expect(lit[0]!.entries).toEqual([north]);
  south.show(20, 0, true);
  expect(made()).toHaveLength(2);
  expect(made().map(b => b.depth).sort()).toEqual([20, 90]);
  north.destroy();
  south.destroy();
  expect(made().some(b => b.visible)).toBe(false);
});
