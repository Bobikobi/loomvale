/** Defensive persistence helpers for the audio preference. */

export const SOUND_PREF_NAME = 'openfold.sound.1';
/** The preference's name under the working title: read while the new one is missing, removed on the next write. */
export const LEGACY_SOUND_PREF_NAME = 'mistvale.sound.1';

export interface SoundStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SoundPreference {
  muted: boolean;
  volume: number;
}

export function soundVolume(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
}

export function readSoundPreference(storage: SoundStorage | null | undefined): SoundPreference {
  try {
    const saved = storage?.getItem(SOUND_PREF_NAME) ?? storage?.getItem(LEGACY_SOUND_PREF_NAME);
    const value: unknown = saved == null ? null : JSON.parse(saved);
    if (typeof value === 'object' && value !== null) {
      const { muted, volume } = value as { muted?: unknown; volume?: unknown };
      return { muted: muted === true, volume: soundVolume(volume) };
    }
  } catch {
    // Sound remains usable when storage is unavailable or malformed.
  }
  return { muted: false, volume: 1 };
}

export function writeSoundPreference(storage: SoundStorage | null | undefined, preference: SoundPreference): void {
  try {
    storage?.setItem(SOUND_PREF_NAME, JSON.stringify(preference));
    storage?.removeItem?.(LEGACY_SOUND_PREF_NAME);
  } catch {
    // Sound remains usable when storage is unavailable or full.
  }
}
