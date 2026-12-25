import { describe, expect, it } from 'vitest';
import { PoolWarm } from '../src/pool-warm';

const COMPLETE = 0x8cd5;

/** The engine's pool as it makes a framebuffer: a size not in the pool asks the card whether the new one is whole, and throws when it is not. */
function engine(status = COMPLETE) {
  const log = { asked: 0, made: [] as string[], out: 0, mostOut: 0 };
  class Gl {
    readonly FRAMEBUFFER_COMPLETE = COMPLETE;
    checkFramebufferStatus(): number {
      log.asked++;
      return status;
    }
  }
  const gl = new Gl();
  const idle = new Map<string, number>();
  const pool = {
    setMaxAge: () => undefined,
    get: (w: number, h: number) => {
      const key = `${w}x${h}`;
      if (idle.get(key)) idle.set(key, idle.get(key)! - 1);
      else {
        if (gl.checkFramebufferStatus() !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer status');
        log.made.push(key);
      }
      log.mostOut = Math.max(log.mostOut, ++log.out);
      return { release: () => void (log.out--, idle.set(key, (idle.get(key) ?? 0) + 1)) };
    },
  };
  return { gl, pool, log };
}
const SIZES = (): [number, number][] => [[256, 256], [256, 256], [512, 256], [512, 256], [512, 512], [512, 512]];

/**
 * The question "is this framebuffer whole" is answered only after the card has done all it was sent before: up to 57 ms a framebuffer in the first seconds of a game, 300 to 680 ms
 * in all (issue #1019). All of the pool's framebuffers are of one make and differ in size only, so the first one's answer stands for the rest.
 */
describe('the framebuffers made ahead', () => {
  it('are made one a step, two of each size, and all go back to the pool', () => {
    const { gl, pool, log } = engine();
    const warm = new PoolWarm(pool, SIZES(), gl);
    let steps = 0;
    while (warm.step()) expect(log.made).toHaveLength(++steps);
    expect(log.made).toEqual(['256x256', '256x256', '512x256', '512x256', '512x512', '512x512']);
    expect([log.out, log.mostOut]).toEqual([0, 2]);
  });

  it('ask the card once, for the first of them', () => {
    const { gl, pool, log } = engine();
    const warm = new PoolWarm(pool, SIZES(), gl);
    while (warm.step());
    expect(log.asked).toBe(1);
  });

  it('leave the question as it was for everyone else', () => {
    const { gl, pool, log } = engine();
    const warm = new PoolWarm(pool, SIZES(), gl);
    while (warm.step());
    pool.get(1024, 1024);
    expect(log.asked).toBe(2);
  });

  it('ask when the first request found a spare in the pool, which asks nothing', () => {
    const { gl, pool, log } = engine();
    pool.get(256, 256).release();
    const warm = new PoolWarm(pool, SIZES(), gl);
    while (warm.step());
    // the spare's own question, and the first framebuffer the warm-up makes
    expect(log.asked).toBe(2);
  });

  it('set one function on the context and leave it there', () => {
    const { gl, pool } = engine();
    const warm = new PoolWarm(pool, SIZES(), gl);
    const once = gl.checkFramebufferStatus;
    while (warm.step()) expect(gl.checkFramebufferStatus).toBe(once);
  });

  it('a card that cannot make the first one still says so', () => {
    const { gl, pool } = engine(0x8cd6);
    expect(() => new PoolWarm(pool, SIZES(), gl).step()).toThrow('Framebuffer status');
  });
});
