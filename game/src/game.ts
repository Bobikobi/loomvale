/**
 * The Phaser game: the engine and the scenes. Loaded after the title is on the screen (main.ts), so the engine's code is not
 * fetched or run before the title, and the world builds behind it (DECISIONS 2026-11-27).
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { reloadOnContextBack } from './context-back';
import { showStats, watchPerf, type Perf } from './perf';
import { gameObjectClasses, guardDepth } from './depth-guard';
import { trimRenderer } from './render-trim';
import { speakGlsl3 } from './glsl3';
import { guardStep } from './step-guard';
import { BootScene } from './scenes/boot';
import { RoomScene } from './scenes/room';
import { WorldScene } from './scenes/world';
import { canReduce, reduceFrame, reduceState } from './frame-reduce';
import { COUNTS } from './counters';
import { figureSmoothNow, kitSmoothNow, smoothKit } from './kit-smooth';
import { graphicsFault } from './ui/notice';
import { type FrameRule, FrameLoad, bindDeviceCanvas, deviceRatio, firstSize, figureSmoothWanted, frameNow, frameStraight, kitSmoothWanted, pixelRatio } from './view';

/**
 * The context attributes Phaser asks for its own WebGL context (WebGLRenderer's contextCreation), from this game's config: no `transparent`,
 * `pixelArt` (so no antialias), and Phaser's defaults for the rest. A WebGL2 context made here carries the very same ones, so the canvas is drawn as before.
 */
export const GL_ATTRS: WebGLContextAttributes = {
  alpha: false,
  desynchronized: false,
  depth: true,
  antialias: false,
  premultipliedAlpha: true,
  stencil: true,
  failIfMajorPerformanceCaveat: false,
  powerPreference: 'default',
  preserveDrawingBuffer: false,
};

/**
 * The game's GL context as WebGL2 (track #1204, the manager's ruling 18.12, B1): Phaser 4 takes a WebGL2 context it is given, its GLSL ES 1.00 shaders that take
 * derivatives said in 3.00 (glsl3.ts: the smooth pixel art's derivatives are core only there), and a WebGL2 context lets the night pool's body light draw in the game's own context with no read back. Undefined where the browser has
 * no WebGL2, or under `?gl=1` (WebGL 1 kept, for an A/B in one build): Phaser then makes its own WebGL 1 context, as before.
 */
function webgl2(query: string): { canvas: HTMLCanvasElement; context: WebGL2RenderingContext } | undefined {
  if (new URLSearchParams(query).get('gl') === '1') return undefined;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', GL_ATTRS);
  if (!context) return undefined;
  // a GLSL ES 1.00 shader that takes derivatives said in 3.00, where they are core (glsl3.ts)
  speakGlsl3(context);
  return { canvas, context };
}

export function startGame(perf: Perf, query: string): void {
  const first = firstSize();
  // before any game object is made: a depth write of the value already held queues no sort (depth-guard.ts); `?depthguard=off` leaves Phaser's own setter, for an A/B in one build
  app.depthGuard = guardDepth(Phaser.VERSION, gameObjectClasses(Phaser.GameObjects), new URLSearchParams(query).get('depthguard') === 'off');
  const gl2 = webgl2(query);
  const config: Phaser.Types.Core.GameConfig = {
    // never the Canvas renderer (AUTO would fall to it): the painted valley cannot be drawn there
    type: Phaser.WEBGL,
    // a WebGL2 context where the browser has one (its canvas made here, as Phaser would)
    ...(gl2 ? { canvas: gl2.canvas, context: gl2.context as unknown as CanvasRenderingContext2D } : {}),
    parent: 'game',
    pixelArt: true,
    roundPixels: true,
    backgroundColor: '#1b1a2e',
    banner: false,
    // the canvas takes the device's pixels (view.ts) instead of the window's CSS pixels
    scale: { mode: Phaser.Scale.NONE, width: first.w, height: first.h },
    scene: [BootScene, WorldScene, RoomScene],
  };
  let game: Phaser.Game;
  try {
    game = new Phaser.Game(config);
  } catch (e) {
    // the page's own probe passed and the engine's context still failed: the same words (ui/notice.ts)
    if (!graphicsFault(e)) throw e;
    console.error(e);
    app.ui.noGraphics();
    return;
  }
  // before the first frame is drawn (READY comes before the loop starts); `?trim=off` leaves Phaser's own batch untouched, for an A/B in one build
  game.events.once(Phaser.Core.Events.READY, () => {
    // READY comes before the loop takes the step: a frame that throws is caught from the first one (step-guard.ts)
    game.step = guardStep(game.step.bind(game), () => {
      game.loop.stop();
      app.ui.valleyBroke();
    });
    reloadOnContextBack(game.canvas, document, () => app.session, (go) => app.ui.whenWritten(go), () => location.reload(), () => app.ui.coverView());
    app.trim = trimRenderer(Phaser.VERSION, (game.renderer as unknown as { renderNodes?: Parameters<typeof trimRenderer>[1] }).renderNodes, new URLSearchParams(query).get('trim') === 'off');
  });
  app.perf = perf;
  app.game = game;
  app.frame = () => ({ rule: frameNow(), device: deviceRatio(), drawing: pixelRatio(), stage: reduceState(game), kitSmooth: kitSmoothNow(game), figureSmooth: figureSmoothNow(game) });
  watchPerf(game, perf, () => Boolean(app.session?.started));
  if (new URLSearchParams(query).get('stats') === '1') showStats(game, perf);
  // a painted land draws its frame by the screen's rule (view.ts frameRule): straight onto the canvas, or larger and reduced onto it (frame-reduce.ts)
  const painted = app.painted;
  // `?kitsmooth=1` samples the kit smooth at its seams where the frame is drawn straight at an uneven size (the 1080 card's F; nearest otherwise, the owner's S)
  const kitSmooth = new URLSearchParams(query).get('kitsmooth') === '1';
  const frame = painted && {
    artPx: (cssHeight: number, ratio: number) => (canReduce(game) ? painted.artPx(cssHeight, ratio) : 0),
    reduce: (g: Phaser.Game, canvas: { w: number; h: number }, rule: FrameRule) => {
      reduceFrame(g, canvas, rule);
      smoothKit(g, kitSmoothWanted(rule, kitSmooth), figureSmoothWanted(rule));
    },
  };
  // `?reduce=0`: straight at the screen's own p from the start (painted.ts directFrame)
  if (painted?.directFrame) frameStraight(true);
  // the reduction's shader needs the renderer's nodes, made at boot: a painted land binds the canvas at READY (before the loop's first frame)
  if (frame && !game.isRunning) game.events.once(Phaser.Core.Events.READY, () => bindDeviceCanvas(game, document.getElementById('game')!, frame));
  else bindDeviceCanvas(game, document.getElementById('game')!, frame || undefined);
  // the D frame's load fallback (view.ts FrameLoad): once the land has loaded, a median frame time past the budget tries the straight frame for a window, and keeps it only
  // if it is faster by the gate's 20%. `?reduce=1` holds D (the stills and the cost probes, on a machine whose load is not the game's)
  if (painted && new URLSearchParams(query).get('reduce') !== '1') {
    const load = new FrameLoad();
    let trial = '';
    game.events.on('poststep', (_time: number, delta: number) => {
      if (load.state === 'straight' || load.state === 'kept') return;
      if (load.state === 'watch' && (frameNow().branch !== 'D' || !painted.deferredDone())) return;
      // a phone tried at its screen's rate is still judged by the 60 frame: missing the faster rate is the trial's matter (screen-rate.ts), not a reason to drop D
      const hz = perf.device.fast ? 60 : perf.effective.frameCap || perf.device.refreshHz || 60;
      const step = load.push(delta, 1000 / hz);
      if (!step) return;
      if (step === 'try') {
        const r = frameNow();
        trial = `D (drawn at x${r.draw}) median ${load.dMedian.toFixed(1)} ms against ${(1000 / hz).toFixed(1)} ms: straight at x${Math.round((r.draw / r.scale) * 100) / 100}`;
        frameStraight(true);
        return;
      }
      COUNTS.frameSwitch = `${trial} median ${load.straightMedian.toFixed(1)} ms, ${step === 'stay' ? 'kept straight' : 'back to D'}`;
      if (step === 'back') frameStraight(false);
      console.info(`[frame] ${COUNTS.frameSwitch}`);
    });
  }
}
