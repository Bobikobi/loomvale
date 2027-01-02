import * as Phaser from 'phaser';

import { coord, CROWN_COOL, CROWN_GOLD, type CrownFrame, type CrownRect } from './painted-crown-light';

type WebGL = Phaser.Renderer.WebGL.WebGLRenderer;
type Quad = Phaser.Renderer.WebGL.RenderNodes.BatchHandlerQuad;
type QuadArgs = Parameters<Quad['batchWithUV']>;
type Program = Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper;
type CrownState = { programs: Set<Program>; sun: number[] };

const header = `
uniform vec3 uCrownSun;
uniform vec3 uCrownGold;
uniform vec3 uCrownCool;

float crownBands(float v, float n) {
    return floor(v * n + 0.5) / n;
}

vec3 crownLight(vec3 lit, vec3 own, vec3 normal, vec3 crown) {
    float leaf = smoothstep(0.01, 0.10, own.g - own.r);
    vec2 p = crown.xy * 4.0 - 2.0;
    float side = dot(p, uCrownSun.xy);
    float t = clamp((dot(own, vec3(0.30, 0.59, 0.11)) - 0.08) / 0.60, 0.0, 1.0);
    float relief = dot(normal, vec3(uCrownSun.x * 0.55, -uCrownSun.y * 0.55, 0.83));
    float face = smoothstep(0.30, 0.94, relief);
    float warm = crownBands(clamp((side + 0.05) / 0.80, 0.0, 1.0) *
        (0.15 + 0.85 * pow(t, 0.8)) * (0.45 + 0.55 * face), 6.0) * 0.85;
    float radius = length(p);
    float rim = smoothstep(0.62, 0.82, radius) * (1.0 - smoothstep(0.91, 1.10, radius));
    float gleam = crownBands(rim * clamp((side - 0.30) / 0.40, 0.0, 1.0) *
        smoothstep(0.76, 0.98, relief), 4.0) * 0.27;
    float cool = crownBands(clamp((-side - 0.05) / 0.90, 0.0, 1.0), 5.0);
    vec3 gold = clamp(uCrownGold + t * vec3(0.66, 0.47, 0.08), 0.0, 1.0);
    vec3 litLeaf = mix(mix(lit, gold, warm), vec3(1.0, 0.86, 0.50), gleam);
    litLeaf = litLeaf * (1.0 - cool * uCrownCool) + cool * vec3(0.0, 0.02, 0.05);
    return mix(lit, litLeaf, leaf * crown.z * uCrownSun.z);
}
`;

const installed = new WeakMap<Quad, CrownState>();

/** Extend the renderer's existing lit quad in place, before any painted object is submitted. */
export function installCrownLight(game: Phaser.Game): Quad | undefined {
  if (game.renderer.type !== Phaser.WEBGL) return;
  const renderer = game.renderer as WebGL;
  const quad = renderer.renderNodes.getNode('BatchHandlerQuad') as Quad | null;
  if (!quad) return;
  if (installed.has(quad)) return quad;
  const program = quad.programManager;
  const lighting = program.getAddition('ApplyLighting')!;
  const source = lighting.additions as { fragmentHeader: string; fragmentProcess: string };
  program.replaceAddition(lighting.name, {
    ...lighting,
    name: 'ApplyCrownLighting',
    additions: {
      fragmentHeader: source.fragmentHeader + header,
      fragmentProcess: `
        vec4 crownOwn = fragColor;
        ${source.fragmentProcess}
        if (outTintEffect.r > 0.0 && uCrownSun.z > 0.0 && fragColor.a > 0.0 && crownOwn.a > 0.0) {
            vec3 own = crownOwn.rgb / (crownOwn.a * max(outTint.bgr, vec3(0.001)));
            if (own.g - own.r > 0.01) {
                fragColor.rgb = fragColor.a * crownLight(fragColor.rgb / fragColor.a,
                    own, normal, outTintEffect.bgr);
            }
        }
      `,
    },
  });
  // These are the regular quad's lit variants: the camera and its filter contexts,
  // with or without the kit's smooth sampling. The lever only changes the uniform.
  const alpha = quad.renderOptions.alphaStrategy;
  const state: CrownState = { programs: new Set(), sun: [0, 0, 0] };
  const lit = {
    normalGLTexture: renderer.normalTexture,
    normalMapRotation: 0,
    selfShadow: { enabled: game.config.selfShadow, penumbra: 0, diffuseFlatThreshold: 0 },
  };
  const warm = (alphaStrategy: typeof alpha, smoothPixelArt: boolean, on: boolean): void => {
    quad.updateRenderOptions({ alphaStrategy, smoothPixelArt, lighting: on ? lit : undefined });
    quad.updateShaderConfig();
  };
  for (const strategy of new Set([game.config.alphaStrategy, 'keep' as const])) {
    for (const smooth of [false, true]) {
      warm(strategy, smooth, true);
      quad.finalizeTextureCount(1);
      const suite = program.getCurrentProgramSuite() as { program: Program } | null;
      if (suite) state.programs.add(suite.program);
    }
  }
  warm(alpha, false, false);
  installed.set(quad, state);
  const gold = [...CROWN_GOLD];
  const cool = [...CROWN_COOL];
  const initialize = (): void => {
    for (const p of state.programs) {
      p.setUniform('uCrownGold', gold);
      p.setUniform('uCrownCool', cool);
      p.setUniform('uCrownSun', state.sun);
    }
  };
  initialize();
  renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, initialize);
  return quad;
}

export function setCrownFrame(quad: Quad, frame: CrownFrame): void {
  const state = installed.get(quad)!;
  if (frame[0] === state.sun[0] && frame[1] === state.sun[1] && frame[2] === state.sun[2]) return;
  state.sun = [...frame];
  for (const program of state.programs) program.setUniform('uCrownSun', state.sun);
}

/** Mesh2D offers one tint2 per mesh. Give the existing quad writer its prepacked row
 * corners instead. Each clump strip has the same v rows and spans the same crown width. */
export function crownMesh(quad: Quad, mesh: Phaser.GameObjects.Mesh2D, y: number, bush: { w: number; h: number }, box: CrownRect, height: number): void {
  const rows = Uint16Array.from({ length: bush.h + 1 }, (_, r) => coord((r - box.y) / box.h) << 8);
  const left = coord(-box.x / box.w) << 16;
  const right = coord((bush.w - box.x) / box.w) << 16;
  const batch = {
    batchWithUV(
      ctx: QuadArgs[0], tex: QuadArgs[1],
      x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
      u0: number, v0: number, u1: number, v1: number, u2: number, v2: number, u3: number, v3: number,
      mode: QuadArgs[18], tl: number, bl: number, tr: number, br: number, options: QuadArgs[23], share: number,
    ): void {
      const top = rows[Math.round((1 - v0) * height) - y]! | share;
      const bottom = rows[Math.round((1 - v1) * height) - y]! | share;
      quad.batchWithUV(ctx, tex, x0, y0, x1, y1, x2, y2, x3, y3,
        u0, v0, u1, v1, u2, v2, u3, v3, mode, tl, bl, tr, br, options,
        left | top, left | bottom, right | top, right | bottom);
    },
  };
  Object.assign(mesh.customRenderNodes, { BatchHandler: batch });
}
