/**
 * `pnpm clip:gate <clip.mp4> [--meta <render-meta.json>] [--body <creature|figure-gait|none>] [--compare <what>] [--no-reference "<why>"] [--sheet <cells.png>] [--steps <log.json>]`
 *
 * Refuses a motion clip that breaks what can be measured, before a person is asked to judge it: the camera, where the subject stands in the frame, the art
 * pixel scale and the pace against the game's own code, the planted foot against the ground speed and for sliding any way, the facing against
 * the heading, a comparison with today's game and measured references, and the clip's size and length. Writes `<clip>.gate.json` (the full file
 * name with its extension, then `.gate.json`) and `<clip>.sheet.png`, twelve frames at one to one.
 * Exit 0 pass, 1 fail, 2 usage.
 * `--sheet <cells.png> --steps <log.json>` (a figure's clip): the drawn cells of the gait and the log of a 60 frames a second take of the built game. The planted feet are read from them
 * (`step-slip`, seen from the side: what the drawing slides a foot in a stance, at most 1 art px, or up to its own number for a sheet a decision entry names (`clip-gate-known.ts`), and beside it what a held picture adds, no bar; `foot-hold`, seen from the front or back: a walk's
 * and a run's sole may not keep its row while the ground passes, read from the cells alone) and the cells are searched for a video's drop shadow (`sheet-shadow`).
 * `footfalls` (a figure or a townsperson with `--sheet`): the steps one cycle holds, read from the cells (`clip-gate-footfalls.ts`), printed with their pictures and held to
 * `steps_per_cycle` and to `compare.ours.steps_per_s`; a meta that names no count is judged by the cells, and with neither the lines that count steps fail.
 * `--cell-width <px>` when a cell is not square. See `clip-gate-steps.ts`; a figure's clip without them fails those lines
 * (front and back views owe the sheet too: their cells come from the same videos).
 * When `compare.about` proves the shipped walk, `foot-slip` reports a missing stride as INFO after `step-slip` passes, and `foot-hold` reports the byte-for-byte shipped sheet's reading as INFO held to today's game.
 * `--joints <joints.json>` (a front walk of more than 30 drawings a second): `{ sheet_sha256, cells: [{ hands: [[x, y], [x, y]], feet: [[x, y], [x, y]] }] }`, one entry a cell of `--sheet`, its pixels. With it
 * `drawing-blink` and `step-change` are read, and such a walk may show up to 60; without it, or seen from another side, 30 stays the most. See `clip-gate-many.ts`.
 * `--feel <feel-log.json>` adds the game-feel lines of a real-time recording (frame time, set-off and stop, ...) to the record: see `clip-gate-feel.ts`.
 *
 * Seen from the front or the back (meta `view`, or `--view front|back`) the meta's stride cannot tell a foot that holds from one that
 * slides: foot-slip and foot-drift print as INFO with their numbers, a figure's feet are judged by `foot-hold`, and a CADENCE
 * line reports the step in art px, as a share of her standing height, and the steps a second (no bar: the owner picks the
 * tempo). Side views and clips that name no view keep the bar. The record says where the view came from (`view_from`).
 *
 * A crop or cut of a gated clip (the form the owner's cards take) is gated in the derived mode:
 *   pnpm clip:gate <cut.mp4> --derived-from <parent.mp4> --crop x,y,w,h [--scale k] [--at x,y] [--derived-from <other.mp4> --crop ...]
 *                            [--start s] [--ignore x,y,w,h]...
 * `--crop` is the window of the parent (its pixels), `--scale` the nearest-neighbour enlargement, `--at` where the piece sits in
 * the cut (a side-by-side has one part per parent), `--start` the parent's second the cut begins at, `--ignore` a box of the
 * cut (a label, a divider) left out of the comparison. Twelve sampled frames must equal the parent's; each parent must have
 * a passing record written for the very file it holds now (`clip_sha256`). The record carries the parents' verdicts and paths;
 * the length and the size are the parent's.
 *
 * The render meta (a field a check needs and does not find fails it):
 *   kind                         optional, only "marketing": a film for the public, 1920x1080 or 1080x1920 and 5 to 90 s.
 *                                With body "none" and a no_figure reason, framing passes without feet points.
 *                                The printed result and gate record start with the kind, including cuts of a marketing film.
 *   sky | studio                 every meta owes exactly one: `sky`, what the game page was asked for ("clear", "rain", "fog", or
 *                                "as the day gives it: rain at 12:00"), or `studio`, a few words, for a clip with no game page in it.
 *                                A `query` or `url` beside it must agree: sky "clear" needs sky=clear there.
 *   body                         a creature's id or name on the map (`core/bank-wolf`, `bank-wolf`, `wolf`), a figure's
 *                                gait (`figure-walk`, `figure-run`, `figure-sneak`, `figure-slow_walk`), its walk under an object held in both hands (`figure-carry`, with `load`), a townsperson on their own stroll
 *                                (`townsperson-<person>`: pace and ground speed held to WALK_PACE in game/src/townwalk.ts, steps a second to the measured walk band), or `none` for a
 *                                clip in which no body walks. If neither the meta nor `--body` names it, the comparison
 *                                still requires the measured block for a body clip.
 *   load                         owed by `figure-carry`: { carries, weight, might, race? }, what made the walk heavy (clip-gate-load.ts)
 *   query, url                   the page the clip was recorded on (each a whole page); a clip with no game page says `studio` instead (`player-defaults`)
 *   elev_deg, art_px_scale       the render's camera pitch; art pixels per sheet pixel
 *   pace_ms_per_tile             the pace the clip walks at
 *   poses, cycle_ms              the walk cycle
 *   steps_per_cycle              the steps one cycle of the sheet holds. A figure's or a townsperson's lines that count steps need it unless the `--sheet` cells say it; no default
 *   stride_art_px                ground covered by the planted foot in one cycle: a number, or one per foot
 *   planted_drift_art_px_per_s   how fast a planted foot moves over the ground, every direction, sideways included:
 *                                0 for a foot that stays put; the worst foot's number, or one per foot. Measured on
 *                                the ground plane, as the ground speed is (a squashed screen distance hides depth).
 *                                Not read for a figure seen from the side: there `step-slip` reads the frames
 *   ground_speed_art_px_per_s    how fast the body crosses the ground in the clip
 *   facings, heading_samples[]   the sheet's facings; { heading_deg, facing_deg } through the clip
 *   compare                      for a figure or creature, { today, refs: [{ label, ...measures }], ours: { ...measures },
 *                                outside?: [{ measure, why }] }. today names the in-game version. The measures are steps_per_s,
 *                                bounce_share (head travel / standing height), speed_h_per_s and stride_h (H = standing height).
 *                                Use finite positive numbers. A ref may give null with a reason in missing[measure]. Each measure
 *                                needs two or more numeric refs. Values within 1e-9 relative to either bound count as in range.
 *                                Give an outside reason for each departure from the range. Reasons for in-range measures fail.
 *                                A non-empty string or `--compare` is only for body none. For a body clip,
 *                                `--no-reference "<why>"` always records the reason and fails the check.
 *                                A clip in which the figure walks but which is about something else (a mist, a light) gives
 *                                { about, beside, builds: { today, ours }, steps? } instead: what it is about, the other clip of the pair
 *                                (today's game on the same walk) and the folders of the two builds, from the clip's folder. The gate
 *                                holds every walk sheet of both builds to origin/develop; one that differs, or a gait in `about`, fails.
 *                                `steps` is the 60 frames a second log of the clip beside it: a shipped walk that slides a foot more than
 *                                the bar of `step-slip` is then held to today's game. Both logs carry `build`, the sha of the build
 *                                they were taken on (`buildSha`). See `clip-gate-subject.ts`.
 *   subject_feet_px[]            { frame, x, y }: the subject's feet point in clip pixels at the sampled frames; every point must lie in the
 *                                middle 60% of the frame (the clip's own size), or the subject walks out of the picture. Absent: the line
 *                                passes as `unchecked` (no recorder writes it yet); `none` and a flight pass as `n/a`. An empty list or a
 *                                malformed point fails. A derived cut (`--derived-from`) is out of scope: it takes its parent's checks
 *   figure_seen[], no_figure      { frame, share } of her that is seen at moments through the clip, or why no figure is in it: a clip with body `none` owes one of the two. `cuts[]` { frame, why }:
 *                                a jump of the whole picture that is meant; the gate finds the jumps in the frames. See `clip-gate-seen.ts`. A derived cut takes its parent's
 *   flight                       a bird's take-off (see `FlightMeta`): the walk's pace, ground speed and foot lines give way to the
 *                                travel and the shadow's foot against the path the game draws (the tile path eased into a curve), timing against the sampled escape, and the lift through the brace and the toe push
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Hazard, hazardsOf } from '@game/kernel';
import { PNG } from 'pngjs';

import { FIGURE_ART_H, KIT_ART_PX } from '../../game/src/contact';
import { SQUASH } from '../../game/src/ring';
import { PREVIEW_QUERY, presenceOf } from '../../game/src/painted-presence';
import { WALK_PACE } from '../../game/src/townwalk';
import { FULL_PX, TILE_PX } from './fauna-count.js';
import { REPO_ROOT } from './load.js';
import { checkFeel } from './clip-gate-feel.js';
import { knownSlipOf } from './clip-gate-known.js';
import { CARRY, type CarryLoad, carryStepMs, checkCarryLoad } from './clip-gate-load.js';
import { checkPosesPerSecond, type ManyInputs } from './clip-gate-many.js';
import { checkSteps, type StepInputs, NO_STEP_COUNT, PACE_TOLERANCE, readCount, stepsPerCycle } from './clip-gate-steps.js';
import { changes, checkOnePlace, checkSeen, type SeenMeta } from './clip-gate-seen.js';
import { checkSubject, stepsBeside, SUBJECT_BAR, type SubjectComparison } from './clip-gate-subject.js';
import { CLIP_LIMITS } from './standards/clip-score.js';

/** The camera's pitch the game draws the ground at: a circle on it shows as an ellipse of this height over width. */
export const CAMERA_DEG = (Math.asin(SQUASH) * 180) / Math.PI;
/** The most the planted foot's speed may differ from the ground speed, as a share: the manager's ruling of 2026-12-08, to recalibrate after five real clips (DECISIONS). */
const SLIP_MAX = 0.1;
/**
 * A four-legged sheet links a sole across poses by the nearest sole cluster, and four soles in a pose make a chain of 3 to 5 holds a guess: a zero-error walk (body at the
 * paws' speed, 2.5 tiles/s, 240 frames) scored 0.234 on its short chains and 0.102 at most on its chains of 6 holds or more (median 0.018). So for a four-legged body the slip and
 * drift lines judge the chains of at least this many holds, by their p90 (`QUADRUPED_JUDGE`), and report the shorter ones as INFO. Two-legged figures keep the strict line.
 */
export const QUADRUPED_MIN_HOLDS = 6;
/** The share of the long chains that must hold the bar: the p90 of their slip (not the median, which would let 4 of 10 chains slide). */
export const QUADRUPED_JUDGE = 0.9;
/** The p90 lets the worst tenth of the chains go, so no long chain may also pass this many times the bar (a foot that skates whole is never forgiven). */
export const QUADRUPED_MAX_OVER_BAR = 2;

/** The p90 (nearest rank, integer arithmetic) of a list of numbers. */
export function p90(values: readonly number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return v[Math.max(0, Math.ceil((9 * v.length) / 10) - 1)]!;
}

/** The median of a list of numbers (the mean of the two middle ones when the count is even). */
export function median(values: readonly number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

/** The length a clip is judged at, seconds (the order of 2026-12-08). */
const SECONDS = { min: 10, max: 16 } as const;
const MARKETING_SECONDS = { min: 5, max: 90 } as const;
const MARKETING_FRAME_SIZES = [FULL_PX, { w: FULL_PX.h, h: FULL_PX.w }] as const;
const MARKETING_SOURCE = 'a film for the public, 28.12.2026';
const SHEET = { columns: 4, rows: 3 } as const;
const ORDER = 'the order of 2026-12-08';

export interface Check {
  id: string;
  pass: boolean;
  /** A line that reports and holds no bar (printed INFO); it never fails the clip unless its own data is missing. */
  info?: boolean;
  value: unknown;
  bar: unknown;
  source: string;
  /** Why a line passed without looking (printed after the source). */
  note?: string;
}

const COMPARE_MEASURES = ['steps_per_s', 'bounce_share', 'speed_h_per_s', 'stride_h'] as const;
type CompareMeasure = (typeof COMPARE_MEASURES)[number];

interface MotionComparison {
  today: string;
  refs: (Record<CompareMeasure, number | null> & { label: string; missing?: Partial<Record<CompareMeasure, string>> })[];
  ours: Record<CompareMeasure, number>;
  outside?: { measure: CompareMeasure; why: string }[];
}

export interface ClipMeta extends SeenMeta {
  /** A film for the public uses "marketing"; absent uses the ordinary bars. */
  kind?: string;
  /** the page's query string or whole URL the clip was recorded on (`?hold=` levers are read from it), and the levers by name */
  query?: string;
  url?: string;
  hold?: string | string[];
  body?: string;
  /** What a `figure-carry` carried: the object, the whole weight and the figure's might. */
  load?: CarryLoad;
  elev_deg?: number;
  art_px_scale?: number;
  pace_ms_per_tile?: number;
  poses?: number;
  cycle_ms?: number;
  stride_art_px?: number | Record<string, number>;
  planted_drift_art_px_per_s?: number | Record<string, number>;
  /** For a four-legged body: how many holds (frames a sole stays on one pose) each chain in `stride_art_px` and `planted_drift_art_px_per_s` spans, by the same names (see `QUADRUPED_MIN_HOLDS`). */
  foot_holds?: Record<string, number>;
  ground_speed_art_px_per_s?: number;
  facings?: number;
  heading_samples?: { heading_deg: number; facing_deg: number }[];
  compare?: string | MotionComparison | SubjectComparison;
  /** Where the clip looks from: `front` or `back` (the meta's foot numbers are printed with no bar; a figure's feet are read from the cells), or `side`. Absent keeps the strict bar. */
  view?: string;
  /** The weather the game page was asked for, or `studio` (why no game page is in the picture): a meta names one of the two. */
  sky?: string;
  studio?: string;
  /** Steps in one cycle of the sheet. No default: a figure's or a townsperson's lines that count steps fail without it. */
  steps_per_cycle?: number;
  /** Her standing height in art px; the figure's (`FIGURE_ART_H`) when absent and the body is a figure. */
  standing_height_art_px?: number;
  /** The largest frame-to-frame step of the drawn body over the walk's own step per frame (the planted-foot advance catches up in a burst; no bar, the owner's no-jerk rule is judged by eye, 14.12). */
  max_step_ratio?: number;
  /** A flying escape (a bird's take-off), measured on the render; with it the walk's pace, ground speed and foot lines do not apply (see `FlightMeta`). */
  flight?: FlightMeta;
  /** The subject's feet point in clip pixels for the sampled frames, written by the recorder; the `framing` line holds every point to the middle 60% of the frame. */
  subject_feet_px?: { frame: number; x: number; y: number }[];
  /** subjects that do not walk (a fire, a standing NPC) at fixed feet points in clip pixels: the box check measures them like the walker's points */
  fixed_subjects?: { name: string; x: number; y: number }[];
}

/**
 * What the valley recorder measures on a bird's take-off (track #1360). Distances are art px on the ground plane, times ms.
 * The path is the kernel's escape (`wildDrawnAt`) eased through the game's own `wildFlightEase`, one point per sample; the shown one is the clip's own
 * ground point at the same samples. The gate measures travel and the shadow's distance from those two lists, so nothing is skipped at a corner.
 */
export interface FlightMeta {
  /** The poses played once before the wingbeat loops: the brace and the toe push. */
  lead_poses: number;
  /** One pose's length. */
  frame_ms: number;
  /** The recorder's sample step: the least a time can be told apart by. */
  sample_ms: number;
  /** The body's standing height in art px: the lift the push rises to. */
  standing_height_art_px: number;
  /** The path's own span, from the first tile entered to the last; its `travel_art_px` is informational, the gate measures the travel from `drawn_path_art_px`. */
  path: { travel_art_px?: number; span_ms: number };
  /** The clip's span as drawn; its `travel_art_px` is informational, the gate measures it from `ground_art_px`. */
  shown: { travel_art_px?: number; span_ms: number };
  /**
   * The path the game draws, one ground point per sample through the take-off, art px on the ground plane. A bird flies a curve: the kernel's
   * tile path is eased through the game's own `wildFlightEase`, so a corner is round, and the clip is held to that path, not to the tile corners.
   */
  drawn_path_art_px: [number, number][];
  /** The clip's registered ground point (the shadow's foot) at the same samples, in the same units. */
  ground_art_px: [number, number][];
  /** The lift of the drawn body through the two lead poses; `ground_off_path_art_px` is informational, the gate measures it from the two paths above. */
  contact: { brace_lift_art_px: number; push_start_lift_art_px: number; push_end_lift_art_px: number; ground_off_path_art_px?: number };
}

export const VIEWS = ['front', 'back', 'side'] as const;

/** The view a clip names, from its meta or from `--view`, and which of the two said it; an error when the two disagree. */
export function resolveView(meta: ClipMeta | undefined, flag: string | undefined): { view?: string; from?: 'meta' | 'flag'; error?: string } {
  const named = typeof meta?.view === 'string' ? meta.view : undefined;
  if (named !== undefined && flag !== undefined && named !== flag) return { error: `the meta says view "${named}" and --view says "${flag}"` };
  if (named !== undefined) return { view: named, from: 'meta' };
  if (flag !== undefined) return { view: flag, from: 'flag' };
  return {};
}

/** The hash of a clip's bytes: a record names the file it was written for. */
export const sha256File = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

export const gatePath = (clip: string): string => `${clip}.gate.json`;
export const sheetPath = (clip: string): string => `${clip}.sheet.png`;

/** `file:line` of the first line holding `text`, so a record names where a number lives today. */
function at(file: string, text: string): string {
  const line = readFileSync(join(REPO_ROOT, file), 'utf8').split('\n').findIndex((l) => l.includes(text));
  return line < 0 ? file : `${file}:${line + 1}`;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const positive = (v: unknown): v is number => num(v) && v > 0;

/** The game's creatures with their paces, as the kernel reads them: the map's hazard props over the predator's params. */
function creatures(): { hazard: Hazard; sprite: string }[] {
  const map = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')).map as Bundle['map'];
  const params = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/params.json'), 'utf8')).params;
  const predator = Object.fromEntries(Object.entries(params.hazard.predator as Record<string, { value: number }>).map(([k, v]) => [k, v.value]));
  return hazardsOf({ map, params: { hazard: { predator } } } as unknown as Bundle)
    .filter((h) => h.kind === 'predator')
    .map((hazard) => ({ hazard, sprite: String(map.props.find((p) => p.id === hazard.id)?.sprite ?? '') }));
}

/** The wild kind a body names (`hare`, `core/hare`), or undefined. */
function wildKind(body: string | undefined): string | undefined {
  if (!body) return undefined;
  const kinds = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')).map.creatures.kinds as Record<string, unknown>;
  return Object.keys(kinds).find((id) => id === body || id.split('/').pop() === body);
}

/**
 * A wild animal that hunts nobody (a deer, a hare) walks at the walk step a tile: a think carries it one tile or two (`wildRuns`,
 * game/src/wild-view.ts, counts a think over `ceil(think_ms / walk_step_ms)` tiles as a run). Read from the params, never one pace for every kind.
 */
function wildPace(body: string): { ms: number; source: string } | undefined {
  const kind = wildKind(body);
  if (!kind) return undefined;
  const step = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/params.json'), 'utf8')).params.walk_step_ms.value as number;
  return { ms: step, source: `${kind}, a walk step a tile, two tiles a think: ${at('content/core/params.json', '"walk_step_ms"')}` };
}

/**
 * Kinds whose sheet has no planted foot to hold to the ground (measured on the sheets, 15.12): the sparrow and the crow hop on both feet
 * together (one ground cluster a pose), the trout swims. Their foot-slip and foot-drift are not applicable.
 */
const NO_PLANTED_FOOT: Readonly<Record<string, string>> = {
  'core/sparrow': 'both feet hop together: one ground cluster a pose in every walk sheet',
  'core/crow': 'both feet hop together: one ground cluster a pose in every walk sheet',
  'core/trout': 'a fish: no planted foot',
};
/** Kinds whose gait the stance linker cannot yet read, with why: their slip, drift and facing show as not measured. */
const NOT_MEASURED: Readonly<Record<string, string>> = {
  'core/hare': 'a bounding gait: its walk sheet gives 9 foot links, too few for a stance (a longer clip with at least 30 links first)',
};

/** Why a flying escape has no foot lines: the body is off the ground through the wingbeat, and the two lead poses are read in `flight-ground`. */
const AIRBORNE = 'airborne frames have no planted foot: the brace and the toe push are held in flight-ground';
const FLIGHT_SOURCE = 'the clip gate flight case of 2026-12-15 (DECISIONS), track #1360';

/** The game places a picture on the art grid, a quarter of a world unit: the one art px a drawn place can differ from a sampled one by. */
const ART_GRID = 1;

/** A body named `townsperson-<person>` is a townsperson on their own stroll (WALK_PACE in game/src/townwalk.ts). */
export const TOWNSPERSON = 'townsperson-';

/**
 * The cadence a walking townsperson is held to, steps a second: the measured walk band (3.3 to 4.3, MOTION_TARGETS_1220 section A, kept in the private research repo), within the pace
 * tolerance. A clip whose legs take more steps a second than that reads as scurrying (the first townsfolk walks, 7.2-8.1 steps a second, did: DECISIONS 2026-12-22).
 */
export const TOWNSPERSON_STEPS_PER_S = { min: 3.3, max: 4.3 } as const;

/** The game's pace for a body, ms per tile, with where it came from; or why none can be named. */
export function gamePace(body: string | undefined): { ms: number; source: string } | { why: string } {
  if (!body) return { why: 'no body named (meta "body" or --body)' };
  const gaits: Record<string, number> = {
    'figure-walk': CLIP_LIMITS.PACE_WALK,
    'figure-run': CLIP_LIMITS.PACE_RUN,
    'figure-sneak': CLIP_LIMITS.PACE_SNEAK,
    'figure-slow_walk': CLIP_LIMITS.PACE_SLOW_WALK,
  };
  // a townsperson strolls at their own pace, declared once in game/src/townwalk.ts: `townsperson-<person>` is held to that, not to the player's walk
  const stroller = body.startsWith(TOWNSPERSON) && Object.hasOwn(WALK_PACE, body.slice(TOWNSPERSON.length)) ? WALK_PACE[body.slice(TOWNSPERSON.length)] : undefined;
  if (body.startsWith(TOWNSPERSON)) {
    return stroller
      ? { ms: (TILE_PX * 1000) / stroller.paceArtPxS, source: `${at('game/src/townwalk.ts', 'export const WALK_PACE')}, the person's own stroll` }
      : { why: `no townsperson "${body.slice(TOWNSPERSON.length)}" in ${at('game/src/townwalk.ts', 'export const WALK_PACE')}` };
  }
  if (body === CARRY) return { ms: carryStepMs(), source: at('content/core/params.json', '"heavy_step_ms"') };
  const gait = gaits[body];
  if (gait !== undefined) return { ms: (TILE_PX * 1000) / gait, source: `content/core/params.json, read as ${at('tools/src/standards/clip-score.ts', 'function pacesFromParams')}` };
  const all = creatures();
  let found = all.filter(({ hazard }) => hazard.id === body || hazard.id.split('/').pop() === body);
  if (found.length === 0) found = all.filter(({ sprite }) => sprite.endsWith(`/hazard_${body}`));
  const paces = [...new Set(found.map(({ hazard }) => hazard.pace))];
  const wild = paces.length === 0 ? wildPace(body) : undefined;
  if (wild) return wild;
  if (paces.length === 0) return { why: `no creature or figure gait "${body}" in the game` };
  if (paces.length > 1) return { why: `"${body}" walks at ${paces.join(' and ')} ms a tile: name the creature (${found.map(({ hazard }) => hazard.id).join(', ')})` };
  return { ms: paces[0]!, source: `${found.map(({ hazard }) => hazard.id).join(', ')} as ${at('kernel/src/danger.ts', 'p.hazard.pace_ms ??')}` };
}

const near = (a: number, b: number, share: number): boolean => Math.abs(a - b) <= share * b + 1e-9;

/** The `hold=` levers that stop the session's tick (painted.ts `afterAdvance`): a clip recorded under one shows a game whose timers never run. */
export const TICK_HOLDS: readonly string[] = ['clock'];

/** A line naming each tick-freezing hold the meta carries (in `hold`, or in the `hold=` of its `query` or `url`), or none when it carries none. */
export function checkTickHold(meta: ClipMeta | undefined): Check[] {
  if (!meta) return [];
  const named = new Set<string>(Array.isArray(meta.hold) ? meta.hold : (meta.hold ?? '').split(','));
  for (const text of [meta.query, meta.url]) {
    if (typeof text !== 'string') continue;
    for (const v of new URLSearchParams(text.includes('?') ? text.slice(text.indexOf('?')) : text).getAll('hold')) for (const h of v.split(',')) named.add(h);
  }
  const frozen = TICK_HOLDS.filter((h) => named.has(h));
  if (frozen.length === 0) return [];
  return [{ id: 'tick-hold', pass: false, value: frozen.map((h) => `hold=${h}`).join(', '), bar: 'no hold that freezes the session tick: what eases or burns on the tick never moves in the clip', source: at('game/src/painted.ts', 'afterAdvance(tick: number)') }];
}

/**
 * A film must be recorded in the game a player has. A page that names `painted=` keeps its own query whole and loses the game's defaults
 * (`paintedQuery`, game/src/trial.ts), so it has to carry `seethrough=1` itself, and `base=1` when its land is valley-v1 (another land stands on
 * no map of its own; a page that names no land is valley-v1). A page without `painted=` gets both, unless its own value comes first and turns it off.
 * A `?preview` page gets the preview's own query after its values (game/src/main.ts).
 * A meta says its page in `query` or `url`; a clip with no game page in it says so in `studio`, the word `checkSky` reads. A meta with neither fails:
 * a film whose page is unknown is the one this check is for.
 */
export function checkPlayerDefaults(meta: ClipMeta | undefined): Check[] {
  if (!meta) return [];
  const texts = [meta.query, meta.url].filter(nonBlank);
  const source = `${at('game/src/trial.ts', 'export const PAINTED_DEFAULT')}, presenceOf`;
  const bar = 'the page a player has: the see-through on, and on valley-v1 the valley as the land (base=1)';
  const line = (pass: boolean, value: unknown, info?: true): Check[] => [{ id: 'player-defaults', pass, value, bar, source, ...(info ? { info } : {}) }];
  if (texts.length === 0) return nonBlank(meta.studio) ? line(true, { studio: meta.studio }, true)
    : line(false, 'no page in the meta: write `query` (or `url`) as the page the clip was recorded on, or `studio` when no game page is in it');
  const add = new Set<string>();
  // words are no page: `none: no game here` would read as a page with the defaults
  const words = texts.filter((t) => !/[?=]|:\/\//.test(t));
  if (words.length > 0) return line(false, `not a page: ${JSON.stringify(words[0])}. Write the page the clip was recorded on, or say why no game page is in it in \`studio\``);
  for (const text of texts) {
    const page = text.split('#')[0]!; // the game reads location.search, which has no hash
    const own = page.includes('?') ? page.slice(page.indexOf('?')) : page;
    const search = new URLSearchParams(own).has('preview') ? `${own}&${PREVIEW_QUERY.slice(1)}` : own;
    const q = new URLSearchParams(search);
    const { seeThrough, base } = presenceOf(search);
    if (!seeThrough && (q.has('painted') || q.has('seethrough'))) add.add('seethrough=1');
    const valley = (q.get('painted') || 'valley-v1') === 'valley-v1';
    if (!base && valley && (q.has('painted') || q.has('base'))) add.add('base=1');
  }
  return line(add.size === 0, add.size === 0 ? 'as a player has it' : `add ${[...add].join(' and ')} to the page's query (before any other value of the same key)`);
}

/** The sky words the page takes (`?sky=`, scenes/world.ts). */
const FORCED_SKIES: readonly string[] = ['clear', 'rain', 'fog'];

/** Every meta says under what sky it was taken, or that no game page is in it: a noon clip in rain nobody named was judged 30% dark. */
export function checkSky(meta: ClipMeta): Check {
  const word = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const sky = word(meta.sky);
  const studio = word(meta.studio);
  const asked = [meta.query, meta.url].flatMap((text) => (typeof text !== 'string' ? [] : new URLSearchParams(text.includes('?') ? text.slice(text.indexOf('?')) : text).getAll('sky')));
  let wrong: string | undefined;
  if (!sky && !studio) wrong = 'neither sky nor studio';
  else if (sky && studio) wrong = 'both sky and studio';
  else if (sky && (FORCED_SKIES.includes(sky) ? asked.some((a) => a !== sky) || ((meta.query ?? meta.url) !== undefined && asked.length === 0) : asked.length > 0))
    wrong = `sky "${sky}" and the query or url asks ${asked.length ? asked.map((a) => `sky=${a}`).join(', ') : 'for no sky'}`;
  return {
    id: 'sky', pass: wrong === undefined, value: wrong ?? (sky ? { sky } : { studio }),
    bar: 'one of two in the meta: "sky": what the page was asked for ("clear", "rain", "as the day gives it: rain at 12:00"), or "studio": a few words when no game page is in the picture',
    source: 'the manager, 2026-12-27',
  };
}

/** A figure whose planted feet are read from the frames (`step-slip`), not from the meta's drift: seen from the side, on the ground. */
const readsSteps = (meta: ClipMeta | undefined, body: string | undefined, view: string | undefined): boolean =>
  body?.startsWith('figure-') === true && view !== 'front' && view !== 'back' && meta?.flight === undefined;

/** The checks that read the meta alone. */
export function checkMeta(meta: ClipMeta | undefined, body = meta?.body, viewFlag?: string, drawings: ManyInputs = {}, shippedStepsPassed = false): Check[] {
  if (!meta) return [{ id: 'meta', pass: false, value: 'no --meta', bar: 'a render meta: the camera, the scale and the motion cannot be checked without it', source: ORDER }];
  const checks: Check[] = [];
  const add = (id: string, pass: boolean, value: unknown, bar: unknown, source: string): void => void checks.push({ id, pass, value: value ?? 'missing', bar, source });

  if (meta.kind !== undefined) checks.push({ id: 'kind', pass: meta.kind === 'marketing', value: meta.kind, bar: 'marketing', source: MARKETING_SOURCE });
  add('camera', num(meta.elev_deg) && Math.abs(meta.elev_deg - CAMERA_DEG) < 1e-6, meta.elev_deg, Number(CAMERA_DEG.toFixed(4)), `asin(SQUASH), ${at('game/src/ring.ts', 'export const SQUASH')}`);
  add('art-px-scale', meta.art_px_scale === KIT_ART_PX, meta.art_px_scale, KIT_ART_PX, at('game/src/contact.ts', 'export const KIT_ART_PX'));
  checks.push(checkSky(meta));
  if (body === 'none') return checks;

  const { view, from, error: viewError } = resolveView(meta, viewFlag);
  if (viewError) add('view', false, viewError, 'one view, named once', 'the ruling of 2026-12-13 (DECISIONS)');
  else if (view !== undefined && !(VIEWS as readonly string[]).includes(view)) add('view', false, view, VIEWS.join(', '), 'the ruling of 2026-12-13 (DECISIONS)');
  else if (view !== undefined) {
    checks.push({ id: 'view', pass: true, info: true, value: { view, from }, bar: 'what the clip names; a side walk passed as front shows here',
      source: 'the ruling of 2026-12-13 (DECISIONS), amends 2026-12-08' });
  }
  /** Front and back views: the meta's foot numbers are reported with no bar; a figure's feet are read from its cells (`foot-hold`). */
  const inPlace = view === 'front' || view === 'back';
  const addFoot = (id: string, pass: boolean, value: unknown, bar: unknown, source: string): void => {
    if (!inPlace) return add(id, pass, value, bar, source);
    checks.push({ id, pass: true, info: true, value: value ?? 'missing', bar: `no bar on the meta's number in a ${view} view${body?.startsWith('figure-') ? ': the feet are read from the cells, foot-hold' : ''} (the strict bar stays for side views: ${bar})`, source });
  };

  const game = gamePace(body);
  // a flying escape is not held to the walk step: it is held to the escape path the kernel sampled (flight-travel, flight-timing, below)
  const flying = meta.flight !== undefined;
  if (flying) {
    // no pace line
  } else if ('why' in game) {
    add('pace', false, game.why, 'the pace of a body the game has', 'content/core/map.json, content/core/params.json');
  } else {
    const bar = `${Number(game.ms.toFixed(2))} ms a tile, within ${PACE_TOLERANCE * 100}%`;
    add('pace', positive(meta.pace_ms_per_tile) && near(meta.pace_ms_per_tile, game.ms, PACE_TOLERANCE), meta.pace_ms_per_tile, bar, game.source);
    const speed = (TILE_PX * 1000) / game.ms;
    add('ground-speed', positive(meta.ground_speed_art_px_per_s) && near(meta.ground_speed_art_px_per_s, speed, PACE_TOLERANCE), meta.ground_speed_art_px_per_s,
      `${Number(speed.toFixed(2))} art px a second, within ${PACE_TOLERANCE * 100}%`, game.source);
  }

  if (body === CARRY) checks.push(checkCarryLoad(meta.load));

  const { poses, cycle_ms: cycle, ground_speed_art_px_per_s: ground } = meta;
  const posesPerS = positive(poses) && positive(cycle) ? (poses * 1000) / cycle : undefined;
  checks.push(...checkPosesPerSecond(posesPerS, { body, view, poses }, drawings, at('tools/src/standards/clip-score.ts', 'POSES_PER_S_MAX:')));

  if (body?.startsWith(TOWNSPERSON)) {
    const perCycle = stepsPerCycle(meta);
    const steps = positive(cycle) && perCycle !== undefined ? (perCycle * 1000) / cycle : undefined;
    const { min, max } = TOWNSPERSON_STEPS_PER_S;
    add('steps-per-second', steps !== undefined && steps >= min * (1 - PACE_TOLERANCE) && steps <= max * (1 + PACE_TOLERANCE), perCycle === undefined ? NO_STEP_COUNT : steps === undefined ? undefined : Number(steps.toFixed(2)),
      `${min} to ${max} steps a second (steps_per_cycle over cycle_ms), within ${PACE_TOLERANCE * 100}%`, 'the measured walk band, MOTION_TARGETS_1220 section A (private research repo); the order of 2026-12-22');
  }

  const strides: [string, unknown][] = typeof meta.stride_art_px === 'object' && meta.stride_art_px !== null ? Object.entries(meta.stride_art_px) : [['stride', meta.stride_art_px]];
  const slips = strides.map(([foot, s]) => [foot, num(s) && positive(cycle) && positive(ground) ? Math.abs((s * 1000) / cycle - ground) / ground : undefined] as const);
  const wild = wildKind(body);
  /** A wild animal on four legs with a planted foot (the figures, the birds and the fish are none of them). */
  const quadruped = wild !== undefined && !(wild in NO_PLANTED_FOOT) && !(wild in NOT_MEASURED);
  /** The four-legged rule reads only a meta that names the holds of every chain (finite, positive): any chain without them, and the clip keeps the strict every-foot line. */
  const holdsOf: Record<string, unknown> | undefined = typeof meta.foot_holds === 'object' && meta.foot_holds !== null ? meta.foot_holds : undefined;
  const holdsFor = (list: readonly (readonly [string, unknown])[]): boolean => holdsOf !== undefined && list.length > 0 && list.every(([foot]) => positive(holdsOf[foot]));
  /** Slip or drift of a four-legged body: chains of QUADRUPED_MIN_HOLDS or more are judged by their p90 (and none past twice the bar), shorter chains print as INFO with their count and worst. */
  const quadrupedFoot = (id: string, list: readonly (readonly [string, number | undefined])[], what: string, source: string): void => {
    const holds = holdsOf!;
    const long = list.filter(([f]) => (holds[f] as number) >= QUADRUPED_MIN_HOLDS);
    const short = list.filter(([f]) => (holds[f] as number) < QUADRUPED_MIN_HOLDS);
    const known = (l: typeof list): number[] => l.flatMap(([, v]) => (v === undefined ? [] : [v]));
    const r = (v: number): number => Number(v.toFixed(3));
    const lv = known(long);
    const unreadable = long.length - lv.length;
    const judged = lv.length > 0 && unreadable === 0;
    const worst = judged ? Math.max(...lv) : undefined;
    add(id, judged && p90(lv) <= SLIP_MAX + 1e-9 && worst! <= QUADRUPED_MAX_OVER_BAR * SLIP_MAX + 1e-9,
      judged ? { chains_of_6_plus: lv.length, p90: r(p90(lv)), median: r(median(lv)), max: r(worst!) } : long.length === 0 ? 'no chain of 6 holds or more' : `${unreadable} chain(s) of 6 holds or more unreadable`,
      `${what}: the p90 of the chains of ${QUADRUPED_MIN_HOLDS} holds or more, and none past ${QUADRUPED_MAX_OVER_BAR} times the bar (the sole linking cannot tell shorter chains apart on a four-legged sheet)`, source);
    const sv = known(short);
    checks.push({ id: `${id}-short`, pass: true, info: true, value: { chains_of_3_to_5: sv.length, ...(sv.length > 0 ? { max: r(Math.max(...sv)) } : {}), ...(short.length > sv.length ? { unreadable: short.length - sv.length } : {}) },
      bar: `no bar: chains of fewer than ${QUADRUPED_MIN_HOLDS} holds are linked by a guess on a four-legged sheet`, source });
  };
  const noFoot = wild === undefined ? undefined : NO_PLANTED_FOOT[wild];
  const unmeasured = wild === undefined ? undefined : NOT_MEASURED[wild];
  /** A line that reports why it is not read for this body and holds no bar. */
  const unread = (id: string, label: string, why: string): void => void checks.push({ id, pass: true, info: true, value: label, bar: `no bar: ${why}`, source: 'the clip gate ruling of 2026-12-15 (DECISIONS), track #1309' });
  if (flying) unread('foot-slip', 'not applicable', AIRBORNE);
  else if (noFoot !== undefined) unread('foot-slip', 'not applicable', noFoot);
  else if (unmeasured !== undefined && !('stride_art_px' in meta)) unread('foot-slip', 'not measured', unmeasured);
  else if (meta.stride_art_px === undefined && shippedStepsPassed && !viewError && (view === undefined || view === 'side')) {
    checks.push({ id: 'foot-slip', pass: true, info: true, value: 'missing',
      bar: 'The compare line proved the shipped walk and step-slip passed from the frames, so a missing stride is informational.',
      source: 'the ruling of 2026-12-28 (DECISIONS)' });
  }
  else if (quadruped && holdsFor(slips)) quadrupedFoot('foot-slip', slips, `at most ${SLIP_MAX} of the ground speed`, 'the ruling of 2026-12-08 (DECISIONS), quadruped chains: the ruling of 2026-12-15');
  else addFoot('foot-slip', slips.length > 0 && slips.every(([, s]) => s !== undefined && s <= SLIP_MAX + 1e-9),
    slips.length > 0 && slips.every(([, s]) => s !== undefined) ? Object.fromEntries(slips.map(([f, s]) => [f, Number(s!.toFixed(3))])) : undefined,
    `at most ${SLIP_MAX} of the ground speed, every foot`, 'the ruling of 2026-12-08 (DECISIONS): to recalibrate after five real clips');

  // the stride reads only along the path: a foot that slides across it keeps up and is still skating
  const given = meta.planted_drift_art_px_per_s;
  const moves: [string, unknown][] = typeof given === 'object' && given !== null
    ? [...new Set([...Object.keys(given), ...strides.map(([foot]) => foot).filter((foot) => foot !== 'stride')])].map((foot) => [foot, given[foot]])
    : [['every foot', given]];
  const drifts = moves.map(([foot, d]) => [foot, num(d) && d >= 0 && positive(ground) ? d / ground : undefined] as const);
  if (flying) unread('foot-drift', 'not applicable', AIRBORNE);
  else if (noFoot !== undefined) unread('foot-drift', 'not applicable', noFoot);
  else if (unmeasured !== undefined && !('planted_drift_art_px_per_s' in meta)) unread('foot-drift', 'not measured', unmeasured);
  else if (quadruped && holdsFor(drifts)) quadrupedFoot('foot-drift', drifts, `at most ${SLIP_MAX} of the ground speed, any direction`, 'the ruling of 2026-12-08 (DECISIONS), quadruped chains: the ruling of 2026-12-15');
  // a figure seen from the side is read from its frames: the drift speed reads up to 1.0 for a stance cut inside a held picture, planted or not (DECISIONS 2026-12-22)
  else if (!readsSteps(meta, body, view)) addFoot('foot-drift', drifts.length > 0 && drifts.every(([, d]) => d !== undefined && d <= SLIP_MAX + 1e-9),
    drifts.length > 0 && drifts.every(([, d]) => d !== undefined) ? Object.fromEntries(drifts.map(([f, d]) => [f, Number(d!.toFixed(3))])) : undefined,
    `at most ${SLIP_MAX} of the ground speed, any direction, every foot`, 'the ruling of 2026-12-08 (DECISIONS), and its drift any way the same day');

  if (meta.flight !== undefined) checks.push(...checkFlight(meta.flight));

  if (inPlace && !flying) {
    const perCycle = stepsPerCycle(meta);
    const steps = positive(cycle) && perCycle !== undefined ? (perCycle * 1000) / cycle : undefined;
    // an animal's clip with no count prints no cadence and is not refused: only a figure's or a townsperson's steps are judged
    const counted = body?.startsWith('figure-') === true || body?.startsWith(TOWNSPERSON) === true;
    const height = positive(meta.standing_height_art_px) ? meta.standing_height_art_px : body?.startsWith('figure-') ? FIGURE_ART_H : undefined;
    const step = steps !== undefined && positive(ground) ? ground / steps : undefined;
    const round = (v: number, d: number): number => Number(v.toFixed(d));
    checks.push({ id: 'cadence', pass: (perCycle === undefined && !counted) || (step !== undefined && steps !== undefined), info: true,
      value: perCycle === undefined ? (counted ? NO_STEP_COUNT : 'no steps_per_cycle named: no cadence') : step === undefined || steps === undefined ? 'missing' : {
        cycle_ms: cycle, steps_per_cycle: perCycle, steps_per_s: round(steps, 2), step_art_px: round(step, 1),
        standing_height_art_px: height ?? 'not named', ...(height === undefined ? {} : { step_share_of_height: round(step / height, 3) }),
      },
      bar: 'open until the owner picks the tempo (long slow steps or short quick ones)',
      source: `ground speed over steps a second; height ${at('game/src/contact.ts', 'export const FIGURE_ART_H')}; the ruling of 2026-12-13 (DECISIONS)` });
  }

  // the drawn body's largest step in a frame against the walk's own: reported where a catch-up (the planted-foot advance) can make a burst, no bar
  if (num(meta.max_step_ratio)) {
    checks.push({ id: 'frame-step', pass: true, info: true, value: { max_step_over_walk_step: meta.max_step_ratio }, bar: 'no bar: bodies move without a jerk (the owner, 2026-12-08), judged by eye on the clip; 2x was the manager\'s estimate (14.12)',
      source: 'the planted-foot advance, track #1309' });
  }

  const samples = Array.isArray(meta.heading_samples) ? meta.heading_samples : undefined;
  const errors = samples?.map((s) => (num(s?.heading_deg) && num(s?.facing_deg) ? Math.abs(((((s.heading_deg - s.facing_deg) % 360) + 540) % 360) - 180) : Number.NaN));
  const worst = errors && errors.length > 0 && errors.every(num) ? Math.max(...errors) : undefined;
  const half = positive(meta.facings) ? 180 / meta.facings : undefined;
  if (unmeasured !== undefined && samples === undefined) unread('facing', 'not measured', 'no heading samples for this wild kind yet (its heading comes from the chaser, not the kernel step)');
  else add('facing', worst !== undefined && half !== undefined && worst <= half + 1e-9, worst === undefined ? undefined : Number(worst.toFixed(2)),
    half === undefined ? 'facings is missing' : `at most ${half} deg, half a facing step`, ORDER);
  return checks;
}

/**
 * A bird's take-off against the escape path the game draws (the kernel's tiles eased through `wildFlightEase`, a curve at every corner). Travel and timing take the pace tolerance (the order of 2026-12-08) plus what a
 * recorder cannot tell apart: one art px of the grid, one sample. Ground contact reads the two lead poses: the brace is on the ground, the toe
 * push leaves it from there and rises to one standing height (the manager's call of 15.12, open until the valley clips are judged), and the
 * shadow's foot stays on that drawn path at every sample, a corner included.
 */
export function checkFlight(f: FlightMeta): Check[] {
  const out: Check[] = [];
  const add = (id: string, pass: boolean, value: unknown, bar: unknown): void => void out.push({ id, pass, value: value ?? 'missing', bar, source: FLIGHT_SOURCE });
  const round = (v: number): number => Number(v.toFixed(2));
  const { path, shown, contact: c } = f ?? {};
  const line = (v: unknown): v is [number, number][] => Array.isArray(v) && v.length >= 2 && v.every((p) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]));
  const drawn = f?.drawn_path_art_px, ground = f?.ground_art_px;
  const curveOk = line(drawn) && line(ground) && drawn.length === ground.length;
  const length = (v: [number, number][]): number => v.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p[0] - v[i - 1]![0], p[1] - v[i - 1]![1])), 0);
  const pathTravel = curveOk ? length(drawn) : 0, shownTravel = curveOk ? length(ground) : 0;
  const offPath = curveOk ? Math.max(...ground.map((p, i) => Math.hypot(p[0] - drawn[i]![0], p[1] - drawn[i]![1]))) : 0;
  const travelOk = curveOk && positive(pathTravel);
  add('flight-travel', travelOk && Math.abs(shownTravel - pathTravel) <= PACE_TOLERANCE * pathTravel + ART_GRID,
    travelOk ? { shown_art_px: round(shownTravel), path_art_px: round(pathTravel) } : undefined,
    `the drawn (eased) escape path's travel on the ground plane, within ${PACE_TOLERANCE * 100}% and ${ART_GRID} art px of the grid, every sample`);
  const timeOk = num(path?.span_ms) && num(shown?.span_ms) && positive(path.span_ms) && positive(f.sample_ms);
  add('flight-timing', timeOk && Math.abs(shown.span_ms - path.span_ms) <= PACE_TOLERANCE * path.span_ms + f.sample_ms,
    timeOk ? { shown_ms: round(shown.span_ms), path_ms: round(path.span_ms) } : undefined,
    `the sampled escape path's span, within ${PACE_TOLERANCE * 100}% and one sample${positive(f.sample_ms) ? ` (${round(f.sample_ms)} ms)` : ''}`);
  const high = f?.standing_height_art_px;
  const contactOk = curveOk && num(c?.brace_lift_art_px) && num(c?.push_start_lift_art_px) && num(c?.push_end_lift_art_px) && positive(high) && f.lead_poses === 2;
  add('flight-ground', contactOk && Math.abs(c.brace_lift_art_px) <= ART_GRID && Math.abs(c.push_start_lift_art_px) <= ART_GRID && Math.abs(c.push_end_lift_art_px - high) <= ART_GRID && offPath <= ART_GRID,
    contactOk ? { brace_lift: c.brace_lift_art_px, push_start_lift: c.push_start_lift_art_px, push_end_lift: c.push_end_lift_art_px, ground_off_path: round(offPath) } : undefined,
    `lead_poses 2 (the brace and the toe push); brace and push start on the ground (0, within ${ART_GRID} art px either way), push end ${high ?? 'a standing height'} art px (one standing height, within ${ART_GRID}), the shadow's foot within ${ART_GRID} art px of the drawn path at every sample`);
  return out;
}

const COMPARE_BAR = "today's in-game version, labelled refs and at least two finite positive ref values per measure, a reason for each null, and a finite positive value for ours within the range or with a named reason";
const COMPARE_RANGE_TOLERANCE = 1e-9;
const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `subject` reads the builds of a clip about something else than its walk (`checkSubject`); without it such a clip fails. */
export function checkCompare(meta: ClipMeta | undefined, compare: string | undefined, body = meta?.body, noReference?: string, subject?: () => { pass: boolean; value: unknown }): Check {
  const block: unknown = meta?.compare;
  const measured = { id: 'compare', bar: COMPARE_BAR, source: "the owner's order of 2026-12-20" };
  if (body !== 'none' && nonBlank(noReference)) {
    return { ...measured, pass: false, value: `not compared: ${noReference.trim()}` };
  }
  if (body !== 'none' && (typeof block === 'string' || compare !== undefined)) {
    return { ...measured, pass: false, value: 'A comparison line no longer counts for a figure or creature. Provide a measured compare block (today, refs, ours).' };
  }
  if (isRecord(block) && 'about' in block) {
    return { ...measured, bar: SUBJECT_BAR, ...(subject?.() ?? { pass: false, value: 'the builds were not read' }) };
  }
  if (isRecord(block)) {
    const refs = block.refs;
    const problems: string[] = [];
    if (!nonBlank(block.today)) problems.push('compare.today must name the in-game version');
    if (!Array.isArray(refs) || refs.length < 2) problems.push('compare.refs must contain at least two references');
    const references: unknown[] = Array.isArray(refs) ? refs : [];
    references.forEach((ref, i) => {
      if (!isRecord(ref) || !nonBlank(ref.label)) problems.push(`compare.refs[${i}] must have a label`);
    });

    const reasons = new Map<string, string>();
    if (block.outside !== undefined) {
      if (!Array.isArray(block.outside)) problems.push('compare.outside must be a list of measures and reasons');
      else for (const entry of block.outside) {
        const measure = isRecord(entry) && COMPARE_MEASURES.find((name) => name === entry.measure);
        if (measure && nonBlank(entry.why)) reasons.set(measure, entry.why.trim());
        else problems.push('each compare.outside entry must name a measure and give a reason');
      }
    }

    const ours = isRecord(block.ours) ? block.ours : {};
    const rows = COMPARE_MEASURES.map((measure) => {
      const own = ours[measure];
      if (!positive(own)) problems.push(`compare.ours.${measure} must be a finite positive number`);
      let count = 0;
      let min = Infinity;
      let max = -Infinity;
      references.forEach((ref, i) => {
        if (!isRecord(ref)) return;
        const value = ref[measure];
        if (positive(value)) {
          count++;
          min = Math.min(min, value);
          max = Math.max(max, value);
        } else if (value !== null || !isRecord(ref.missing) || !nonBlank(ref.missing[measure])) {
          problems.push(`compare.refs[${i}].${measure} must be a finite positive number or null with a missing reason`);
        }
      });
      const why = reasons.get(measure);
      const inRange = positive(own) && own >= min * (1 - COMPARE_RANGE_TOLERANCE) && own <= max * (1 + COMPARE_RANGE_TOLERANCE);
      const status = count < 2 || !positive(own) ? null : inRange ? 'in' : why ? 'named' : 'outside';
      if (count < 2) problems.push(`${measure} needs at least two numeric references`);
      if (status === 'outside') problems.push(`${measure} is outside the ref range and needs a reason`);
      if (status === 'in' && why) problems.push(`compare.outside has a stray reason for ${measure}, which is in range`);
      return { measure, ours: positive(own) ? own : null, refs: count === 0 ? null : { min, max }, status, ...(status === 'named' ? { why } : {}) };
    });
    return { ...measured, pass: problems.length === 0, value: { today: block.today, rows, ...(problems.length > 0 ? { problems } : {}) } };
  }
  if (body !== 'none') {
    return { ...measured, pass: false, value: 'missing measured compare block (today, refs and ours)' };
  }
  const said: unknown = compare ?? block;
  const what = nonBlank(said) ? said.trim() : '';
  return { id: 'compare', pass: Boolean(what), value: what || 'no comparison', bar: "beside today's in-game version, in the real place", source: ORDER };
}

export interface ClipInfo {
  width: number;
  height: number;
  seconds: number;
  fps?: number;
}

/** The middle share of the frame the subject's feet must stay in, on each axis (the manager's bar of 15.12, fix desk #40). */
const FRAME_MIDDLE = { from: 0.2, to: 0.8 } as const;
const FRAMING_SOURCE = 'the framing ruling of 2026-12-15 (DECISIONS), fix desk #40';

/**
 * Where the subject stands in the frame. Every sampled feet point (`subject_feet_px`, clip pixels) must lie in the middle 60% of the
 * clip's own width and height: a camera clamped at the map's edge lets the walker slide out of the picture, and no other line looks.
 * A subject that does not walk (a fire, a standing NPC) is named in `fixed_subjects` with its fixed feet point, and is measured the same way.
 * A marketing film with body "none" can give a `no_figure` reason instead. Otherwise, a clip with no feet point for any subject fails as
 * "framing unmeasured". An empty list with a walking body, or a malformed point, fails too. Every point is read before any is judged.
 */
export function checkFraming(meta: ClipMeta | undefined, { width, height }: ClipInfo, body = meta?.body): Check {
  const edge = (size: number, share: number) => Number((size * share).toFixed(1));
  const [x0, x1] = [edge(width, FRAME_MIDDLE.from), edge(width, FRAME_MIDDLE.to)];
  const [y0, y1] = [edge(height, FRAME_MIDDLE.from), edge(height, FRAME_MIDDLE.to)];
  const bar = `every subject feet point inside the middle 60% of the frame (x ${x0}-${x1}, y ${y0}-${y1})`;
  const done = (pass: boolean, value: unknown, note?: string): Check => ({ id: 'framing', pass, value, bar, source: FRAMING_SOURCE, ...(note ? { note } : {}) });
  if (meta?.kind === 'marketing' && body === 'none' && nonBlank(meta.no_figure)) return done(true, 'no figure is followed', meta.no_figure);
  const fixed = Array.isArray(meta?.fixed_subjects) ? meta.fixed_subjects : [];
  const walked = meta?.subject_feet_px;
  // a walking body is measured by its own points: fixed subjects beside it do not stand in for them
  const walks = body !== 'none' && meta?.flight === undefined;
  const noPoints = walks ? walked === undefined : (walked === undefined || (Array.isArray(walked) && walked.length === 0)) && fixed.length === 0;
  if (noPoints) return done(false, "framing unmeasured: give the subjects' feet points", "a clip with no feet points for its subjects fails: n/a and unchecked are not a pass (subject_feet_px for a walker, fixed_subjects for a fire or a standing NPC)");
  if (walked !== undefined && !Array.isArray(walked)) return done(false, 'subject_feet_px is not a list');
  const points = [...(walked ?? []), ...fixed.map((f, i) => ({ frame: -1 - i, x: f.x, y: f.y, name: f.name }))];
  if (points.length === 0) return done(false, "subject_feet_px is empty: the recorder writes the subject's feet point per sampled frame");
  for (const p of points) {
    if (!num(p?.frame) || !num(p?.x) || !num(p?.y)) return done(false, `a feet point that is not three numbers (frame, x, y): ${JSON.stringify(p)}`);
  }
  const ordered = [...points].sort((a, b) => a.frame - b.frame);
  for (const p of ordered) {
    // integers keep the comparison free of float noise: x < 20% of width is x * 5 < width
    const outX = p.x * 5 < width || p.x * 5 > width * 4;
    const outY = p.y * 5 < height || p.y * 5 > height * 4;
    const sides = [...(outX ? [`x ${x0}-${x1}`] : []), ...(outY ? [`y ${y0}-${y1}`] : [])];
    if (sides.length > 0) return done(false, `${p.frame < 0 ? `subject ${(p as { name?: string }).name ?? -p.frame}` : `frame ${p.frame}`} at (${Math.round(p.x)},${Math.round(p.y)}) is outside the middle 60% (${sides.join(', ')})`);
  }
  return done(true, { points: points.length, ...(fixed.length ? { fixed_subjects: fixed.map((f) => f.name) } : {}), frames: (walked ?? []).length ? `${Math.min(...(walked ?? []).map((q) => q.frame))}-${Math.max(...(walked ?? []).map((q) => q.frame))}` : 'fixed' });
}

export function probe(clip: string): ClipInfo {
  const out = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', clip], { encoding: 'utf8' }));
  const stream = out.streams?.[0];
  if (!stream) throw new Error(`no video stream in ${clip}`);
  const [num, den] = String(stream.r_frame_rate ?? '').split('/').map(Number);
  const fps = num && den ? num / den : undefined;
  return { width: stream.width, height: stream.height, seconds: Number(out.format.duration), ...(fps ? { fps } : {}) };
}

export function checkClip({ width, height, seconds }: ClipInfo, kind?: ClipMeta['kind']): Check[] {
  if (kind === 'marketing') {
    return [
      { id: 'frame-size', pass: MARKETING_FRAME_SIZES.some(({ w, h }) => width === w && height === h), value: `${width}x${height}`, bar: MARKETING_FRAME_SIZES.map(({ w, h }) => `${w}x${h}`).join(' or '), source: MARKETING_SOURCE },
      { id: 'length', pass: seconds >= MARKETING_SECONDS.min && seconds <= MARKETING_SECONDS.max, value: Number(seconds.toFixed(2)), bar: `${MARKETING_SECONDS.min} to ${MARKETING_SECONDS.max} s`, source: MARKETING_SOURCE },
    ];
  }
  return [
    { id: 'frame-size', pass: width === FULL_PX.w && height === FULL_PX.h, value: `${width}x${height}`, bar: `${FULL_PX.w}x${FULL_PX.h}`, source: at('tools/src/fauna-count.ts', 'export const FULL_PX') },
    { id: 'length', pass: seconds >= SECONDS.min && seconds <= SECONDS.max, value: Number(seconds.toFixed(2)), bar: `${SECONDS.min} to ${SECONDS.max} s`, source: ORDER },
  ];
}

/** Three-by-five digits, a point and an s: the time under a frame needs no font on the machine. */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111',
  '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111', '.': '000000000000010', s: '000111110011111',
};
const DOT = 6;
const BAND = 7 * DOT;

function write(sheet: PNG, text: string, left: number, top: number): void {
  [...text].forEach((c, i) => {
    [...(GLYPHS[c] ?? '')].forEach((bit, j) => {
      if (bit !== '1') return;
      const x0 = left + i * 4 * DOT + (j % 3) * DOT;
      const y0 = top + Math.floor(j / 3) * DOT;
      for (let y = y0; y < y0 + DOT; y++) {
        for (let x = x0; x < x0 + DOT; x++) if (x < sheet.width && y < sheet.height) sheet.data.writeUInt32BE(0xffffffff, (y * sheet.width + x) * 4);
      }
    });
  });
}

/** The golden ratio's fraction: the step of a sequence that spreads over a span evenly and lands on one phase of a loop only by chance. */
const GOLDEN = 0.6180339887498949;

/**
 * The loop of a clip, in seconds, read from its own frames: `frames` are small grey pictures at `fps`. The period is the smallest lag at which the picture comes back, that is a lag whose
 * mean difference is near the lowest of all lags and well under the typical one. A clip that does not repeat (a walk across a moving land, a clip with no loop) returns undefined.
 */
export function loopPeriod(frames: Uint8Array[], fps: number): number | undefined {
  const n = frames.length;
  const min = Math.max(2, Math.round(0.2 * fps));
  const max = Math.floor(n / 2);
  if (max <= min) return undefined;
  const diff = (lag: number): number => {
    let sum = 0, count = 0;
    for (let t = 0; t + lag < n; t += 2) {
      const a = frames[t]!, b = frames[t + lag]!;
      let d = 0;
      for (let i = 0; i < a.length; i++) d += Math.abs(a[i]! - b[i]!);
      sum += d / a.length;
      count++;
    }
    return count ? sum / count : Infinity;
  };
  const d: number[] = [];
  for (let lag = min; lag <= max; lag++) d[lag] = diff(lag);
  const all = d.filter((v) => v !== undefined);
  const lowest = Math.min(...all);
  const typical = all.reduce((x, y) => x + y, 0) / all.length;
  if (!(lowest < 0.5 * typical)) return undefined;
  for (let lag = min; lag <= max; lag++) {
    // a real dip: lower than the lag before it (so the first lag, where a smooth clip is always closest, is no period) and well under the lag after it
    if (lag > min && d[lag]! <= lowest * 1.15 + 0.05 && d[lag]! < d[lag - 1]! && d[lag]! <= 0.8 * (d[lag + 1] ?? d[lag - 1]!)) return lag / fps;
  }
  return undefined;
}

/**
 * The times of the sheet's frames, ascending. Twelve even steps landed every frame on one phase of a loop that fits the step (a ~0.9 s fell loop in a 10.8 s clip: the crouch in 11 of 12, 16.12).
 * With the clip's loop known (`period`), the step is the longest that moves a twelfth of the loop past whole loops and keeps the frames inside the clip, so the twelve frames are the twelve phases of the loop, in
 * order, and still spread over the clip; a loop longer than a twelfth of the clip gets one loop of twelve steps. With no loop found the points are the golden-ratio sequence over the clip, sorted,
 * which falls on one phase of any loop only by chance.
 */
export function sheetTimes(seconds: number, count: number, period?: number): number[] {
  const last = Math.max(0, seconds - 0.05);
  if (period !== undefined && period > 0 && period < seconds) {
    // the most whole loops a step can hold and still keep the twelve frames inside the clip
    const k = Math.max(0, Math.floor(last / ((count - 1) * period) - 1 / count));
    const step = (k + 1 / count) * period;
    const first = Math.max(0, (last - (count - 1) * step) / 2);
    return Array.from({ length: count }, (_, i) => Math.min(last, first + i * step));
  }
  return Array.from({ length: count }, (_, i) => Math.min(last, ((i + 0.5) * GOLDEN % 1) * seconds)).sort((x, y) => x - y);
}

/** The clip's first 20 s as small grey frames for `loopPeriod` (64 by 36, every frame), or none when ffmpeg cannot give them. */
function grey(clip: string, info: ClipInfo): { frames: Uint8Array[]; fps: number } | undefined {
  const fps = info.fps;
  if (!fps) return undefined;
  try {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-t', '20', '-i', clip, '-vf', 'scale=64:36,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 256 * 1024 * 1024 });
    const size = 64 * 36;
    const frames: Uint8Array[] = [];
    for (let i = 0; i + size <= raw.length; i += size) frames.push(new Uint8Array(raw.subarray(i, i + size)));
    return { frames, fps };
  } catch {
    return undefined;
  }
}

/** Twelve frames (`sheetTimes`: the phases of the clip's own loop when it has one), one to one, four across, each with its time under it. */
export function writeSheet(clip: string, info: ClipInfo, out = sheetPath(clip)): void {
  const count = SHEET.columns * SHEET.rows;
  const dir = mkdtempSync(join(tmpdir(), 'clip-gate-'));
  try {
    const sheet = new PNG({ width: info.width * SHEET.columns, height: (info.height + BAND) * SHEET.rows });
    for (let i = 0; i < sheet.data.length; i += 4) sheet.data.writeUInt32BE(0x000000ff, i);
    const small = grey(clip, info);
    const times = sheetTimes(info.seconds, count, small ? loopPeriod(small.frames, small.fps) : undefined);
    for (let i = 0; i < count; i++) {
      const t = times[i]!;
      const file = join(dir, `${i}.png`);
      execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-ss', t.toFixed(3), '-i', clip, '-frames:v', '1', '-pix_fmt', 'rgba', file]);
      const frame = PNG.sync.read(readFileSync(file));
      const x = (i % SHEET.columns) * info.width;
      const y = Math.floor(i / SHEET.columns) * (info.height + BAND);
      PNG.bitblt(frame, sheet, 0, 0, frame.width, frame.height, x, y);
      write(sheet, `${t.toFixed(2)}s`, x + DOT, y + info.height + DOT);
    }
    writeFileSync(out, PNG.sync.write(sheet));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DerivedPart {
  parent: string;
  crop: Box;
  scale: number;
  at: { x: number; y: number };
}

export interface DerivedSpec {
  parts: DerivedPart[];
  start: number;
  ignore: Box[];
}

/**
 * How a cut must equal its parent: twelve frames spread over the cut, the centre of every enlarged block against the parent's own pixel.
 * Measured on all 135 frames of the r7d card cuts (13.12, label box left out): the encodes of a true cut leave at most 0.93% of the
 * pixels more than 64 levels off; a cut from the other clip of the same walk (same route, seed and hour: only her body differs) 2.5% on
 * average and 5.3% at most, and 29 of its 135 frames sit under 1.5% where her pose is the same. The bar sits between; twelve frames
 * spread over the cut must all pass, so one frame with a shared pose cannot pass a wrong parent (DECISIONS 2026-12-13).
 */
export const DERIVED = { frames: 12, pixelDiff: 64, share: 0.015, measuredTrueMax: 0.0093, measuredOtherMean: 0.025 } as const;

/** The frames numbered `indices` (ascending) counted from the first frame at or after `start` seconds, the way `ffmpeg -ss start -i clip` begins a cut. */
function framesAt(clip: string, start: number, indices: number[], info: ClipInfo): Buffer[] {
  const size = info.width * info.height * 3;
  const pick = indices.map((n) => `eq(n\\,${n})`).join('+');
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-ss', start.toFixed(4), '-i', clip, '-vf', `select='${pick}'`, '-fps_mode', 'passthrough', '-frames:v', String(indices.length),
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: size * indices.length + 1024 });
  if (raw.length < size * indices.length) throw new Error(`${clip} has no frame ${indices[indices.length - 1]} after ${start} s`);
  return indices.map((_, i) => raw.subarray(i * size, (i + 1) * size));
}

const inside = (b: Box, x: number, y: number): boolean => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

/** The share of pixels of the part's piece that differ from the parent's by more than DERIVED.pixelDiff, ignoring the named boxes of the cut. */
export function mismatch(child: Buffer, childInfo: ClipInfo, parent: Buffer, parentInfo: ClipInfo, part: DerivedPart, ignore: Box[]): number {
  const half = Math.floor(part.scale / 2);
  let bad = 0;
  let total = 0;
  for (let j = 0; j < part.crop.h; j++) {
    for (let i = 0; i < part.crop.w; i++) {
      const cx = part.at.x + i * part.scale + half;
      const cy = part.at.y + j * part.scale + half;
      if (ignore.some((b) => inside(b, cx, cy))) continue;
      total++;
      const c = (cy * childInfo.width + cx) * 3;
      const p = ((part.crop.y + j) * parentInfo.width + part.crop.x + i) * 3;
      const diff = Math.max(Math.abs(child[c]! - parent[p]!), Math.abs(child[c + 1]! - parent[p + 1]!), Math.abs(child[c + 2]! - parent[p + 2]!));
      if (diff > DERIVED.pixelDiff) bad++;
    }
  }
  return total === 0 ? 1 : bad / total;
}

export interface Derived {
  kind?: 'marketing';
  checks: Check[];
  parents: { path: string; pass: boolean; clip_sha256?: string; checks?: unknown }[];
}

/** What a crop or cut of gated clips must show: every parent's passing record for the file it is now, the window inside them, and the frames. */
export function checkDerived(child: string, spec: DerivedSpec): Derived {
  const childInfo = probe(child);
  const fps = childInfo.fps ?? 30;
  const parents = spec.parts.map((part) => {
    const info = probe(part.parent);
    const record = (() => {
      try {
        return JSON.parse(readFileSync(gatePath(part.parent), 'utf8')) as { kind?: unknown; pass?: unknown; clip_sha256?: unknown; checks?: unknown; derived?: unknown };
      } catch {
        return undefined;
      }
    })();
    const sha = sha256File(part.parent);
    const why = record === undefined ? 'no record' : record.pass !== true ? 'its record fails' : record.clip_sha256 === undefined ? 'its record holds no clip_sha256: run clip:gate on it again'
      : record.clip_sha256 !== sha ? 'its record was written for another file'
        : !isRecord(record) || (!isRecord(record.derived) && !['figure-seen', 'one-place', 'player-defaults'].every((id) => Array.isArray(record.checks) && record.checks.some((c) => isRecord(c) && c.id === id)))
          ? 'its record is older than the lines figure-seen, one-place and player-defaults: run clip:gate on it again' : undefined;
    return { part, info, sha, record, why };
  });
  const checks: Check[] = [];
  checks.push({ id: 'parent-gate', pass: parents.every((p) => p.why === undefined), bar: 'every parent has a passing record written for the file it is now',
    value: parents.map((p) => ({ path: p.part.parent, ...(p.why === undefined ? { pass: true } : { pass: false, why: p.why }) })), source: 'the ruling of 2026-12-13 (DECISIONS)' });

  const problems: string[] = [];
  for (const { part, info } of parents) {
    const { crop, scale, at: place } = part;
    if (crop.x + crop.w > info.width || crop.y + crop.h > info.height) problems.push(`${part.parent}: the crop is outside the clip`);
    if (place.x + crop.w * scale > childInfo.width || place.y + crop.h * scale > childInfo.height) problems.push(`${part.parent}: the piece is outside the cut`);
    if (spec.start + childInfo.seconds > info.seconds + 1 / fps) problems.push(`${part.parent}: the cut runs past the parent (${spec.start} + ${childInfo.seconds.toFixed(2)} s > ${info.seconds.toFixed(2)} s)`);
  }
  checks.push({ id: 'window', pass: problems.length === 0, value: problems.length === 0 ? { start_s: spec.start, cut_s: Number(childInfo.seconds.toFixed(2)) } : problems,
    bar: 'the crop, the piece and the time lie inside the parent and the cut', source: 'the ruling of 2026-12-13 (DECISIONS)' });

  const worst = parents.map(() => ({ share: 0, at: 0 }));
  if (problems.length === 0) {
    const total = Math.round(childInfo.seconds * fps);
    const indices = [...new Set(Array.from({ length: DERIVED.frames }, (_, n) => Math.min(total - 1, Math.floor(((n + 0.5) * total) / DERIVED.frames))))];
    const frames = framesAt(child, 0, indices, childInfo);
    parents.forEach(({ part, info }, i) => {
      const theirs = framesAt(part.parent, spec.start, indices, info);
      indices.forEach((k, n) => {
        const share = mismatch(frames[n]!, childInfo, theirs[n]!, info, part, spec.ignore);
        if (share > worst[i]!.share) worst[i] = { share, at: Number(((k + 0.5) / fps).toFixed(2)) };
      });
    });
  }
  checks.push({ id: 'frames-match', pass: problems.length === 0 && worst.every((w) => w.share <= DERIVED.share),
    value: problems.length > 0 ? 'not compared' : parents.map(({ part }, i) => ({ parent: part.parent, worst_share: Number(worst[i]!.share.toFixed(4)), at_s: worst[i]!.at })),
    bar: `at most ${DERIVED.share * 100}% of the pixels more than ${DERIVED.pixelDiff} levels off the parent's, at ${DERIVED.frames} frames over the cut`,
    source: 'DERIVED, measured on the r7d card (DECISIONS 2026-12-13)' });
  return {
    ...(parents.some(({ record }) => record?.kind === 'marketing') ? { kind: 'marketing' as const } : {}),
    checks,
    parents: parents.map(({ part, sha, record, why }) => ({ path: part.parent, pass: why === undefined, clip_sha256: sha, checks: record?.checks })),
  };
}

const boxOf = (text: string | undefined, name: string): Box => {
  const n = (text ?? '').split(',').map((v) => (/^\d+$/.test(v.trim()) ? Number(v) : Number.NaN));
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v)) || n[2]! <= 0 || n[3]! <= 0) throw new Error(`${name} wants x,y,w,h in whole pixels (got "${text}")`);
  return { x: n[0]!, y: n[1]!, w: n[2]!, h: n[3]! };
};

const USAGE = [
  'usage: pnpm clip:gate <clip.mp4> [--meta <render-meta.json>] [--body <creature|figure-gait|none>] [--view <front|back|side>] [--compare <what it is compared with>] [--no-reference "<why>"] [--sheet <cells.png> [--cell-width <px>]] [--steps <log.json>] [--joints <joints.json>] [--feel <feel-log.json>]',
  '       pnpm clip:gate <cut.mp4> --derived-from <parent.mp4> --crop x,y,w,h [--scale k] [--at x,y] [--derived-from <other.mp4> --crop ...] [--start s] [--ignore x,y,w,h]...',
].join('\n');

/** The command line, or the reason it cannot be read. */
function parseArgs(argv: string[]): { clip: string; flags: Record<string, string>; spec?: DerivedSpec } {
  const flags: Record<string, string> = {};
  const rest: string[] = [];
  const parts: { parent: string; crop?: Box; scale: number; at: { x: number; y: number } }[] = [];
  const ignore: Box[] = [];
  const valued = ['--meta', '--body', '--compare', '--no-reference', '--view', '--derived-from', '--crop', '--scale', '--at', '--start', '--ignore', '--feel', '--sheet', '--steps', '--cell-width', '--joints'];
  const from = process.env.INIT_CWD ?? process.cwd();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (valued.includes(a)) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} wants a value`);
      if (a === '--no-reference' && (!nonBlank(v) || v.startsWith('--'))) throw new Error('--no-reference wants a reason');
      const last = parts[parts.length - 1];
      if (a === '--derived-from') parts.push({ parent: resolve(from, v), scale: 1, at: { x: 0, y: 0 } });
      else if (a === '--ignore') ignore.push(boxOf(v, a));
      else if (a === '--crop' || a === '--scale' || a === '--at') {
        if (!last) throw new Error(`${a} belongs after a --derived-from`);
        if (a === '--crop') last.crop = boxOf(v, a);
        else if (a === '--scale') {
          if (!/^[1-9]\d*$/.test(v)) throw new Error(`--scale wants a whole number of 1 or more (got "${v}")`);
          last.scale = Number(v);
        } else {
          const at = v.split(',').map((n) => (/^\d+$/.test(n.trim()) ? Number(n) : Number.NaN));
          if (at.length !== 2 || at.some((n) => !Number.isFinite(n))) throw new Error(`--at wants x,y in whole pixels (got "${v}")`);
          last.at = { x: at[0]!, y: at[1]! };
        }
      } else flags[a.slice(2)] = v;
    } else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else rest.push(a);
  }
  if (rest.length !== 1) throw new Error('name one clip');
  // pnpm runs a root script from the repository's root; a relative path is meant from where the person typed it
  const clip = resolve(from, rest[0]!);
  if (parts.length === 0) {
    if (flags.start !== undefined || ignore.length > 0) throw new Error('--start and --ignore belong to the derived mode (--derived-from)');
    return { clip, flags };
  }
  if (flags.feel !== undefined) throw new Error('--feel belongs to a clip of its own: a cut takes its verdict from its parents');
  if (flags['no-reference'] !== undefined) throw new Error('--no-reference belongs to a clip of its own: a cut takes its verdict from its parents');
  if (['sheet', 'steps', 'cell-width', 'joints'].some((f) => flags[f] !== undefined)) throw new Error('--sheet, --steps, --cell-width and --joints belong to a clip of its own: a cut takes its verdict from its parents');
  if (['meta', 'body', 'compare', 'view'].some((f) => flags[f] !== undefined)) throw new Error('a cut takes its verdict from its parents: --meta, --body, --compare and --view belong to a clip of its own');
  const start = flags.start === undefined ? 0 : Number(flags.start);
  if (!Number.isFinite(start) || start < 0) throw new Error(`--start wants seconds (got "${flags.start}")`);
  for (const p of parts) if (!p.crop) throw new Error(`${p.parent} has no --crop`);
  return { clip, flags, spec: { parts: parts.map((p) => ({ parent: p.parent, crop: p.crop!, scale: p.scale, at: p.at })), start, ignore } };
}

export function main(argv: string[]): number {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    return console.error(`${(error as Error).message}\n${USAGE}`), 2;
  }
  const { clip, flags, spec } = parsed;
  const from = process.env.INIT_CWD ?? process.cwd();
  let meta: ClipMeta | undefined;
  let info: ClipInfo;
  let derived: Derived | undefined;
  let view: ReturnType<typeof resolveView> = {};
  let feelText: string | undefined;
  let jumps: number[] | undefined;
  const steps: StepInputs = {};
  let cells: Buffer | undefined;
  let joints: string | undefined;
  try {
    // a record of an earlier run must not stand for a file this run could not read
    rmSync(gatePath(clip), { force: true });
    rmSync(sheetPath(clip), { force: true });
    if (flags.meta !== undefined) meta = JSON.parse(readFileSync(resolve(from, flags.meta), 'utf8')) as ClipMeta;
    if (flags.feel !== undefined) feelText = readFileSync(resolve(from, flags.feel), 'utf8');
    if (flags.sheet !== undefined) {
      cells = readFileSync(resolve(from, flags.sheet));
      steps.sheet = PNG.sync.read(cells);
    }
    if (flags.steps !== undefined) steps.log = readFileSync(resolve(from, flags.steps), 'utf8');
    if (flags.joints !== undefined) joints = readFileSync(resolve(from, flags.joints), 'utf8');
    if (flags['cell-width'] !== undefined) steps.cellWidth = Number(flags['cell-width']);
    info = probe(clip);
    if (spec) derived = checkDerived(clip, spec);
    else {
      view = resolveView(meta, flags.view);
      if (view.error) throw new Error(view.error);
      writeSheet(clip, info);
      jumps = changes(clip);
    }
  } catch (error) {
    return console.error(`clip:gate could not read the clip or its meta: ${(error as Error).message}`), 2;
  }
  const feel = feelText === undefined ? undefined : checkFeel(feelText);
  const body = flags.body ?? meta?.body;
  const stepped = readsSteps(meta, body, view.view);
  const hold = body?.startsWith('figure-') && (view.view === 'front' || view.view === 'back') && meta?.flight === undefined ? body : undefined;
  // judged before the feet: only a walk proved to be develop's own is held to today's game
  const compared = derived ? [] : [checkCompare(meta, flags.compare, body, flags['no-reference'], () => checkSubject(meta!, clip, REPO_ROOT, body))];
  const today = meta && compared[0]?.pass && isRecord(meta.compare) && 'about' in meta.compare
    ? stepsBeside(meta, clip, REPO_ROOT, { sheet: cells, width: steps.cellWidth, log: flags.steps === undefined ? undefined : resolve(from, flags.steps) }) : undefined;
  // a figure's or a townsperson's steps a cycle are read from its cells; a meta that names none is judged by them
  const counts = body?.startsWith('figure-') === true || body?.startsWith(TOWNSPERSON) === true;
  const read = meta && counts && steps.sheet && !derived ? readCount(meta, steps.sheet, steps.cellWidth, view.view).read : undefined;
  const filled = meta && read && meta.steps_per_cycle === undefined ? { ...meta, steps_per_cycle: read.count } : meta;
  const feet = !derived && (stepped || steps.sheet || body?.startsWith('figure-'))
    ? checkSteps(steps, { slip: stepped, hold, meta, today, known: knownSlipOf(REPO_ROOT, cells), ...(counts ? { count: { view: view.view } } : {}) }) : [];
  const shippedStepsPassed = today !== undefined && feet.some((c) => c.id === 'step-slip' && c.pass);
  const checks = derived ? derived.checks : [
    ...checkMeta(filled, body, flags.view, { sheet: cells, cellWidth: steps.cellWidth, joints }, shippedStepsPassed),
    ...feet, ...checkTickHold(meta), ...checkPlayerDefaults(meta), checkFraming(meta, info, body), ...checkSeen(meta, body, jumps!.length + 1), checkOnePlace(meta, jumps!),
    ...compared, ...checkClip(info, meta?.kind), ...(feel?.checks ?? []),
  ];
  const pass = checks.every((c) => c.pass);
  const marketing = meta?.kind === 'marketing' || derived?.kind === 'marketing';
  const record = {
    ...(marketing ? { kind: 'marketing' } : {}),
    pass,
    clip_sha256: sha256File(clip),
    ...(view.view === undefined ? {} : { view: view.view, view_from: view.from }),
    ...(derived && spec ? { derived: { start_s: spec.start, parts: spec.parts, ignore: spec.ignore, parents: derived.parents } } : {}),
    checks,
    ...(flags.steps === undefined && flags.sheet === undefined ? {} : { steps: { sheet: flags.sheet, log: flags.steps } }),
    ...(feel ? { feel: feel.feel } : {}),
  };
  const json = JSON.stringify(record, null, 2);
  writeFileSync(gatePath(clip), `${marketing ? json.replace('{\n  ', '{') : json}\n`);
  if (marketing) console.log('kind: marketing');
  for (const c of checks) console.log(`${c.pass ? (c.info ? 'INFO' : 'PASS') : 'FAIL'}  ${c.id.padEnd(17)} ${JSON.stringify(c.value)}  (bar: ${JSON.stringify(c.bar)}; ${c.source})${c.note ? `  - ${c.note}` : ''}`);
  const how = derived ? `cut of ${derived.parents.map((p) => `${p.path} (${p.pass ? 'passing' : 'not passing'})`).join(' and ')}` : view.view === undefined ? '' : `view ${view.view}, from the ${view.from}`;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${gatePath(clip)}${how ? `  (${how})` : ''}${derived ? '' : `\n      ${sheetPath(clip)}`}`);
  return pass ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
