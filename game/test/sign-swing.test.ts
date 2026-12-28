import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sound } from '../src/audio';
import { seedOf } from '../src/flicker';
import { SignBoards } from '../src/sign-boards';
import { creakAtPeak, SIGN_SWING, signTuning, signWind } from '../src/sign-swing';
import * as windField from '../src/wind';

vi.mock('../src/audio', () => ({ sound: { signCreak: vi.fn() } }));

const { DEFAULT_WIND } = windField;
const CALM = { ...DEFAULT_WIND, k: 0 };
const FRAME = 1000 / 60;
const VIEW = { x: 0, y: 0, right: 160, bottom: 160 } as Parameters<SignBoards['step']>[1];
const OUTSIDE = { x: 45, y: 0, right: 150, bottom: 160 } as Parameters<SignBoards['step']>[1];
const ID = 'core/test-sign';

function fixture(id = ID, mirrored = false) {
  const image = {
    x: 32, y: 64, width: 64, height: 128, displayWidth: 16, displayHeight: 32,
    originX: 0.5, originY: 1, rotation: 0, visible: true, flipX: mirrored,
    setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setRotation(angle: number) { this.rotation = angle; return this; },
  };
  const rotate = vi.spyOn(image, 'setRotation');
  const boards = new SignBoards();
  boards.add(image as unknown as Parameters<SignBoards['add']>[0], [37, 68], id);
  return { boards, image, rotate };
}

function trace(f: ReturnType<typeof fixture>, wind: typeof DEFAULT_WIND, seconds: number, start = 0) {
  const angles: number[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    f.boards.step(start + i * FRAME, VIEW, wind, 0, 0, true, false, 32, 50);
    angles.push(f.image.rotation);
  }
  return angles;
}

describe('the hanging board', () => {
  beforeEach(() => vi.mocked(sound.signCreak).mockClear());

  it('stays at rest in calm, including with sound enabled', () => {
    const f = fixture();
    for (let i = 0; i < 300; i++) f.boards.step(i * FRAME, VIEW, CALM, 0, 0, true, true, 32, 50);
    expect(f.image.rotation).toBe(0);
    expect(f.rotate).not.toHaveBeenCalled();
    expect(sound.signCreak).not.toHaveBeenCalled();
  });

  it('answers the same front with a lag, then settles when the wind stops', () => {
    const tuning = signTuning(seedOf(ID));
    expect(signWind(100, 70, 3, DEFAULT_WIND, tuning)).toBe(windField.leanSignalAt(100, 70, 3 - tuning.lag, DEFAULT_WIND));
    const f = fixture();
    const gust = trace(f, DEFAULT_WIND, 8);
    expect(Math.max(...gust.map(Math.abs))).toBeGreaterThan(0.02);
    const after = trace(f, CALM, 4, 8_000);
    expect(Math.abs(after[5]!)).toBeGreaterThan(0.001);
    expect(after.slice(-60).every((angle) => angle === 0)).toBe(true);
  });

  it('swings wider in stronger wind, up to the proposed five-degree limit', () => {
    const amplitude = (k: number) => Math.max(...trace(fixture(), { ...DEFAULT_WIND, k }, 16).map(Math.abs));
    expect(amplitude(1)).toBeGreaterThan(amplitude(0.5));
    expect(amplitude(1)).toBeLessThan(SIGN_SWING.maxAngle);
    expect(amplitude(8)).toBe(SIGN_SWING.maxAngle);
  });

  it('gives different replies to the same gust at the same place, by sign id', () => {
    const first = trace(fixture('core/test-sign-1'), DEFAULT_WIND, 8);
    const second = trace(fixture('core/test-sign-2'), DEFAULT_WIND, 8);
    expect(first.some((angle, i) => Math.abs(angle - second[i]!) > 0.001)).toBe(true);
  });

  it('steps smoothly between frames and holds its pose through a long tab pause', () => {
    const f = fixture();
    const angles = trace(f, DEFAULT_WIND, 8);
    const maxChange = 0.004;
    expect(Math.max(...angles.slice(1).map((angle, i) => Math.abs(angle - angles[i]!)))).toBeLessThan(maxChange);
    const before = f.image.rotation;
    f.boards.step(65_000, VIEW, DEFAULT_WIND, 0, 0, true, true, 32, 50);
    expect(f.image.rotation).toBe(before);
    expect(sound.signCreak).not.toHaveBeenCalled();
    f.boards.step(65_000 + FRAME, VIEW, DEFAULT_WIND, 0, 0, true, true, 32, 50);
    expect(Math.abs(f.image.rotation - before)).toBeLessThan(maxChange);
  });

  it('starts downwind around a fixed hinge for both wind directions and both facings', () => {
    for (const mirrored of [false, true]) {
      for (const direction of [1, -1]) {
        const { boards, image } = fixture(ID, mirrored);
        const wind = { ...DEFAULT_WIND, x: direction * DEFAULT_WIND.x };
        const point = (x: number, y: number) => {
          const dx = ((mirrored ? image.width - x : x) / image.width - image.originX) * image.displayWidth;
          const dy = (y / image.height - image.originY) * image.displayHeight;
          const cos = Math.cos(image.rotation);
          const sin = Math.sin(image.rotation);
          return [image.x + dx * cos - dy * sin, image.y + dx * sin + dy * cos] as const;
        };
        const hinge = [24 + (mirrored ? 27 : 37) / 4, 49];
        const [restX] = point(37, 98);
        // Use the hinge as the wind field's origin so every case reads the same gust.
        boards.step(0, VIEW, wind, image.x, image.y, true, false, 32, 50);
        boards.step(FRAME, VIEW, wind, image.x, image.y, true, false, 32, 50);
        expect.soft(point(37, 68)).toEqual(hinge);
        expect.soft(direction * (point(37, 98)[0] - restX), `wind ${direction}, mirrored ${mirrored}`).toBeGreaterThan(0);
      }
    }
  });

  it('creaks only on a seeded crest, with distance falloff and independently of reduced motion', () => {
    const tuning = signTuning(seedOf(ID));
    expect(creakAtPeak(0.7, 0.85, 0.8, tuning)).toBe(0.85);
    expect(creakAtPeak(0.5, 0.7, 0.8, tuning)).toBe(0);
    expect(creakAtPeak(0.7, 0.85, 0, tuning)).toBe(0);
    expect(creakAtPeak(0, 0, 0, tuning)).toBe(0);
    const play = (playerX: number, audible: boolean, id = ID) => {
      vi.mocked(sound.signCreak).mockClear();
      const f = fixture(id);
      const calls: number[] = [];
      for (let i = 0; i < 60 * 40; i++) {
        const count = vi.mocked(sound.signCreak).mock.calls.length;
        f.boards.step(i * FRAME, VIEW, DEFAULT_WIND, 0, 0, false, audible, playerX, 50);
        if (vi.mocked(sound.signCreak).mock.calls.length > count) calls.push(i);
      }
      expect(f.rotate).not.toHaveBeenCalled();
      return { calls, gain: vi.mocked(sound.signCreak).mock.calls[0]?.[1] };
    };
    const near = play(32, true);
    expect(near.calls.length).toBeGreaterThan(2);
    expect(new Set(near.calls.slice(1).map((frame, i) => frame - near.calls[i]!)).size).toBeGreaterThan(1);
    expect(play(32, true, 'core/test-sign-2').calls).not.toEqual(near.calls);
    expect(play(82, true).gain).toBeLessThan(near.gain!);
    expect(play(140, true).calls).toEqual([]);
    expect(play(32, false).calls).toEqual([]);
  });

  it('keeps the resting rectangle and shadow anchor when flipped', () => {
    const f = fixture(ID, true);
    expect(f.image.x - f.image.originX * f.image.displayWidth).toBe(24);
    expect(f.image.y - f.image.originY * f.image.displayHeight).toBe(32);
    expect(f.image.originX).toBe(27 / 64);
    expect([...f.boards.restAt.values()]).toEqual([[32, 64]]);
  });

  it('hears an off-screen board within range and skips wind sampling beyond range', () => {
    const f = fixture();
    const sample = vi.spyOn(windField, 'leanSignalAt');
    f.boards.step(0, OUTSIDE, DEFAULT_WIND, 0, 0, true, true, 140, 50);
    const distantSamples = sample.mock.calls.length;
    for (let i = 1; i <= 600; i++) f.boards.step(i * FRAME, OUTSIDE, DEFAULT_WIND, 0, 0, true, true, 98, 50);
    const totalSamples = sample.mock.calls.length;
    sample.mockRestore();
    expect(distantSamples).toBe(0);
    expect(totalSamples).toBeGreaterThan(0);
    expect(f.rotate).not.toHaveBeenCalled();
    expect(sound.signCreak).toHaveBeenCalled();
  });
});
