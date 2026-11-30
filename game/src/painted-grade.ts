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
          // the lamps and windows as the shader reads them: only the ones that reach the frame, packed first, and how many (the shader loops over that many and no more)
          p.setUniform('uInv', 1 / Math.max(1e-9, (t.haloRadius * t.artH) ** 2));
          const lampA = new Array<number>(MAX_LAMPS * 4).fill(0);
          const nL = Math.min(MAX_LAMPS, t.lamps.length);
          for (let i = 0; i < nL; i++) {
            const l = t.lamps[i]!;
            // the pool's centre, one over its radius squared, and how far the glass stands above the pool's centre
            lampA.splice(i * 4, 4, l[0], l[1] - l[2], 1 / (l[3] * l[3]), l[2]);
          }
          const winA = new Array<number>(MAX_WINDOWS * 4).fill(0);
          const nW = Math.min(MAX_WINDOWS, t.windows.length);
          for (let i = 0; i < nW; i++) winA.splice(i * 4, 4, ...t.windows[i]!);
          p.setUniform('uLampA[0]', lampA);
          p.setUniform('uWinA[0]', winA);
          // one box round all of each kind (what the shader tests first: a pixel outside it has no lamp and no window to loop over)
          const box = (list: readonly (readonly number[])[], r: (l: readonly number[]) => [number, number, number]): number[] => {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (const l of list) {
              const [x, y, rad] = r(l);
              x0 = Math.min(x0, x - rad); y0 = Math.min(y0, y - rad); x1 = Math.max(x1, x + rad); y1 = Math.max(y1, y + rad);
            }
            return list.length ? [x0, y0, x1, y1] : [1, 1, 0, 0];
          };
          p.setUniform('uLampBox', box(t.lamps.slice(0, nL), (l) => [l[0]!, l[1]! - l[2]!, Math.max(l[3]!, l[2]! + t.glassR)]));
          p.setUniform('uWinBox', box(t.windows.slice(0, nW), (w) => [w[0]!, w[1]!, t.haloRadius * t.artH]));
          p.setUniform('uCount', [t.lampLevel > 0 ? nL : 0, t.windowLevel > 0 ? nW : 0]);
        }
      } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
    );
  }
  return true;
}

export { GRADE_POOL };
