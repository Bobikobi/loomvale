/**
 * The grade: one colour pass over the whole frame (valley step F3, public #1030). The numbers and the maths are in grade-shader.ts; this file is the camera's filter and its registration, the
 * shape of grass-shader.ts. It is a camera filter (`camera.filters.external`), so it grades what the scene drew, the cast and the kit objects with the land, and the interface (DOM) is not in it.
 *
 * The pass rests when the row's `k` and the lightning lift are both zero. `hold=grade` removes the hour's colour correction for a measure or still.
 */
import * as Phaser from 'phaser';

import { type FigureMask, MASK_SIDE, figurePart } from './figure-mask';
import { type FigurePart, GRADE_FS, GRADE_POOL, type GradeRow, IDENTITY_GRADE, figureRect, isIdentity } from './grade-shader';

export { GRADE_FS } from './grade-shader';

type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;

/** The figure's frame on the screen and in its sheet (grade-shader.ts figureRect), written every frame the pass runs. */
const BOX = [0, 0, 0, 0];
const CUT = [0, 0, 0, 0];
const GRASS = [0, 0, 0, 0];

/** The camera's pass: the grade now and where the figure stands in the frame (0..1, y down) and the frame's width over its height. */
export class GradePass extends Phaser.Filters.Controller {
  grade: GradeRow = IDENTITY_GRADE;
  fig: [number, number] = [0.5, 0.5];
  aspect = 16 / 9;
  flash = 0;
  /** the morning haze's strength (morning-haze.ts); it rides on the hour's grade and never keeps the pass on by itself */
  haze = 0;
  /** the player's sprite: the pass keeps her own skin where her drawn frame is opaque */
  body: Phaser.GameObjects.Sprite | undefined;
  /** her body less what stands in front of her, read in place of her sheet while something does (figure-mask.ts) */
  mask: FigureMask | undefined;
  /** the mask of the grass over her feet, in her untrimmed frame's pixels: opaque where the grass hides her (painted.ts grassCut) */
  grass: Phaser.Textures.Frame | undefined;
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
        // read here, at the draw: the camera moves after the scene's update, and a rect worked out there would trail her by a frame on a walk
        override setupTextures(c: GradePass, textures: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper[]): void {
          const spr = c.body;
          const sheet = spr?.visible ? spr.frame?.source?.glTexture : undefined;
          // a hidden figure leaves the pass's own picture on the second unit and an empty rect
          textures[1] = sheet ?? textures[0]!;
          textures[2] = textures[0]!;
          GRASS.fill(0);
          if (!spr || !sheet) {
            BOX.fill(0);
            return;
          }
          const f = spr.frame;
          const part = figurePart(spr);
          figureRect(BOX, CUT, (c.camera as unknown as { matrix: { matrix: ArrayLike<number> } }).matrix.matrix, c.camera.width, c.camera.height, spr, part, f.realWidth);
          if (c.mask?.shown) {
            textures[1] = c.mask.texture!;
            CUT[0] = CUT[1] = 0;
            CUT[2] = part.width / MASK_SIDE;
            CUT[3] = part.height / MASK_SIDE;
          }
          const cut = c.grass?.source?.glTexture;
          if (!c.grass || !cut) return;
          textures[2] = cut;
          const { u0, v0, u1, v1 } = c.grass as unknown as FigurePart;
          const du = (u1 - u0) / f.realWidth;
          const dv = (v1 - v0) / f.realHeight;
          GRASS[0] = u0 + part.x * du;
          GRASS[1] = v0 + part.y * dv;
          GRASS[2] = part.width * du;
          GRASS[3] = part.height * dv;
        }
        override setupUniforms(c: GradePass): void {
          const p = this.programManager;
          p.setUniform('uBody', 1);
          p.setUniform('uBox', BOX);
          p.setUniform('uCut', CUT);
          p.setUniform('uGrass', 2);
          p.setUniform('uGrassCut', GRASS);
          const g = c.grade;
          // GLSL's mat3 is column by column: the row-major matrix is sent transposed
          const m = g.mat;
          p.setUniform('uMat', [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]);
          p.setUniform('uCurve', [g.gamma, g.contrast, g.sat, g.k]);
          p.setUniform('uShadow', [...g.shadow]);
          p.setUniform('uLight', [...g.light]);
          p.setUniform('uFlash', c.flash);
          p.setUniform('uHaze', c.haze);
          p.setUniform('uOwn', g.own);
          p.setUniform('uPale', g.pale ?? 0);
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
