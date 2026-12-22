/**
 * pnpm art:prune --dry [--seed N] [--offline] [--refresh-store] [--out DIR]
 *
 * One rerunnable command that sorts every draft of `tools/kit-gen/drafts.jsonl` into remove or keep by the written rules of
 * `prune.ts` and writes, into `.scratch/prune/` (or --out):
 *
 *   report.md        counts and bytes per rule, what each protection held back, what no rule caught, the inputs found
 *   remove.jsonl     one line per draft to remove: id, rule, code, evidence, how sure, files and hashes
 *   sheet-<rule>.png one contact sheet a rule: at most 48 thumbnails, at most 1200 px wide, the 10 the rule is least sure of
 *                    first, then a random sample; the report lists the cells in reading order
 *
 * A dry run deletes nothing and changes no file of the repo. It reads, beside the index: the owner's hand sort (the library
 * page's `reviews.jsonl`), the hub answers, the pick closes, the pools, a grep of the repo, and the drafts store's asset list
 * (cached in `.scratch/prune/store.json`; `--refresh-store` lists it again, `--offline` never asks GitHub).
 *
 * pnpm art:prune --apply --list FILE --go SHA256 [--cold DIR]
 *
 * `--only R2` reports one rule alone: the step a closed pick runs (docs/art/REUSE.md, "Pruning").
 *
 * Removes the drafts of a reviewed list, after the manager's GO (see `prune-apply.ts`): the list's hash must be the approved one,
 * every row must still hold, a cold copy is made and checked first, and only then the files are deleted from the store and
 * one `removed` amendment per draft is appended to the index.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { DRAFTS_REPO, type Draft, DraftIndex, type Gh, INDEX_PATH, isRemoved, realGh, retry } from './drafts.js';
import { dateOf } from './library.js';
import { ensureThumbs, thumbPath } from './library-cli.js';
import { readReviews } from './library-reviews.js';
import { type Choice, type PickClose, type PixelFacts, type Plan, type PruneInput, type RetiredEntry, RULES, type Verdict, ERA_END, YOUNG_DAYS, assetsOf, byRule, bytesOf, factsWanted, isThreeD, planPrune, sampleFor } from './prune.js';
import { imageSize, measureLeak, smallPng } from './prune-pixels.js';
import { coldCopy, deleteFromStore, expectedHashes, markRemoved, parseList, rowsThatFail, sha256OfText, writeManifest } from './prune-apply.js';
import { CLOSES, jobsFile, neededJobsFile, recordFolders } from './jobs-home.js';
import { ROOT } from './queue.js';

const POOLS_DIR = 'tools/kit-gen/pools';
export const DEFAULT_SEED = 812;
const SHEET_COLS = 8;
const SHEET_ROWS = 6;
const CELL = 146;

/* ---- inputs ---- */

const libraryDir = (): string => resolve(process.env['ART_LIBRARY_OUT'] ?? join(homedir(), 'Projects/GAME/.scratch/art-library'));
const hubDir = (): string => resolve(process.env['HUB_ANSWERS'] ?? join(homedir(), 'Projects/GAME/.scratch/hub/answers'));

export function readCloses(root = ROOT): PickClose[] {
  const path = jobsFile(root, CLOSES);
  if (!existsSync(path)) return [];
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { closes?: PickClose[] };
  if (!Array.isArray(parsed.closes)) throw new Error(`${CLOSES}: "closes" must be a list`);
  for (const c of parsed.closes) {
    if (typeof c.id !== 'string' || typeof c.closed !== 'string' || typeof c.decision !== 'string' || !Array.isArray(c.lost)) throw new Error(`${CLOSES}: a close needs id, closed, decision and lost`);
  }
  return parsed.closes;
}

/** The names of the objects the kit and the pools hold: `props/tree_oak` is `tree_oak`. */
export function readObjects(root = ROOT): Set<string> {
  const out = new Set<string>();
  const kit = join(root, 'content/kit/core/kit.json');
  if (existsSync(kit)) for (const m of readFileSync(kit, 'utf8').matchAll(/"[a-z0-9]+\/([a-z0-9_]+)"\s*:\s*\{/g)) out.add(m[1]!);
  for (const file of readdirSync(join(root, POOLS_DIR)).filter((f) => f.endsWith('.json'))) {
    const parsed = JSON.parse(readFileSync(join(root, POOLS_DIR, file), 'utf8')) as { entries?: Record<string, unknown>[] };
    for (const e of parsed.entries ?? []) if (typeof e['name'] === 'string') out.add(e['name']);
  }
  return out;
}

/** The pools' entries that say `retired`. */
export function readRetired(root = ROOT): RetiredEntry[] {
  const dir = join(root, POOLS_DIR);
  const out: RetiredEntry[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { entries?: Record<string, unknown>[] };
    for (const e of parsed.entries ?? []) {
      if (typeof e['retired'] === 'string' && e['retired'] !== '' && typeof e['name'] === 'string') out.push({ name: e['name'], ...(typeof e['kit_id'] === 'string' ? { kit_id: e['kit_id'] } : {}), why: e['retired'] });
    }
  }
  return out;
}

const TEXT_EXT = ['.json', '.md', '.ts', '.js', '.jsonl', '.txt', '.yml', '.yaml', '.html'];
const IMAGE_EXT = ['.png', '.jpg', '.webp', '.glb'];
/** A file that only lists the drafts (the agents' triage legend, here or in the record's `public/`) does not use them. */
const CATALOGUES = [/^docs\/art\/triage-/, /^tools\/kit-gen\/drafts\.jsonl$/, /^tools\/kit-gen\/in-game\.jsonl$/, /^tools\/kit-gen\/pick-closes\.json$/];

function trackedFiles(root: string): string[] {
  const run = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error('git ls-files failed');
  return run.stdout.split('\n').filter((f) => f !== '');
}

const HEX16 = /(?<![0-9a-f])[0-9a-f]{16}(?![0-9a-f])/g;
const HEX64 = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g;

/** The repo files that use each draft: its id or one of its file hashes written in a file, or its bytes as a picture. */
export function scanUses(drafts: readonly Draft[], root = ROOT, more: readonly string[] = []): Map<string, string[]> {
  const ids = new Set(drafts.map((d) => d.id));
  const sha = new Map<string, string>();
  for (const d of drafts) for (const k of ['raw', 'full', 'imported'] as const) { const f = d.files[k]; if (f) sha.set(f.sha256, d.id); }
  const uses = new Map<string, Set<string>>();
  const add = (id: string, file: string): void => void uses.set(id, (uses.get(id) ?? new Set()).add(file));
  // [the folder it is in, its path as this repo names it or named it]
  const files = trackedFiles(root).map((f) => [root, f] as const);
  for (const dir of more) for (const e of existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }) : []) if (e.isFile()) files.push([dir, relative(dir, join(e.parentPath, e.name))]);
  for (const [base, file] of files) {
    if (CATALOGUES.some((c) => c.test(file))) continue;
    const lower = file.toLowerCase();
    try {
      if (TEXT_EXT.some((e) => lower.endsWith(e))) {
        const body = readFileSync(join(base, file), 'utf8');
        for (const t of new Set(body.match(HEX16) ?? [])) if (ids.has(t)) add(t, file);
        for (const t of new Set(body.match(HEX64) ?? [])) { const id = sha.get(t); if (id !== undefined) add(id, file); }
      } else if (IMAGE_EXT.some((e) => lower.endsWith(e))) {
        const id = sha.get(createHash('sha256').update(readFileSync(join(base, file))).digest('hex'));
        if (id !== undefined) add(id, file);
      }
    } catch { /* a file git lists and the disk lacks (a sparse checkout) is not a use */ }
  }
  return new Map([...uses].map(([id, files]) => [id, [...files].sort()]));
}

/** A word-bounded search of content/ and docs/design/ for a retired subject's name. */
export function nameSearch(root = ROOT, dirs: readonly string[] = ['content', 'docs/design']): (term: string) => string[] {
  const corpus: { file: string; body: string }[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (TEXT_EXT.some((x) => e.name.endsWith(x)) && statSync(join(root, rel)).size < 8 * 1024 * 1024) corpus.push({ file: rel, body: readFileSync(join(root, rel), 'utf8') });
    }
  };
  for (const dir of dirs) if (existsSync(join(root, dir))) walk(dir);
  return (term) => {
    const re = new RegExp(`(?<![A-Za-z0-9_])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`);
    return corpus.filter((c) => re.test(c.body)).map((c) => c.file);
  };
}

export function hubCheck(dir = hubDir()): (hub: string) => boolean | null {
  if (!existsSync(dir)) return () => null;
  return (hub) => {
    const file = join(dir, `${hub}.json`);
    if (!existsSync(file)) return false;
    try {
      const answer = JSON.parse(readFileSync(file, 'utf8')) as { void?: boolean; picks?: object };
      return answer.void !== true && answer.picks !== undefined;
    } catch {
      return false;
    }
  };
}

/* ---- the store's asset list ---- */

export interface StoreAsset { id: number; name: string; size: number; tag: string; created?: string }

export function listStore(gh: Gh = realGh, say: (t: string) => void = () => undefined): StoreAsset[] {
  const rel = retry(gh, ['api', '--paginate', `repos/${DRAFTS_REPO}/releases?per_page=100`, '--jq', '.[] | [.id, .tag_name] | @tsv']);
  if (rel.status !== 0) throw new Error(`could not list the releases: ${rel.stderr.trim().slice(0, 200)}`);
  const releases = rel.stdout.split('\n').filter((l) => l !== '').map((l) => { const [id, tag] = l.split('\t'); return { id: String(id), tag: String(tag) }; });
  const assets: StoreAsset[] = [];
  for (const r of releases) {
    say(`store: ${r.tag}`);
    const got = retry(gh, ['api', '--paginate', `repos/${DRAFTS_REPO}/releases/${r.id}/assets?per_page=100`, '--jq', '.[] | [.id, .name, .size, .created_at] | @tsv']);
    if (got.status !== 0) throw new Error(`could not list the assets of ${r.tag}: ${got.stderr.trim().slice(0, 200)}`);
    for (const l of got.stdout.split('\n').filter((x) => x !== '')) { const [id, name, size, created] = l.split('\t'); assets.push({ id: Number(id), name: String(name), size: Number(size), tag: r.tag, ...(created === undefined || created === '' ? {} : { created }) }); }
  }
  return assets;
}

function storeAssets(out: string, opts: { offline: boolean; refresh: boolean; say: (t: string) => void }): { assets: StoreAsset[] | null; note: string } {
  const cache = join(out, 'store.json');
  if (!opts.refresh && existsSync(cache)) {
    const c = JSON.parse(readFileSync(cache, 'utf8')) as { at: string; assets: StoreAsset[] };
    // a list made before the upload times were kept is listed again, unless offline
    if (opts.offline || c.assets.every((a) => a.created !== undefined)) return { assets: c.assets, note: `listed ${c.at} (cache)` };
  }
  if (opts.offline) return { assets: null, note: 'not listed (--offline): R6 cannot see a missing file' };
  const assets = listStore(realGh, opts.say);
  const at = new Date().toISOString();
  writeFileSync(cache, JSON.stringify({ at, assets }));
  return { assets, note: `listed ${at}` };
}

/* ---- pixel facts (R7 size, R8 leak) ---- */

/**
 * The facts the rules need from the picture itself, for the few drafts that need them (`factsWanted`), keyed by raw sha256 and cached in
 * `facts.json` of the out folder, so an apply reads the numbers the dry run showed. A picture is fetched from the store, checked against the
 * index's sha256, measured, and not kept. `--offline`, a failed fetch or a failed read leaves no fact, and a draft with no fact is never removed.
 */
export function pixelFacts(drafts: readonly Draft[], out: string, opts: { offline: boolean; say: (t: string) => void; gh?: Gh }): { facts: Map<string, PixelFacts>; note: string } {
  const cachePath = join(out, 'facts.json');
  const cache: Record<string, PixelFacts> = existsSync(cachePath) ? (JSON.parse(readFileSync(cachePath, 'utf8')) as Record<string, PixelFacts>) : {};
  const todo = new Map<string, { draft: Draft; size: boolean; leak: boolean }>();
  for (const d of drafts) {
    const w = factsWanted(d);
    if (!w.size && !w.leak) continue;
    const have = cache[d.files.raw.sha256];
    if (have !== undefined && (!w.size || have.size !== undefined) && (!w.leak || have.leak !== undefined)) continue;
    const prior = todo.get(d.files.raw.sha256);
    todo.set(d.files.raw.sha256, { draft: d, size: w.size || (prior?.size ?? false), leak: w.leak || (prior?.leak ?? false) });
  }
  const wanted = [...todo.values()].filter((t) => t.draft.stored !== null && t.draft.stored.assets.raw !== undefined);
  let failed = 0;
  if (opts.offline) failed = wanted.length;
  else if (wanted.length > 0) {
    const gh = opts.gh ?? realGh;
    const byTag = new Map<string, typeof wanted>();
    for (const t of wanted) byTag.set(t.draft.stored!.tag, [...(byTag.get(t.draft.stored!.tag) ?? []), t]);
    const work = mkdtempSync(join(tmpdir(), 'art-prune-facts-'));
    try {
      for (const [tag, items] of byTag) {
        for (let i = 0; i < items.length; i += 40) {
          const batch = items.slice(i, i + 40);
          opts.say(`facts: ${tag} ${i + batch.length}/${items.length}`);
          retry(gh, ['release', 'download', tag, '--repo', DRAFTS_REPO, '--dir', work, '--clobber', ...batch.flatMap((b) => ['-p', b.draft.stored!.assets.raw!])]);
          for (const t of batch) {
            const file = join(work, t.draft.stored!.assets.raw!);
            const sha = t.draft.files.raw.sha256;
            if (!existsSync(file) || createHash('sha256').update(readFileSync(file)).digest('hex') !== sha) { failed += 1; rmSync(file, { force: true }); continue; }
            const fact: PixelFacts = { ...(cache[sha] ?? {}) };
            if (t.size) { const size = imageSize(file); if (size !== null) fact.size = size; }
            if (t.leak) { const png = smallPng(file); if (png !== null) { const l = measureLeak(png); fact.leak = { share: Math.round(l.share * 1000) / 1000, patches: l.patches }; } }
            cache[sha] = fact;
            rmSync(file, { force: true });
          }
        }
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    writeFileSync(cachePath, JSON.stringify(cache));
  }
  const facts = new Map(Object.entries(cache));
  const needed = [...todo.values()].length;
  return { facts, note: `${facts.size} pictures measured (cache ${cachePath}); ${needed} newly wanted, ${failed} could not be read, so no rule fires on them` };
}

/* ---- the sheets ---- */

function findThumb(id: string, dirs: readonly string[]): string | null {
  for (const d of dirs) { const p = thumbPath(d, id); if (existsSync(p)) return p; }
  return null;
}

/** One ffmpeg sheet: 8 columns of 146 px cells with a 2 px gap, 1182 px wide, one input a picture (xstack). False when ffmpeg or a picture failed. */
export function makeSheet(files: readonly string[], to: string): boolean {
  if (files.length === 0) return false;
  const rows = Math.min(SHEET_ROWS, Math.ceil(files.length / SHEET_COLS));
  const shown = files.slice(0, SHEET_COLS * rows);
  const cell = (i: number): string => `[${i}:v]scale=${CELL}:${CELL}:force_original_aspect_ratio=decrease:flags=neighbor,pad=${CELL}:${CELL}:(ow-iw)/2:(oh-ih)/2:color=0x3a3a3a,format=rgb24[c${i}]`;
  const layout = shown.map((_, i) => `${(i % SHEET_COLS) * (CELL + 2)}_${Math.floor(i / SHEET_COLS) * (CELL + 2)}`).join('|');
  const stack = shown.length === 1 ? '[c0]null[out]' : `${shown.map((_, i) => `[c${i}]`).join('')}xstack=inputs=${shown.length}:layout=${layout}:fill=0x1a1a1a[out]`;
  const graph = [...shown.map((_, i) => cell(i)), stack].join(';');
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', ...shown.flatMap((f) => ['-i', f]), '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-update', '1', to], { encoding: 'utf8' });
  return run.status === 0 && existsSync(to);
}

/* ---- the report ---- */

const mb = (n: number): string => (n / 1e6).toFixed(1);
const labelOf = (d: Draft): string => d.pool ?? d.sources[0]?.label ?? '?';

export interface SheetInfo { rule: string; file: string | null; cells: { n: number; id: string; name: string; doubt: boolean }[]; missing: number }

export function reportText(opts: { plan: Plan; drafts: readonly Draft[]; removedBefore: number; inputs: string[]; sheets: SheetInfo[]; seed: number; now: Date; notes?: string[] }): string {
  const { plan, drafts, sheets } = opts;
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const per = byRule(plan);
  const total = plan.remove.length;
  const bytes = plan.remove.reduce((n, v) => n + v.bytes, 0);
  const lines: string[] = [];
  lines.push(`# Drafts prune, dry run ${opts.now.toISOString().slice(0, 16)}Z`, '');
  lines.push(`**${total} drafts to remove, ${mb(bytes)} MB**, of ${drafts.length} live drafts (${opts.removedBefore} already removed before this run). Nothing is deleted by a dry run.`, '');
  lines.push('| rule | code | drafts | MB | what |', '|---|---|---:|---:|---|');
  for (const r of RULES) {
    const vs = per.get(r.rule)!;
    lines.push(`| ${r.rule} | ${r.code} | ${vs.length} | ${mb(vs.reduce((n, v) => n + v.bytes, 0))} | ${r.title} |`);
  }
  lines.push('', `Seed for the samples: ${opts.seed}. Age guard: ${YOUNG_DAYS} days.`, '', '## Inputs', '', ...opts.inputs.map((i) => `- ${i}`), '');
  lines.push('## Matched, then held back by a protection', '', 'A rule matched these and a never-remove protection stopped it. They stay.', '', '| rule | protection | drafts |', '|---|---|---:|');
  const held = new Map<string, number>();
  for (const h of plan.held) held.set(`${h.rule}|${h.by.replace(/ by .*$/, '').replace(/^used by .*/, 'used by a file of the repo')}`, (held.get(`${h.rule}|${h.by.replace(/ by .*$/, '').replace(/^used by .*/, 'used by a file of the repo')}`) ?? 0) + 1);
  for (const [k, n] of [...held].sort()) { const [rule, by] = k.split('|'); lines.push(`| ${rule} | ${by} | ${n} |`); }
  if (held.size === 0) lines.push('| - | - | 0 |');
  lines.push('', '## Kept, no rule caught it', '');
  for (const [why, n] of [...plan.kept].sort((a, b) => b[1] - a[1])) lines.push(`- ${n}: ${why}`);
  lines.push('', ...(opts.notes ?? []), '### Where the unsorted rest sits (no rule, no protection): the biggest groups', '', '| group | drafts | MB |', '|---|---:|---:|');
  const rest = new Map<string, { n: number; b: number }>();
  for (const id of plan.uncaught) { const d = byId.get(id)!; const g = rest.get(labelOf(d)) ?? { n: 0, b: 0 }; rest.set(labelOf(d), { n: g.n + 1, b: g.b + bytesOf(d) }); }
  for (const [g, v] of [...rest].sort((a, b) => b[1].n - a[1].n).slice(0, 12)) lines.push(`| ${g} | ${v.n} | ${mb(v.b)} |`);
  lines.push('');
  for (const r of RULES) {
    const vs = per.get(r.rule)!;
    lines.push(`## ${r.rule} ${r.code}: ${vs.length} drafts, ${mb(vs.reduce((n, v) => n + v.bytes, 0))} MB`, '');
    if (vs.length === 0) {
      const h = plan.held.filter((x) => x.rule === r.rule);
      lines.push(h.length === 0 ? 'No draft matches.' : `No draft removed. ${h.length} matched and were held: e.g. ${byId.get(h[0]!.id)?.name} (${h[0]!.by}).`, '');
      continue;
    }
    const groups = new Map<string, number>();
    for (const v of vs) groups.set(labelOf(byId.get(v.id)!), (groups.get(labelOf(byId.get(v.id)!)) ?? 0) + 1);
    lines.push(`By group: ${[...groups].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([g, n]) => `${g} ${n}`).join(', ')}`, '');
    lines.push(`Evidence, one example: ${vs[0]!.why}`, '');
    const sheet = sheets.find((s) => s.rule === r.rule);
    if (sheet?.file != null) {
      const nDoubt = sheet.cells.filter((c) => c.doubt).length;
      const top = Math.max(...vs.map((v) => v.sure));
      const lower = vs.filter((v) => v.sure < top).length;
      lines.push(`Sheet: \`${sheet.file}\` (${sheet.cells.length} cells, ${SHEET_COLS} a row, reading order; the first ${nDoubt} cells are the rule's doubtful ones: ${lower === 0 ? 'this rule has no doubt signal, every removal is equally sure, so they are simply the first by id' : `${lower} of its ${vs.length} removals are less sure than the rest and come first, marked with their certainty, then the first by id`}${sheet.missing > 0 ? `; ${sheet.missing} had no picture` : ''})`, '');
      lines.push('| cell | id | name | |', '|---:|---|---|---|');
      for (const c of sheet.cells) lines.push(`| ${c.n} | ${c.id} | ${c.name} | ${c.doubt ? ((vs.find((v) => v.id === c.id)?.sure ?? 1) < top ? `less sure (${vs.find((v) => v.id === c.id)?.sure})` : 'first by id') : ''} |`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

/** The two examples the owner named, counted as they stand: held for his or the manager's decision, never removed by a dry run. */
export function decisionNotes(drafts: readonly Draft[], plan: Plan, root = ROOT, now = new Date()): string[] {
  const lines: string[] = ['## Held for decision (the owner\'s own examples; nothing here is removed)', ''];
  const search = nameSearch(root);
  const code = nameSearch(root, ['kernel/src', 'game/src']);
  const removed = new Set(plan.remove.map((v) => v.id));
  lines.push('**Retired subjects (R4).** The names the owner gave, counted as drafts that carry the name, and what still names them:', '', '| name | drafts | in content/ and docs/design/ | in kernel/ and game/ | 3D door or reviewed or used | free to remove |', '|---|---:|---|---|---:|---:|');
  for (const term of ['forager', 'digger', 'explorer']) {
    const re = new RegExp(`(?<![A-Za-z0-9])${term}`, 'i');
    const ds = drafts.filter((d) => re.test([d.name, ...d.sources.map((s) => s.file ?? '')].join(' ')));
    const guarded = ds.filter((d) => plan.held.some((h) => h.id === d.id) || d.review !== 'unreviewed' || isThreeD(d)).length;
    const a = search(term);
    const b = code(term);
    lines.push(`| ${term} | ${ds.length} | ${a.length} files, e.g. ${a.slice(0, 2).join(', ') || '-'} | ${b.length} files, e.g. ${b.slice(0, 2).join(', ') || '-'} | ${guarded} | ${ds.filter((d) => removed.has(d.id)).length} |`);
  }
  lines.push('', 'A subject is retired only when a grep of content/ and docs/design/ finds it nowhere. These three are still the game\'s starts (`core/explorer` is a start in kernel/src/state.ts) and `content/kit/core/kit.json` still declares their sprites, so no draft is removed by name. The pools mark 25 `cast` entries retired (the three starter looks, decision 43 of 22.10); the kit still lists those sprites too.', '');
  const small = drafts.filter((d) => (d.asked !== null && Math.max(...d.asked) <= 32) || (d.canvas !== null && Math.max(...d.canvas) <= 32));
  const dayOf = (d: Draft): string | null => dateOf(d)?.date ?? null;
  const before = small.filter((d) => (dayOf(d) ?? '9999') <= ERA_END && dayOf(d) !== null);
  const after = small.filter((d) => dayOf(d) !== null && (dayOf(d) as string) > ERA_END);
  const undated = small.filter((d) => dayOf(d) === null);
  const top = (ds: Draft[]): string => { const g = new Map<string, number>(); for (const d of ds) g.set(labelOf(d), (g.get(labelOf(d)) ?? 0) + 1); return [...g].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(', ') || '-'; };
  lines.push(`**Old era (R3).** Drafts whose canvas or asked size is 32 px or less: ${small.length}. Made on or before ${ERA_END} (the 64 px decision): ${before.length}. Made after it: ${after.length} (${top(after)}), the 2.11 PixelLab and Kaggle trials, which are tool benches, not the old game. Undated: ${undated.length} (${top(undated)}). The index holds no draft of the 16 px or 32 px game's own sprites: the earliest dated draft is ${[...drafts].map(dayOf).filter((x): x is string => x !== null).sort()[0] ?? '?'} and the first 64 px redraw prep is already of 18.10. The one removal is an explicitly named old 16 px sprite.`, '');
  void now;
  return lines;
}

/* ---- the run ---- */

export interface DryOptions { out: string; seed: number; offline: boolean; refresh: boolean; say: (t: string) => void; indexPath?: string; now?: Date; only?: readonly string[] }

export interface Gathered { index: DraftIndex; all: Draft[]; drafts: Draft[]; inputs: string[]; store: { assets: StoreAsset[] | null; note: string }; input: PruneInput; plan: Plan }

/** Read every input and sort the drafts: the plan a dry run reports and an apply re-checks its list against. */
export function gather(opts: DryOptions): Gathered {
  const root = ROOT;
  mkdirSync(opts.out, { recursive: true });
  const index = DraftIndex.open(opts.indexPath ?? INDEX_PATH);
  const all = [...index.drafts.values()];
  const drafts = all.filter((d) => !isRemoved(d));
  const inputs: string[] = [];

  const known = new Set(index.drafts.keys());
  const reviews = readReviews(join(libraryDir(), 'reviews.jsonl'), known);
  const owner = new Map<string, Choice>([...reviews.choices].map(([id, c]) => [id, { review: c.review, at: c.at }]));
  inputs.push(reviews.lines === 0 ? `the owner's hand sort: \`${join(libraryDir(), 'reviews.jsonl')}\` not found, so R1 reads only the index` : `the owner's hand sort (library page reviews.jsonl): ${owner.size} drafts, ${[...owner.values()].filter((c) => c.review === 'archive').length} archived, ${[...owner.values()].filter((c) => c.review === 'keep').length} kept`);

  neededJobsFile(root, CLOSES, 'the list of closed picks'); // without it a pick's kept options would lose their guard
  const closes = readCloses(root);
  const hub = hubCheck();
  inputs.push(`pick closes (${jobsFile(root, CLOSES)}): ${closes.length}; hub answers folder ${existsSync(hubDir()) ? 'found' : 'not found'}`);
  const retired = readRetired(root);
  inputs.push(`retired pool entries: ${retired.length}`);
  opts.say('scanning the repo for uses...');
  const uses = scanUses(drafts, root, recordFolders());
  inputs.push(`drafts a file of the repo uses: ${uses.size}`);
  const store = storeAssets(opts.out, { offline: opts.offline, refresh: opts.refresh, say: opts.say });
  inputs.push(`the drafts store: ${store.assets === null ? store.note : `${store.assets.length} assets in ${new Set(store.assets.map((a) => a.tag)).size} releases, ${store.note}`}`);

  const px = pixelFacts(drafts, opts.out, { offline: opts.offline, say: opts.say });
  inputs.push(`pixel facts for R7 and R8: ${px.note}`);
  const input: PruneInput = { facts: px.facts, drafts, owner, uses, closes, hubOk: hub, retired, nameHits: nameSearch(root), present: store.assets === null ? null : new Set(store.assets.map((a) => a.name)), uploaded: new Map((store.assets ?? []).flatMap((a) => (a.created === undefined ? [] : [[a.name, a.created] as [string, string]]))), objects: readObjects(root), now: opts.now ?? new Date() };
  const full = planPrune(input);
  // `--only R2`: the step a closed pick runs; the other rules still decide what stays, they just report nothing
  const plan = opts.only === undefined ? full : { ...full, remove: full.remove.filter((v) => opts.only!.includes(v.rule)) };
  return { index, all, drafts, inputs, store, input, plan };
}

export function dryRun(opts: DryOptions): { plan: Plan; report: string; total: number } {
  const root = ROOT;
  mkdirSync(opts.out, { recursive: true });
  for (const old of readdirSync(opts.out).filter((f) => /^sheet-R\d\.png$/.test(f))) rmSync(join(opts.out, old));
  const { all, drafts, inputs, plan } = gather(opts);

  const byId = new Map(drafts.map((d) => [d.id, d]));
  writeFileSync(join(opts.out, 'remove.jsonl'), plan.remove.map((v) => {
    const d = byId.get(v.id)!;
    return JSON.stringify({ ...v, name: d.name, label: labelOf(d), tag: d.stored?.tag ?? null, assets: assetsOf(d), sha: { raw: d.files.raw.sha256, full: d.files.full?.sha256 ?? null, imported: d.files.imported?.sha256 ?? null } });
  }).join('\n') + (plan.remove.length > 0 ? '\n' : ''));

  const thumbDirs = [join(opts.out, 'thumbs'), join(libraryDir(), 'thumb')];
  const sheets: SheetInfo[] = [];
  for (const [rule, vs] of byRule(plan)) {
    if (vs.length === 0) { sheets.push({ rule, file: null, cells: [], missing: 0 }); continue; }
    const { doubtful, sample } = sampleFor(vs, opts.seed + Number(rule.slice(1)));
    const cells: { v: Verdict; doubt: boolean }[] = [...doubtful.map((v) => ({ v, doubt: true })), ...sample.map((v) => ({ v, doubt: false }))];
    const need = cells.map((c) => byId.get(c.v.id)!).filter((d) => findThumb(d.id, thumbDirs) === null);
    if (need.length > 0) ensureThumbs(need, thumbDirs[0]!, { say: opts.say });
    const files: string[] = [];
    const used: SheetInfo['cells'] = [];
    let missing = 0;
    for (const c of cells) {
      const p = findThumb(c.v.id, thumbDirs);
      if (p === null) { missing += 1; continue; }
      files.push(p);
      used.push({ n: files.length, id: c.v.id, name: byId.get(c.v.id)!.name, doubt: c.doubt });
    }
    const file = join(opts.out, `sheet-${rule}.png`);
    const made = makeSheet(files, file);
    sheets.push({ rule, file: made ? `sheet-${rule}.png` : null, cells: made ? used : [], missing });
  }
  const report = reportText({ plan, drafts, removedBefore: all.length - drafts.length, inputs, sheets, seed: opts.seed, now: opts.now ?? new Date(), notes: decisionNotes(drafts, plan, root, opts.now) });
  writeFileSync(join(opts.out, 'report.md'), report);
  return { plan, report, total: plan.remove.length };
}

/** The one line for the manager: `PRUNE DRY <total> drafts <MB> MB: R1 n, R2 n, ...`. */
export function summaryLine(plan: Plan): string {
  const per = byRule(plan);
  const bytes = plan.remove.reduce((n, v) => n + v.bytes, 0);
  return `PRUNE DRY ${plan.remove.length} drafts ${mb(bytes)} MB: ${RULES.map((r) => `${r.rule} ${per.get(r.rule)!.length}`).join(', ')}`;
}

function flag(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

const COLD_DEFAULT = join(homedir(), 'Projects/GAME/.scratch/drafts-pruned-2211');

/** pnpm art:prune --apply --list FILE --go SHA256 [--cold DIR]: the removal of a reviewed list. See `prune-apply.ts`. */
export function applyList(args: readonly string[], say: (t: string) => void): number {
  const listFile = flag(args, '--list');
  const go = flag(args, '--go');
  if (listFile === undefined || go === undefined) { process.stderr.write('art:prune --apply needs --list FILE (a reviewed remove.jsonl) and --go SHA256 (the list\'s hash the manager approved)\n'); return 2; }
  const text = readFileSync(resolve(listFile), 'utf8');
  const sum = sha256OfText(text);
  if (sum !== go) { process.stderr.write(`the list's sha256 is ${sum}, not the approved ${go}: nothing was touched\n`); return 3; }
  const rows = parseList(text);
  const out = resolve(flag(args, '--out') ?? join(ROOT, '.scratch/prune'));
  const cold = resolve(flag(args, '--cold') ?? COLD_DEFAULT);
  say(`list ${rows.length} rows, sha256 ${sum}`);
  const g = gather({ out, seed: DEFAULT_SEED, offline: false, refresh: true, say });
  const bad = rowsThatFail(rows, g.plan);
  if (bad.length > 0) { process.stderr.write(`${bad.length} rows no longer hold; nothing was touched:\n${bad.slice(0, 20).join('\n')}\n`); return 4; }
  const byId = new Map(g.drafts.map((d) => [d.id, d]));
  for (const r of rows) {
    const d = byId.get(r.id)!;
    const have = [...expectedHashes(d).keys()].sort().join(',');
    if (have !== [...r.assets].sort().join(',')) { process.stderr.write(`${r.id}: the list names assets ${r.assets.join(',')} but the index holds ${have}; nothing was touched\n`); return 4; }
  }
  say(`every row still holds (${g.plan.remove.length} in the fresh plan, ${g.plan.remove.length - rows.length} more than the list: not touched)`);
  const cc = coldCopy(rows, byId, cold, realGh, say);
  say(`cold copy: ${cc.copied} files, ${mb(cc.bytes)} MB, in ${cold}; ${cc.failures.length} failed`);
  if (cc.failures.length > 0) { process.stderr.write(`a cold copy failed its check; NOTHING was deleted:\n${cc.failures.slice(0, 20).join('\n')}\n`); return 5; }
  const at = new Date().toISOString();
  writeManifest(cold, rows, sum, at);
  const del = deleteFromStore(rows, byId, g.store.assets ?? [], realGh, say);
  say(`store: ${del.deleted} files deleted, ${del.absent.length} already absent, releases deleted: ${del.releasesDeleted.length} ${del.releasesDeleted.join(' ')}`);
  if (del.failures.length > 0) { process.stderr.write(`${del.failures.length} deletes failed; the index was not changed:\n${del.failures.slice(0, 20).join('\n')}\n`); return 6; }
  const n = markRemoved(g.index, rows, at);
  say(`index: ${n} amend lines appended`);
  const after = listStore(realGh);
  const still = rows.flatMap((r) => r.assets.filter((a) => after.some((x) => x.name === a && x.tag === r.tag)));
  say(still.length === 0 ? 'verified: none of the removed files is in the store any more' : `NOT verified: ${still.length} removed files are still in the store`);
  return still.length === 0 ? 0 : 7;
}

export function main(args: readonly string[]): number {
  const say = (t: string): void => void process.stdout.write(`${t}\n`);
  if (args.includes('--apply')) return applyList(args, say);
  if (!args.includes('--dry')) {
    process.stderr.write('art:prune: --dry writes .scratch/prune/report.md and remove.jsonl and deletes nothing; --apply --list FILE --go SHA256 removes a list the manager approved.\n');
    return 2;
  }
  const out = resolve(flag(args, '--out') ?? join(ROOT, '.scratch/prune'));
  const seed = Number(flag(args, '--seed') ?? DEFAULT_SEED);
  const only = flag(args, '--only')?.split(',').map((r) => r.trim().toUpperCase());
  const result = dryRun({ out, seed, offline: args.includes('--offline'), refresh: args.includes('--refresh-store'), say, ...(only === undefined ? {} : { only }) });
  say(summaryLine(result.plan));
  say(`report: ${join(out, 'report.md')}`);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}
