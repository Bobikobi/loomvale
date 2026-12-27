/**
 * The stepped frame clock, for a measure that counts what a frame does and must not depend on how fast the machine draws.
 *
 * In the page `requestAnimationFrame` callbacks queue and run once per `window.__step(dt)`, with a virtual time that grows by exactly `dt`; `performance.now` and `Date.now` are virtual
 * too (a step's time plus a tick a call, so a loop that waits for a budget still ends, after the same count of calls whatever the machine does), and `Math.random` is seeded again at
 * every step. The game's own clock then runs in steps of 1000/60 ms of game time, and a frame shows what it shows at that moment of game time, on a runner at a frame a second as on a
 * GPU at sixty. The recipe is `pixel:compare --freeze`'s own (tools/src/pixel-compare.ts, #1435): its seeded random and frozen clock are re-exported here, not copied.
 */

export { RANDOM_SEED, SEEDED_RANDOM, FROZEN_CLOCK } from './pixel-compare';

/** The frame step of the stepped clock, ms of game time. */
export const STEP_MS = 1000 / 60;

/**
 * The `hold=` levers of the painted page that stop a layer that moves on its own (wind, water, the fog's clock, the cloud shade); the day's clock is held after the setup.
 * `air` is not one of them: it takes the rain, the fireflies and the specks away whole, and their counts repeat with them running (three runs on the mended build, 22.12: town rain 462 to 467 draws, camp night 359 to 362).
 */
export const MOVING_HOLDS: readonly string[] = ['wind', 'water', 'fog', 'cloud'];

/** What the page's queues still hold (workers, uploads, the lazy pictures): 0 when it has settled. */
export const BUSY = `(() => { const P = window.__painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + (P.hold.has('noshine') ? 0 : P.shine?.waiting ?? 0) + (P.shadeShare?.waiting ?? 0) + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob, P.grassArriving?.()].filter(Boolean).length; })()`;

/** The things the game rolls on its own random after seconds of real time (her idle clip, her blink, the birds, the eyes, the whispers) are put off for good, so no run has one. */
export const QUIET_ROLLS = `(() => { const w = window.__game.world; for (const k of ['nextIdleClip', 'nextBlink', 'nextBird', 'nextEyes', 'nextWhisper']) w[k] = 1e15; window.__painted.hold.add('clock'); let n = 0; for (const l of w.light ? w.light.lights : []) l.phase = 0.37 * ++n; for (const f of w.fires.values()) f.phase = 0.9 + 0.5 * ++n; for (const g of w.glows) g.phase = 0.21 * ++n; return 1; })()`;
