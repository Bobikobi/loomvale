import { describe, expect, test, vi } from 'vitest';

import { loadThenStart } from '../src/boot-load';

/** a wait that takes no time and keeps what was asked of it */
function rig(load: () => Promise<() => void>) {
  const waits: number[] = [];
  const failed = vi.fn();
  return { waits, failed, run: () => loadThenStart(load, failed, async (ms) => void waits.push(ms)) };
}

describe('the load of the start files (public #1672)', () => {
  test('starts the game once when everything loads', async () => {
    const start = vi.fn();
    const r = rig(async () => start);
    await r.run();
    expect(start).toHaveBeenCalledTimes(1);
    expect(r.failed).not.toHaveBeenCalled();
    expect(r.waits).toEqual([]);
  });

  test('a file that fails once is asked again, and the game starts', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const start = vi.fn();
    let n = 0;
    const r = rig(async () => {
      if (++n === 1) throw new Error('scene.json answered 503');
      return start;
    });
    await r.run();
    expect(n).toBe(2);
    expect(start).toHaveBeenCalledTimes(1);
    expect(r.failed).not.toHaveBeenCalled();
  });

  test('a file that keeps failing is told to the player once, after three tries with a longer wait between', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi.fn(async (): Promise<() => void> => {
      throw new Error('offline');
    });
    const r = rig(load);
    await r.run();
    expect(load).toHaveBeenCalledTimes(3);
    expect(r.waits).toEqual([1000, 3000]);
    expect(r.failed).toHaveBeenCalledTimes(1);
  });

  test('a start that throws is told too and never run twice: a second engine would stand on the first', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const start = vi.fn(() => {
      throw new Error('no WebGL');
    });
    const r = rig(async () => start);
    await r.run();
    expect(start).toHaveBeenCalledTimes(1);
    expect(r.failed).toHaveBeenCalledTimes(1);
  });
});
