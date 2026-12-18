/**
 * The painted valley draws its lit pieces one texture run at a time: a lit sprite takes its colour sheet and its relief sheet, so Phaser 4's quad batch
 * cannot put two sheets in one draw, and the depth order of the pieces switches sheets about 300 times a frame (public #976: 570 draw calls and 1,050
 * texture binds a frame on the phone's medium walk). For every one of those runs Phaser 4.2.1 `BatchHandlerQuad.run` sets the resolution, the projection
 * and every light's uniforms again, copies them to the program, and the bind walks them all, though nothing in them changes inside one `run` (one
 * drawing context, one camera, one light list). That repeat was about a third of the frame's main-thread cost on the mid-phone proxy.
 *
 * This sets the uniforms once per `run` and again only for a program the run has not applied them to yet. The GL calls that reach the driver are the
 * same ones in the same order but for the uniform uploads Phaser itself skips when a value did not change (its own `_processUniformRequest` compare),
 * so nothing a player sees changes. It is a patch of an engine's inside, so it is guarded three ways: it applies only to the Phaser version it was
 * read against (`TRIMMED_FOR`; a test pins the version, so a bump sends the next builder back to Phaser's source), only when every hook it wraps is
 * there, and it can be switched off at run time (`trim.on = false`, or `?trim=off`) for an A/B in one page.
 */

/** The Phaser version whose `BatchHandlerQuad` this was written against (node_modules/phaser/src/renderer/webgl/renderNodes/BatchHandlerQuad.js `run`, `setupUniforms`). */
export const TRIMMED_FOR = '4.2.1';

/** What the patch counts and answers, read through `window.__game.trim` on the debug door. */
export interface Trim {
  /** off: every wrapped call goes straight to Phaser's own */
  on: boolean;
  /** off: the per-flush program work (`trimProgram`) is not skipped while the rest of the trim stays on, for an A/B of that step alone (`window.__game.trim.program = false`) */
  program: boolean;
  /** which nodes were patched, by name; empty when the guard said no */
  nodes: string[];
  /** why nothing was patched, or '' */
  why: string;
  runs: number;
  setupSkipped: number;
  applySkipped: number;
  /** `finalizeTextureCount` calls skipped (the program's additions already hold this texture count) */
  finalizeSkipped: number;
  /** `getCurrentProgramSuite` calls answered from the last answer (the program's configuration did not change since) */
  suiteSkipped: number;
}

/** The parts of Phaser's `BatchHandlerQuad` this reads. */
interface QuadNode {
  renderOptions: { texRes?: boolean; lighting?: boolean };
  programManager: ProgramManager;
  onRunBegin(drawingContext: unknown): void;
  setupUniforms(drawingContext: unknown): void;
  finalizeTextureCount(count: number): void;
  updateShaderConfig(): void;
}

/** The parts of Phaser's `ProgramManager` this reads: the calls that change the configuration a program is chosen by, and the one that chooses it. */
interface ProgramManager {
  applyUniforms(program: unknown): void;
  getCurrentProgramSuite(): unknown;
  [mutator: string]: unknown;
}

/** The calls that change which program the manager's configuration names (`ProgramManager.js`); `updateShaderConfig` of the node changes it too (it flips `disable` on additions). */
export const CONFIG_CHANGES = ['setBaseShader', 'addAddition', 'removeAddition', 'replaceAddition', 'addFeature', 'removeFeature', 'clearFeatures', 'resetCurrentConfig'] as const;

interface NodeManager {
  getNode(name: string): QuadNode | undefined;
}

export const NODES = ['BatchHandlerQuad'] as const;

const isQuad = (n: unknown): n is QuadNode => {
  const q = n as Partial<QuadNode> | undefined;
  const m = q?.programManager;
  return (
    !!q &&
    typeof q.onRunBegin === 'function' &&
    typeof q.setupUniforms === 'function' &&
    typeof q.finalizeTextureCount === 'function' &&
    typeof q.updateShaderConfig === 'function' &&
    typeof q.renderOptions === 'object' &&
    typeof m?.applyUniforms === 'function' &&
    typeof m.getCurrentProgramSuite === 'function' &&
    CONFIG_CHANGES.every((c) => typeof m[c] === 'function')
  );
};

/**
 * The program work every draw of a run repeats: `run` calls `finalizeTextureCount` (it rebuilds two shader additions) and `getCurrentProgramSuite` (it builds the program's key
 * from every addition's name) for each sub-batch, though the lit valley's draws all ask for the same program (a lit sprite counts one texture). The configuration those two read
 * changes only through the manager's own mutators and the node's `updateShaderConfig` (all counted here, in `version`), so while the version and the texture count are the ones of
 * the last call the answer is the last answer. The GL calls are the same ones.
 */
export function trimProgram(node: QuadNode, trim: Trim): void {
  const manager = node.programManager;
  let version = 0;
  // inside Phaser's own `finalizeTextureCount` the additions it replaces are the same ones again: they do not count as a change
  let inside = false;
  const bump = (): void => {
    if (!inside) version += 1;
  };
  for (const name of CONFIG_CHANGES) {
    const original = manager[name] as (...a: unknown[]) => unknown;
    manager[name] = function (this: ProgramManager, ...a: unknown[]): unknown {
      bump();
      return original.apply(this, a);
    };
  }
  const config = node.updateShaderConfig;
  node.updateShaderConfig = function (this: QuadNode): void {
    version += 1;
    config.call(this);
  };
  // the last program suite and the version it answered for (a program still compiling answers null and is never kept); a real `finalizeTextureCount` drops it
  let suite: unknown = null;
  let suiteAt = -1;
  // the texture count the additions hold now, and the version they were set at
  let counted = -1;
  let countedAt = -1;
  const finalize = node.finalizeTextureCount;
  node.finalizeTextureCount = function (this: QuadNode, count: number): void {
    const effective = this.renderOptions.lighting ? 1 : count;
    if (trim.on && trim.program && counted === effective && countedAt === version) {
      trim.finalizeSkipped += 1;
      return;
    }
    inside = true;
    try {
      finalize.call(this, count);
    } finally {
      inside = false;
    }
    counted = effective;
    countedAt = version;
    // the program is chosen by the count too: whatever was kept for the last one is not this one's
    suite = null;
    suiteAt = -1;
  };
  const current = manager.getCurrentProgramSuite;
  manager.getCurrentProgramSuite = function (this: ProgramManager): unknown {
    if (trim.on && trim.program && suite && suiteAt === version) {
      trim.suiteSkipped += 1;
      return suite;
    }
    const found = current.call(this);
    suite = found;
    suiteAt = found ? version : -1;
    return found;
  };
}

/** Wraps one node's `onRunBegin`, `setupUniforms` and its program manager's `applyUniforms`. */
export function trimQuad(node: QuadNode, trim: Trim): void {
  // what this run has already done: the uniforms are set (they live in the program manager until it is told otherwise), and the program they were applied to
  let ready = false;
  let applied: unknown = null;
  const begin = node.onRunBegin;
  node.onRunBegin = function (this: QuadNode, drawingContext: unknown): void {
    ready = false;
    applied = null;
    trim.runs += 1;
    begin.call(this, drawingContext);
  };
  const setup = node.setupUniforms;
  node.setupUniforms = function (this: QuadNode, drawingContext: unknown): void {
    // the texture-resolution uniforms are set per entry by Phaser after this, and those it applies itself
    if (trim.on && ready && !this.renderOptions.texRes) {
      trim.setupSkipped += 1;
      return;
    }
    ready = true;
    setup.call(this, drawingContext);
  };
  const manager = node.programManager;
  const apply = manager.applyUniforms;
  manager.applyUniforms = function (this: typeof manager, program: unknown): void {
    if (trim.on && applied === program && !node.renderOptions.texRes) {
      trim.applySkipped += 1;
      return;
    }
    applied = program;
    apply.call(this, program);
  };
}

/**
 * Patches the renderer's quad batch if the guard allows it; returns what it did. `version` is Phaser's own (`Phaser.VERSION`) and `renderNodes` the
 * WebGL renderer's node manager (absent on the canvas renderer, where there is nothing to patch).
 */
export function trimRenderer(version: string, renderNodes: NodeManager | undefined, off = false): Trim {
  const trim: Trim = { on: !off, program: true, nodes: [], why: '', runs: 0, setupSkipped: 0, applySkipped: 0, finalizeSkipped: 0, suiteSkipped: 0 };
  if (version !== TRIMMED_FOR) {
    trim.why = `Phaser ${version} is not ${TRIMMED_FOR}`;
    return trim;
  }
  if (!renderNodes || typeof renderNodes.getNode !== 'function') {
    trim.why = 'no WebGL render nodes';
    return trim;
  }
  const found: [string, QuadNode][] = [];
  for (const name of NODES) {
    const node = renderNodes.getNode(name);
    if (!isQuad(node)) {
      trim.why = `${name} has not the hooks this wraps`;
      return trim;
    }
    found.push([name, node]);
  }
  for (const [name, node] of found) {
    trimQuad(node, trim);
    trimProgram(node, trim);
    trim.nodes.push(name);
  }
  return trim;
}
