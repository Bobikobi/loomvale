/**
 * A lit speck asks the painted page whether something nearer covers it, and that ask walks every standing piece: asked for every speck in every
 * frame it was the night's whole cost of the air (track #1307, 2.7 of 2.9 ms at the camp). The answer is kept per speck, and asked again once
 * the speck has moved, or on a beat that no two slots share.
 */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedAir, ASK_AGAIN_FRAMES, ASK_AGAIN_ART_PX } = await import('../src/painted-air');
const { GLINT } = await import('../src/air-core');

function fakeImage() {
  const img = {
    visible: true,
    setTint: () => img,
    setPosition: () => img,
    setScale: () => img,
    setAlpha: () => img,
    setDepth: () => img,
    setBlendMode: () => img,
    destroy: () => undefined,
    setVisible: (v: boolean) => ((img.visible = v), img),
  };
  return img;
}

/** the air with no ambient source at play: every ask is the one test source's */
function air(covered: (x: number, y: number) => boolean) {
  const images: ReturnType<typeof fakeImage>[] = [];
  const scene = {
    textures: { exists: () => true },
    add: {
      image: () => {
        const img = fakeImage();
        images.push(img);
        return img;
      },
    },
  };
  return { air: new PaintedAir(scene as never, covered), images };
}

/** a glint's own look (lit, so it asks), with the flight set by the test */
const speck = (vx: number, life: number) => ({ ...GLINT, life: [life, life] as const, vx: [vx, vx] as const, vy: [0, 0] as const, spread: [0, 0] as const, alpha: [1, 1] });
const run = (a: InstanceType<typeof PaintedAir>, spec: ReturnType<typeof speck>, frames: number, cap: number): void => {
  for (let n = 0; n < frames; n++) {
    a.step({
      time: (n * 1000) / 60,
      view: { x: 0, y: 0, width: 160, height: 90 },
      night: false,
      darkness: 1,
      // one birth a frame until the cap is full
      sources: [{ key: 's', spec, rate: { every: 0, cap }, x: 50, y: 50, ground: 60, emitting: true }],
    });
  }
};
/** the ambient motes of the day rise from `inView` too and are not lit, so they never ask */

describe('what covers a lit speck', () => {
  test('is asked at most once a beat while the speck stands still', () => {
    const covered = vi.fn(() => false);
    const { air: a } = air(covered);
    const frames = ASK_AGAIN_FRAMES * 10;
    run(a, speck(0, 1_000_000), frames, 1);
    expect(covered.mock.calls.length).toBeGreaterThanOrEqual(10);
    expect(covered.mock.calls.length).toBeLessThanOrEqual(11);
  });

  test('is asked again as soon as the speck has moved the threshold, so it goes behind a cover without waiting for the beat', () => {
    /** 4 art px a frame: more than the threshold every frame */
    const vx = 60;
    expect(vx / 60).toBeGreaterThan(ASK_AGAIN_ART_PX / 4);
    const covered = vi.fn(() => false);
    const { air: a } = air(covered);
    run(a, speck(vx, 1_000_000), 40, 1);
    expect(covered.mock.calls.length).toBe(40);
  });

  test('is asked at once for a speck born in a slot another has left', () => {
    let hidden = true;
    const covered = vi.fn(() => hidden);
    const { air: a, images } = air(covered);
    // one slot, a life of three frames: each piece after the first takes the slot of one that died
    const spec = speck(0, 50);
    run(a, spec, 1, 1);
    const speckImage = images[images.length - 1]!;
    expect(speckImage.visible).toBe(false);
    hidden = false;
    a.step({ time: 100, view: { x: 0, y: 0, width: 160, height: 90 }, night: false, darkness: 1, sources: [{ key: 's', spec, rate: { every: 0, cap: 1 }, x: 50, y: 50, ground: 60, emitting: true }] });
    expect(speckImage.visible).toBe(true);
  });
});
