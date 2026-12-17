/**
 * The stepped frame clock, for a measure that counts what a frame does and must not depend on how fast the machine draws.
 *
 * In the page `requestAnimationFrame` callbacks queue and run once per `window.__step(dt)`, with a virtual time that grows by exactly `dt`; `performance.now` and `Date.now` are virtual
 * too (a step's time plus a tick a call, so a loop that waits for a budget still ends, after the same count of calls whatever the machine does), and `Math.random` is seeded again at
 * every step. The game's own clock then runs in steps of 1000/60 ms of game time, and a frame shows what it shows at that moment of game time, on a runner at a frame a second as on a
 * GPU at sixty. The same recipe as `pixel:compare --freeze` (tools/src/pixel-compare.ts, public #1435); the two are one file when that one lands.
 */

export const RANDOM_SEED = 123456789;
/** The frame step of the stepped clock, ms of game time. */
export const STEP_MS = 1000 / 60;

/** Before the page loads: `Math.random` is a seeded generator, and `window.__reseed(n)` seeds it again for step n. */
export const SEEDED_RANDOM = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; window.__reseed = (n) => { s = (${RANDOM_SEED} ^ Math.imul(n + 1, 0x9E3779B1)) | 0; }; })();`;

/** In the page, once it has loaded and its queues have drained: the clock becomes ours. */
export const FROZEN_CLOCK = `(() => { let q = []; const p0 = 1e7; const d0 = 1.78e12; let v = p0; let calls = 0; let f = 0;
  performance.now = () => v + (calls++) * (window.__tick ?? 0.0005);
  Date.now = () => Math.floor(d0 + (v - p0) + (calls++) * (window.__tick ?? 0.0005));
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.__step = (d) => { v += d; calls = 0; if (window.__reseed) window.__reseed(f++); const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`;

/** The `hold=` levers of the painted page that stop a layer that moves on its own (wind, water, the air's specks, the fog's clock, the cloud shade); the day's clock is held after the setup. */
export const MOVING_HOLDS: readonly string[] = ['wind', 'water', 'air', 'fog', 'cloud'];

/** What the page's queues still hold (workers, uploads, the lazy pictures): 0 when it has settled. */
export const BUSY = `(() => { const P = window.__painted; return P.alphaQueue.length + P.shadeQueue.length + P.laterQ.length + P.bandJobs.size + [P.alphaJob, P.standingJob, P.standingStale, P.windJob, P.coverJob, P.fogNoiseJob].filter(Boolean).length; })()`;

/** The things the game rolls on its own random after seconds of real time (her idle clip, her blink, the birds, the eyes, the whispers) are put off for good, so no run has one. */
export const QUIET_ROLLS = `(() => { const w = window.__game.world; for (const k of ['nextIdleClip', 'nextBlink', 'nextBird', 'nextEyes', 'nextWhisper']) w[k] = 1e15; window.__painted.hold.add('clock'); let n = 0; for (const l of w.light ? w.light.lights : []) l.phase = 0.37 * ++n; for (const f of w.fires.values()) f.phase = 0.9 + 0.5 * ++n; for (const g of w.glows) g.phase = 0.21 * ++n; return 1; })()`;
