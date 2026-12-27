import { describe, expect, it } from 'vitest';
import type { Device } from '../src/device';
import { AUTO_SETTINGS, SETTINGS_KEY, readSettings, resolve, richOf, writeSettings, type Settings } from '../src/settings';

const dev = (tier: Device['tier'], refreshHz = 60, p95 = 0, headless = false, phone = true): Device => ({ tier, headless, phone, refreshHz, p50: p95 / 2, p95, gpuClass: 'unknown' });
const mem = (): { store: Record<string, string>; getItem(k: string): string | null; setItem(k: string, v: string): void } => {
  const store: Record<string, string> = {};
  return { store, getItem: (k) => store[k] ?? null, setItem: (k, v) => void (store[k] = v) };
};

describe('resolve, Auto', () => {
  it('high tier on a fast screen that held its rate gives high and no cap', () => {
    expect(resolve(AUTO_SETTINGS, { ...dev('high', 120, 4), fast: true })).toEqual({ quality: 'high', frameCap: 0 });
  });
  it('high tier stays at 60 when the screen is 60, or the frames are slow, or not measured yet', () => {
    expect(resolve(AUTO_SETTINGS, dev('high', 60, 4)).frameCap).toBe(60);
    expect(resolve(AUTO_SETTINGS, dev('high', 120, 7)).frameCap).toBe(60);
    expect(resolve(AUTO_SETTINGS, dev('high', 0, 0)).frameCap).toBe(60);
  });
  it('mid tier gives medium and 60', () => {
    expect(resolve(AUTO_SETTINGS, dev('mid', 120, 3))).toEqual({ quality: 'medium', frameCap: 60 });
  });
  it('a low phone gets low and 60, never 30, even with a slow p95', () => {
    expect(resolve(AUTO_SETTINGS, dev('low', 60, 20))).toEqual({ quality: 'low', frameCap: 60 });
    expect(resolve(AUTO_SETTINGS, dev('low', 60, 0)).frameCap).toBe(60);
  });
  it('a computer gets high and no cap on every tier', () => {
    for (const tier of ['high', 'mid', 'low'] as const) {
      expect(resolve(AUTO_SETTINGS, dev(tier, 60, 20, false, false))).toEqual({ quality: 'high', frameCap: 0 });
    }
  });
  it('a computer on a fast 120 Hz screen is uncapped, not 120', () => {
    expect(resolve(AUTO_SETTINGS, dev('high', 120, 4, false, false))).toEqual({ quality: 'high', frameCap: 0 });
    expect(resolve(AUTO_SETTINGS, dev('low', 60, 40, true, false))).toEqual({ quality: 'high', frameCap: 0 });
  });
  it('a chosen 30 stays 30 on a computer', () => {
    expect(resolve({ ...AUTO_SETTINGS, frameCap: 30 }, dev('mid', 60, 20, false, false)).frameCap).toBe(30);
  });
});

describe('resolve, headless', () => {
  it('Auto on a headless device keeps high and no cap, even when slow', () => {
    expect(resolve(AUTO_SETTINGS, dev('low', 60, 40, true))).toEqual({ quality: 'high', frameCap: 0 });
  });
  it('a chosen value still stands there', () => {
    expect(resolve({ ...AUTO_SETTINGS, quality: 'low', frameCap: 30 }, dev('low', 60, 40, true))).toEqual({ quality: 'low', frameCap: 30 });
  });
});

describe('resolve, overrides', () => {
  const s = (o: Partial<Settings>): Settings => ({ ...AUTO_SETTINGS, ...o });
  it('a chosen quality stands whatever the tier', () => {
    expect(resolve(s({ quality: 'high' }), dev('low')).quality).toBe('high');
    expect(resolve(s({ quality: 'low' }), dev('high')).quality).toBe('low');
    expect(resolve(s({ quality: 'medium' }), dev('high')).quality).toBe('medium');
  });
  it('a chosen cap stands, bounded by the screen', () => {
    expect(resolve(s({ frameCap: 30 }), dev('high', 120, 1)).frameCap).toBe(30);
    expect(resolve(s({ frameCap: 60 }), dev('low', 120)).frameCap).toBe(60);
    expect(resolve(s({ frameCap: 120 }), dev('mid', 120)).frameCap).toBe(120);
    expect(resolve(s({ frameCap: 120 }), dev('mid', 60)).frameCap).toBe(0);
    expect(resolve(s({ frameCap: 120 }), dev('mid', 0)).frameCap).toBe(120);
    expect(resolve(s({ frameCap: 'max' }), dev('mid', 90)).frameCap).toBe(0);
  });
});

describe('richOf', () => {
  it('maps the presets to the groups: motion from medium up, its high-only part on high', () => {
    expect(richOf('low', false)).toEqual({ detail: false, motion: false, motionFull: false, light: false });
    expect(richOf('medium', false)).toEqual({ detail: true, motion: true, motionFull: false, light: true });
    expect(richOf('high', false)).toEqual({ detail: true, motion: true, motionFull: true, light: true });
  });
  it('reduced motion takes both motion flags off on every preset (G29)', () => {
    for (const q of ['low', 'medium', 'high'] as const) {
      const r = richOf(q, true);
      expect(r.motion).toBe(false);
      expect(r.motionFull).toBe(false);
    }
    expect(richOf('medium', true)).toEqual({ detail: true, motion: false, motionFull: false, light: true });
  });
  it('motionFull is never on without motion', () => {
    for (const q of ['low', 'medium', 'high'] as const) for (const r of [false, true]) expect(richOf(q, r).motionFull && !richOf(q, r).motion).toBe(false);
  });
});

describe('storage', () => {
  it('round-trips', () => {
    const m = mem();
    const s: Settings = {
      quality: 'high', frameCap: 120, reducedMotion: true, textSize: 20, stickSide: 'right', buttonSize: 'large', walkPace: 'brisk',
    };
    writeSettings(m, s);
    expect(readSettings(m)).toEqual(s);
  });
  it('falls back to Auto on nothing, junk or wrong fields', () => {
    const m = mem();
    expect(readSettings(m)).toEqual(AUTO_SETTINGS);
    expect(readSettings(null)).toEqual(AUTO_SETTINGS);
    m.store[SETTINGS_KEY] = '{not json';
    expect(readSettings(m)).toEqual(AUTO_SETTINGS);
    m.store[SETTINGS_KEY] = '"text"';
    expect(readSettings(m)).toEqual(AUTO_SETTINGS);
    m.store[SETTINGS_KEY] = JSON.stringify({ quality: 'ultra', frameCap: 45, reducedMotion: 'yes' });
    expect(readSettings(m)).toEqual(AUTO_SETTINGS);
    m.store[SETTINGS_KEY] = JSON.stringify({ quality: 'low' });
    expect(readSettings(m)).toEqual({ ...AUTO_SETTINGS, quality: 'low' });
    m.store[SETTINGS_KEY] = JSON.stringify({
      quality: 'high', frameCap: 60, reducedMotion: true, textSize: 18, stickSide: 'up', buttonSize: 'large',
    });
    expect(readSettings(m)).toEqual({
      quality: 'high', frameCap: 60, reducedMotion: true, textSize: 18, stickSide: 'left', buttonSize: 'large', walkPace: 'calm',
    });
    m.store[SETTINGS_KEY] = JSON.stringify({
      quality: 'low', frameCap: 30, reducedMotion: true, textSize: 20, stickSide: 'right', buttonSize: 2, walkPace: 'fast',
    });
    expect(readSettings(m)).toEqual({
      quality: 'low', frameCap: 30, reducedMotion: true, textSize: 20, stickSide: 'right', buttonSize: 'medium', walkPace: 'calm',
    });
  });
  it('survives a storage that throws', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(readSettings(bad)).toEqual(AUTO_SETTINGS);
    expect(() => writeSettings(bad, AUTO_SETTINGS)).not.toThrow();
  });
});
