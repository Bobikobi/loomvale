/** The renderer's uniform trim (game/src/render-trim.ts): what it skips, what it never skips, and the pins that send a Phaser bump back to Phaser's source. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_CHANGES, TRIMMED_FOR, trimProgram, trimQuad, trimRenderer, type Trim } from '../src/render-trim';

const fresh = (): Trim => ({ on: true, program: true, nodes: [], why: '', runs: 0, setupSkipped: 0, applySkipped: 0, finalizeSkipped: 0, suiteSkipped: 0 });

/** A node shaped like Phaser's `BatchHandlerQuad`: `run` calls the hooks in the order Phaser's does, for the programs of its entries. */
function fakeNode(texRes = false) {
  const calls = { setup: 0, apply: [] as unknown[], finalize: 0, suite: 0, replaced: 0 };
  // the program is named by the additions it holds, as Phaser's key is (base name + the enabled additions' names, the texture count in two of them)
  const state = { additions: { TEXTURE: 'GetTexture1', TexCount: '1TexCount', Lighting: 'on' } as Record<string, string> };
  const manager: Record<string, unknown> = {
    applyUniforms(program: unknown): void {
      calls.apply.push(program);
    },
    getCurrentProgramSuite(): unknown {
      calls.suite += 1;
      return { program: JSON.stringify(state.additions) };
    },
    replaceAddition(tag: string, name: string): void {
      calls.replaced += 1;
      state.additions[tag] = name;
    },
  };
  for (const c of ['setBaseShader', 'addAddition', 'removeAddition', 'addFeature', 'removeFeature', 'clearFeatures', 'resetCurrentConfig']) manager[c] = () => undefined;
  const node = {
    renderOptions: { texRes, lighting: false } as { texRes: boolean; lighting: boolean },
    state,
    programManager: manager as unknown as {
      applyUniforms(p: unknown): void;
      getCurrentProgramSuite(): unknown;
      replaceAddition(tag: string, name: string): void;
      [k: string]: unknown;
    },
    finalizeTextureCount(count: number): void {
      calls.finalize += 1;
      const n = this.renderOptions.lighting ? 1 : count;
      this.programManager.replaceAddition('TEXTURE', 'GetTexture' + n);
      this.programManager.replaceAddition('TexCount', n + 'TexCount');
    },
    updateShaderConfig(): void {
      this.state.additions.Lighting = this.renderOptions.lighting ? 'on' : 'off';
    },
    onRunBegin(): void {},
    setupUniforms(): void {
      calls.setup += 1;
    },
    run(entries: unknown[], counts: number[] = []): { program: string }[] {
      this.onRunBegin();
      const seen: { program: string }[] = [];
      let i = 0;
      for (const program of entries) {
        this.finalizeTextureCount(counts[i++] ?? 1);
        seen.push(this.programManager.getCurrentProgramSuite() as { program: string });
        this.setupUniforms();
        this.programManager.applyUniforms(program);
      }
      return seen;
    },
  };
  return { node, calls };
}

/** The text between two markers of a Phaser source file; a marker a patch release reworded fails here instead of slicing the wrong region. */
function between(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = src.indexOf(to);
  expect(a, `marker "${from}"`).toBeGreaterThanOrEqual(0);
  expect(b, `marker "${to}"`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe('the uniform trim', () => {
  it('sets the uniforms once per run and applies them once per program', () => {
    const { node, calls } = fakeNode();
    const trim = fresh();
    trimQuad(node, trim);
    node.run(['p', 'p', 'p', 'q', 'q', 'p']);
    expect(calls.setup).toBe(1);
    expect(calls.apply).toEqual(['p', 'q', 'p']);
    expect(trim.setupSkipped).toBe(5);
    expect(trim.applySkipped).toBe(3);
  });

  it('sets them again at the next run, whatever program it starts on', () => {
    const { node, calls } = fakeNode();
    trimQuad(node, fresh());
    node.run(['p', 'p']);
    node.run(['p', 'p']);
    expect(calls.setup).toBe(2);
    expect(calls.apply).toEqual(['p', 'p']);
  });

  it('never skips while the texture-resolution uniforms are on (Phaser sets those per entry)', () => {
    const { node, calls } = fakeNode(true);
    const trim = fresh();
    trimQuad(node, trim);
    node.run(['p', 'p', 'p']);
    expect(calls.setup).toBe(3);
    expect(calls.apply).toEqual(['p', 'p', 'p']);
    expect(trim.setupSkipped + trim.applySkipped).toBe(0);
  });

  it('goes straight to Phaser while it is switched off, and picks up again when it is switched on', () => {
    const { node, calls } = fakeNode();
    const trim = fresh();
    trimQuad(node, trim);
    trim.on = false;
    node.run(['p', 'p', 'p']);
    expect(calls.setup).toBe(3);
    expect(calls.apply.length).toBe(3);
    trim.on = true;
    node.run(['p', 'p']);
    expect(calls.setup).toBe(4);
    expect(calls.apply.length).toBe(4);
  });
});

describe('the program work', () => {
  const both = () => {
    const f = fakeNode();
    const trim = fresh();
    trimQuad(f.node, trim);
    trimProgram(f.node, trim);
    return { ...f, trim };
  };

  it('asks Phaser for the texture count and the program once while nothing changes, and gives the same program every draw', () => {
    const { node, calls, trim } = both();
    const seen = node.run(['p', 'p', 'p', 'q', 'p']);
    expect(calls.finalize).toBe(1);
    expect(calls.suite).toBe(1);
    expect(new Set(seen).size).toBe(1);
    expect(trim.finalizeSkipped).toBe(4);
    expect(trim.suiteSkipped).toBe(4);
    node.run(['p', 'p']);
    expect(calls.finalize).toBe(1);
    expect(calls.suite).toBe(1);
  });

  it('gives exactly the programs Phaser itself gives, whatever the order of counts and changes (a replay against an untrimmed node)', () => {
    const plain = fakeNode();
    const trimmed = both();
    const step = (f: { node: ReturnType<typeof fakeNode>['node'] }, i: number): string => {
      if (i % 7 === 3) {
        f.node.renderOptions.lighting = !f.node.renderOptions.lighting;
        f.node.updateShaderConfig();
      }
      if (i % 11 === 5) f.node.programManager.replaceAddition('TEXTURE', 'Other');
      const count = [1, 1, 1, 4, 4, 2, 1][i % 7]!;
      return (f.node.run(['p'], [count])[0] as { program: string }).program;
    };
    for (let i = 0; i < 200; i++) expect(step(trimmed, i)).toBe(step(plain, i));
    expect(trimmed.trim.suiteSkipped).toBeGreaterThan(0);
  });

  it('answers again after the configuration changes through any of the calls that change it, and through updateShaderConfig', () => {
    for (const change of [...CONFIG_CHANGES, 'updateShaderConfig'] as const) {
      const { node, calls } = both();
      node.run(['p']);
      const before = calls.suite;
      if (change === 'updateShaderConfig') node.updateShaderConfig();
      else (node.programManager[change] as (...a: unknown[]) => void)('TEXTURE', 'x');
      node.run(['p']);
      expect(calls.suite, change).toBe(before + 1);
      expect(calls.finalize, change).toBe(2);
    }
  });

  it('asks again when the texture count changes, and for the one count of a lit batch it asks once', () => {
    const { node, calls } = both();
    node.run(['p', 'p', 'p'], [1, 3, 3]);
    expect(calls.finalize).toBe(2);
    expect(calls.suite).toBe(2);
    node.renderOptions.lighting = true;
    node.updateShaderConfig();
    node.run(['p', 'p', 'p'], [1, 3, 5]);
    expect(calls.finalize).toBe(3);
  });

  it('keeps nothing for a program that is still compiling (null), and asks again', () => {
    const { node, calls } = both();
    const real = node.programManager.getCurrentProgramSuite;
    let ready = false;
    node.programManager.getCurrentProgramSuite = () => (ready ? real.call(node.programManager) : null);
    expect(node.run(['p', 'p']).length).toBe(2);
    ready = true;
    const seen = node.run(['p', 'p']);
    expect(seen[0]).toBeTruthy();
    expect(calls.suite).toBe(1);
  });

  it('goes straight to Phaser while it is switched off', () => {
    const { node, calls, trim } = both();
    trim.on = false;
    node.run(['p', 'p', 'p']);
    expect(calls.finalize).toBe(3);
    expect(calls.suite).toBe(3);
  });
});

describe('the guard', () => {
  const nodes = (quad: unknown) => ({ getNode: () => quad as never });

  it('patches the quad batch on the pinned version', () => {
    const { node } = fakeNode();
    const trim = trimRenderer(TRIMMED_FOR, nodes(node));
    expect(trim.nodes).toEqual(['BatchHandlerQuad']);
    expect(Object.keys(trim)).toContain('suiteSkipped');
    expect(trim.why).toBe('');
    expect(trim.on).toBe(true);
  });

  it('leaves another Phaser version untouched', () => {
    const { node } = fakeNode();
    const before = node.setupUniforms;
    const trim = trimRenderer('4.3.0', nodes(node));
    expect(trim.nodes).toEqual([]);
    expect(trim.why).toContain('4.3.0');
    expect(node.setupUniforms).toBe(before);
  });

  it('leaves a node without the hooks untouched, and says so', () => {
    const trim = trimRenderer(TRIMMED_FOR, nodes({ onRunBegin() {} }));
    expect(trim.nodes).toEqual([]);
    expect(trim.why).toContain('BatchHandlerQuad');
    expect(trimRenderer(TRIMMED_FOR, undefined).why).toBe('no WebGL render nodes');
  });

  it('starts switched off for ?trim=off', () => {
    const { node } = fakeNode();
    expect(trimRenderer(TRIMMED_FOR, nodes(node), true).on).toBe(false);
  });
});

describe('the pins on Phaser itself', () => {
  const root = dirname(createRequire(import.meta.url).resolve('phaser/package.json'));

  it('the installed Phaser is the version this was read against: a bump has to re-read BatchHandlerQuad.run', () => {
    expect((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version).toBe(TRIMMED_FOR);
  });

  it('run still sets the uniforms and applies them inside its loop over the batch entries, and calls the hooks this wraps', () => {
    const src = readFileSync(join(root, 'src/renderer/webgl/renderNodes/BatchHandlerQuad.js'), 'utf8');
    const run = between(src, 'run: function (drawingContext)', 'Add a quad to the batch');
    expect(run).toContain('this.onRunBegin(drawingContext)');
    const loop = run.slice(run.indexOf('for (var i = 0; i < subBatches; i++)'));
    expect(loop).toContain('this.setupUniforms(drawingContext)');
    expect(loop).toContain('programManager.applyUniforms(program)');
  });

  it('run asks for the count, then the program, at each sub-batch; the count only touches the additions; and the program is chosen by them, so only the calls trimProgram counts change it', () => {
    const src = readFileSync(join(root, 'src/renderer/webgl/renderNodes/BatchHandlerQuad.js'), 'utf8');
    const run = between(src, 'run: function (drawingContext)', 'Add a quad to the batch');
    expect(run.indexOf('this.finalizeTextureCount(entry.unit)')).toBeGreaterThan(0);
    expect(run.indexOf('programManager.getCurrentProgramSuite()')).toBeGreaterThan(run.indexOf('this.finalizeTextureCount(entry.unit)'));
    const finalize = between(src, 'finalizeTextureCount: function', 'Compare the incoming render options');
    expect(finalize.match(/programManager\.[a-zA-Z]+\(/g)?.sort()).toEqual(['programManager.getAdditionsByTag(', 'programManager.getAdditionsByTag(', 'programManager.replaceAddition(', 'programManager.replaceAddition(']);
    expect(finalize).toContain('this.renderOptions.lighting');
    // an addition's `disable` flag decides the program's key: the node writes it only inside updateShaderConfig
    const outside = src.replace(between(src, 'updateShaderConfig: function ()', 'Draw then empty the current batch'), '');
    expect(outside).not.toMatch(/\.disable\s*=/);
  });

  it('the manager has every call trimProgram counts, and its key is read from the additions and the features only', () => {
    const src = readFileSync(join(root, 'src/renderer/webgl/ProgramManager.js'), 'utf8');
    for (const c of CONFIG_CHANGES) expect(src, c).toContain(`${c}: function`);
    const factory = readFileSync(join(root, 'src/renderer/webgl/ShaderProgramFactory.js'), 'utf8');
    const getKey = between(factory, 'getKey: function', 'Creates a shader program based on');
    expect(getKey).toContain('addition.name');
    expect(getKey).toContain('addition.disable');
  });
});
