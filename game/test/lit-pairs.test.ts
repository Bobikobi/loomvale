import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { holdOf, NO_LIT_PAIRS } from '../src/hold-levers';
import { installLitPairs, type LitPairsNodes } from '../src/lit-pairs';
import { TRIMMED_FOR, trimRenderer } from '../src/render-trim';

const require = createRequire(new URL('../package.json', import.meta.url));
vi.stubGlobal('window', {});
vi.stubGlobal('document', { documentElement: {} });
vi.stubGlobal('importScripts', () => {});
const Phaser = require('phaser') as typeof import('phaser');
vi.unstubAllGlobals();

const webgl = Phaser.Renderer.WebGL;
const nearest = 0x2600;

function texture(name: string) {
  return {
    name, webGLTexture: { name }, batchUnit: -1, width: 16, height: 16, minFilter: nearest, magFilter: nearest,
    destroy() { Object.assign(this, { webGLTexture: null }); },
  };
}

interface Program {
  litPairs: boolean;
  compiling: boolean;
  uniforms: Map<string, number | ArrayLike<number>>;
  setUniform(name: string, value: number | ArrayLike<number>): void;
}

function fakeRenderer(units = 8, hardwareUnits = units) {
  const draws: { textures: string[]; vertices: number[][]; uniforms: Map<string, number | number[]>; pairs: boolean; camera: number; blendMode: number }[] = [];
  const reads = vi.fn(() => hardwareUnits);
  const gl = {
    getParameter: reads, MAX_TEXTURE_IMAGE_UNITS: 0x8872, NEAREST: nearest, LINEAR: 0x2601,
    TEXTURE_2D: 0x0de1, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, TRIANGLE_STRIP: 5,
    bindTexture: vi.fn(), createTexture: () => ({}), texImage2D() {},
  };
  const renderer = Object.assign(new EventEmitter(), {
    gl, maxTextures: units, normalTexture: texture('flat'), contextLost: false,
    game: { config: { smoothPixelArt: false, selfShadow: false, skipUnreadyShaders: false } },
    config: { maxLights: 10, batchSize: 32 }, width: 800, height: 600,
    textureUnitIndices: Array.from({ length: units }, (_, unit) => unit),
    shaderSetters: { constants: { [gl.FLOAT]: { size: 1, bytes: 4 }, [gl.UNSIGNED_BYTE]: { size: 1, bytes: 1 } } },
    glWrapper: { updateVAO() {}, updateBindingsActiveTexture() {} },
    createIndexBuffer: () => ({}),
    createVertexBuffer(data: ArrayBuffer) {
      return { viewF32: new Float32Array(data), viewU32: new Uint32Array(data), update: vi.fn() };
    },
    createProgram: vi.fn((vertex: string): Program => ({
      litPairs: vertex.includes('uLitPairRotations'), compiling: false, uniforms: new Map(),
      setUniform(name, value) { this.uniforms.set(name, value); },
    })),
    createVAO: () => ({}),
    projectionMatrix: new Phaser.Math.Matrix4(),
    setProjectionMatrixFromDrawingContext() {},
    drawElements(context: { camera: { x: number }; blendMode: number }, textures: ReturnType<typeof texture>[], program: Program, _vao: unknown, count: number, offset: number) {
      textureUnits.bindUnits(textures);
      const buffer = quad.vertexBufferLayout.buffer;
      const start = offset / 12 * 28;
      const vertices = Array.from({ length: count / 6 * 4 }, (_, i) => {
        const pos = start + i * 7;
        return [...buffer.viewF32.subarray(pos, pos + 5), ...buffer.viewU32.subarray(pos + 5, pos + 7)];
      });
      const uniforms = new Map(Array.from(program.uniforms, ([name, value]) => [name, typeof value === 'number' ? value : Array.from(value)]));
      draws.push({ textures: textures.map((t) => t.webGLTexture.name), vertices, uniforms, pairs: program.litPairs, camera: context.camera.x, blendMode: context.blendMode });
    },
  });
  const asRenderer = renderer as unknown as Phaser.Renderer.WebGL.WebGLRenderer;
  const textureUnits = new webgl.Wrappers.WebGLTextureUnitsWrapper(asRenderer);
  Object.assign(renderer, { glTextureUnits: textureUnits, shaderProgramFactory: new webgl.ShaderProgramFactory(asRenderer) });

  // The real quad node, submitter, program manager and texture-unit wrapper use a fake drawing surface.
  const nodes = Object.assign(new EventEmitter(), {
    renderer, maxParallelTextureUnits: units,
    currentBatchNode: null as typeof quad | null, context: undefined as unknown,
    getNode: (name: string) => name === 'BatchHandlerQuad' ? quad : name === 'SubmitterQuad' ? submitter : null,
    setCurrentBatchNode(node: typeof quad, context: unknown) {
      if (this.currentBatchNode !== node) this.finishBatch();
      this.currentBatchNode = node;
      this.context = context;
    },
    finishBatch() {
      this.currentBatchNode?.run(this.context as Phaser.Renderer.WebGL.DrawingContext);
      this.currentBatchNode = null;
    },
  });
  const manager = nodes as unknown as ConstructorParameters<typeof webgl.RenderNodes.BatchHandlerQuad>[0];
  const quad = new webgl.RenderNodes.BatchHandlerQuad(manager);
  const submitter = new webgl.RenderNodes.SubmitterQuad(manager);
  const hooks = nodes as unknown as LitPairsNodes & NonNullable<Parameters<typeof trimRenderer>[1]>;
  const light = { light: { x: 10, y: 20, z: 1, radius: 5, intensity: 1, color: { r: 1, g: 1, b: 1 }, scrollFactorX: 1, scrollFactorY: 1 } };
  const lights = {
    active: true, ambientColor: { r: 1, g: 1, b: 1 }, count: 0,
    getLights() { return Array.from({ length: this.count }, () => light); },
  };
  Object.assign(renderer, { renderNodes: nodes });
  const context = (x: number, alphaStrategy: string | number = 'keep') => ({
    renderer, width: 800, height: 600, alphaStrategy, autoClear: 0, blendMode: 0,
    camera: { x, y: 0, rotation: x * 0.01, zoom: 1, scrollX: 0, scrollY: 0, matrixCombined: new Phaser.GameObjects.Components.TransformMatrix(), scene: { sys: { lights } } },
    use: webgl.DrawingContext.prototype.use,
    release: webgl.DrawingContext.prototype.release,
    setBlendMode(blendMode: number) { this.blendMode = blendMode; },
    getClone() { return { ...this }; },
  });
  const first = context(0);
  function send(
    id: number, colour: ReturnType<typeof texture>, relief?: ReturnType<typeof texture>,
    { where = first, key = 'painted:objects@0,0', rotation = 0, flip = false, lit = true, smooth = false, selfShadow = false } = {},
  ): void {
    const object = {
      texture: { key, dataSource: relief ? [{ glTexture: relief }] : [], smoothPixelArt: smooth },
      frame: { sourceIndex: 0 }, rotation, lighting: lit,
      scene: { sys: { game: renderer.game } }, selfShadow: { enabled: selfShadow, penumbra: 0.1, diffuseFlatThreshold: 0.5 },
      customRenderNodes: {}, defaultRenderNodes: { BatchHandler: quad },
    };
    const texturer = { frame: { source: { glTexture: colour } }, uvSource: { u0: flip ? 0.75 : 0.25, v0: 0.25, u1: flip ? 0.25 : 0.75, v1: 0.75 } };
    const transformer = { quad: [id, 2, id - 0.5, 4, id + 3, 5, id + 2.5, 3] };
    const tinter = { tintEffect: 2, tintTopLeft: 0xff7f8e9d, tintBottomLeft: 0xf0abcdef, tintTopRight: 0xfedcba98, tintBottomRight: 0x12abcdef, tint2TopLeft: 0xabcdef, tint2BottomLeft: 0xdcba98, tint2TopRight: 0x123456, tint2BottomRight: 0x789abc };
    Reflect.apply(submitter.run, submitter, [where, object, null, null, texturer, transformer, tinter]);
  }
  return { nodes, quad, hooks, gl, reads, renderer, textureUnits, draws, context, send, lights, manager };
}

describe('painted lit pairs', () => {
  it('pins the installed Phaser version', () => expect(Phaser.VERSION).toBe(TRIMMED_FOR));

  it('turns alternating sheet draws into one draw and preserves vertex order, UVs, tint and exact float32 rotations', () => {
    const a = texture('a'), b = texture('b'), n = texture('relief'), other = texture('other relief');
    const render = (on: boolean) => {
      const f = fakeRenderer();
      trimRenderer(Phaser.VERSION, f.hooks);
      installLitPairs(Phaser.VERSION, f.hooks, !on);
      f.send(1, a, n, { rotation: -0.73, flip: true });
      f.send(2, b, n, { rotation: 1.51 });
      f.send(3, a, other, { rotation: 0 });
      f.send(4, a, n, { rotation: 0.1, flip: true });
      f.send(5, b, n, { rotation: 1.51 });
      f.nodes.finishBatch();
      return f.draws;
    };
    const stock = render(false);
    const paired = render(true);
    expect(stock).toHaveLength(5);
    expect(paired).toHaveLength(1);
    expect(paired[0]!.textures).toEqual(['a', 'relief', 'b', 'relief', 'a', 'other relief', 'a', 'relief']);
    const rotations = paired[0]!.uniforms.get('uLitPairRotations[0]') as number[];
    expect(paired[0]!.vertices.map(([x, y, u, v, slot, ...tint]) => [x, y, u, v, rotations[slot!], ...tint])).toEqual(stock.flatMap((d) => d.vertices));
  });

  it('breaks at missing relief, unlit quads and the ground, wall and water sheets', () => {
    const f = fakeRenderer();
    const trim = trimRenderer(Phaser.VERSION, f.hooks);
    installLitPairs(Phaser.VERSION, f.hooks);
    const a = texture('a'), b = texture('b'), n = texture('relief');
    f.send(1, a, n);
    f.send(2, b);
    f.send(3, b, n);
    f.send(4, b, n, { lit: false });
    f.send(5, a, n);
    f.send(6, b, n, { key: 'painted:ground@0,0' });
    f.send(7, a, n, { key: 'painted:walls@0,0' });
    f.send(8, b, n, { key: 'painted:water-bed' });
    f.nodes.finishBatch();
    expect(f.draws.map((d) => d.pairs)).toEqual([true, false, true, false, true, false, false, false]);
    expect(f.draws[1]!.textures).toEqual(['b', 'flat']);
    expect(trim.finalizeSkipped).toBeGreaterThan(0);
    expect(trim.suiteSkipped).toBeGreaterThan(0);
    expect(trim.applySkipped).toBeGreaterThan(0);
  });

  it('uses the current light count and camera uniforms across filter, mask and camera boundaries', () => {
    const f = fakeRenderer();
    trimRenderer(Phaser.VERSION, f.hooks);
    installLitPairs(Phaser.VERSION, f.hooks);
    const colour = texture('colour'), n = texture('relief');
    f.lights.count = 1;
    f.send(1, colour, n);
    const offscreen = f.context(4);
    offscreen.use();
    f.lights.count = 2;
    f.send(2, colour, n, { where: offscreen });
    offscreen.release();
    const mask = f.context(4, 0.5);
    mask.use();
    f.send(3, colour, n, { where: mask });
    mask.release();
    f.lights.count = 0;
    const secondCamera = f.context(9);
    secondCamera.use();
    f.send(4, colour, n, { where: secondCamera });
    f.nodes.finishBatch();
    expect(f.draws.map((d) => [d.camera, d.uniforms.get('uLightCount'), d.pairs])).toEqual([[0, 1, true], [4, 2, true], [4, 2, false], [9, 0, true]]);
    expect(f.draws.map((d) => d.uniforms.get('uCamera'))).toEqual([[0, 0, 0, 1], [4, 0, 0.04, 1], [4, 0, 0.04, 1], [9, 0, 0.09, 1]]);
  });

  it('keeps the display-list blend breaks between eligible pieces', () => {
    const f = fakeRenderer();
    installLitPairs(Phaser.VERSION, f.hooks);
    const list = new webgl.RenderNodes.ListCompositor(f.manager);
    const a = texture('a'), b = texture('b'), n = texture('relief');
    const children = [0, 1, 1, 0].map((blendMode, i) => ({
      blendMode,
      renderWebGLStep(_renderer: unknown, _child: unknown, where: ReturnType<typeof f.context>) {
        f.send(i, i % 2 ? b : a, n, { where });
      },
    }));
    Reflect.apply(list.run, list, [f.context(0), children, null, 0]);
    f.nodes.finishBatch();
    expect(f.draws.map((d) => [d.blendMode, d.vertices.length])).toEqual([[0, 4], [1, 8], [0, 4]]);
  });

  it('flushes a pending entry before destroying its texture and invalidates cached bindings before replacement', () => {
    const f = fakeRenderer();
    installLitPairs(Phaser.VERSION, f.hooks);
    const a = texture('a'), b = texture('b'), n = texture('relief');
    f.send(1, a, n);
    f.send(2, b, n);
    a.destroy();
    expect(f.draws[0]!.textures).toEqual(['a', 'relief', 'b', 'relief']);
    expect(f.textureUnits.units[0]).toBeNull();
    expect(f.textureUnits.units[2]).toBe(b);
    n.destroy();
    expect(f.textureUnits.units[1]).toBeNull();
    expect(f.textureUnits.units[3]).toBeNull();
    f.send(3, texture('new a'), texture('new relief'));
    f.nodes.finishBatch();
    expect(f.draws[1]!.textures).toEqual(['new a', 'new relief']);
    expect(f.gl.bindTexture).toHaveBeenCalledWith(f.gl.TEXTURE_2D, { name: 'new a' });
  });

  it('drops work from the lost context and uses the restored texture wrappers and current uniforms', () => {
    const f = fakeRenderer();
    trimRenderer(Phaser.VERSION, f.hooks);
    installLitPairs(Phaser.VERSION, f.hooks);
    const a = texture('a'), b = texture('b'), n = texture('relief');
    f.send(1, a, n);
    f.nodes.finishBatch();
    f.send(2, b, n);
    f.renderer.contextLost = true;
    f.renderer.emit('losewebgl');

    // Phaser recreates the wrapped program and VAO and resets texture-unit bindings on restore.
    f.textureUnits.init();
    b.webGLTexture = { name: 'restored b' };
    n.webGLTexture = { name: 'restored relief' };
    f.renderer.contextLost = false;
    f.lights.count = 1;
    f.send(3, b, n, { rotation: 0.25 });
    f.nodes.finishBatch();
    expect(f.draws.map((d) => d.textures)).toEqual([['a', 'relief'], ['restored b', 'restored relief']]);
    expect(f.draws[1]!.vertices[1]![0]).toBe(3);
    expect(f.draws[1]!.uniforms.get('uLightCount')).toBe(1);
    expect(f.draws[1]!.uniforms.get('uLitPairSamplers[0]')).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  });

  it('reads the fragment-unit limit once, caps by usable units, and starts a new draw when slots fill', () => {
    const f = fakeRenderer(16, 5);
    const state = installLitPairs(Phaser.VERSION, f.hooks);
    expect(state.capacity).toBe(2);
    const n = texture('relief');
    f.send(1, texture('a'), n);
    f.send(2, texture('b'), n);
    f.send(3, texture('c'), n);
    f.nodes.finishBatch();
    expect(f.draws.map((d) => d.textures)).toEqual([['a', 'relief', 'b', 'relief'], ['c', 'relief']]);
    expect(f.reads).toHaveBeenCalledExactlyOnceWith(f.gl.MAX_TEXTURE_IMAGE_UNITS);
    expect(installLitPairs(Phaser.VERSION, fakeRenderer(2, 16).hooks).capacity).toBe(0);
  });

  it('keeps smooth, self-shadowing and mipmapped pieces on their stock shaders', () => {
    const f = fakeRenderer();
    installLitPairs(Phaser.VERSION, f.hooks);
    const a = texture('a'), n = texture('relief'), mip = texture('mipmapped');
    mip.minFilter = 0x2700;
    f.send(1, a, n, { smooth: true });
    f.send(2, a, n, { selfShadow: true });
    f.send(3, mip, n);
    f.send(4, a, n);
    f.nodes.finishBatch();
    expect(f.draws.map((d) => d.pairs)).toEqual([false, false, false, true]);
  });

  it('honours the hold lever, live switch, engine version and hook guards', () => {
    const f = fakeRenderer();
    const a = texture('a'), n = texture('relief');
    expect(installLitPairs('4.2.2', f.hooks).capacity).toBe(0);
    expect(installLitPairs(Phaser.VERSION, { ...f.hooks, getNode: () => null }).capacity).toBe(0);
    const state = installLitPairs(Phaser.VERSION, f.hooks, holdOf('?hold=noground,nolitpairs').has(NO_LIT_PAIRS));
    expect(f.renderer.createProgram).not.toHaveBeenCalled();
    f.send(1, a, n);
    state.on = true;
    f.send(2, a, n);
    state.on = false;
    f.send(3, a, n);
    f.nodes.finishBatch();
    expect(f.draws.map((d) => d.pairs)).toEqual([false, true, false]);
  });

  it('uses the stock vertices and program when the pair shader fails to link', () => {
    const f = fakeRenderer();
    f.renderer.createProgram.mockImplementationOnce(() => { throw new Error('link failed'); });
    const state = installLitPairs(Phaser.VERSION, f.hooks);
    const n = texture('relief');
    f.send(1, texture('a'), n, { rotation: 0.25 });
    f.send(2, texture('b'), n);
    f.nodes.finishBatch();
    expect(state.why).toContain('link failed');
    expect(f.draws.map((d) => [d.pairs, d.vertices[0]![4]])).toEqual([[false, 0.25], [false, 0]]);
  });
});
