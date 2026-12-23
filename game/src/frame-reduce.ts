/**
 * The D frame (the owner's pick of 06.12 11:12, hub card camera-scale-0612; the rule is view.ts frameRule): where the screen has fewer device pixels than the frame drawn at a
 * whole 4 per art pixel needs, the engine draws the whole frame at that size into a target of its own and this stage reduces it onto the canvas by area. Every drawing
 * pixel is weighed by the share of the canvas pixel it covers, in the stored colour (as the card's still was made), so no row or column is dropped and an edge comes out a
 * little soft. The stage runs once a frame, after every camera of every scene is drawn (the renderer's POST_RENDER): the grade, the cloud shade, the fog and the dark frame
 * are drawn once, at the drawing's size, before it; the reduction draws nothing of its own but the reduced picture.
 *
 * How: the engine's size (Phaser's game size) is the drawing's, so the cameras, the pointer and the page's overlays read the drawing as they read the canvas before; the
 * renderer's base drawing context is swapped for a framebuffer of the drawing's size, the canvas keeps the device's pixels, and the reduction is one full-canvas shader pass
 * from the framebuffer into the canvas's own context. Under B nothing here is in the path: the base context is the canvas, as before.
 */
import * as Phaser from 'phaser';
import { REDUCE_FS } from './frame-reduce-math';
import type { FrameRule } from './view';

type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;
type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Context = Phaser.Renderer.WebGL.DrawingContext;

const NODE = 'FrameReduce';
const NO_PAD = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };

/** What the pass's uniforms read: the drawing's size, the canvas's, and whether the drawing's rows are stored bottom-up. */
interface Pass {
  src: [number, number];
  dst: [number, number];
  flip: number;
}

/** The stage of one game: the canvas's own context, the drawing's framebuffer, and the pass. Made once, on the first D frame. */
class Stage {
  readonly canvasCtx: Context;
  drawCtx: Context | undefined;
  /** the drawing's framebuffer stores its rows bottom-up (the GL way), so the pass reads them turned: measured on the card's spot, 06.12 (unturned, the D still came out upside down) */
  readonly pass: Pass = { src: [1, 1], dst: [1, 1], flip: 1 };
  on = false;
  /** frames reduced, for the frame counters and the tests */
  frames = 0;

  constructor(
    readonly game: Phaser.Game,
    readonly renderer: Renderer,
  ) {
    this.canvasCtx = renderer.baseDrawingContext;
    renderer.on(Phaser.Renderer.Events.POST_RENDER, this.reduce, this);
  }

  private node(): Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
    return (this.renderer.renderNodes as Manager).getNode(NODE) as Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader;
  }

  /** Sizes the stage to a canvas and a rule: under D the drawing's framebuffer is the renderer's base context, under B the canvas is, as before. */
  set(canvas: { w: number; h: number }, rule: FrameRule): void {
    const r = this.renderer;
    const el = this.game.canvas;
    if (rule.branch === 'D') {
      const w = this.game.scale.width;
      const h = this.game.scale.height;
      if (!this.drawCtx) this.drawCtx = new Phaser.Renderer.WebGL.DrawingContext(r, { width: w, height: h, autoClear: true });
      else if (this.drawCtx.width !== w || this.drawCtx.height !== h) this.drawCtx.resize(w, h);
      // the engine set the canvas to its own (the drawing's) size: the canvas keeps the device's pixels
      if (el.width !== canvas.w) el.width = canvas.w;
      if (el.height !== canvas.h) el.height = canvas.h;
      this.canvasCtx.resize(canvas.w, canvas.h);
      this.canvasCtx.setAutoClear(false, false, false);
      (r as { drawingBufferHeight: number }).drawingBufferHeight = r.gl.drawingBufferHeight;
      r.baseDrawingContext = this.drawCtx;
      this.pass.src = [w, h];
      this.pass.dst = [canvas.w, canvas.h];
      this.on = true;
    } else if (this.on) {
      r.baseDrawingContext = this.canvasCtx;
      this.canvasCtx.resize(this.game.scale.width, this.game.scale.height);
      this.canvasCtx.setAutoClear(true, true, true);
      this.on = false;
    }
  }

  /** After every camera is drawn: the drawing reduced onto the canvas. */
  private reduce(): void {
    if (!this.on || !this.drawCtx) return;
    this.node().run(this.pass as never, this.drawCtx, this.canvasCtx, NO_PAD as never);
    this.frames++;
  }
}

const stages = new WeakMap<Phaser.Game, Stage>();

/** Registers the pass with the renderer, once. False on a renderer without WebGL. */
function install(game: Phaser.Game): boolean {
  const renderer = game.renderer as Renderer | undefined;
  const nodes = renderer?.renderNodes as Manager | undefined;
  if (!renderer || !nodes || renderer.type !== Phaser.WEBGL) return false;
  const has = (nodes as unknown as { _nodeConstructors: Record<string, unknown> })._nodeConstructors[NODE] !== undefined;
  if (!has) {
    const Base = Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader;
    nodes.addNodeConstructor(
      NODE,
      class extends Base {
        constructor(manager: Manager) {
          super(NODE, manager, undefined, REDUCE_FS);
        }
        override setupUniforms(controller: Phaser.Filters.Controller): void {
          const c = controller as unknown as Pass;
          const p = this.programManager;
          p.setUniform('uSrc', c.src);
          p.setUniform('uDst', c.dst);
          p.setUniform('uFlip', c.flip);
        }
      } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
    );
  }
  return true;
}

/** Whether the game can draw D: WebGL, and the renderer is up. A renderer that cannot is drawn as B at its own zoom (the frame rule asks for nothing then). */
export function canReduce(game: Phaser.Game): boolean {
  return (game.renderer as Renderer | undefined)?.type === Phaser.WEBGL;
}

/** Sizes the game's reduction to the canvas and the rule (view.ts bindDeviceCanvas calls it on every resize). `flip` is on: the framebuffer's rows are stored bottom-up. */
export function reduceFrame(game: Phaser.Game, canvas: { w: number; h: number }, rule: FrameRule): void {
  let stage = stages.get(game);
  if (!stage) {
    if (rule.branch !== 'D' || !install(game)) return;
    stage = new Stage(game, game.renderer as Renderer);
    stages.set(game, stage);
  }
  stage.set(canvas, rule);
}

/** The stage's state, for the frame counters and the browser tests: whether D is on, the two sizes, the frames reduced. */
export function reduceState(game: Phaser.Game): { on: boolean; src: [number, number]; dst: [number, number]; frames: number; flip: number } | undefined {
  const s = stages.get(game);
  return s && { on: s.on, src: s.pass.src, dst: s.pass.dst, frames: s.frames, flip: s.pass.flip };
}

/** Sets whether the drawing's rows are read bottom-up (a renderer that stores its framebuffers the other way). */
export function setReduceFlip(game: Phaser.Game, flip: boolean): void {
  const s = stages.get(game);
  if (s) s.pass.flip = flip ? 1 : 0;
}
