/**
 * The grade: one colour pass over the whole frame (valley step F3, public #1030). The numbers and the maths are in grade-shader.ts; this file is the camera's filter and its registration, the
 * shape of painted-grass.ts. It is a camera filter (`camera.filters.external`), so it grades what the scene drew, the cast and the kit objects with the land, and the interface (DOM) is not in it.
 *
 * `active` is off whenever the row's `k` is 0 (the night, and every hour no row grades): the pass is then not run at all, which is both the exact engine colour and no cost. `hold=grade` takes it off
 * for a measure or a still of the engine's own colour (stage b fits from stills taken with it).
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
  /** the foot blur's side buffer (painted-depth-blur.ts) and how much of it the pass takes, 0 to 1; 0 leaves the frame as drawn */
  depth: { glTexture: unknown } | undefined;
  depthOn = 0;
  screen: [number, number] = [1920, 1080];
  /** the shine (shine.ts): the sun's strength and the glint's colour; 0 strength leaves the frame as drawn */
  shine: [number, number, number, number] = [0, 1, 1, 1];
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, 'FilterGrade');
    this.active = false;
  }

  /** Sets the grade of the frame about to be drawn; an identity grade takes the pass off. */
  set(g: GradeRow, figX: number, figY: number, aspect: number): void {
    this.grade = g;
    this.fig = [figX, figY];
    this.aspect = aspect;
    this.active = !isIdentity(g);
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
        override setupTextures(c: GradePass, textures: unknown[]): void {
          textures[1] = c.depth?.glTexture;
        }
        override setupUniforms(c: GradePass): void {
          const p = this.programManager;
          const g = c.grade;
          p.setUniform('uDepth', 1);
          p.setUniform('uShine', c.depth ? [...c.shine] : [0, 1, 1, 1]);
          p.setUniform('uDepthOn', [c.depth && c.depthOn > 0 ? c.depthOn : 0, c.screen[1], 1 / c.screen[0], 1 / c.screen[1]]);
          // GLSL's mat3 is column by column: the row-major matrix is sent transposed
          const m = g.mat;
          p.setUniform('uMat', [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]);
          p.setUniform('uCurve', [g.gamma, g.contrast, g.sat, g.k]);
          p.setUniform('uShadow', [...g.shadow]);
          p.setUniform('uLight', [...g.light]);
          p.setUniform('uFig', [c.fig[0], c.fig[1], g.pool, c.aspect]);
          // the secondary: the shifts in radians and a flag (off when every band is neutral, so the shader skips it), then each band's gain less one
          const on = g.hue.some((h) => h !== 0) || g.chroma.some((x) => x !== 1);
          p.setUniform('uSecA', [(g.hue[0]! * Math.PI) / 180, (g.hue[1]! * Math.PI) / 180, (g.hue[2]! * Math.PI) / 180, on ? 1 : 0]);
          p.setUniform('uSecB', [g.chroma[0]! - 1, g.chroma[1]! - 1, g.chroma[2]! - 1]);
        }
      } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
    );
  }
  return true;
}

export { GRADE_POOL };
