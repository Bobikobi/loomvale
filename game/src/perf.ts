/**
 * Puts the settings (settings.ts) to work on the running game: the quality preset sets the RICH groups before
 * the first scene draws, and the frame cap goes to Phaser's loop through the public TimeStep.setFPSLimit.
 * Auto learns while the game runs: the refresh is measured at launch and the frame time is watched through
 * the first seconds of play, and the cap is settled from both; a phone's screen may be tried at its own rate after (screen-rate.ts). `?stats=1` shows a small overlay with
 * the numbers; without the flag nothing is drawn. `?rich=` in the URL still wins over the preset.
 */
import type * as Phaser from 'phaser';
import { RICH } from './config';
import { COUNTS, countsDetail, countsLine, resetCounts, summaryOf } from './counters';
import { FrameHistogram, FrameTimer, canvasClassOf, measureRefresh, readDevice, type Device } from './device';
import { watchFrameTime } from './frame-time';
import { s1 } from './net/s1';
import { ScreenRate } from './screen-rate';
import { SETTLE_FRAMES, motionReduced, phoneAsksReducedMotion, readSettings, resolve, richOf, type Effective, type Settings } from './settings';

/** How often the overlay redraws, in ms. */
const OVERLAY_MS = 250;

export interface Perf {
  settings: Settings;
  device: Device;
  effective: Effective;
  timer: FrameTimer;
}

/** Reads the settings and the device, and sets RICH from the preset unless the URL named the groups. Call before the game is made. */
export function startPerf(query: string, storage: Storage | null): Perf {
  const settings = readSettings(storage);
  const device = readDevice();
  const effective = resolve(settings, device);
  if (!new URLSearchParams(query).has('rich')) Object.assign(RICH, richOf(effective.quality, motionReduced(settings, phoneAsksReducedMotion())));
  return { settings, device, effective, timer: new FrameTimer() };
}

/**
 * The frame counters (counters.ts, B14 to B16) as the debug door shows them: `counts` is live, `countsDetail()` names each source and layer,
 * `countsReset()` starts the running totals over and `countsSummary()` reads them as mean and max (what the walks print).
 */
export const COUNTS_DOOR = { counts: COUNTS, countsDetail, countsReset: () => resetCounts(), countsSummary: () => summaryOf() } as const;

/** Hands the cap to Phaser's loop; 0 removes the limit. */
export function applyCap(game: { loop: Pick<Phaser.Game['loop'], 'fpsLimit' | 'setFPSLimit'> }, perf: Perf): void {
  perf.effective = resolve(perf.settings, perf.device);
  // setFPSLimit restarts a running loop, so it is called only when the limit really changes
  if (game.loop.fpsLimit !== perf.effective.frameCap) game.loop.setFPSLimit(perf.effective.frameCap);
}

/** Frames of play counted before the one report of a session is sent (the server refuses fewer than S1_FRAMES_MIN); about half a minute of play. */
export const FRAMES_SENT_AT = 1800;

/**
 * Measures the refresh, feeds the frame timer, and settles the cap once the world has run for SETTLE_FRAMES frames. It also counts the frames
 * of play into 12 time ranges and, once, after FRAMES_SENT_AT of them, sends the counts with the GPU class Auto already read and a size class
 * (CT-4): `playing` says the player is in the game (no loading, no title), and the frame after the tab was hidden is not counted.
 */
export function watchPerf(game: Phaser.Game, perf: Perf, playing: () => boolean = () => true): void {
  applyCap(game, perf);
  watchFrameTime(game);
  let frames = 0;
  const seen = new FrameHistogram();
  document.addEventListener('visibilitychange', () => seen.skip());
  // a phone's screen rate: the frame's own work, step start to render end, is clocked only until the trial is decided
  const rate = perf.device.phone && !perf.device.headless ? new ScreenRate() : undefined;
  let began = 0;
  let work = 0;
  const begin = () => void (began = performance.now());
  const end = () => void (work = began > 0 ? performance.now() - began : 0);
  if (rate) {
    game.events.on('prestep', begin);
    game.events.on('postrender', end);
  }
  game.events.on('poststep', (_time: number, delta: number) => {
    perf.timer.push(delta);
    if (rate && perf.settings.frameCap === 'auto' && playing() && document.visibilityState === 'visible') {
      const watching = rate.state === 'watch';
      // after the step: a cap changed inside it restarts the loop, and the step under way then asks for its next frame too, so two chains of frames call the game
      if (rate.frame(perf.device, game.loop.rawDelta || delta, work)) queueMicrotask(() => applyCap(game, perf));
      if (watching && rate.state !== 'watch') {
        game.events.off('prestep', begin);
        game.events.off('postrender', end);
      }
    }
    // the raw frame time, not Phaser's smoothed delta (its rolling average would hide the long frames this counts); the first SETTLE_FRAMES are warm-up
    if (seen.total < FRAMES_SENT_AT && frames >= SETTLE_FRAMES && playing() && document.visibilityState === 'visible') {
      seen.push(game.loop.rawDelta || delta);
      if (seen.total === FRAMES_SENT_AT) {
        const canvas = game.canvas;
        s1.frames({ gpu: perf.device.gpuClass, size: canvasClassOf(canvas.width, canvas.height), hist: [...seen.counts] });
      }
    }
    if (++frames !== SETTLE_FRAMES) return;
    perf.device.p50 = perf.timer.p50;
    perf.device.p95 = perf.timer.p95;
    // after the step: a cap changed inside it restarts the loop, and the step under way then asks for its next frame too, so two chains of frames call the game
    queueMicrotask(() => applyCap(game, perf));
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
      + `preset ${e.quality}  cap ${e.frameCap || 'max'}`
      + (COUNTS.on ? `\n${countsLine(COUNTS)}` : '');
  }, OVERLAY_MS);
}
