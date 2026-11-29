/** The renderer's uniform trim (game/src/render-trim.ts): what it skips, what it never skips, and the pins that send a Phaser bump back to Phaser's source. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRIMMED_FOR, trimQuad, trimRenderer, type Trim } from '../src/render-trim';

const fresh = (): Trim => ({ on: true, nodes: [], why: '', runs: 0, setupSkipped: 0, applySkipped: 0 });

/** A node shaped like Phaser's `BatchHandlerQuad`: `run` calls the hooks in the order Phaser's does, for the programs of its entries. */
function fakeNode(texRes = false) {
  const calls = { setup: 0, apply: [] as unknown[] };
  const node = {
    renderOptions: { texRes },
    programManager: {
      applyUniforms(program: unknown): void {
        calls.apply.push(program);
      },
    },
    onRunBegin(): void {},
    setupUniforms(): void {
      calls.setup += 1;
    },
    run(entries: unknown[]): void {
      this.onRunBegin();
      for (const program of entries) {
        this.setupUniforms();
        this.programManager.applyUniforms(program);
      }
    },
  };
  return { node, calls };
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

describe('the guard', () => {
  const nodes = (quad: unknown) => ({ getNode: () => quad as never });

  it('patches the quad batch on the pinned version', () => {
    const { node } = fakeNode();
    const trim = trimRenderer(TRIMMED_FOR, nodes(node));
    expect(trim.nodes).toEqual(['BatchHandlerQuad']);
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
    const run = src.slice(src.indexOf('run: function (drawingContext)'), src.indexOf('Add a quad to the batch'));
    expect(run).toContain('this.onRunBegin(drawingContext)');
    const loop = run.slice(run.indexOf('for (var i = 0; i < subBatches; i++)'));
    expect(loop).toContain('this.setupUniforms(drawingContext)');
    expect(loop).toContain('programManager.applyUniforms(program)');
  });
});
