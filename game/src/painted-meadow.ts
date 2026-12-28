/**
 * The meadow of the painted plate moves (private #44 step A, the owner's word of 9.11: "all grass, always like this"), drawn inside its ground unit's own quad (track #1310, frame cost).
 *
 * It was one engine filter on each ground unit: the unit drawn into its own framebuffer, a pass over the whole unit, then that framebuffer drawn into the scene (two draws and a unit's worth
 * of fill each). Now the shift is a change of the quad program's `texCoord` (grass-shader.ts GRASS_FS): the plate and its normal map are read from the shifted pixel, so the unit is drawn once and
 * lit once. The painting is kept (nothing is cut out of it): a pixel the mask does not name is never moved (at a shift's edge the linear filter can blend a neighbour texel: a few levels, DECISIONS 2026-12-17).
 *
 * The program is the engine's own lit quad program plus that one addition, in a handler of its own that only the ground units use (`setRenderNodeRole('BatchHandler', 'BatchHandlerMeadow')`);
 * nothing else's program changes. Each unit's numbers wait in a table keyed by its plate's texture; the handler flushes between two units, sets that unit's uniforms for its draw and binds the
 * unit's mask as a third texture beside the plate and its normal map. The identity "shift, then light" = "light the shifted pixel" holds while the ground has one far light (the sun, painted.ts);
 * a near light reaching the ground's shader must move the shift in front of the lighting (a test holds it: no light but the sun is added in game/src). The handler binds the mask at slot 2, after
 * the plate (0) and its normal map (1): it is used by lit images only, and every ground unit is `setLighting(true)`.
 */
import * as Phaser from 'phaser';

import { GUST_WAVES } from './look';
import { GRASS, GRASS_FIELD_FS, GRASS_FS } from './grass-shader';

/** One unit's meadow, written each frame by the scene (painted.ts stepGrass). */
export interface MeadowUnit {
  /** the mask: bottom row at v = 0 */
  mask: Phaser.Textures.Texture;
  size: [number, number];
  at: [number, number];
  time: number;
  amp: number;
  wind: [number, number, number];
  fig: [number, number, number];
  bend: number;
  /** false: the unit is drawn as it is (the holds `grass` and `nomeadow`) */
  on: boolean;
  /** 1 when the plate's v = 0 is the unit's bottom row (a plate stored flipped), 0 when it is the top row */
  flip: number;
}

type Manager = Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager;

const ADDITION = {
  name: 'Meadow',
  additions: { fragmentHeader: GRASS_FS, texCoord: 'texCoord = meadowCoord(texCoord);' },
  tags: ['MEADOW'],
  disable: false,
};

/** The units' table of the one handler, by the plate's texture. */
export const meadowUnits = new Map<unknown, MeadowUnit>();

/** Registers the handler for this wind choice once, and returns its role. Without WebGL custom nodes the meadow holds still. */
export function installMeadow(game: Phaser.Game, field: boolean): string | undefined {
  const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  const nodes = renderer.renderNodes as Manager | undefined;
  if (!nodes || renderer.type !== Phaser.WEBGL) return;
  const role = field ? 'BatchHandlerMeadowField' : 'BatchHandlerMeadow';
  if ((nodes as unknown as { _nodeConstructors: Record<string, unknown> })._nodeConstructors[role] !== undefined) return role;
  const addition = field ? { ...ADDITION, additions: { ...ADDITION.additions, fragmentHeader: GRASS_FIELD_FS } } : ADDITION;
  // the engine's classes are old-style and untyped here: the handler is the lit quad handler with two methods taken over
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Base = Phaser.Renderer.WebGL.RenderNodes.BatchHandlerQuad as any;
  nodes.addNodeConstructor(
    role,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    class extends (Base as new (m: Manager, c?: unknown) => any) {
      cur?: MeadowUnit;
      constructor(manager: Manager) {
        super(manager, { name: role, shaderName: field ? 'MEADOW_FIELD' : 'MEADOW', shaderAdditions: [...Base.prototype.defaultConfig.shaderAdditions, addition] });
      }
      /** A batch holds one unit: when the unit changes, what is held is drawn first with its own numbers. */
      batch(ctx: unknown, glTexture: unknown, ...rest: unknown[]): void {
        const u = meadowUnits.get(glTexture);
        if (u !== this.cur) {
          if (this.instanceCount > 0) this.run(ctx);
          this.cur = u;
        }
        super.batch(ctx, glTexture, ...rest);
        const e = this.currentBatchEntry;
        if (u && e.count > 0) e.texture[2] = u.mask.source[0]?.glTexture;
      }
      setupUniforms(ctx: unknown): void {
        super.setupUniforms(ctx);
        const p = this.programManager;
        const u = this.cur;
        p.setUniform('uOn', u && u.on ? 1 : 0);
        if (!u) return;
        p.setUniform('uMask', 2);
        p.setUniform('uSize', u.size);
        p.setUniform('uAt', u.at);
        p.setUniform('uAmp', u.amp);
        p.setUniform('uFlip', u.flip);
        if (!field) {
          p.setUniform('uTime', u.time);
          p.setUniform('uWind', u.wind);
          GUST_WAVES.forEach((w, i) => p.setUniform(`uWave${i}`, [...w]));
        }
        p.setUniform('uFig', u.fig);
        p.setUniform('uBend', [GRASS.rx, GRASS.ry, u.bend, 0]);
      }
    } as unknown as typeof Phaser.Renderer.WebGL.RenderNodes.RenderNode,
  );
  return role;
}
