/**
 * The painted ground is drawn with the blending off (painted-meadow.ts solidRun), held on the engine's own state classes: the off reaches the card for the ground's draw alone, and the next
 * draw blends again though its own context says nothing of it. A later engine that hands a mode's `enabled` on, or turns blending on by itself, shows here.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({}));
const { solidRun } = await import('../src/painted-meadow');
const load = createRequire(import.meta.url);
const Wrapper = load(fileURLToPath(new URL('../node_modules/phaser/src/renderer/webgl/wrappers/WebGLGlobalWrapper.js', import.meta.url))) as { prototype: object };

/** the engine's wrapper over a card that only remembers whether it blends */
function card() {
  const gl = { BLEND: 1, on: true, enable: () => { gl.on = true; }, disable: () => { gl.on = false; } };
  const wrapper = Object.assign(Object.create(Wrapper.prototype) as object, { renderer: { gl }, state: { blend: { enabled: true } } }) as {
    updateBlendEnabled(s: { blend: { enabled?: boolean } }): void;
    updateBlend(s: { blend: { enabled?: boolean } }): void;
  };
  return { gl, wrapper };
}

describe('the ground is drawn without blending', () => {
  it('for its own draw alone: the next one blends, though its context never says so', () => {
    const { gl, wrapper } = card();
    const ctx: { state: { blend: { enabled?: boolean } } } = { state: { blend: {} } };
    let during: boolean | undefined;
    solidRun(ctx, wrapper, () => { wrapper.updateBlend(ctx.state); during = gl.on; });
    expect(during).toBe(false);
    expect(gl.on).toBe(true);
    wrapper.updateBlend(ctx.state);
    expect(gl.on).toBe(true);
    expect(ctx.state.blend.enabled).toBeUndefined();
  });

  it('and blends again after a draw that threw', () => {
    const { gl, wrapper } = card();
    const ctx = { state: { blend: {} } };
    expect(() => solidRun(ctx, wrapper, () => { wrapper.updateBlend(ctx.state); throw new Error('lost'); })).toThrow('lost');
    expect(gl.on).toBe(true);
  });
});
