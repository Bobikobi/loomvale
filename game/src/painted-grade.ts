/**
 * The grade: one colour pass over the whole frame (valley step F3, public #1030). The numbers and the maths are in grade-shader.ts; this file is the camera's filter and its registration, the
 * shape of grass-shader.ts. It is a camera filter (`camera.filters.external`), so it grades what the scene drew, the cast and the kit objects with the land, and the interface (DOM) is not in it.
 *
 * The pass rests when the row's `k` and the lightning lift are both zero. `hold=grade` removes the hour's colour correction for a measure or still.
 */
import * as Phaser from 'phaser';

import { GRADE_FS, GRADE_POOL, type GradeRow, IDENTITY_GRADE, isIdentity } from './grade-shader';

export { GRADE_FS } from './grade-shader';

type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;

/** The camera's pass: the grade now and where the figure stands in the frame (0..1, y down) and the frame's width over its height. */
export class GradePass extends Phaser.Filters.Controller {
  grade: GradeRow = IDENTITY_GRADE;
  fig: [number, number] = [0.5, 0.5];
  aspect = 16 / 9;
  flash = 0;
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, 'FilterGrade');
    this.active = false;
  }

  /** Sets the grade of the frame about to be drawn; an identity grade takes the pass off. */
  set(g: GradeRow, figX: number, figY: number, aspect: number): void {
    this.grade = g;
    this.fig = [figX, figY];
    this.aspect = aspect;
    this.active = !isIdentity(g) || this.flash > 0;
  }

  setFlash(lift: number): void {
    this.flash = lift;
    this.active = !isIdentity(this.grade) || lift > 0;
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
          p.setUniform('uFlash', c.flash);
          p.setUniform('uFig', [c.fig[0], c.fig[1], g.pool, c.aspect]);
          // the secondary: the shifts in radians and a flag (off when every band is neutral, so the shader skips it), then each band's gain less one
          const on = g.hue.some((h) => h !== 0) || g.chroma.some((x) => x !== 1);
          p.setUniform('uSecA', [(g.hue[0]! * Math.PI) / 180, (g.hue[1]! * Math.PI) / 180, (g.hue[2]! * Math.PI) / 180, on ? 1 : 0]);
          p.setUniform('uSecB', [g.chroma[0]! - 1, g.chroma[1]! - 1, g.chroma[2]! - 1]);
          // the water's band: its share, then the turn and the gain as one rotation (the shader skips it at share 0), its middle's direction and the low sun on it
          const turn = (g.water[1] * Math.PI) / 180;
          p.setUniform('uWater', [g.water[0], Math.cos(turn) * g.water[2], Math.sin(turn) * g.water[2]]);
          const mid = (g.water[3] * Math.PI) / 180;
          p.setUniform('uWaterDir', [Math.cos(mid), Math.sin(mid), g.water[4]]);
        }
      } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
    );
  }
  return true;
}

export { GRADE_POOL };
