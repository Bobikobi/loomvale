/**
 * Puts a change of the settings (settings.ts) to work at once, for the Settings window (ui/settings-window.ts):
 * the record is kept, the frame cap goes to the loop (perf.ts applyCap), the quality groups are redrawn into RICH,
 * and the text size, reduced motion and controls choices go to the page as attributes the stylesheets and touch
 * controls read (ui/settings.css, style.css and ui/touch.ts).
 * The window holds no rule of its own: it asks this and shows what comes back.
 */
import { RICH } from './config';
import { applyCap, type Perf } from './perf';
import {
  AUTO_SETTINGS, autoCapLabel, autoQualityLabel, clearSettings, motionReduced, phoneAsksReducedMotion, resolve, richOf, writeSettings,
  type Effective, type Settings, type SettingsStorage,
} from './settings';
import type { WalkPace } from './walkfeel';

/** The page's root, as far as settings touch it. */
export interface Root {
  dataset: Record<string, string | undefined>;
}

/** Display and touch-control preferences as attributes on the page root. */
export function applyDisplay(root: Root, s: Settings, phoneAsks = phoneAsksReducedMotion()): void {
  root.dataset.textSize = String(s.textSize);
  root.dataset.motion = motionReduced(s, phoneAsks) ? 'reduced' : 'full';
  root.dataset.stickSide = s.stickSide;
  root.dataset.buttonSize = s.buttonSize;
}

export interface Host {
  perf: Perf;
  game?: Parameters<typeof applyCap>[0];
  applyGraphics?: (effective: Effective) => void;
  storage: SettingsStorage | null;
  root: Root;
  /** the page named its ?rich= groups: the preset does not override them */
  richFromUrl: boolean;
  /** hands the walk's pace to the controls; absent on a page that offers no choice of it (the 3D door) */
  walk?: (pace: WalkPace) => void;
}

export class SettingsApplier {
  constructor(private readonly host: Host) {}

  get settings(): Settings {
    return this.host.perf.settings;
  }

  /** Whether this page offers the walk's pace. */
  get offersWalk(): boolean {
    return this.host.walk !== undefined;
  }

  /** Changes some fields: kept, then applied at once. */
  set(patch: Partial<Settings>): Settings {
    return this.take({ ...this.settings, ...patch }, true);
  }

  /** Every row back to Auto, the stored record cleared. */
  reset(): Settings {
    clearSettings(this.host.storage);
    return this.take({ ...AUTO_SETTINGS }, false);
  }

  /** What Auto came to on this device, for the label beside the quality row. */
  qualityAuto(): string {
    return autoQualityLabel(resolve(AUTO_SETTINGS, this.host.perf.device));
  }

  /** ...and beside the frame-rate row. */
  capAuto(): string {
    const e = resolve(AUTO_SETTINGS, this.host.perf.device);
    return autoCapLabel(e, this.host.perf.device);
  }

  private take(next: Settings, keep: boolean): Settings {
    const { perf, game, applyGraphics, storage, root, richFromUrl, walk } = this.host;
    perf.settings = next;
    if (keep) writeSettings(storage, next);
    if (game) applyCap(game, perf);
    else {
      perf.effective = resolve(next, perf.device);
      applyGraphics?.(perf.effective);
    }
    if (!richFromUrl) Object.assign(RICH, richOf(perf.effective.quality, motionReduced(next, phoneAsksReducedMotion())));
    applyDisplay(root, next);
    walk?.(next.walkPace);
    return next;
  }
}
