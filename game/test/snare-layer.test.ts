import { describe, expect, it, vi } from 'vitest';
import type { PublicState } from '@game/kernel';

const made: { x: number; y: number; ref: string; depth: number; ground: boolean; gone: boolean }[] = [];
vi.mock('../src/kitart', () => ({
  kitImage: (_scene: unknown, x: number, y: number, ref: string) => {
    const rec = { x, y, ref, depth: 0, ground: false, gone: false };
    made.push(rec);
    const img = { rec, setOrigin: () => img, setDepth: (d: number) => { rec.depth = d; return img; }, destroy: () => { rec.gone = true; } };
    return img;
  },
  layOnGround: (img: { rec: { ground: boolean } }) => { img.rec.ground = true; return img; },
}));

const { SnareLayer, SNARE_REF } = await import('../src/scenes/snares');
const { T } = await import('../src/config');
const { loadBundle } = await import('../../tools/test/helpers/world');

const state = (...tiles: [number, number][]) => ({ player: { snares: tiles.map((at) => ({ at, kind: null, readyDay: 1 })) } }) as unknown as PublicState;

describe('a set snare is seen on its tile (G13)', () => {
  it('lies in the middle of its tile, under whoever walks by, once, and goes with the state', () => {
    const scene = { textures: { exists: () => true } };
    const noCast = new Set<never>();
    const layer = new SnareLayer(scene as never, 2.2, noCast);
    layer.refresh(state());
    expect(made).toHaveLength(0);
    layer.refresh(state([3, 4]));
    layer.refresh(state([3, 4]));
    expect(made).toEqual([{ x: 3.5 * T, y: 4.5 * T, ref: SNARE_REF, depth: 2.2, ground: true, gone: false }]);
    expect(noCast.size).toBe(1);
    layer.refresh(state([5, 5]));
    expect(made.map((m) => m.gone)).toEqual([true, false]);
    expect(noCast.size, 'a picture taken up is let go').toBe(1);
    layer.destroy();
    expect(noCast.size).toBe(0);
    expect(made.every((m) => m.gone)).toBe(true);
  });

  it('its picture is in the kit', () => {
    expect(Object.keys(loadBundle().sprites)).toContain(SNARE_REF);
  }, 60_000);
});
