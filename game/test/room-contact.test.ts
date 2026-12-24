/** The soft dark patch under the player in a room: how it falls off, how large it is, and that it lies on the floor under the night's shade. */
import { describe, expect, it, vi } from 'vitest';
import { CONTACT_DEPTH, contactFall, contactSize, roomContact, solesUp } from '../src/room-contact';
import { SHADE_DEPTH } from '../src/room-shade';

vi.mock('phaser', () => ({ default: {}, Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } }, BlendModes: {} }));

describe("the patch under the player's feet", () => {
  it('is whole in the middle, gone at the edge, and never grows darker on the way out', () => {
    expect(contactFall(0)).toBe(1);
    expect(contactFall(1)).toBe(0);
    for (let r = 0; r < 1; r += 0.05) expect(contactFall(r + 0.05)).toBeLessThanOrEqual(contactFall(r));
  });

  it('grows with the figure, so a taller race has a larger one', () => {
    const [human, elf] = [contactSize(24), contactSize(24 * 1.13)];
    expect(elf.w / human.w).toBeCloseTo(1.13, 6);
    expect(elf.h / human.h).toBeCloseTo(1.13, 6);
  });

  it('lies under the soles as the sheet draws them, not at one height for every sheet', () => {
    expect(solesUp({ bottom: 100, h: 128 }, 0.25)).toBeCloseTo(6.75, 6);
    expect(solesUp({ bottom: 104, h: 128 }, 0.25)).toBeCloseTo(5.75, 6);
  });

  it('lies on the floor: over the rugs, under what stands and under the night', () => {
    expect(CONTACT_DEPTH).toBeGreaterThan(1.5);
    expect(CONTACT_DEPTH).toBeLessThan(2);
    expect(CONTACT_DEPTH).toBeLessThan(SHADE_DEPTH);
  });

  it('makes its texture once, whatever the number of rooms', () => {
    const made: string[] = [];
    const image: Record<string, unknown> = {};
    for (const m of ['setOrigin', 'setDisplaySize', 'setTint', 'setAlpha', 'setDepth']) image[m] = () => image;
    const ctx = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => undefined };
    const scene = {
      textures: { exists: (k: string) => made.includes(k), createCanvas: (k: string) => (made.push(k), { getContext: () => ctx, refresh: () => undefined, setFilter: () => undefined }) },
      add: { image: () => image },
    } as unknown as Parameters<typeof roomContact>[0];
    for (let i = 0; i < 10; i++) roomContact(scene, 24, 0);
    expect(made).toHaveLength(1);
  });
});
