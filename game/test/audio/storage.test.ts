/** Persistence tests cover both normal storage and privacy-mode failures. */
import { describe, expect, test, vi } from 'vitest';

import { LEGACY_SOUND_PREF_NAME, readSoundPreference, SOUND_PREF_NAME, writeSoundPreference } from '../../src/audio/storage';
import type { SoundStorage } from '../../src/audio/storage';

class FakeStorage implements SoundStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe('sound preference', () => {
  test('round-trips mute and volume together under the versioned key', () => {
    const storage = new FakeStorage();
    writeSoundPreference(storage, { muted: true, volume: 0.35 });
    expect(readSoundPreference(storage)).toEqual({ muted: true, volume: 0.35 });
    writeSoundPreference(storage, { muted: false, volume: 0.35 });
    expect(readSoundPreference(storage)).toEqual({ muted: false, volume: 0.35 });
  });

  test('keeps a setting saved under the working title and moves it on the next write', () => {
    const storage = new FakeStorage();
    storage.setItem(LEGACY_SOUND_PREF_NAME, '{"muted":true}');
    expect(readSoundPreference(storage)).toEqual({ muted: true, volume: 1 });
    writeSoundPreference(storage, { muted: true, volume: 0.25 });
    expect(storage.getItem(SOUND_PREF_NAME)).toBe('{"muted":true,"volume":0.25}');
    expect(storage.getItem(LEGACY_SOUND_PREF_NAME)).toBeNull();
  });

  test('a setting under the new name wins over one left under the working title, which is never read', () => {
    const storage = new FakeStorage();
    storage.setItem(SOUND_PREF_NAME, '{"muted":false}');
    storage.setItem(LEGACY_SOUND_PREF_NAME, '{"muted":true}');
    const getItem = vi.spyOn(storage, 'getItem');

    expect(readSoundPreference(storage)).toEqual({ muted: false, volume: 1 });
    expect(getItem).not.toHaveBeenCalledWith(LEGACY_SOUND_PREF_NAME);
  });

  test('keeps the setting saved under the working title when the new name cannot be written', () => {
    const storage = new FakeStorage();
    storage.setItem(LEGACY_SOUND_PREF_NAME, '{"muted":true}');
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    expect(() => writeSoundPreference(storage, { muted: false, volume: 1 })).not.toThrow();
    expect(storage.getItem(LEGACY_SOUND_PREF_NAME)).toBe('{"muted":true}');
    expect(storage.getItem(SOUND_PREF_NAME)).toBeNull();
    expect(readSoundPreference(storage)).toEqual({ muted: true, volume: 1 });
  });

  test('defaults to audible if storage throws', () => {
    const storage: SoundStorage = {
      getItem: () => { throw new Error('private mode'); },
      setItem: () => { throw new Error('private mode'); },
    };
    expect(() => writeSoundPreference(storage, { muted: true, volume: 0.25 })).not.toThrow();
    expect(readSoundPreference(storage)).toEqual({ muted: false, volume: 1 });
  });

  test.each([
    ['{"muted":true}', 1],
    ['{"muted":true,"volume":"quiet"}', 1],
    ['{"muted":true,"volume":1e999}', 1],
    ['{"muted":true,"volume":-1}', 0],
    ['{"muted":true,"volume":2}', 1],
    ['{"muted":true,"volume":0}', 0],
  ])('keeps mute and reads a valid volume from %s', (saved, volume) => {
    const storage = new FakeStorage();
    storage.setItem(SOUND_PREF_NAME, saved);
    expect(readSoundPreference(storage)).toEqual({ muted: true, volume });
  });
});
