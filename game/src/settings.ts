/**
 * The player's settings and how Auto resolves them: a quality preset (Low, Medium, High), a frame-rate cap
 * (30, 60, 120, max) and reduced motion, each of them either chosen or Auto, and the phone's controls: the side
 * the stick stands on and the size of the buttons. Auto picks from the device
 * (device.ts): the tier gives the preset, and the measured refresh and frame time give the cap. The choice
 * lives in localStorage under one key, read defensively like the sound preference (audio/storage.ts), so a
 * missing or corrupt value is Auto. Nothing here changes a rule of the game: the kernel never sees it.
 */
import type { Rich } from './config';
import type { Device } from './device';
import { WALK_PACES, type WalkPace } from './walkfeel';

export const SETTINGS_KEY = 'openfold.settings.1';

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export type FrameCap = 'auto' | 30 | 60 | 120 | 'max';

/** The smallest word of a window in px: 16 is the floor (G29) and the kit's own size, 18 and 20 scale every window's type up with it. */
export type TextSize = 16 | 18 | 20;

/** The side of the screen the stick stands on; the buttons take the other side. */
export type StickSide = 'left' | 'right';

/** The size of the touch buttons, as a scale on the layout's current sizes. */
export type ButtonSize = 'small' | 'medium' | 'large';

/** Small and Large scale every action button and the stick ring; Medium is today's size. */
export const BUTTON_SCALE: Readonly<Record<ButtonSize, number>> = { small: 0.85, medium: 1, large: 1.2 };

export interface Settings {
  quality: Quality;
  frameCap: FrameCap;
  /** on: no motion whatever the phone says; off: the phone's own prefers-reduced-motion decides */
  reducedMotion: boolean;
  textSize: TextSize;
  stickSide: StickSide;
  buttonSize: ButtonSize;
  /** how she goes with nothing asked but a direction */
  walkPace: WalkPace;
}

export const AUTO_SETTINGS: Readonly<Settings> = {
  quality: 'auto', frameCap: 'auto', reducedMotion: false, textSize: 16, stickSide: 'left', buttonSize: 'medium', walkPace: 'calm',
};

export interface Effective {
  quality: 'low' | 'medium' | 'high';
  /** frames a second at most, 0 for no cap (the screen's own rate) */
  frameCap: 0 | 30 | 60 | 120;
}

/** A phone's screen above this refresh in Hz is tried at its own rate under Auto (screen-rate.ts)... */
export const TRIAL_ABOVE_HZ = 65;
/** ...where the p95 of a frame's own work in ms is under this, which leaves room in a fast screen's frame. */
export const HIGH_P95_MS = 6;
/** Frames the world is watched before Auto may change the cap. */
export const SETTLE_FRAMES = 120;

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function settingsStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const QUALITIES: readonly Quality[] = ['auto', 'low', 'medium', 'high'];
const CAPS: readonly FrameCap[] = ['auto', 30, 60, 120, 'max'];
export const TEXT_SIZES: readonly TextSize[] = [16, 18, 20];
export const STICK_SIDES: readonly StickSide[] = ['left', 'right'];
export const BUTTON_SIZES: readonly ButtonSize[] = ['small', 'medium', 'large'];

/** The stored settings; every field that is missing or wrong falls back to Auto. */
export function readSettings(storage: SettingsStorage | null | undefined): Settings {
  try {
    const saved = storage?.getItem(SETTINGS_KEY);
    if (saved === null || saved === undefined) return { ...AUTO_SETTINGS };
    const v: unknown = JSON.parse(saved);
    if (typeof v !== 'object' || v === null) return { ...AUTO_SETTINGS };
    const o = v as Record<string, unknown>;
    return {
      quality: QUALITIES.find((q) => q === o.quality) ?? 'auto',
      frameCap: CAPS.find((c) => c === o.frameCap) ?? 'auto',
      reducedMotion: o.reducedMotion === true,
      textSize: TEXT_SIZES.find((t) => t === o.textSize) ?? 16,
      stickSide: STICK_SIDES.find((v) => v === o.stickSide) ?? 'left',
      buttonSize: BUTTON_SIZES.find((v) => v === o.buttonSize) ?? 'medium',
      walkPace: WALK_PACES.find((v) => v === o.walkPace) ?? 'calm',
    };
  } catch {
    return { ...AUTO_SETTINGS };
  }
}

export function writeSettings(storage: SettingsStorage | null | undefined, s: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // The game stays playable when storage is unavailable or full.
  }
}

/** Forgets the stored record, so every row is Auto again. */
export function clearSettings(storage: SettingsStorage | null | undefined): void {
  try {
    storage?.removeItem?.(SETTINGS_KEY);
  } catch {
    // nothing to clear when storage is unavailable
  }
}

/** The preset Auto gives a tier. */
function qualityOfTier(tier: Device['tier']): Effective['quality'] {
  return tier === 'high' ? 'high' : tier === 'mid' ? 'medium' : 'low';
}

/** The cap Auto gives a device, from what is measured so far (zeros mean not measured: stay at 60). */
function autoCap(d: Device): Effective['frameCap'] {
  // a computer or laptop is never held back; Auto never resolves to 30 anywhere (owner 16.12, 18.12)
  if (!d.phone) return 0;
  // a fast screen that held its own rate on trial gets it (0); never a rate that does not divide the screen's
  return d.fast ? 0 : 60;
}

/** The preset and cap in force: a chosen value stands (a cap is bounded by the screen), Auto resolves from the device. */
export function resolve(s: Settings, d: Device): Effective {
  // a headless or software-drawn browser is no phone: Auto keeps the full game and withholds no frame
  const quality = s.quality === 'auto' ? (d.headless || !d.phone ? 'high' : qualityOfTier(d.tier)) : s.quality;
  let frameCap: Effective['frameCap'];
  if (s.frameCap === 'auto') frameCap = d.headless ? 0 : autoCap(d);
  else if (s.frameCap === 'max') frameCap = 0;
  else frameCap = s.frameCap;
  // a cap above the screen's refresh changes nothing, so it is the screen's own rate
  if (frameCap !== 0 && d.refreshHz > 0 && frameCap > d.refreshHz) frameCap = 0;
  return { quality, frameCap };
}

/**
 * The ?rich= groups a preset draws. Motion is on from medium up (the preset a mid phone gets must show the valley
 * moving: charter section 6); `motionFull`, its high-only part, only on high. Reduced motion takes both off
 * whatever the preset says (G29).
 */
export function richOf(quality: Effective['quality'], reducedMotion: boolean): Rich {
  const high = quality === 'high';
  const low = quality === 'low';
  return { detail: !low, motion: !low && !reducedMotion, motionFull: high && !reducedMotion, light: !low };
}

/** Whether motion is off: the player's own choice, else what the phone asks for (prefers-reduced-motion). */
export function motionReduced(s: Settings, phoneAsks: boolean): boolean {
  return s.reducedMotion || phoneAsks;
}

/** Whether the phone asks for reduced motion; false where the browser cannot say. */
export function phoneAsksReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** What Auto came to on this device, for the label beside a row: "Auto - high" and "Auto - 120 Hz cap" (0 is no cap: the screen's own rate). */
export function autoQualityLabel(e: Effective): string {
  return `Auto - ${e.quality}`;
}

export function autoCapLabel(e: Effective, d: Device): string {
  const hz = e.frameCap === 0 ? d.refreshHz : e.frameCap;
  return hz > 0 ? `Auto - ${hz} Hz` : 'Auto';
}
