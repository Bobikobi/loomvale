/**
 * Puts the settings (settings.ts) to work on the running game: the quality preset sets the RICH groups before
 * the first scene draws, and the frame cap goes to Phaser's loop through the public TimeStep.setFPSLimit.
 * Auto learns while the game runs: the refresh is measured at launch and the frame time is watched through
 * the first seconds of play, and the cap is settled once from both. `?stats=1` shows a small overlay with
 * the numbers; without the flag nothing is drawn. `?rich=` in the URL still wins over the preset.
 */
import type * as Phaser from 'phaser';
import { RICH } from './config';
import { COUNTS, countsDetail, countsLine, resetCounts, summaryOf } from './counters';
import { FrameTimer, measureRefresh, readDevice, type Device } from './device';
import { FrameFloor, fpsMode } from './frame-floor';
import { SETTLE_FRAMES, motionReduced, phoneAsksReducedMotion, readSettings, resolve, richOf, type Effective, type Settings } from './settings';

/** How often the overlay redraws, in ms. */
const OVERLAY_MS = 250;

export interface Perf {
  settings: Settings;
  device: Device;
  effective: Effective;
  timer: FrameTimer;
  /** the steady-30 fallback (frame-floor.ts): `?fps=60|30|auto` */
  floor: FrameFloor;
}

/** Reads the settings and the device, and sets RICH from the preset unless the URL named the groups. Call before the game is made. */
export function startPerf(query: string, storage: Storage | null): Perf {
  const settings = readSettings(storage);
  const device = readDevice();
  const effective = resolve(settings, device);
  if (!new URLSearchParams(query).has('rich')) Object.assign(RICH, richOf(effective.quality, motionReduced(settings, phoneAsksReducedMotion())));
  // a browser driven by a test (webdriver) is no player's device: the governor stays off there. A software-drawn page is a player's, and the one most likely to miss 60.
  const driven = typeof navigator !== 'undefined' && navigator.webdriver === true;
  return { settings, device, effective, timer: new FrameTimer(), floor: new FrameFloor(driven && !new URLSearchParams(query).has('fps') ? '60' : fpsMode(query)) };
}

/**
 * The frame counters (counters.ts, B14 to B16) as the debug door shows them: `counts` is live, `countsDetail()` names each source and layer,
 * `countsReset()` starts the running totals over and `countsSummary()` reads them as mean and max (what the walks print).
 */
export const COUNTS_DOOR = { counts: COUNTS, countsDetail, countsReset: () => resetCounts(), countsSummary: () => summaryOf() } as const;

/** Hands the cap to Phaser's loop; 0 removes the limit. */
export function applyCap(game: { loop: Pick<Phaser.Game['loop'], 'fpsLimit' | 'setFPSLimit'> }, perf: Perf): void {
  perf.effective = resolve(perf.settings, perf.device);
  // the floor holds a game that cannot keep 60 to a steady 30 (never raises a cap that is lower already)
  if (perf.floor.capped && (perf.effective.frameCap === 0 || perf.effective.frameCap > 30)) perf.effective = { ...perf.effective, frameCap: 30 };
  // setFPSLimit restarts a running loop, so it is called only when the limit really changes
  if (game.loop.fpsLimit !== perf.effective.frameCap) game.loop.setFPSLimit(perf.effective.frameCap);
}

/** Measures the refresh, feeds the frame timer, and settles the cap once the world has run for SETTLE_FRAMES frames. */
export function watchPerf(game: Phaser.Game, perf: Perf): void {
  applyCap(game, perf);
  let frames = 0;
  game.events.on('poststep', (_time: number, delta: number) => {
    perf.timer.push(delta);
    if (perf.floor.push(delta, performance.now())) {
      console.info(`frame floor: ${perf.floor.capped ? 'cap to a steady 30, 60 is not held' : 'trying 60 again'} (${perf.floor.line})`);
      applyCap(game, perf);
    }
    if (++frames !== SETTLE_FRAMES) return;
    perf.device.p50 = perf.timer.p50;
    perf.device.p95 = perf.timer.p95;
    applyCap(game, perf);
  });
  void measureRefresh().then((hz) => {
    perf.device.refreshHz = hz;
    applyCap(game, perf);
  });
}

/** The debug overlay of `?stats=1`: fps, frame time, the tier, the preset and the cap, in the HUD's font at 16 px. */
export function showStats(game: Phaser.Game, perf: Perf): void {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:4px;top:4px;z-index:9999;pointer-events:none;white-space:pre;'
    + 'font:16px var(--font);color:#fff;background:rgba(0,0,0,.6);padding:2px 4px';
  document.body.append(box);
  window.setInterval(() => {
    const { device: d, effective: e, timer: t } = perf;
    box.textContent = `fps ${game.loop.actualFps.toFixed(0)}  ms p50 ${t.p50.toFixed(1)} p95 ${t.p95.toFixed(1)}\n`
      + `tier ${d.tier}  screen ${d.refreshHz || '?'} Hz\n`
      + `preset ${e.quality}  cap ${e.frameCap || 'max'}\n`
      + `floor ${perf.floor.line}`
      + (COUNTS.on ? `\n${countsLine(COUNTS)}` : '');
  }, OVERLAY_MS);
}
