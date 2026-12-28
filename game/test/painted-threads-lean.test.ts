import { describe, expect, it, vi } from 'vitest';
import { PaintedThreads } from '../src/painted-threads';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

describe("the grass's lean draw", () => {
  it('keeps the camera it sent for one picture only, however the picture was stepped', () => {
    let whole = 0;
    let short = 0;
    const program = { setUniform: (): void => {} };
    const sub = {
      run: (): void => { whole++; },
      manager: { startStandAloneRender: (): void => {}, renderer: { drawInstancedArrays: (): void => { short++; }, normalTexture: {} } },
      programManager: { getCurrentProgramSuite: () => ({ program, vao: {} }) },
    };
    const layer = { submitterNode: sub, bufferUpdateSegments: 0, frameDataTexture: {}, frame: { source: { glTexture: {} } }, memberCount: 1 };
    const grass = new PaintedThreads(4, {} as never) as unknown as { lean(l: unknown, o: unknown): void; forget(): void };
    grass.lean(layer, {});
    const context = { camera: {} };
    const draw = (): void => (sub.run as (c: unknown) => void)(context);
    draw();
    draw();
    expect([whole, short]).toEqual([1, 1]);
    // the next picture: the camera object is the same and has moved, and the loop's frame number may not have
    grass.forget();
    draw();
    expect([whole, short]).toEqual([2, 1]);
  });
});
