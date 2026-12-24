/**
 * The one row of the nights' speed history: a run of one scene on one side, never a median alone. tools/src/night-history.ts writes them from a night's folder and compares them, and
 * the older nights are filled into the same file. A number a rig did not give is left out, never written as 0.
 *
 * `times` and `counters` are judged apart: a loaded laptop or one on battery voids the milliseconds and leaves the counts standing.
 */
import { msProof, MS_PROOF_LOAD } from './feel-counters';

export type State = 'counted' | 'void' | 'none';

export interface NightRow {
  night: string;
  job: string;
  /** speed:lines, counter:gate, feel:split, frame:gate, or a lane's script */
  rig: string;
  /** the commit of the checkout that ran the tool (`commit` is the build's) */
  rig_version: string;
  /** two rows are compared only when this matches: a hash of what measured them */
  series: string;
  /** the build's full commit id, or `unknown`: never guessed */
  commit: string;
  /** `develop`, or the pull request's number as `#n` */
  pr: string;
  scene: string;
  /** base, head, a variant or a lever; a night of one build is `night` */
  side: string;
  run: number;
  load_start?: number;
  load_end?: number;
  frames?: number;
  start_tile?: string;
  main_p50?: number;
  main_p90?: number;
  main_p99?: number;
  gpu_p50?: number;
  gpu_p90?: number;
  gpu_p99?: number;
  worst_ms?: number;
  over33_pct?: number;
  over50?: number;
  gpu_clock_med?: number;
  gpu_clock_min?: number;
  draws_p50?: number;
  draws_p90?: number;
  binds_p50?: number;
  binds_p90?: number;
  fbo_made?: number;
  uploads?: number;
  upload_mb?: number;
  fbo_per_kframe?: number;
  uploads_per_kframe?: number;
  upload_kb_per_frame?: number;
  times: State;
  times_why?: string;
  counters: State;
  counters_why?: string;
  /** whether the two sides of this job are one change apart: `no` keeps the rows and voids the difference between them */
  pair_ok?: 'yes' | 'no';
  /** the file the row was read from */
  source: string;
}

/** Why the milliseconds of a run do not count, or undefined when they do. */
export function timesVoid(r: { load_start?: number; load_end?: number; power?: string }): string | undefined {
  const loads = [r.load_start, r.load_end].filter((l): l is number => l !== undefined);
  if (loads.length === 0) return 'no load of its own';
  const over = loads.find((l) => !msProof(l));
  if (over !== undefined) return `load ${over.toFixed(2)}, over ${MS_PROOF_LOAD}`;
  if (r.power === 'battery') return 'on battery';
  return undefined;
}

/** The fields that have a finite number: a missing one stays missing. */
export const numbers = <T extends Record<string, unknown>>(fields: T): Partial<{ [K in keyof T]: number }> =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))) as Partial<{ [K in keyof T]: number }>;
