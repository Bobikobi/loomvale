/**
 * What a recording counts beside its frame time, and when its milliseconds may be reported (docs/team/PERFORMANCE.md section 3).
 *
 * The counters do not depend on the machine: draw calls and texture binds a frame, the framebuffers made while the leg ran (the bar after warm-up is 0), the canvas
 * uploads and their bytes, and the bytes allocated a frame. They are read from a recording at any load. A millisecond figure is proof only at a 1-minute load
 * under `MS_PROOF_LOAD` over 3 runs, so a recording taken above it prints its counters and withholds its milliseconds.
 *
 * `bytes allocated` is the heap's growth from one frame to the next (the browser is started with precise memory info). A collection in the same frame hides what
 * it freed, so the figure is a floor of what the frame allocated, steady between two builds on one route.
 */
import { readdirSync, readFileSync } from 'node:fs';
import type { FeelLog } from './clip-gate-feel';

/** A millisecond figure counts only at a 1-minute load under this (PERFORMANCE.md section 3): above it the figures print as withheld. */
export const MS_PROOF_LOAD = 3;
/** Runs a side must have for a millisecond figure to count as proof. */
export const MS_PROOF_RUNS = 3;

/** Whether a recording's milliseconds may be reported: its load (the larger of the load before and after the leg) is under the proof limit. */
export const msProof = (loadAvg: number): boolean => loadAvg <= MS_PROOF_LOAD;

/** The power the laptop ran on, written into the record: a laptop on battery slows its CPU and a figure taken there is not one taken on mains. */
export type Power = 'mains' | 'battery' | 'unknown';

/** Mains or battery, read from the first battery's status (a machine with no battery is on mains); `dir` is a test's own folder. */
export function powerSource(dir = '/sys/class/power_supply'): Power {
  try {
    for (const d of readdirSync(dir).filter((n) => n.startsWith('BAT'))) {
      const s = readFileSync(`${dir}/${d}/status`, 'utf8').trim();
      return s === 'Discharging' ? 'battery' : 'mains';
    }
    return 'mains';
  } catch {
    return 'unknown';
  }
}

/** What a run counted and cost beside its frame time. Counts are per frame (p50, p90, max) or over the whole leg (total). */
export interface Counters {
  draws_p50: number;
  draws_p90: number;
  draws_max: number;
  /** texture binds the game issued a frame; absent from a recording made before they were counted */
  binds_p50?: number;
  binds_p90?: number;
  /** framebuffers made during the leg, which starts after the warm-up: the bar is 0 */
  fbo_made?: number;
  /** canvas and texture uploads during the leg, and their bytes */
  uploads?: number;
  upload_mb?: number;
  /** bytes allocated a frame (the heap's growth, a floor), p50 and p90 in kB, and the leg's total in MB */
  alloc_kb_p50?: number;
  alloc_kb_p90?: number;
  alloc_mb?: number;
  heap_start_mb: number;
  heap_max_mb: number;
  heap_end_mb: number;
}

export const pct = (xs: readonly number[], q: number): number => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))]! : 0;
};
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** The bytes allocated at each frame: the heap's growth since the frame before (a drop is a collection and counts as 0). A frame with no reading counts 0. */
export function allocOf(heap: readonly number[]): number[] {
  return heap.map((v, i) => (i > 0 && v > 0 && heap[i - 1]! > 0 ? Math.max(0, v - heap[i - 1]!) : 0));
}

/** The counters of a log, or undefined when it has none of them. */
export function countersOf(log: FeelLog): Counters | undefined {
  const d = log.draw_calls ?? [];
  const h = (log.heap_bytes ?? []).filter((v) => v > 0);
  const b = log.tex_binds;
  if (d.length === 0 && h.length === 0 && !b) return undefined;
  const mb = (v: number): number => v / (1024 * 1024);
  const edge = (xs: readonly number[]): number => (xs.length ? mb(pct(xs, 0.5)) : 0);
  const alloc = log.heap_bytes && h.length > 1 ? allocOf(log.heap_bytes) : undefined;
  return {
    draws_p50: pct(d, 0.5),
    draws_p90: pct(d, 0.9),
    draws_max: d.length ? Math.max(...d) : 0,
    ...(b ? { binds_p50: pct(b, 0.5), binds_p90: pct(b, 0.9) } : {}),
    ...(log.fbo_made ? { fbo_made: sum(log.fbo_made) } : {}),
    ...(log.uploads ? { uploads: sum(log.uploads) } : {}),
    ...(log.upload_bytes ? { upload_mb: mb(sum(log.upload_bytes)) } : {}),
    ...(alloc ? { alloc_kb_p50: pct(alloc, 0.5) / 1024, alloc_kb_p90: pct(alloc, 0.9) / 1024, alloc_mb: mb(sum(alloc)) } : {}),
    heap_start_mb: edge(h.slice(0, 30)),
    heap_max_mb: h.length ? mb(Math.max(...h)) : 0,
    heap_end_mb: edge(h.slice(-30)),
  };
}

/** One line of a run's counters, for the console. */
export function counterText(c: Counters): string {
  const parts = [`draws p50 ${c.draws_p50} p90 ${c.draws_p90} max ${c.draws_max}`];
  if (c.binds_p50 !== undefined) parts.push(`binds p50 ${c.binds_p50} p90 ${c.binds_p90}`);
  if (c.fbo_made !== undefined) parts.push(`framebuffers made ${c.fbo_made}`);
  if (c.uploads !== undefined) parts.push(`uploads ${c.uploads} (${(c.upload_mb ?? 0).toFixed(1)} MB)`);
  if (c.alloc_kb_p50 !== undefined) parts.push(`allocated p50 ${c.alloc_kb_p50.toFixed(0)} kB p90 ${(c.alloc_kb_p90 ?? 0).toFixed(0)} kB a frame (${(c.alloc_mb ?? 0).toFixed(1)} MB in the leg)`);
  if (c.heap_max_mb > 0) parts.push(`heap ${c.heap_start_mb.toFixed(1)}->${c.heap_end_mb.toFixed(1)} (peak ${c.heap_max_mb.toFixed(1)}) MB`);
  return parts.join(', ');
}

/** The sentence that stands where a millisecond figure would, for a recording above the proof load. */
export const withheld = (loadAvg: number): string => `milliseconds withheld: load ${loadAvg.toFixed(2)} is over ${MS_PROOF_LOAD}, a figure taken there is an indication and not proof (PERFORMANCE.md section 3); the counters below hold at any load`;
