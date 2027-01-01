import { expect, it, vi } from 'vitest';
import { FireSmokeBatch, FireSmokeDraw } from '../src/fire-smoke-draw';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { SMOKE_FLOATS, SMOKE_FS } from '../src/fire-smoke-shader';

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('phaser', () => ({
  default: {
    GameObjects: {
      Extern: class {
        visible = true;
        depth = 0;
        setVisible(visible: boolean) { this.visible = visible; }
        setDepth(depth: number) { this.depth = depth; }
      },
      GetCalcMatrix: () => ({ calc: { getX: (x: number) => x, getY: (_: number, y: number) => y } }),
    },
    Renderer: {
      WebGL: {
        Wrappers: {
          WebGLVertexBufferLayoutWrapper: class {
            buffer = { viewF32: new Float32Array(65536), update: upload };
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

it('submits several fires in one unbound draw, one upload and one texture', () => {
  const scene = { children: { add: vi.fn() } };
  let quads = 0;
  for (const x of [0, 50, 100]) {
    const smoke = newFireSmoke(() => 0.5);
    smoke.x = x;
    stepFireSmoke(smoke, 0, SMOKE_FULL);
    const draw = new FireSmokeDraw(scene as unknown as Phaser.Scene, smoke);
    draw.show(x + 12, 0.6, x !== 100);
    if (draw.visible) quads += smoke.puffCount;
  }
  expect(scene.children.add).toHaveBeenCalledTimes(1);
  const batch = scene.children.add.mock.calls[0]![0] as FireSmokeBatch;
  expect(batch.depth).toBe(12);
  const poolStamp = { indices: 'quad' as string | null };
  const defaultVao = { indices: null as string | null };
  let bound = poolStamp;
  const calls: string[] = [];
  const renderer = {
    gl: { TRIANGLES: 4 },
    glWrapper: {
      updateVAO: ({ vao }: { vao?: null }) => {
        expect(vao).toBeUndefined();
        bound = defaultVao;
      },
    },
    renderNodes: { startStandAloneRender: () => calls.push('flush') },
    createIndexBuffer: () => {
      calls.push('create indices');
      bound.indices = 'smoke';
      bound.indices = null;
      return {};
    },
    createTexture2D: vi.fn(() => ({})),
    projectionMatrix: { val: [] },
    setProjectionMatrixFromDrawingContext: vi.fn(),
    drawElements: vi.fn((..._args: unknown[]) => calls.push('draw smoke')),
  };
  const context = { camera: { alpha: 1, addToRenderList: vi.fn() } };
  const render = batch.renderWebGL;
  render(renderer as unknown as Parameters<typeof render>[0], batch, context as unknown as Parameters<typeof render>[2]);
  expect(quads).toBeGreaterThan(30);
  expect(calls).toEqual(['flush', 'create indices', 'draw smoke']);
  expect(renderer.createTexture2D).toHaveBeenCalledTimes(1);
  expect(renderer.drawElements.mock.calls[0]?.[4]).toBe(quads * 6);
  expect(upload).toHaveBeenCalledExactlyOnceWith(quads * 4 * SMOKE_FLOATS * 4);
  expect(SMOKE_FS.match(/texture2D\(/g)).toHaveLength(1);
  expect(context.camera.addToRenderList).toHaveBeenCalledWith(batch);
  expect(poolStamp.indices).toBe('quad');
});
