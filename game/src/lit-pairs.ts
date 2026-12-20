import { TRIMMED_FOR } from './render-trim';

const MAX_PAIRS = 4;
const PIECE_SHEET = /^painted:(?:objects|wind(?:-low)?|lip|woods)(?:@-?\d+,-?\d+)?$/;

interface Addition {
  name: string;
  additions: Record<string, string>;
  tags?: string[];
  disable?: boolean;
}

interface BaseShader {
  name: string;
  vertexShader: string;
  fragmentShader: string;
}

interface PairProgram {
  compiling: boolean;
  setUniform(name: string, value: Int32Array | Float32Array): void;
}

interface Texture {
  webGLTexture: WebGLTexture | null;
  minFilter: number;
  magFilter: number;
  destroy(): void;
}

interface Entry {
  start: number;
  count: number;
  unit: number;
  texture: Texture[];
  rotations?: number[];
}

interface Options {
  lighting?: { normalGLTexture: Texture; normalMapRotation: number } | null;
}

interface Quad {
  defaultConfig: { shaderAdditions: Addition[] };
  instanceCount: number;
  currentBatchEntry: Entry;
  batchEntries: Entry[];
  indexBuffer: object;
  vertexBufferLayout: object;
  renderOptions: { alphaStrategy: string | number; lighting: boolean; texRes: boolean; selfShadow: boolean };
  programManager: {
    currentConfig: { base: BaseShader; additions: Addition[]; features: string[] };
    getCurrentProgramSuite(): unknown;
  };
  batchTextures(texture: Texture, options: Options): number;
  pushCurrentBatchEntry(): void;
  finalizeTextureCount(count: number): void;
  run(context: unknown): void;
}

interface Submitter {
  _renderOptions: Options;
  setRenderOptions(
    object: { displayTexture?: { key: string }; texture?: { key: string } },
    normalMap?: unknown,
    rotation?: number,
  ): void;
}

export interface LitPairsNodes {
  getNode(name: string): unknown;
  finishBatch(): void;
  currentBatchNode: unknown;
  renderer: {
    gl: Pick<WebGLRenderingContext, 'getParameter' | 'MAX_TEXTURE_IMAGE_UNITS' | 'NEAREST' | 'LINEAR'>;
    config: { maxLights: number };
    game: { config: { skipUnreadyShaders: boolean } };
    maxTextures: number;
    normalTexture: Texture;
    contextLost: boolean;
    glTextureUnits: { unbindTexture(texture: Texture): void };
    shaderProgramFactory: { getShaderProgram(base: BaseShader, additions: Addition[]): PairProgram };
    createVAO(program: PairProgram, indices: object, layouts: object[]): object;
    on(event: 'losewebgl', listener: () => void): void;
  };
}

export interface LitPairs {
  on: boolean;
  capacity: number;
  why: string;
}

/** Use Phaser's UVs, tint, normal decoding and lighting with a sampler and rotation for each slot. */
export function litPairAdditions(defaults: Addition[], pairs: number, maxLights: number): Addition[] | undefined {
  const colour = defaults.find((a) => a.tags?.includes('TEXTURE'));
  const relief = defaults.find((a) => a.name === 'NormalMap');
  const rotation = defaults.find((a) => a.name === 'RotDatum');
  const lights = defaults.find((a) => a.name === 'DefineLights');
  const sampleNormal = 'texture2D(uNormSampler, texCoord)';
  if (!colour || !relief?.additions.fragmentHeader?.includes(sampleNormal) || !rotation || !lights) return undefined;

  // Constant sampler indices are required in GLSL ES 1.00. Each pair always uses adjacent units.
  const select = (slot: string, sample: (i: number) => string): string =>
    Array.from({ length: pairs }, (_, i) =>
      i === pairs - 1 ? `  return ${sample(i)};` : `  if (${slot} < ${i}.5) return ${sample(i)};`,
    ).join('\n');
  return defaults.map((addition) => {
    if (addition === colour)
      return {
        ...addition,
        name: `LitPairs${pairs}`,
        additions: {
          ...addition.additions,
          fragmentHeader: `
uniform sampler2D uLitPairSamplers[${pairs * 2}];
vec4 getTexture(vec2 texCoord) {
${select('outTexDatum', (i) => `texture2D(uLitPairSamplers[${i * 2}], texCoord)`)}
}
vec4 getLitRelief(vec2 texCoord) {
${select('outTexDatum', (i) => `texture2D(uLitPairSamplers[${i * 2 + 1}], texCoord)`)}
}`,
        },
      };
    if (addition === rotation)
      return {
        ...addition,
        disable: false,
        additions: {
          vertexHeader: `
uniform float uLitPairRotations[${pairs}];
float litPairRotation(float slot) {
${select('slot', (i) => `uLitPairRotations[${i}]`)}
}`,
          vertexProcess: 'float rotation = litPairRotation(inTexDatum);',
        },
      };
    if (addition === relief)
      return {
        ...addition,
        disable: false,
        additions: { ...addition.additions, fragmentHeader: addition.additions.fragmentHeader!.replace(sampleNormal, 'getLitRelief(texCoord)') },
      };
    if (addition === lights)
      return { ...addition, disable: false, additions: { ...addition.additions, fragmentDefine: `#define LIGHT_COUNT ${maxLights}` } };
    return { ...addition, disable: addition.tags?.includes('LIGHTING') ? false : addition.disable };
  });
}

/**
 * Reuse Phaser's quad writer, ordered entries, buffer upload and drawing-context boundaries.
 * Pair entries use inTexDatum for the slot and put the original float32 rotation in a vertex uniform.
 * The stock program manager and render trim still serve every stock entry.
 */
export function installLitPairs(version: string, nodes: LitPairsNodes | undefined, off = false): LitPairs {
  const state: LitPairs = { on: !off, capacity: 0, why: '' };
  if (version !== TRIMMED_FOR) {
    state.why = `Phaser ${version} is not ${TRIMMED_FOR}`;
    return state;
  }
  const renderer = nodes?.renderer;
  if (
    typeof nodes?.getNode !== 'function' || typeof nodes.finishBatch !== 'function' || !('currentBatchNode' in nodes) ||
    typeof renderer?.gl?.getParameter !== 'function' || typeof renderer.shaderProgramFactory?.getShaderProgram !== 'function' ||
    typeof renderer.createVAO !== 'function' || typeof renderer.glTextureUnits?.unbindTexture !== 'function' ||
    typeof renderer.on !== 'function' || !renderer.game?.config || !renderer.config || !renderer.normalTexture
  ) {
    state.why = 'missing WebGL renderer hooks';
    return state;
  }
  const quad = nodes.getNode('BatchHandlerQuad') as Quad | null;
  const submitter = nodes.getNode('SubmitterQuad') as Submitter | null;
  const programs = quad?.programManager;
  const config = programs?.currentConfig;
  if (
    typeof quad?.batchTextures !== 'function' || typeof quad.run !== 'function' ||
    typeof quad.pushCurrentBatchEntry !== 'function' || typeof quad.finalizeTextureCount !== 'function' ||
    !quad.currentBatchEntry || !Array.isArray(quad.batchEntries) || !quad.indexBuffer || !quad.vertexBufferLayout || !quad.renderOptions ||
    typeof programs?.getCurrentProgramSuite !== 'function' || config?.base?.name !== 'STANDARD' ||
    typeof config.base.vertexShader !== 'string' || typeof config.base.fragmentShader !== 'string' ||
    !Array.isArray(config.features) || config.features.length !== 0 || !Array.isArray(quad.defaultConfig?.shaderAdditions) ||
    typeof submitter?.setRenderOptions !== 'function' || !submitter._renderOptions
  ) {
    state.why = 'missing quad batch or submitter hooks';
    return state;
  }
  const gl = renderer.gl;
  const capacity = Math.min(MAX_PAIRS, Math.floor(Math.min(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), renderer.maxTextures) / 2));
  if (!Number.isInteger(capacity) || capacity < 2 || renderer.game.config.skipUnreadyShaders) {
    state.why = capacity < 2 ? 'fewer than two texture pairs' : 'synchronous shader setup unavailable';
    return state;
  }
  const base = { ...config.base };
  const additions = litPairAdditions(quad.defaultConfig.shaderAdditions, capacity, renderer.config.maxLights);
  if (!additions) {
    state.why = 'missing stock shader additions';
    return state;
  }
  state.capacity = capacity;

  let suite: { program: PairProgram; vao: object } | undefined;
  const prepare = (): void => {
    try {
      const program = renderer.shaderProgramFactory.getShaderProgram(base, additions);
      if (program.compiling || typeof program.setUniform !== 'function') throw new Error('program is unavailable');
      suite = { program, vao: renderer.createVAO(program, quad.indexBuffer, [quad.vertexBufferLayout]) };
    } catch (error) {
      state.why = `lit pair shader setup failed: ${String(error)}`;
    }
  };
  if (state.on && !renderer.contextLost) prepare();

  // Unused sampler slots point at the first valid pair, never at leftover units from another draw or framebuffer.
  const samplers = Array.from({ length: capacity + 1 }, (_, pairs) =>
    Int32Array.from({ length: capacity * 2 }, (_, unit) => unit < pairs * 2 ? unit : unit % 2),
  );
  const rotations = new Float32Array(capacity);
  const watched = new WeakSet<Texture>();
  const watch = (texture: Texture): void => {
    if (watched.has(texture)) return;
    watched.add(texture);
    const destroy = texture.destroy;
    texture.destroy = function (): void {
      if (!renderer.contextLost && nodes.currentBatchNode === quad &&
        (quad.currentBatchEntry.texture.includes(this) || quad.batchEntries.some((entry) => entry.texture.includes(this)))) nodes.finishBatch();
      if (!renderer.contextLost) renderer.glTextureUnits.unbindTexture(this);
      destroy.call(this);
    };
  };

  let pieceOptions: Options | undefined;
  const setOptions = submitter.setRenderOptions;
  submitter.setRenderOptions = function (object, normalMap, rotation): void {
    setOptions.call(this, object, normalMap, rotation);
    const key = object.displayTexture?.key ?? object.texture?.key;
    pieceOptions = state.on && this._renderOptions.lighting && key && PIECE_SHEET.test(key) ? this._renderOptions : undefined;
  };

  // Matching non-mipmapped min/mag filters keep sampling independent of derivatives in the slot branches.
  const canSample = (texture: Texture): boolean =>
    !!texture.webGLTexture && texture.minFilter === texture.magFilter &&
    (texture.minFilter === gl.NEAREST || texture.minFilter === gl.LINEAR) && typeof texture.destroy === 'function';

  const stockTextures = quad.batchTextures;
  quad.batchTextures = function (texture, options): number {
    const light = options.lighting;
    const normal = light?.normalGLTexture;
    const render = this.renderOptions;
    let entry = this.currentBatchEntry;
    if (
      !state.on || renderer.contextLost || options !== pieceOptions || !light || !normal || normal === renderer.normalTexture ||
      !render.lighting || render.alphaStrategy !== 'keep' || render.texRes || render.selfShadow ||
      !canSample(texture) || !canSample(normal) || !Number.isFinite(light.normalMapRotation) || state.why
    ) {
      if (entry.rotations) this.pushCurrentBatchEntry();
      return stockTextures.call(this, texture, options);
    }

    if (!suite) prepare();
    if (!suite) return stockTextures.call(this, texture, options);
    if (!entry.rotations && entry.count) {
      this.pushCurrentBatchEntry();
      entry = this.currentBatchEntry;
    }
    const rotation = Math.fround(light.normalMapRotation);
    // A rotated instance can reuse a slot only if its original rotation is also the same.
    for (let slot = 0; slot < entry.unit / 2; slot += 1) {
      if (entry.texture[slot * 2] === texture && entry.texture[slot * 2 + 1] === normal && Object.is(entry.rotations?.[slot], rotation)) return slot;
    }
    if (entry.unit === capacity * 2) {
      this.pushCurrentBatchEntry();
      entry = this.currentBatchEntry;
    }
    const slot = entry.unit / 2;
    (entry.rotations ??= []).push(rotation);
    entry.texture.push(texture, normal);
    entry.unit += 2;
    watch(texture);
    watch(normal);
    return slot;
  };

  let nextEntry = 0;
  let paired: Entry | undefined;
  const run = quad.run;
  quad.run = function (context): void {
    nextEntry = 0;
    try {
      run.call(this, context);
    } finally {
      paired = undefined;
    }
  };
  const finalize = quad.finalizeTextureCount;
  quad.finalizeTextureCount = function (count): void {
    const entry = this.batchEntries[nextEntry++];
    paired = entry?.rotations ? entry : undefined;
    if (!paired) finalize.call(this, count);
  };
  const current = programs.getCurrentProgramSuite;
  programs.getCurrentProgramSuite = function (): unknown {
    if (!paired?.rotations || !suite) return current.call(this);
    rotations.set(paired.rotations);
    suite.program.setUniform('uLitPairRotations[0]', rotations);
    suite.program.setUniform('uLitPairSamplers[0]', samplers[paired.unit / 2]!);
    return suite;
  };

  // Phaser restores the program, VAO and texture wrappers. Submitted vertices from before the loss are stale.
  renderer.on('losewebgl', () => {
    if (nodes.currentBatchNode !== quad) return;
    quad.pushCurrentBatchEntry();
    quad.instanceCount = 0;
    quad.currentBatchEntry.start = 0;
    quad.batchEntries.length = 0;
    nodes.finishBatch();
  });
  return state;
}
