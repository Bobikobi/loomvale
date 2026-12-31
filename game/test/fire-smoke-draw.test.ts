import { expect, it, vi } from 'vitest';
import { FireSmokeStrip } from '../src/fire-smoke-draw';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';

vi.mock('phaser', () => ({
  default: {
    GameObjects: {
      Extern: class {},
      GetCalcMatrix: () => ({ calc: { getX: (x: number) => x, getY: (_: number, y: number) => y } }),
    },
    Renderer: {
      WebGL: {
        Wrappers: {
          WebGLVertexBufferLayoutWrapper: class {
            buffer = { viewF32: new Float32Array(SMOKE_FULL * 18), update: vi.fn() };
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

it('draws unbound without replacing the preceding stamp VAO’s index buffer', () => {
  const smoke = newFireSmoke(() => 0.5);
  stepFireSmoke(smoke, 0, SMOKE_FULL);
  const strip = new FireSmokeStrip({ children: { add: vi.fn() } } as unknown as Phaser.Scene, smoke);
  const poolStamp = { indices: 'quad' as string | null };
  const defaultVao = { indices: null as string | null };
  let bound = poolStamp;
  const calls: string[] = [];
  const renderer = {
    gl: { TRIANGLE_STRIP: 5 },
    glWrapper: {
      updateVAO: ({ vao }: { vao?: null }) => {
        expect(vao).toBeUndefined();
        bound = defaultVao;
      },
    },
    renderNodes: { startStandAloneRender: () => calls.push('flush') },
    createIndexBuffer: () => {
      calls.push('create indices');
      // WebGLBufferWrapper binds, uploads and unbinds within the active VAO.
      bound.indices = 'strip';
      bound.indices = null;
      return {};
    },
    createTexture2D: () => ({}),
    projectionMatrix: { val: [] },
    setProjectionMatrixFromDrawingContext: vi.fn(),
    drawElements: () => calls.push('draw smoke'),
  };
  const context = { camera: { alpha: 1, addToRenderList: vi.fn() } };
  const render = strip.renderWebGL;
  render(renderer as unknown as Parameters<typeof render>[0], strip, context as unknown as Parameters<typeof render>[2]);
  expect(calls).toEqual(['flush', 'create indices', 'draw smoke']);
  expect(context.camera.addToRenderList).toHaveBeenCalledWith(strip);
  expect(poolStamp.indices).toBe('quad');
});
