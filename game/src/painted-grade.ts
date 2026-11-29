/**
 * The grade: one colour pass over the whole frame (valley step F3, public #1030). The numbers and the maths are in grade-shader.ts; this file is the camera's filter and its registration, the
 * shape of painted-grass.ts. It is a camera filter (`camera.filters.external`), so it grades what the scene drew, the cast and the kit objects with the land, and the interface (DOM) is not in it.
 *
 * The town's lights and the evening's mist ride in the same pass (town-light.ts): they are drawn from the hour and the camera each frame, the pass runs for them where the colour grade is off (the night).
 *
 * `active` is off whenever the row's `k` is 0 and there is no light or mist to draw (every hour no row grades, by day and by night alike): the pass is then not run at all, which is both the exact engine colour and no cost. `hold=grade` takes it off
 * for a measure or a still of the engine's own colour (stage b fits from stills taken with it).
 */
import * as Phaser from 'phaser';

import { GRADE_FS, GRADE_POOL, type GradeRow, IDENTITY_GRADE, isIdentity } from './grade-shader';
import { MAX_LAMPS, MAX_WINDOWS, NO_TOWN, type TownFrame, townDraws } from './town-light';

export { GRADE_FS } from './grade-shader';

type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;

/** The camera's pass: the grade now and where the figure stands in the frame (0..1, y down) and the frame's width over its height. */
export class GradePass extends Phaser.Filters.Controller {
  grade: GradeRow = IDENTITY_GRADE;
  fig: [number, number] = [0.5, 0.5];
  aspect = 16 / 9;
  town: TownFrame = NO_TOWN;
  /** the mist's drift clock, seconds */
  time = 0;
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, 'FilterGrade');
    this.active = false;
  }

  /** Sets the grade of the frame about to be drawn; an identity grade takes the pass off. */
  set(g: GradeRow, figX: number, figY: number, aspect: number, town: TownFrame = NO_TOWN, time = 0): void {
    this.grade = g;
    this.fig = [figX, figY];
    this.aspect = aspect;
    this.town = town;
    this.time = time;
    this.active = !isIdentity(g) || townDraws(town);
  }
}

/** Registers the pass with the renderer, once. False on a renderer without WebGL filters. */
export function installGrade(game: Phaser.Game): boolean {
  const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  const nodes = renderer.renderNodes as Manager | undefined;
  if (!nodes || renderer.type !== Phaser.WEBGL) return false;
  const Base = Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader;
  const has = (nodes as unknown as { _nodeConstructors: Record<string, unknown> })._nodeConstructors['FilterGrade'] !== undefined;
  if (!has) {
    nodes.addNodeConstructor(
      'FilterGrade',
      class extends Base {
        constructor(manager: Manager) {
          super('FilterGrade', manager, undefined, GRADE_FS);
        }
        override setupUniforms(c: GradePass): void {
          const p = this.programManager;
          const g = c.grade;
          // GLSL's mat3 is column by column: the row-major matrix is sent transposed
          const m = g.mat;
          p.setUniform('uMat', [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]);
          p.setUniform('uCurve', [g.gamma, g.contrast, g.sat, g.k]);
          p.setUniform('uShadow', [...g.shadow]);
          p.setUniform('uLight', [...g.light]);
          p.setUniform('uFig', [c.fig[0], c.fig[1], g.pool, c.aspect]);
          const t = c.town;
          p.setUniform('uTown', [t.lampLevel, t.windowLevel, t.artH, t.haloRadius]);
          p.setUniform('uLampGain', [...t.lampGain]);
          p.setUniform('uHaloGain', [...t.haloGain]);
          p.setUniform('uGlass', [...t.glass, t.glassR]);
          p.setUniform('uWinCol', [...t.windowColour, t.bars]);
          p.setUniform('uMist', [t.mist, t.mistClear, t.mistFull, t.mistDrift]);
          p.setUniform('uMistCol', [...t.mistColour, c.time]);
          for (let i = 0; i < MAX_LAMPS; i++) p.setUniform(`uLamp${i}`, t.lamps[i] ?? [0, 0, 0, 1]);
          for (let i = 0; i < MAX_WINDOWS; i++) p.setUniform(`uWin${i}`, t.windows[i] ?? [0, 0, 0, 0]);
        }
      } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
    );
  }
  return true;
}

export { GRADE_POOL };
