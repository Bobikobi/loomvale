import { describe, expect, test, vi } from 'vitest';
import { guardStep } from '../src/step-guard';
import { graphicsFault, hasWebGL } from '../src/ui/notice';

/** A page whose canvas gives the contexts named. */
const page = (...kinds: string[]) => ({ createElement: () => ({ getContext: (kind: string) => (kinds.includes(kind) ? { getExtension: () => null } : null) }) }) as unknown as Document;

describe('a browser with no graphics engine', () => {
  test('either WebGL will do, a plain canvas alone will not', () => {
    expect(hasWebGL(page('webgl2', 'webgl'))).toBe(true);
    expect(hasWebGL(page('webgl'))).toBe(true);
    expect(hasWebGL(page('2d'))).toBe(false);
  });

  test("the engine's own words for a context it could not use are known, a fault of the game is not", () => {
    for (const words of ['Cannot create WebGL context, aborting.', 'WebGL unsupported', 'ANGLE_instanced_arrays extension not supported.', 'OES_vertex_array_object extension not supported.'])
      expect(graphicsFault(new Error(words)), words).toBe(true);
    expect(graphicsFault(new TypeError("Cannot read properties of null (reading 'update')"))).toBe(false);
  });
});

describe('a frame that throws', () => {
  test('the engine goes on over it, and after thirty in a row the player is told once', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.fn();
    let fails = true;
    let frames = 0;
    const step = guardStep(() => { frames += 1; if (fails) throw new Error('x'); }, broken);
    for (let i = 0; i < 29; i++) step();
    // a good frame starts the count again
    fails = false;
    step();
    fails = true;
    for (let i = 0; i < 29; i++) step();
    expect(broken).not.toHaveBeenCalled();
    step();
    expect(broken).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 40; i++) step();
    expect(broken).toHaveBeenCalledTimes(1);
    expect(frames).toBe(29 + 1 + 30 + 40);
    quiet.mockRestore();
  });

  test('its arguments are passed on', () => {
    const seen: unknown[] = [];
    guardStep((time: number, delta: number) => seen.push(time, delta), () => undefined)(5, 16);
    expect(seen).toEqual([5, 16]);
  });
});
