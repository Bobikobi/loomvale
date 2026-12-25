/**
 * The clip gates' inputs (public #1066, part 3b): `standards/clip-numbers.json` of the private production record, read once from the animation lanes' own `clip.json` files and the
 * animation set's manifest on the machine that drew them, and kept as numbers so a standard can be rebuilt anywhere.
 *
 *   clips       a clip he saw on a hub card, by its picture's basename; numbers from the set's manifest;
 *   gate_fails  each clip one of the gates a, b, c, e, g refused (distinct by its numbers), from every lane's `clip.json`;
 *   eye_fails   each clip the builder's eye refused that every gate passed: what the gates cannot see.
 *
 * The committed table is the base. A rebuild adds or updates the entries of the sources it finds and never drops one whose source is gone (a lane folder
 * retired or cleaned): the numbers are the only copy once the folder is deleted. An entry leaves only by `prune` (`pnpm verdict:backfill --prune-clip-numbers`).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { clipNumbersPath, type ClipEntry, type ClipTable } from './adapters';
import { failedGates, type ClipNumbers } from './clip-score';

interface ClipJson {
  gate_a?: string; gate_b?: string; gate_c?: string; gate_e?: string; gate_g?: string;
  a_spread_after?: number; a_bob_px?: number; b_identity_max?: number; c_upright_dev_max?: number;
  e_close?: number; e_step_max?: number; e_loop_from?: number;
  g_foot?: { art?: number; needs?: Record<string, number> };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The numbers of a clip's gates, or null when the gates did not run on it (the file holds no gate fields). */
export function numbersOf(j: ClipJson & { gates?: ClipJson }): ClipNumbers | null {
  const g = j.gates ?? j;
  if (!num(g.a_spread_after) || !num(g.a_bob_px) || !num(g.b_identity_max) || !num(g.c_upright_dev_max)) return null;
  const n: ClipNumbers = { a_spread_after: g.a_spread_after, a_bob_px: g.a_bob_px, b_identity_max: g.b_identity_max, c_upright_dev_max: g.c_upright_dev_max };
  const looped = j.gate_e === 'PASS' || j.gate_e === 'FAIL' || g.gate_e === 'PASS' || g.gate_e === 'FAIL';
  if (looped && num(g.e_close) && num(g.e_step_max)) { n.e_close = g.e_close; n.e_step_max = g.e_step_max; }
  const need = g.g_foot?.needs === undefined ? undefined : Math.max(...Object.values(g.g_foot.needs));
  if (num(g.g_foot?.art) && need !== undefined && Number.isFinite(need)) { n.g_art = g.g_foot.art; n.g_need = need; }
  return n;
}

export interface ClipTableOptions {
  /** the animation set's folder: `manifest.json` and `card/*.gif` */
  animSet: string;
  /** a folder holding the lanes' worktrees; every `.scratch/**\/clip.json` under it is read */
  lanes: string;
  /** the table as committed: every entry of it stays, the sources found add to it or update it */
  base?: ClipTable;
  /** drop the entries whose source was not found this run: the one way an entry leaves */
  prune?: boolean;
}

/** The base with the found entries laid over it (a found entry replaces the one of its key); with `prune` the found entries alone. A found gate failure whose numbers an entry already holds under another key is not added twice. */
export function mergeClipTable(base: ClipTable | undefined, found: ClipTable, prune = false): ClipTable {
  if (base === undefined || prune) return found;
  const gate_fails: ClipTable['gate_fails'] = { ...base.gate_fails };
  const held = new Set(Object.values(gate_fails).map((e) => JSON.stringify(numbersOfEntry(e))));
  for (const [k, e] of Object.entries(found.gate_fails)) {
    if (k in gate_fails) {
      // the replaced entry's numbers are free again, the new ones are held (else a later key with the old numbers is dropped as a copy of an entry that no longer exists)
      gate_fails[k] = e;
      held.clear();
      for (const x of Object.values(gate_fails)) held.add(JSON.stringify(numbersOfEntry(x)));
      continue;
    }
    const key = JSON.stringify(numbersOfEntry(e));
    if (held.has(key)) continue;
    held.add(key);
    gate_fails[k] = e;
  }
  return { clips: { ...base.clips, ...found.clips }, gate_fails, eye_fails: { ...base.eye_fails, ...found.eye_fails } };
}

const numbersOfEntry = (e: ClipEntry): ClipNumbers => { const { from: _from, ...n } = e as ClipEntry & { why?: string }; delete (n as { why?: string }).why; return n as ClipNumbers; };

interface ManifestRow { clip: string; verdict: string; gates?: ClipJson; note?: string; flags_for_the_eye?: unknown[] }

/**
 * Every `.scratch/**\/clip.json` under the lanes' folder. A lane folder may be retired while `find` walks it: find then ends with 1 and names what is
 * gone, and its list is still good (a missing source drops no entry). Any other complaint, and a lanes folder that is itself missing, is an error.
 */
export function laneClipFiles(lanes: string): string[] {
  const r = spawnSync('find', [lanes, '-name', 'clip.json', '-path', '*/.scratch/*'], { encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, LC_ALL: 'C' } });
  if (r.error) throw r.error;
  const said = r.stderr.split('\n').filter((l) => l !== '');
  const onlyGone = r.status === 1 && said.length > 0 && said.every((l) => l.endsWith(': No such file or directory')) && existsSync(lanes);
  if (r.status !== 0 && !onlyGone) throw new Error(`find under ${lanes} failed (${r.status ?? r.signal}): ${said.slice(0, 5).join('; ')}`);
  return r.stdout.split('\n').filter((l) => l !== '').sort();
}

export function buildClipTable(o: ClipTableOptions): ClipTable & { stats: { files: number; withGates: number; failing: number; distinct: number; kept: number } } {
  const table: ClipTable = { clips: {}, gate_fails: {}, eye_fails: {} };
  const manifest = JSON.parse(readFileSync(`${o.animSet}/manifest.json`, 'utf8')) as { rows: (ManifestRow | null)[] };
  const stemOf = (clip: string): string => clip.replace(/\//g, '-');
  for (const r of manifest.rows) {
    if (r === null || r.gates === undefined) continue;
    const n = numbersOf({ ...r.gates, gate_e: r.gates.gate_e });
    if (n === null) continue;
    const entry: ClipEntry = { ...n, from: 'animation set manifest' };
    // the card's pictures are `<race>-<motion>-<view>.gif`; a manifest clip with another name was never on the card
    if (existsSync(`${o.animSet}/card/${stemOf(r.clip)}.gif`)) table.clips[stemOf(r.clip)] = entry;
    if (r.verdict.startsWith('FAIL') && failedGates(n).length === 0) {
      table.eye_fails[r.clip] = { ...entry, why: `the builder's eye refused it${typeof r.note === 'string' && r.note !== '' ? `: ${r.note.replace(/\s+/g, ' ').slice(0, 160)}` : ''}; every gate passed` };
    }
  }
  const files = laneClipFiles(o.lanes);
  const seen = new Set<string>();
  let withGates = 0, failing = 0;
  for (const f of files) {
    let j: ClipJson;
    try { j = JSON.parse(readFileSync(f, 'utf8')) as ClipJson; } catch { continue; }
    const n = numbersOf(j);
    if (n === null) continue;
    withGates += 1;
    if (failedGates(n).length === 0) continue;
    failing += 1;
    const key = JSON.stringify(n);
    if (seen.has(key)) continue;
    seen.add(key);
    const rel = relative(o.lanes, f).replace(/\/clip\.json$/, '').replace(/\/\.scratch\//, '/');
    table.gate_fails[rel] = { ...n, from: 'clip.json' };
  }
  const merged = mergeClipTable(o.base, table, o.prune);
  const count = (t: ClipTable): number => Object.keys(t.clips).length + Object.keys(t.gate_fails).length + Object.keys(t.eye_fails).length;
  return { ...merged, stats: { files: files.length, withGates, failing, distinct: seen.size, kept: count(merged) - count(table) } };
}

const sorted = <T>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

export function writeClipTable(t: ClipTable, dir?: string): string {
  const path = clipNumbersPath(dir);
  writeFileSync(path, `${JSON.stringify({
    _why: 'The inputs of the clip gates standard (tools/src/standards/clip-table.ts): the gate numbers of each clip the owner saw on a hub card, of each clip a gate refused, and of each clip the builder\'s eye refused that every gate passed. Written by pnpm verdict:backfill from the lanes\' clip.json files; read by pnpm standards:recompute.',
    clips: sorted(t.clips), gate_fails: sorted(t.gate_fails), eye_fails: sorted(t.eye_fails),
  }, null, 1)}\n`);
  return path;
}
