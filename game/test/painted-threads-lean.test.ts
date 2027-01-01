import { describe, expect, it, vi } from 'vitest';
import { PaintedThreads } from '../src/painted-threads';

vi.mock('phaser', () => ({
  default: {
    Core: { Events: { PRE_RENDER: 'prerender' } },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Cameras: { Scene2D: { Events: { FOLLOW_UPDATE: 'followupdate' } } },
    Renderer: { WebGL: { WebGLRenderer: class {} } },
  },
}));

/** the part of an emitter the threads use */
function emitter() {
  const on = new Map<string, Set<() => void>>();
  const of = (name: string): Set<() => void> => on.get(name) ?? on.set(name, new Set()).get(name)!;
  return {
    on: (name: string, f: () => void): void => void of(name).add(f),
    once: (name: string, f: () => void): void => void of(name).add(f),
    off: (name: string, f: () => void): void => void of(name).delete(f),
    emit: (name: string): void => [...of(name)].forEach((f) => f()),
  };
}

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
    const events = emitter();
    const scene = emitter();
    const world = { game: { events, renderer: {} }, events: scene, cameras: { main: emitter() } };
    const grass = new PaintedThreads(4, { wind: () => undefined } as never);
    // no WebGL here: the build stops after it has hung its listeners
    expect(grass.build(world as never, 0, 0)).toBe(false);
    (grass as unknown as { lean(l: unknown, o: unknown): void }).lean(layer, {});
    const context = { camera: {} };
    const draw = (): void => (sub.run as (c: unknown) => void)(context);
    draw();
    draw();
    expect([whole, short]).toEqual([1, 1]);
    // the next picture: the camera object is the same and has moved, and the loop's frame number may not have
    events.emit('prerender');
    draw();
    expect([whole, short]).toEqual([2, 1]);
    // a scene that is gone leaves nothing on the game's emitter
    draw();
    scene.emit('shutdown');
    events.emit('prerender');
    draw();
    expect([whole, short]).toEqual([2, 3]);
  });

  it('draws six corners a tuft of the real meadow, and four of everything else', () => {
    const counts = (real: boolean): { sent: number[]; other: number } => {
      const sent: number[] = [];
      const renderer = { drawInstancedArrays: (...a: unknown[]): void => { sent.push(a[5] as number); }, normalTexture: {} };
      const own = renderer.drawInstancedArrays;
      const sub = {
        // the engine's own path, which asks for four
        run: (context: unknown): void => renderer.drawInstancedArrays(context, [], {}, {}, 0, 4, 1),
        manager: { startStandAloneRender: (): void => {}, renderer },
        programManager: { getCurrentProgramSuite: () => ({ program: { setUniform: (): void => {} }, vao: {} }) },
      };
      const layer = { submitterNode: sub, bufferUpdateSegments: 0, frameDataTexture: {}, frame: { source: { glTexture: {} } }, memberCount: 1 };
      const grass = new PaintedThreads(4, { wind: () => undefined, ...(real ? { realRoot: () => 0 } : {}) } as never);
      (grass as unknown as { lean(l: unknown, o: unknown): void }).lean(layer, {});
      const context = { camera: {} };
      sub.run(context);
      sub.run(context);
      // whatever another layer draws next goes through the renderer as it was
      expect(renderer.drawInstancedArrays).toBe(own);
      const before = sent.length;
      renderer.drawInstancedArrays(context, [], {}, {}, 0, 4, 1);
      return { sent: sent.slice(0, before), other: sent[before]! };
    };
    expect(counts(true)).toEqual({ sent: [6, 6], other: 4 });
    expect(counts(false)).toEqual({ sent: [4, 4], other: 4 });
  });
});
