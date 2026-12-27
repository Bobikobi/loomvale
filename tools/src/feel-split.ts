/**
 * Where the frame's time goes, on this machine's GPU (the speed work's measuring seat, 18-19.12): the recorder (feel-record.ts) run over a plan of variants of the same scene and place,
 * three runs each, and the tables read from the logs.
 *
 *   E2E_GPU=1 pnpm feel:split --plan split|auto|layers1|layers2|checks|kept|future [--dist DIR] [--out DIR] [--runs 3] [--scenes a,b] [--variants x,y] [--until EPOCH_S] [--clock MHZ]
 *   pnpm feel:split --report DIR
 *
 * `--plan layers1` and `layers2`: the layers that cover the view or a band of it, each taken off alone (LAYERS1, LAYERS2 say which, and where). Part 1 first: it holds the numbers that decide a build.
 * `--plan checks`: camp-night, the base with `noframe` and `nohourshade`: both are off on the painted land already, so each must read as the base (run it with `--runs 1`).
 * `--plan future`: town-rain with no crowd, and future-load as layered outfits and as baked ones (tools/src/future-load.ts): what a crowd costs a frame and what layered outfits cost against baked, and the layered crowd with 300 stand-in plants (`plants-300`): the speed desk's gate for anything that stands on the ground in numbers is draws within +5 of `layered`.
 * `--plan kept`: camp-night and meadow-wind, the base with `groundflat`, `waterstale` and `nowater`: the ceilings of the ground lit once and kept and of a bake of the still water's shader (hold-rows.ts says what each saves).
 * `--plan split`: the GPU split. Each scene is recorded as it is (`base`), with the canvas at half size (`half-canvas`: the whole canvas, same world area, the fill falls to a quarter and
 * what does not shrink is not bound by fill), and with one layer held off by a `hold=` lever that REMOVES it (`LEVERS`: the levers that only freeze a layer, wind or a clock, are not
 * used). `--plan auto`: what Auto gives a browser (quality medium, cap 60, vsync) against high with no cap and vsync on (`high-vsync`: what a player gets from a lifted cap) and against
 * high with no cap in a browser without vsync (`high-uncapped`: a RIG setting no player has, for cost measuring only).
 * The runs go round by round (run 1 of every variant, then run 2), so a drift of the laptop spreads over the variants and a plan cut short still has whole rounds.
 *
 * Each run is one json in `--out` (`{ sum, log }`); a run that exists is skipped, so a plan can be resumed and a refused run (load) is retaken by running it again. The recorder refuses a
 * run whose 1-minute load is over 3 (its milliseconds are no proof there): that run is void, never reported. The GPU's clock is read from sysfs (no sudo) every 250 ms: the governor lowers
 * it when the load falls, so a GPU's ms alone mislead; the tables give Mcycles (ms x GHz of the p50 clock over the leg, an ESTIMATE good to about +-15%) beside the ms. With `--clock MHZ` (the clock held by the owner: gt_min and gt_max of card1) a run whose clock samples leave it by more than 2% is void and retaken by running again, and the ms compare directly.
 * The json also keeps the leg's clock samples with their times (`clock`: the leg's start on the wall clock, and each sample in ms from it, the same zero as the frames' `t_ms`), so a slow second
 * can be read against the clock of that second. `FEEL_GPU=draw` puts the GPU's timer around the frame's drawing alone in place of the whole step, `FEEL_GPU=render` around the engine's render calls (b6-rows.ts `gpuTimerOf`); a folder holds runs of one timer only.
 * `--report` prints the plan's table and, for a split, each lever's saving in ms, in Mcycles and in main-thread ms, ranked by cycles, and what no lever covers.
 *
 * Exit codes: 0 done, 2 bad use, 3 a run failed that was not a refusal (the browser).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFault } from '../../game/e2e/frame-probe';
import { gpuTimerOf, type GpuTimer } from './b6-rows';
import type { FeelLog } from './clip-gate-feel';
import { FeelRunError, LoadRefused, recordFeel } from './feel-record';

export interface Variant {
  id: string;
  note: string;
  /** more page query: `&hold=grade` */
  query?: string;
  scale?: number;
  settings?: Record<string, unknown>;
  /** a browser without vsync and frame-rate limit (E2E_UNCAPPED): the rig's setting, not a player's */
  uncapped?: boolean;
  /** only these scenes */
  only?: readonly string[];
}

/** The `hold=` levers that remove a layer (painted.ts, world.ts), with what each takes away. Levers that only freeze (wind, water, fog, clock) are no cost levers. */
export const LEVERS: readonly { id: string; removes: string }[] = [
  { id: 'nowater', removes: 'the water and still-water quads' },
  { id: 'air', removes: 'the air emitters (motes, birds, mist), the rain\'s drops and its wash' },
  { id: 'nofog', removes: 'the fog quads' },
  { id: 'grade', removes: 'the hour\'s colour-grade pass' },
  { id: 'shadow', removes: 'cast shadows, shade and the wood shade' },
  { id: 'cloud', removes: 'the cloud shade (by day)' },
  { id: 'nocover', removes: 'the cover layer' },
  { id: 'grass', removes: 'the meadow pass' },
  // the layers that cover the view (game/src/hold-levers.ts, the pull request that adds them; a build without it ignores these words, so its rows read as the base)
  { id: 'noground', removes: 'the painted ground image (with its lit pass and the meadow filter on it)' },
  { id: 'nowalls', removes: 'the painted walls image' },
  { id: 'noframe', removes: 'the dark frame (already off on the painted land: reads zero there)' },
  { id: 'nopoolpasses', removes: 'the night pool\'s full-view passes (by night)' },
  { id: 'nohourshade', removes: 'the hour\'s shade (never drawn on the painted land: reads zero there)' },
  // from the speed sweep's pull request (not in #1486): the band of pieces, trees, people and her; the night's pools whole
  { id: 'nofootrow', removes: 'the foot-row band: painted pieces, trees, kit props, people, creatures, her, with the rows 18 to 25 of the layer map that lie in it (see-through windows, strips and cuts, contact, rim, circle...)' },
  { id: 'nopools', removes: 'the night pools whole (map and passes), and the night shadows the pools lay' },
  { id: 'fogflat', removes: 'not a layer: the lit fog drawn with its noise as one fixed number (what the noise itself costs, against `nofog`; the valley draws the mist in its place, so there it reads zero)' },
  // the ceilings of two designs of the speed sweep (game/src/hold-rows.ts): the ground lit once and kept, the still water's shader baked
  { id: 'groundflat', removes: 'not a layer: the ground drawn unlit, without its relief and the meadow\'s program (the most a kept, lit-once ground could save)' },
  { id: 'waterstale', removes: 'not a layer: the still water\'s cells worked out on the first frame only (the per-frame shader, clears and targets: the most a bake of the shader could save)' },
];
// `nothreads` is left out on purpose: on a walk it blocks the route in camp and meadow and at noon it changes the drawing mode (+1,471 draws), so it removes nothing cleanly.

const lever = (id: string): Variant => ({ id: `hold=${id}`, query: `&hold=${id}`, note: LEVERS.find((l) => l.id === id)?.removes ?? id });
export const BASE: Variant = { id: 'base', note: 'nothing held' };
export const HALF: Variant = { id: 'half-canvas', scale: 0.5, note: 'the canvas at half size (device ratio 0.5), the same frame of the world: fill falls to a quarter' };

/** The scenes of the split, camp-night first (the night is the worst case), with the levers that mean something there. */
export const SPLIT: Readonly<Record<string, readonly Variant[]>> = {
  'camp-night': [BASE, ...['nowater', 'air', 'nofog', 'grade', 'shadow', 'nocover'].map(lever), HALF],
  'meadow-wind': [BASE, ...['nowater', 'air', 'nofog', 'grade', 'shadow', 'grass'].map(lever), HALF],
  'town-noon': [BASE, ...['nowater', 'air', 'nofog', 'grade', 'shadow', 'cloud', 'nocover'].map(lever), HALF],
};

/** Part 1 of the layers run: the numbers that decide a build (LEVER_PLANS.md of the speed sweep): the walls, the foot rows, the night pools and the ground at the camp's night, the meadow and the town at noon. Needs a build with game/src/hold-levers.ts (#1486) and hold-rows.ts (#1492). `nofootrow` takes the rows 18 to 25 of the layer map with it and its list-walk costs main-thread time (read its GPU saving only); `nopools` takes the night shadows the pools lay too. */
const PART1 = ['nowalls', 'nofootrow', 'nopools', 'noground'] as const;
export const LAYERS1: Readonly<Record<string, readonly Variant[]>> = Object.fromEntries(['camp-night', 'meadow-wind', 'town-noon'].map((s) => [s, [BASE, ...PART1.map(lever)]]));

/** Part 2: `fogflat` (the fog's noise as one number: not a removal, read beside `nofog`; the bar is 1.5 Mcycles at the camp), the pool passes alone, the water and the fog, at the camp and at noon in town. `noframe` and `nohourshade` read zero on the painted land: the `checks` plan shows that on one run each. */
const PART2 = ['fogflat', 'nopoolpasses', 'nowater', 'nofog'] as const;
export const LAYERS2: Readonly<Record<string, readonly Variant[]>> = Object.fromEntries(['camp-night', 'town-noon'].map((s) => [s, [BASE, ...PART2.map(lever)]]));

/** The ceilings of the two designs (the ground kept, the water's shader baked): each lever beside `nowater`, at the camp's night and the meadow, where the water is. */
export const KEPT: Readonly<Record<string, readonly Variant[]>> = Object.fromEntries(['camp-night', 'meadow-wind'].map((s) => [s, [BASE, ...['groundflat', 'waterstale', 'nowater'].map(lever)]]));

/**
 * The future-load scene (tools/src/future-load.ts) with its outfits as layers (3 overlay sprites a person, the default) against the same crowd with the outfit baked into one picture a person
 * (`&crowd=baked`), and the same rain day without any crowd (`town-rain`) as the floor: what layered outfits cost a frame against baked ones, and what the crowd costs at all.
 * The bake itself is a one-off at load and is not in either leg.
 */
export const FUTURE: Readonly<Record<string, readonly Variant[]>> = {
  'town-rain': [{ id: 'no-crowd', note: 'the rain day with no crowd: the floor' }],
  'future-load': [
    { id: 'layered', note: '50 people with 3 outfit layers each, 20 creatures, effects and fires firing' },
    { id: 'baked', query: '&crowd=baked', note: 'the same crowd with each person\'s outfit baked into one picture (no overlay sprites)' },
    { id: 'plants-300', query: '&plants=300', note: 'the layered crowd with 300 stand-in plants over the view: the speed desk\'s gate is draws within +5 of `layered` (docs/team/PERFORMANCE.md)' },
  ],
};

/** The check of two readings: `noframe` and `nohourshade` are off on the painted land already, so each must read as the base on one run. */
export const CHECKS: Readonly<Record<string, readonly Variant[]>> = { 'camp-night': [BASE, ...['noframe', 'nohourshade'].map(lever)] };

const STORED = { reducedMotion: false, textSize: 16, stickSide: 'left', buttonSize: 'medium' };
export const AUTO: readonly Variant[] = [
  { id: 'medium-cap60', settings: { quality: 'medium', frameCap: 60, ...STORED }, note: 'what Auto gives a mid device: quality medium, cap 60, vsync' },
  { id: 'high-vsync', only: ['town-noon', 'camp-night'], settings: { quality: 'high', frameCap: 'max', ...STORED }, note: 'quality high, no cap, vsync on: what a player gets from a lifted cap (medium-cap60 against this is quality)' },
  { id: 'high-uncapped', settings: { quality: 'high', frameCap: 'max', ...STORED }, uncapped: true, note: 'quality high, no cap, a browser WITHOUT vsync: the rig\'s setting, no player has it (this against high-vsync is pacing)' },
];
export const AUTO_SCENES: readonly string[] = ['town-noon', 'town-night', 'woods-torch-night', 'meadow-wind', 'cross-valley', 'camp-night'];

export type Plan = 'split' | 'auto' | 'layers1' | 'layers2' | 'checks' | 'kept' | 'future';
export interface Job { scene: string; variant: Variant; run: number }

/** The runs of a plan, round by round; `scenes` and `variants` narrow it (an empty list is all). */
export function jobsOf(plan: Plan, runs: number, scenes: readonly string[] = [], variants: readonly string[] = []): Job[] {
  const out: Job[] = [];
  const table: [string, readonly Variant[]][] = plan === 'split' ? Object.entries(SPLIT) : plan === 'layers1' ? Object.entries(LAYERS1) : plan === 'layers2' ? Object.entries(LAYERS2) : plan === 'checks' ? Object.entries(CHECKS) : plan === 'kept' ? Object.entries(KEPT) : plan === 'future' ? Object.entries(FUTURE) : AUTO_SCENES.map((s) => [s, AUTO]);
  for (let run = 1; run <= runs; run++) for (const [scene, vs] of table) for (const v of vs) {
    if (scenes.length && !scenes.includes(scene)) continue;
    if (variants.length && !variants.includes(v.id)) continue;
    if (v.only && !v.only.includes(scene)) continue;
    out.push({ scene, variant: v, run });
  }
  return out;
}

/** What one run came to: the figures the tables read. */
export interface Sum {
  scene: string; variant: string; run: number; note: string;
  load: number; frames: number;
  main_p50: number; main_p90: number;
  gpu_n: number; gpu_p50: number; gpu_p90: number;
  gpu_mhz_p50: number; gpu_mhz_min: number; gpu_mhz_max: number;
  draws_p50: number; int_p50: number; int_p90: number;
  effective?: unknown;
  /** where the GPU's timer sat (FEEL_GPU, b6-rows.ts); absent: around the whole step */
  gpu_timer?: Exclude<GpuTimer, 'step'>;
}

export interface ClockSample { t: number; mhz: number }
export interface ClockSeries { leg_start_epoch_ms: number; samples: { t_ms: number; mhz: number }[] }

/** The GPU clock over one leg: the samples from a second before its start to a second after its last frame, each timed in ms from the start (the frames' own zero). A 0 is no reading and is left out. */
export function clockSeries(samples: readonly ClockSample[], legStart: number, legMs: number): ClockSeries {
  return { leg_start_epoch_ms: legStart, samples: samples.filter((s) => s.mhz > 0 && s.t >= legStart - 1000 && s.t <= legStart + legMs + 1000).map((s) => ({ t_ms: s.t - legStart, mhz: s.mhz })) };
}

/** Why a run already in the folder cannot stand in for the one asked for, or undefined: it was taken on another build, or with the GPU's timer in another place. */
export function staleRun(was: { dist?: unknown; gpu_timer?: unknown } | undefined, dist: string, timer: GpuTimer): string | undefined {
  if (!was) return undefined;
  if (was.dist && was.dist !== dist) return `was taken on ${String(was.dist)}, not on ${dist}`;
  const had = was.gpu_timer ?? 'step';
  return had === timer ? undefined : `was taken with the GPU timer at ${String(had)}, not at ${timer}`;
}

export function pct(xs: readonly number[], p: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}
export function med(xs: readonly number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
}

/** The figures of a log: the game step's main-thread ms (B6 `total`), the GPU timer's ms, the draws, the frame interval, and the GPU clock samples taken during the leg. */
export function sumOf(job: Job, log: FeelLog & { meta?: Record<string, unknown> }, mhz: readonly number[]): Sum {
  const dt: number[] = [];
  for (let i = 1; i < log.frames.length; i++) dt.push(log.frames[i]!.t_ms - log.frames[i - 1]!.t_ms);
  const total = (log.b6_ms?.total ?? []).filter((v) => v > 0);
  const gpu = log.b6_ms?.gpu ?? [];
  return {
    scene: job.scene, variant: job.variant.id, run: job.run, note: job.variant.note, load: log.load_avg, frames: dt.length,
    main_p50: pct(total, 50), main_p90: pct(total, 90), gpu_n: gpu.length, gpu_p50: pct(gpu, 50), gpu_p90: pct(gpu, 90),
    gpu_mhz_p50: pct(mhz, 50), gpu_mhz_min: mhz.length ? Math.min(...mhz) : NaN, gpu_mhz_max: mhz.length ? Math.max(...mhz) : NaN,
    draws_p50: pct(log.draw_calls ?? [], 50), int_p50: pct(dt, 50), int_p90: pct(dt, 90), effective: log.meta?.effective, ...(log.meta?.gpu_timer ? { gpu_timer: log.meta.gpu_timer as Exclude<GpuTimer, 'step'> } : {}),
  };
}

/** Why a run is void under a held GPU clock (`--clock MHZ`), or undefined: a sample of the leg left the held clock by more than 2%, or none was read. 0 holds nothing. */
export function clockFault(s: Pick<Sum, 'gpu_mhz_min' | 'gpu_mhz_max'>, held: number): string | undefined {
  if (!held) return undefined;
  if (!Number.isFinite(s.gpu_mhz_min) || !Number.isFinite(s.gpu_mhz_max)) return `no GPU clock was read, the held ${held} MHz is not shown`;
  return s.gpu_mhz_min < held * 0.98 || s.gpu_mhz_max > held * 1.02 ? `the GPU clock left ${held} MHz by more than 2% (${s.gpu_mhz_min}-${s.gpu_mhz_max} MHz)` : undefined;
}

/** Mcycles a frame: the GPU's p50 ms times its p50 clock in GHz. An estimate, because the clock is sampled every 250 ms and not per frame. */
export const mcycles = (s: Pick<Sum, 'gpu_p50' | 'gpu_mhz_p50'>): number => (s.gpu_p50 * s.gpu_mhz_p50) / 1000;

const cell = (a: readonly number[], d = 1): string => (a.length ? `${med(a).toFixed(d)} (${Math.min(...a).toFixed(d)}-${Math.max(...a).toFixed(d)})` : 'n/a');

/** One row a scene and variant: the median of the runs with its min-max. */
export function tableOf(rows: readonly Sum[]): string[] {
  const lines = ['| scene | variant | runs | main p50 | main p90 | GPU p50 | GPU p90 | draws p50 | interval p50 | interval p90 | GPU MHz p50 |', '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const scene of [...new Set(rows.map((r) => r.scene))]) for (const v of [...new Set(rows.filter((r) => r.scene === scene).map((r) => r.variant))]) {
    const r = rows.filter((x) => x.scene === scene && x.variant === v);
    lines.push(`| ${scene} | ${v} | ${r.length} | ${cell(r.map((x) => x.main_p50))} | ${cell(r.map((x) => x.main_p90))} | ${cell(r.map((x) => x.gpu_p50))} | ${cell(r.map((x) => x.gpu_p90))} | ${cell(r.map((x) => x.draws_p50), 0)} | ${cell(r.map((x) => x.int_p50))} | ${cell(r.map((x) => x.int_p90))} | ${cell(r.map((x) => x.gpu_mhz_p50), 0)} |`);
  }
  return lines;
}

export interface LayerRow { variant: string; runs: number; ms: number; mcycles: number; share: number; mhz: number; clockWithin5: boolean; main_ms: number; draws: number; real: boolean }
export interface LayerScene { scene: string; base: { gpu_ms: number; mhz: number; mcycles: number; main_ms: number; draws: number; runs: number; spread: number }; rows: LayerRow[]; covered: number; leftover: number }

/** A scene's levers against its base, ranked by the cycles each saves. A saving smaller than the base's own half-spread in cycles is "not shown to cost" and is not summed. */
export function layersOf(rows: readonly Sum[], scene: string): LayerScene | undefined {
  const of = (v: string): Sum[] => rows.filter((r) => r.scene === scene && r.variant === v);
  const base = of('base');
  if (!base.length) return undefined;
  const bc = base.map(mcycles);
  const bC = med(bc), bMhz = med(base.map((x) => x.gpu_mhz_p50)), bG = med(base.map((x) => x.gpu_p50)), bM = med(base.map((x) => x.main_p50)), bD = med(base.map((x) => x.draws_p50));
  const spread = (Math.max(...bc) - Math.min(...bc)) / 2;
  const out: LayerRow[] = [];
  for (const v of new Set(rows.filter((r) => r.scene === scene && r.variant.startsWith('hold=')).map((r) => r.variant))) {
    const r = of(v), c = med(r.map(mcycles)), mhz = med(r.map((x) => x.gpu_mhz_p50));
    out.push({ variant: v, runs: r.length, ms: bG - med(r.map((x) => x.gpu_p50)), mcycles: bC - c, share: (bC - c) / bC, mhz, clockWithin5: Math.abs(mhz - bMhz) / bMhz <= 0.05, main_ms: bM - med(r.map((x) => x.main_p50)), draws: bD - med(r.map((x) => x.draws_p50)), real: base.length >= 3 && bC - c > spread });
  }
  out.sort((a, b) => b.mcycles - a.mcycles);
  const covered = out.filter((x) => x.real).reduce((a, x) => a + x.mcycles, 0);
  return { scene, base: { gpu_ms: bG, mhz: bMhz, mcycles: bC, main_ms: bM, draws: bD, runs: base.length, spread }, rows: out, covered, leftover: bC - covered };
}

export function layerLines(l: LayerScene): string[] {
  const b = l.base;
  const lines = [`### ${l.scene}: base GPU p50 ${b.gpu_ms.toFixed(1)} ms at ${b.mhz.toFixed(0)} MHz = ${b.mcycles.toFixed(1)} Mcycles a frame (${b.runs} runs, +-${b.spread.toFixed(1)}), main p50 ${b.main_ms.toFixed(1)} ms, ${b.draws.toFixed(0)} draws`,
    '| rank | lever | runs | GPU ms saved | Mcycles saved | share | clock MHz | main ms saved | draws saved | verdict |', '|---|---|---|---|---|---|---|---|---|---|'];
  l.rows.forEach((x, i) => lines.push(`| ${i + 1} | ${x.variant} | ${x.runs} | ${x.ms.toFixed(2)} | ${x.mcycles.toFixed(2)} | ${(x.share * 100).toFixed(0)}% | ${x.mhz.toFixed(0)} (${x.clockWithin5 ? 'within 5% of base' : `${x.mhz < b.mhz ? 'below' : 'above'} base: the ms understate or overstate`}) | ${x.main_ms.toFixed(2)} | ${x.draws.toFixed(0)} | ${x.real ? 'measured' : (b.runs < 3 ? 'fewer than 3 base runs: an indication, not summed' : `inside the base spread (+-${b.spread.toFixed(1)}): not shown to cost`)} |`));
  lines.push(`Sum of the levers above the spread ${l.covered.toFixed(1)} of ${b.mcycles.toFixed(1)} Mcycles (${((l.covered / b.mcycles) * 100).toFixed(0)}%). NOT COVERED BY A LEVER (the stencil layers, the light, the rest): ${l.leftover.toFixed(1)} Mcycles (${((l.leftover / b.mcycles) * 100).toFixed(0)}%), about ${(l.leftover / (b.mhz / 1000)).toFixed(1)} ms at the base clock. Levers can overlap, so the sum is an upper bound of what they cover and the leftover a lower bound (a negative leftover means they overlap).`);
  return lines;
}

export function readSums(dir: string): Sum[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { sum: Sum }).sum);
}

export function reportLines(dir: string): string[] {
  const rows = readSums(dir);
  const timers = [...new Set(rows.map((r) => r.gpu_timer ?? 'step'))];
  if (timers.length > 1) return [`the runs in ${dir} timed the GPU in different places (FEEL_GPU ${timers.join(', ')}): nothing is compared, give each its own folder`];
  const lines = tableOf(rows);
  for (const scene of ['camp-night', 'meadow-wind', 'town-noon']) {
    const l = layersOf(rows, scene);
    if (l && l.rows.length) lines.push('', ...layerLines(l));
  }
  if (timers[0] && timers[0] !== 'step') lines.push('', `GPU ms: the timer at FEEL_GPU=${timers[0]}, not around the whole step.`);
  lines.push('', `loads at the end of each run (the run's own browser is in them): ${rows.map((r) => r.load.toFixed(1)).join(' ')}`);
  return lines;
}

const GPU_CLOCK = ['/sys/class/drm/card1/gt_cur_freq_mhz', '/sys/class/drm/card0/gt_cur_freq_mhz'];

interface Args { clock: number; plan: Plan; dist: string; out: string; runs: number; scenes: string[]; variants: string[]; until: number; report?: string }
const USAGE = 'usage: pnpm feel:split --plan split|auto|layers1|layers2|checks|kept|future [--dist DIR] [--out DIR] [--runs 3] [--scenes a,b] [--variants x,y] [--until EPOCH_S] [--clock MHZ] | --report DIR';

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Args = { clock: 0, plan: 'split', dist: 'game/dist', out: '.scratch/feel-split', runs: 3, scenes: [], variants: [], until: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = (): string => argv[++i] ?? '';
    if (k === '--plan') { const p = v(); if (p !== 'split' && p !== 'auto' && p !== 'layers1' && p !== 'layers2' && p !== 'checks' && p !== 'kept' && p !== 'future') return `bad use: --plan is split, auto, layers1, layers2, checks, kept or future\n${USAGE}`; a.plan = p; }
    else if (k === '--dist') a.dist = v();
    else if (k === '--out') a.out = v();
    else if (k === '--runs') a.runs = Number(v());
    else if (k === '--scenes') a.scenes = v().split(',').filter(Boolean);
    else if (k === '--variants') a.variants = v().split(',').filter(Boolean);
    else if (k === '--until') a.until = Number(v());
    else if (k === '--clock') a.clock = Number(v());
    else if (k === '--report') a.report = v();
    else return `bad use: unknown ${k}\n${USAGE}`;
  }
  if (!Number.isInteger(a.runs) || a.runs < 1) return `bad use: --runs is a whole number from 1\n${USAGE}`;
  if (!Number.isFinite(a.clock) || a.clock < 0) return `bad use: --clock is the held GPU clock in MHz\n${USAGE}`;
  if (!Number.isFinite(a.until)) return `bad use: --until is an epoch in seconds\n${USAGE}`;
  return a;
}

export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') { console.error(a); return 2; }
  if (a.report) { for (const l of reportLines(a.report)) console.log(l); return 0; }
  const fault = buildFault(resolve(a.dist));
  if (fault) { console.error(`bad use: ${fault}`); return 2; }
  let timer: GpuTimer;
  try { timer = gpuTimerOf(process.env); } catch (err) { console.error(`bad use: ${(err as Error).message}`); return 2; }
  const out = resolve(a.out);
  mkdirSync(out, { recursive: true });
  // the report subtracts the folder's runs from one another, so every run in it has the one timer, whatever plan it came from
  for (const f of readdirSync(out).filter((x) => x.endsWith('.json'))) {
    const had = (JSON.parse(readFileSync(join(out, f), 'utf8')) as { sum?: Sum }).sum;
    const stale = had && staleRun({ gpu_timer: had.gpu_timer }, '', timer);
    if (stale) { console.error(`bad use: ${f} ${stale}: use a new --out`); return 2; }
  }
  const jobs = jobsOf(a.plan, a.runs, a.scenes, a.variants);
  console.log(`plan ${a.plan}: ${jobs.length} runs into ${out}`);
  const clock = GPU_CLOCK.find((f) => existsSync(f));
  const samples: ClockSample[] = [];
  if (clock) setInterval(() => { try { samples.push({ t: Date.now(), mhz: Number(readFileSync(clock, 'utf8')) }); if (samples.length > 4000) samples.shift(); } catch { /* no reading */ } }, 250).unref();
  let code = 0;
  for (const j of jobs) {
    const tag = `${j.scene}__${j.variant.id.replace(/[^a-z0-9.=-]/gi, '_')}__r${j.run}`;
    const file = join(out, `${tag}.json`);
    if (existsSync(file)) {
      // a run of another build, or of the other timer, must not stand in for this one: its json names both
      const stale = staleRun((JSON.parse(readFileSync(file, 'utf8')) as { log?: { meta?: { dist?: string; gpu_timer?: string } } }).log?.meta, resolve(a.dist), timer);
      if (stale) { console.error(`bad use: ${tag} ${stale}: use a new --out`); return 2; }
      continue;
    }
    if (a.until && Date.now() / 1000 > a.until) { console.log(`not started, past --until: ${tag}`); continue; }
    delete process.env.E2E_UNCAPPED;
    if (j.variant.uncapped) process.env.E2E_UNCAPPED = '1';
    try {
      const log = await recordFeel({ dist: a.dist, scene: j.scene, label: tag, loadWaitMs: 10 * 60_000, b6: true, gpuTimer: timer, ...(j.variant.query ? { query: j.variant.query } : {}), ...(j.variant.scale ? { scale: j.variant.scale } : {}), ...(j.variant.settings ? { settings: j.variant.settings } : {}) });
      const mhz = samples.filter((s) => s.t > Date.now() - 22_000 && s.mhz > 0).map((s) => s.mhz); // gt_cur_freq_mhz is the requested clock (gt_act_freq_mhz falls to 0 while the chip sleeps between frames and is not read); a 0 is no reading
      const sum = sumOf(j, log, mhz);
      const off = clockFault(sum, a.clock);
      if (off) { console.log(`VOID ${tag}: ${off}`); continue; }
      writeFileSync(file, JSON.stringify({ sum, clock: clockSeries(samples, log.meta.leg_start_epoch_ms as number, log.frames.at(-1)?.t_ms ?? 0), log }));
      console.log(`[${tag}] ${JSON.stringify(sum)}`);
    } catch (err) {
      if (!(err instanceof FeelRunError)) throw err;
      console.log(`VOID ${tag}: ${err.message.split('\n')[0]}`);
      if (!(err instanceof LoadRefused)) code = 3; // a refusal for load is retaken by running again; a browser or route fault is not
    }
  }
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`FAIL (exit 3): ${err instanceof Error ? err.message : String(err)}`);
      process.exit(3);
    },
  );
}
