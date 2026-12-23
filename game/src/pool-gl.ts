/**
 * The night pool's own draws into its light map, inside the engine's frame and in the game's own WebGL2 context (track #1204): one buffer of rectangles, one instanced draw for
 * all of them, no uniform and no texture a rectangle, and nothing read back. It is the ground the lights, the bodies and the shadows are to be drawn on; today it draws flat
 * colour only, and only under `hold=poolgl`, where it lays the map's black in place of the engine's own fill: the same rectangle in the same colour, so the picture must not
 * differ by a pixel, and a draw that landed elsewhere, upside down or not at all would leave an earlier drawing's light on the ground.
 *
 * Every GL object is made through the engine's own makers, so the engine keeps its record of what is bound, and makes them again after a lost context. The draw runs through the
 * engine's `drawInstancedArrays` on a copy of the map's drawing context (its framebuffer, its viewport), after what the engine had batched is out.
 */
import Phaser from 'phaser';
import type { TexelBox } from './light-box';

/** One rectangle: x, y, w, h in texels of the target from its top left, then red, green, blue, alpha (0..1, the colour multiplied by the alpha). */
export const RECT_WORDS = 8;
const RECT_BYTES = RECT_WORDS * 4;

const VS = `#version 300 es
precision highp float;
uniform vec2 uSize;
in vec4 aRect;
in vec4 aColour;
out vec4 vColour;
void main() {
  vec2 p = aRect.xy + vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * aRect.zw;
  vColour = aColour;
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 oColour;
void main() { oColour = vColour; }`;

/**
 * `box` cut into `cols` x `rows` whole-texel tiles of one flat colour, written into `into` as rectangles: every texel of the box in one tile and no other, none outside it. Returns how
 * many it wrote (a side shorter than its count makes fewer).
 */
export function flatTiles(box: TexelBox, cols: number, rows: number, colour: readonly [number, number, number, number], into: Float32Array): number {
  let n = 0;
  for (let j = 0; j < rows; j++) {
    const y0 = Math.floor((box.h * j) / rows);
    const y1 = Math.floor((box.h * (j + 1)) / rows);
    if (y1 <= y0) continue;
    for (let i = 0; i < cols; i++) {
      const x0 = Math.floor((box.w * i) / cols);
      const x1 = Math.floor((box.w * (i + 1)) / cols);
      if (x1 <= x0) continue;
      const o = n * RECT_WORDS;
      into[o] = box.x + x0;
      into[o + 1] = box.y + y0;
      into[o + 2] = x1 - x0;
      into[o + 3] = y1 - y0;
      into[o + 4] = colour[0];
      into[o + 5] = colour[1];
      into[o + 6] = colour[2];
      into[o + 7] = colour[3];
      n++;
    }
  }
  return n;
}

type Wrappers = typeof Phaser.Renderer.WebGL.Wrappers;
type Program = InstanceType<Wrappers['WebGLProgramWrapper']>;
type Buffer = InstanceType<Wrappers['WebGLBufferWrapper']>;
type Vao = InstanceType<Wrappers['WebGLVAOWrapper']>;
type Context = Phaser.Renderer.WebGL.DrawingContext;

/** What this file asks of the engine's renderer (Phaser 4.2.1), named here so a change of the engine shows in one place. */
export interface PoolRenderer {
  gl: WebGL2RenderingContext;
  contextLost: boolean;
  renderNodes: { startStandAloneRender(): void };
  glVAOWrappers: Vao[];
  glWrapper: { updateVAO(state: { vao: null }): void };
  createProgram(vs: string, fs: string): Program;
  createVertexBuffer(data: ArrayBuffer, usage: number): Buffer;
  createVAO(program: Program, index: null, layouts: unknown[]): Vao;
  deleteProgram(p: Program): void;
  deleteBuffer(b: Buffer): void;
  drawInstancedArrays(context: Context, textures: unknown[], program: Program, vao: Vao, first: number, count: number, instances: number): void;
}

/** The renderer when the pool can draw in its context: WebGL2 (instances and GLSL ES 3.00 are core there); undefined leaves every draw to the engine, as before. */
export function poolRendererOf(renderer: unknown): PoolRenderer | undefined {
  const r = renderer as Partial<PoolRenderer> | undefined;
  if (!r?.gl || typeof WebGL2RenderingContext === 'undefined' || !(r.gl instanceof WebGL2RenderingContext)) return undefined;
  return typeof r.drawInstancedArrays === 'function' && typeof r.createVAO === 'function' && r.renderNodes ? (r as PoolRenderer) : undefined;
}

/** The most rectangles one draw takes. */
export const RECTS_MAX = 64;

export class PoolGl {
  private readonly r: PoolRenderer;
  private readonly program: Program;
  private readonly buffer: Buffer;
  private readonly vao: Vao;
  /** the next draw's rectangles: written by the caller, sent by `draw` */
  readonly rects: Float32Array;
  /** the map's drawing context as copied for these draws, and what it was copied from: copied again when the map is made at another size */
  private context?: Context;
  private of?: { framebuffer: unknown; w: number; h: number };

  constructor(r: PoolRenderer) {
    this.r = r;
    const data = new ArrayBuffer(RECTS_MAX * RECT_BYTES);
    this.rects = new Float32Array(data);
    this.program = r.createProgram(VS, FS);
    this.buffer = r.createVertexBuffer(data, r.gl.DYNAMIC_DRAW);
    const four = (name: string, offset: number) => ({ name, size: 4, type: r.gl.FLOAT, normalized: false, offset, bytes: 4, columns: 1 });
    this.vao = r.createVAO(this.program, null, [{ buffer: this.buffer, layout: { stride: RECT_BYTES, instanceDivisor: 1, layout: [four('aRect', 0), four('aColour', 16)] } }]);
  }

  /** Lays the first `n` of `rects` into `target`'s framebuffer, in their order, over what is there, `textures` bound (the program reads none: `hold=hollow` pays for the binds). False when nothing was drawn (the context is lost, or there is nothing to lay). */
  draw(target: Context, n: number, textures: readonly unknown[] = []): boolean {
    if (n <= 0 || n > RECTS_MAX || this.r.contextLost) return false;
    const framebuffer = target.framebuffer;
    if (!this.context || this.of?.framebuffer !== framebuffer || this.of.w !== target.width || this.of.h !== target.height) {
      this.context = target.getClone();
      this.context.setBlendMode(Phaser.BlendModes.NORMAL);
      // the whole target: a scissor box left by an earlier draw into it is not ours
      this.context.setScissorBox(0, 0, target.width, target.height);
      this.of = { framebuffer, w: target.width, h: target.height };
      this.program.setUniform('uSize', [target.width, target.height]);
    }
    this.r.renderNodes.startStandAloneRender();
    this.buffer.update(n * RECT_BYTES, 0);
    this.r.drawInstancedArrays(this.context, textures as unknown[], this.program, this.vao, 0, 4, n);
    return true;
  }

  destroy(): void {
    const k = this.r.glVAOWrappers.indexOf(this.vao);
    if (k >= 0) this.r.glVAOWrappers.splice(k, 1);
    // the engine's program turns attributes off on whatever vertex array is bound as it goes: none is, so no batch of the engine's loses its own
    this.r.glWrapper.updateVAO({ vao: null });
    this.vao.destroy();
    this.r.deleteBuffer(this.buffer);
    this.r.deleteProgram(this.program);
    this.context = undefined;
  }
}
