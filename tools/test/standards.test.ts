/**
 * The two tools' standards (public #1066, parts 3 to 5): each scorer passes every liked example and fails every must-fail one, or the standard says
 * it cannot; the limits of the clip gates are the Python files' own; `standards:recompute` rebuilds what is committed; the generating commands refuse
 * to run without their standard.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { clipAdapter, gradeAdapter, gradeFixturesPath, loadClipCtx, loadGradeCtx, recomputeTool, scoreFixture, type ClipCtx, type GradeCtx } from '../src/standards/adapters';
import { CLIP_LIMITS, CLIP_THRESHOLD, failedGates, gateShares, scoreClip } from '../src/standards/clip-score';
import { GRID_H, GRID_W, TERMS, TERM_BAND, gradeScore, gridFromBase64, gridToBase64, readTerms, scoreGrids, termPenalty, type Grid } from '../src/standards/grade-score';
import { StandardMissing, STANDARDS_DIR, readStandard, recompute, requireStandard, type Standard } from '../src/standards/standard';
import { LEDGER_PATH, readLedger, type VerdictRow } from '../src/standards/verdict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const scratch = mkdtempSync(join(tmpdir(), 'standards-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
let n = 0;
const fresh = (): string => { const d = join(scratch, `t${(n += 1)}`); mkdirSync(d, { recursive: true }); return d; };

const ledger = readLedger();

describe('the clip gates keep the Python files\' own limits', () => {
  const gates = readFileSync(join(root, 'tools/anim/prod/gates.py'), 'utf8');
  const foot = readFileSync(join(root, 'tools/anim/prod/footspeed.py'), 'utf8');

  test('feet, identity and height limits', () => {
    const m = /^FEET_SPREAD_MAX, BOB_MAX, IDENTITY_MAX, HEIGHT_DEV_MAX = ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)/m.exec(gates);
    expect(m, 'gates.py names its four limits on one line').not.toBeNull();
    expect([Number(m?.[1]), Number(m?.[2]), Number(m?.[3]), Number(m?.[4])]).toEqual([CLIP_LIMITS.FEET_SPREAD_MAX, CLIP_LIMITS.BOB_MAX, CLIP_LIMITS.IDENTITY_MAX, CLIP_LIMITS.HEIGHT_DEV_MAX]);
  });

  test('the loop gate is the neighbour step', () => {
    expect(gates).toContain('m["e_close"] <= m["e_step_max"]');
  });

  test('the paces and the poses a second', () => {
    // footspeed.py computes its paces from content/core/params.json: its own lines are run here, on the standard library alone (the module imports numpy)
    const own = [
      'import ast, json, sys', 'from pathlib import Path', 'f = sys.argv[1]',
      'names = lambda n: [x.id for t in n.targets for x in ast.walk(t) if isinstance(x, ast.Name)] if isinstance(n, ast.Assign) else [getattr(n, "name", "")]',
      'keep = [n for n in ast.parse(open(f).read()).body if set(names(n)) & {"PARAMS", "TILE_ART_PX", "paces_from_params", "PACE_WALK"}]',
      'ns = {"Path": Path, "__file__": f}', 'exec(compile(ast.Module(keep, []), f, "exec"), ns)',
      'print(json.dumps([ns["PACE_WALK"], ns["PACE_RUN"], ns["PACE_SNEAK"], ns["PACE_SLOW_WALK"]]))',
    ].join('\n');
    const r = spawnSync('python3', ['-I', '-c', own, join(root, 'tools/anim/prod/footspeed.py')], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const paces = [CLIP_LIMITS.PACE_WALK, CLIP_LIMITS.PACE_RUN, CLIP_LIMITS.PACE_SNEAK, CLIP_LIMITS.PACE_SLOW_WALK];
    expect(JSON.parse(r.stdout)).toEqual(paces);
    expect(paces.map((v) => v.toFixed(1))).toEqual(['175.8', '351.6', '87.9', '123.1']);
    expect(Number(/^POSES_PER_S_MAX = (\d+)/m.exec(foot)?.[1])).toBe(CLIP_LIMITS.POSES_PER_S_MAX);
  });
});

describe('the clip scorer', () => {
  const ok = { a_spread_after: 0, a_bob_px: 0, b_identity_max: 5, c_upright_dev_max: 0 };

  test('a clip inside every limit passes, and at the limit it still passes', () => {
    expect(scoreClip(ok)).toBeLessThanOrEqual(CLIP_THRESHOLD);
    expect(scoreClip({ a_spread_after: 2, a_bob_px: 3, b_identity_max: 18, c_upright_dev_max: 3 })).toBe(1);
  });

  test.each([
    ['a: the feet spread', { ...ok, a_spread_after: 3 }, 'a'],
    ['a: the bob', { ...ok, a_bob_px: 4 }, 'a'],
    ['b: the identity', { ...ok, b_identity_max: 18.5 }, 'b'],
    ['c: the height', { ...ok, c_upright_dev_max: 4 }, 'c'],
    ['e: the loop does not close', { ...ok, e_close: 8, e_step_max: 6 }, 'e'],
    ['g: the planted foot is too slow for the pace', { ...ok, g_art: 0.72, g_need: 5.6 }, 'g'],
  ] as const)('%s fails exactly that gate', (_n, numbers, gate) => {
    expect(scoreClip(numbers)).toBeGreaterThan(CLIP_THRESHOLD);
    expect(failedGates(numbers)).toEqual([gate]);
  });

  test('a loop that closes and a pace that is kept pass', () => {
    expect(failedGates({ ...ok, e_close: 2, e_step_max: 6, g_art: 7, g_need: 5.6 })).toEqual([]);
    expect(gateShares({ ...ok, e_close: 0, e_step_max: 0 }).e).toBe(0);
  });
});

describe('the grade scorer', () => {
  const flat = (r: number, g: number, b: number): Grid => ({ w: GRID_W, h: GRID_H, rgb: new Uint8Array(GRID_W * GRID_H * 3).map((_v, i) => [r, g, b][i % 3]!) });

  test('a picture is at distance 0 from itself, and a grid survives its base64', () => {
    const g = flat(120, 130, 90);
    expect(scoreGrids(g, g)).toBe(0);
    expect(gridFromBase64(gridToBase64(g)).rgb).toEqual(g.rgb);
  });

  test('a lighter or a colder picture is further, a grid of the wrong size is refused', () => {
    const a = flat(120, 130, 90);
    expect(scoreGrids(flat(160, 170, 130), a)).toBeGreaterThan(scoreGrids(flat(125, 130, 90), a));
    expect(() => gridFromBase64('AAAA')).toThrow('bytes');
  });
});

/** What a standard owes whoever reads it: its scores are the scorer's, and each set is on its side of the threshold unless it says it is not. */
function holds(tool: 'grade' | 'clip-gates', rescored: (id: string) => number | undefined, opts: { likedMayBeEmpty?: boolean } = {}): void {
  const s = readStandard(tool) as Standard;
  test('the standard is there and names its tool', () => {
    expect(s?.tool).toBe(tool);
    if (opts.likedMayBeEmpty !== true) expect(s.liked.length).toBeGreaterThan(0);
  });

  test('every score in it is what the scorer says now', () => {
    for (const e of [...s.liked, ...s.must_fail]) {
      const again = rescored(e.id);
      if (again !== undefined) expect(again, e.id).toBeCloseTo(e.score, 2);
    }
  });

  test('the scorer passes every liked example', () => {
    expect(s.liked.filter((e) => e.score > s.threshold).map((e) => e.id)).toEqual([]);
  });

  test('the scorer fails every must-fail example, except the misses the standard owns up to', () => {
    const known = new Set(s.known_misses.map((m) => m.id));
    expect(s.must_fail.filter((e) => e.score <= s.threshold && !known.has(e.id)).map((e) => e.id)).toEqual([]);
  });

  test('"separates" says what is so', () => {
    const missing = [...s.liked.filter((e) => e.score > s.threshold), ...s.must_fail.filter((e) => e.score <= s.threshold)];
    expect(s.separation.separates).toBe(missing.length === 0 && s.must_fail.length > 0 && s.liked.length > 0);
    if (s.separation.separates && s.separation.worst_liked !== null && s.separation.best_rejected !== null) {
      expect(s.threshold).toBeGreaterThanOrEqual(s.separation.worst_liked);
      expect(s.threshold).toBeLessThan(s.separation.best_rejected);
    }
  });

  test('every owner example points at a ledger row of the tool\'s subject', () => {
    const byId = new Map(ledger.map((r) => [r.id, r]));
    for (const e of [...s.liked, ...s.must_fail].filter((x) => x.by === 'owner')) expect(byId.has(e.row ?? ''), e.id).toBe(true);
  });

  test('recompute from the ledger gives the committed standard back', () => {
    const r = recomputeTool(tool, ledger);
    expect(r.changed, `run pnpm standards:recompute --tool ${tool}`).toBe(false);
  });
}

const rowOf = (id: string): VerdictRow => ledger.find((r) => r.id === id) as VerdictRow;

describe('the grade standard (his 30.11 answers on the valley\'s grade)', () => {
  // the local grids rescore the 29.11 rows when they are there; CI has none and reads the numbers the rows carry
  let ctx: GradeCtx = { fixtures: {} };
  beforeAll(() => { ctx = loadGradeCtx(); });
  holds('grade', (id) => (ctx.fixtures[id] === undefined ? undefined : scoreFixture(ctx.fixtures[id])), { likedMayBeEmpty: true });
  const s = readStandard('grade') as Standard;
  const HOURS = ['day', 'sunset', 'evening'];

  test('his three 30.11 answers are rows that replace the 29.11 ones, which stay in the ledger as history', () => {
    for (const h of HOURS) {
      const now = rowOf(`hub:valley-grade-result:${h}-1130`);
      const before = rowOf(`hub:valley-grade-result:${h}`);
      expect(now.verdict).toBe('rejected');
      expect(now.supersedes).toBe(before.id);
      expect(now.at).toBe('2026-11-30T09:25:00');
      expect(now.shown.map((x) => x.sha256)).toEqual(before.shown.map((x) => x.sha256));
    }
  });

  test('all three are in the must-fail set, none superseded row is in either set, and nothing live is liked', () => {
    expect(s.must_fail.map((e) => e.id).sort()).toEqual(HOURS.map((h) => `hub:valley-grade-result:${h}-1130`).sort());
    expect(s.liked).toEqual([]);
    expect(s.default_recipe_row).toBeNull();
    expect(s.separation.separates).toBe(false);
    expect(s.threshold_rule).toContain('STALE');
    expect(s.finding).toContain('STALE');
  });

  test('the sunset and the evening score above the threshold; the day is the one miss the standard owns up to', () => {
    const score = (h: string): number => (s.must_fail.find((e) => e.id === `hub:valley-grade-result:${h}-1130`) as { score: number }).score;
    expect(score('sunset')).toBeGreaterThan(s.threshold);
    expect(score('evening')).toBeGreaterThan(s.threshold);
    expect(s.known_misses.map((m) => m.id)).toEqual(['hub:valley-grade-result:day-1130']);
    expect(score('day')).toBeLessThanOrEqual(s.threshold);
  });

  test('the day is inside the 10% band on every term, which is why no global term holds it', () => {
    const day = s.must_fail.find((e) => e.id === 'hub:valley-grade-result:day-1130');
    expect(Object.keys(day?.ratios ?? {}).sort()).toEqual([...TERMS].sort());
    for (const v of Object.values(day?.ratios ?? {})) expect(Math.abs(v - 1)).toBeLessThanOrEqual(TERM_BAND);
  });

  test('the sunset is caught by the terms, not by the distance: its distance alone is inside the threshold', () => {
    const sunset = rowOf('hub:valley-grade-result:sunset-1130');
    expect(sunset.numbers?.['score']).toBeLessThan(s.threshold);
    expect(gradeScore(sunset.numbers?.['score'] as number, sunset.numbers)).toBeGreaterThan(s.threshold);
  });
});

describe('the grade look terms', () => {
  const target = { chroma_mean: 30, chroma_p90: 50, l_spread: 60, clarity9: 3, hue_entropy: 1.7, local33: 6, local101: 8 };
  const numbers = (over: Partial<Record<keyof typeof target, number>> = {}, dist = 0): Record<string, number> => ({
    score: dist, ...target, ...over, ...Object.fromEntries(Object.entries(target).map(([k, v]) => [`target_${k}`, v])),
  });
  const standard = readStandard('grade') as Standard;

  test('a row with no term numbers is the distance alone, and half a set is refused', () => {
    expect(readTerms(undefined)).toBeNull();
    expect(readTerms({ score: 5 })).toBeNull();
    expect(gradeScore(5, { score: 5 })).toBe(5);
    expect(() => readTerms({ chroma_mean: 30 })).toThrow('whole or not at all');
  });

  test('inside the band costs nothing, outside it one point for each percentage point', () => {
    expect(termPenalty(readTerms(numbers({ chroma_mean: 33, l_spread: 54 })))).toBe(0);
    expect(termPenalty(readTerms(numbers({ chroma_mean: 36 })))).toBeCloseTo(10, 5);
    expect(gradeScore(4, numbers({ chroma_mean: 36 }))).toBeCloseTo(14, 5);
  });

  test('a frame whose distance matches the target\'s but whose chroma is 0.8 of it fails; at 1.0 it passes', () => {
    const a = { w: GRID_W, h: GRID_H, rgb: new Uint8Array(GRID_W * GRID_H * 3).fill(120) };
    const distance = scoreGrids(a, a);
    expect(distance).toBe(0);
    const flatChroma = gradeScore(distance, numbers({ chroma_mean: 24, chroma_p90: 40 }));
    expect(flatChroma).toBeGreaterThan(standard.threshold);
    expect(gradeScore(distance, numbers())).toBeLessThanOrEqual(standard.threshold);
  });

  test('through the adapter the flat-chroma frame is a must-fail that the standard separates from the true one', () => {
    const row = (id: string, verdict: VerdictRow['verdict'], nums: Record<string, number>): VerdictRow => ({ id, at: '2026-11-30T10:00:00', source: 'chat', subject: 'grade-light', verdict, what: id, words: '', shown: [], tool: 'grade', numbers: nums });
    const rows = [row('chat:true', 'liked', numbers({}, 6)), row('chat:flat', 'rejected', numbers({ chroma_mean: 24, chroma_p90: 40 }, 6))];
    const r = recompute(gradeAdapter, rows, null, { fixtures: {} });
    expect(r.misses).toEqual([]);
    expect(r.standard.separation.separates).toBe(true);
    // the same two rows scored on the distance alone cannot be told apart: that is what the terms are for
    const bare = recompute(gradeAdapter, rows.map((x) => ({ ...x, numbers: { score: 6 } })), null, { fixtures: {} });
    expect(bare.misses.length).toBeGreaterThan(0);
  });
});

describe('the clip gates standard', () => {
  const ctx = loadClipCtx();
  const s = readStandard('clip-gates') as Standard;
  holds('clip-gates', (id) => {
    const clip = id.includes('#') ? ctx.table.clips[id.split('#')[1] as string] : undefined;
    const gate = id.startsWith('gate:') ? ctx.table.gate_fails[id.slice(5)] : undefined;
    const e = clip ?? gate;
    return e === undefined ? undefined : scoreClip(e);
  });

  test('its threshold is the gates\' own, never one fitted to the sets', () => {
    expect(s.threshold).toBe(CLIP_THRESHOLD);
  });

  test('the clips he passed on the hub cards pass every gate', () => {
    expect(s.liked.length).toBeGreaterThan(40);
    expect(s.liked.every((e) => e.score <= 1)).toBe(true);
  });

  test('a clip a gate refused fails the scorer', () => {
    const gateFails = s.must_fail.filter((e) => e.by === 'gate');
    expect(gateFails.length).toBeGreaterThan(50);
    expect(gateFails.every((e) => e.score > 1)).toBe(true);
    for (const g of ['a', 'c', 'e'])
      expect(gateFails.some((e) => e.label.includes(`gate ${g}`)), `a clip failing gate ${g}`).toBe(true);
  });

  test('what the gates cannot see is written down: clips the builder\'s eye refused that every gate passed', () => {
    expect(s.blind_spots).toHaveLength(19);
    expect(s.blind_spots.every((b) => b.score <= 1)).toBe(true);
    expect(s.finding).toBeTruthy();
  });

  test('no clip the owner refused has gate numbers, and the standard says so', () => {
    const owner = s.must_fail.filter((e) => e.by === 'owner');
    expect(owner).toEqual([]);
    expect(s.unscored).toHaveLength(20);
    expect(s.unscored.filter((e) => e.why.startsWith('rejected,'))).toHaveLength(2);
  });
});

describe('recompute, on a ledger of its own', () => {
  const row = (id: string, verdict: VerdictRow['verdict'], over: Partial<VerdictRow> = {}): VerdictRow => ({
    id, at: '2026-11-30T10:00:00', source: 'chat', subject: 'grade-light', verdict, what: id, words: '', shown: [], tool: 'grade', ...over,
  });
  const grid = (v: number): string => gridToBase64({ w: GRID_W, h: GRID_H, rgb: new Uint8Array(GRID_W * GRID_H * 3).fill(v) });
  const target = grid(128);
  const ctxOf = (offsets: Record<string, number>): GradeCtx => ({ fixtures: Object.fromEntries(Object.entries(offsets).map(([id, o]) => [id, { result: grid(128 + o), target }])) });
  const recipe = (name: string): Record<string, unknown> => ({ fit: 'grade-fit', blur: 6, name });

  test('the threshold falls between the worst liked and the best rejected, and the best liked with a recipe is the default', () => {
    const rows = [row('chat:a', 'liked', { recipe: recipe('a') }), row('chat:b', 'liked', { recipe: recipe('b') }), row('chat:c', 'rejected')];
    const r = recompute(gradeAdapter, rows, null, ctxOf({ 'chat:a': 6, 'chat:b': 2, 'chat:c': 40 }));
    const { standard: s } = r;
    expect(s.separation.separates).toBe(true);
    expect(s.threshold).toBeGreaterThan(s.separation.worst_liked as number);
    expect(s.threshold).toBeLessThan(s.separation.best_rejected as number);
    expect(s.default_recipe_row).toBe('chat:b');
    expect(r.misses).toEqual([]);
  });

  test('a better liked result takes the default over; a worse one does not', () => {
    const base = [row('chat:a', 'liked', { recipe: recipe('a') }), row('chat:c', 'rejected')];
    const first = recompute(gradeAdapter, base, null, ctxOf({ 'chat:a': 6, 'chat:c': 40 })).standard;
    const worse = recompute(gradeAdapter, [...base, row('chat:w', 'liked', { recipe: recipe('w') })], first, ctxOf({ 'chat:a': 6, 'chat:c': 40, 'chat:w': 8 })).standard;
    expect(worse.default_recipe_row).toBe('chat:a');
    const better = recompute(gradeAdapter, [...base, row('chat:g', 'liked', { recipe: recipe('g') })], first, ctxOf({ 'chat:a': 6, 'chat:c': 40, 'chat:g': 1 })).standard;
    expect(better.default_recipe_row).toBe('chat:g');
  });

  test('a rejection joins the must-fail set', () => {
    const base = [row('chat:a', 'liked'), row('chat:c', 'rejected')];
    const first = recompute(gradeAdapter, base, null, ctxOf({ 'chat:a': 6, 'chat:c': 40 })).standard;
    const next = recompute(gradeAdapter, [...base, row('chat:d', 'rejected')], first, ctxOf({ 'chat:a': 6, 'chat:c': 40, 'chat:d': 30 })).standard;
    expect(next.must_fail.map((e) => e.id)).toEqual(['chat:c', 'chat:d']);
  });

  test('a rejection the scorer cannot tell from a liked result is a SCORER MISS; the threshold stays where it was', () => {
    const base = [row('chat:a', 'liked'), row('chat:c', 'rejected')];
    const first = recompute(gradeAdapter, base, null, ctxOf({ 'chat:a': 6, 'chat:c': 40 })).standard;
    const r = recompute(gradeAdapter, [...base, row('chat:e', 'rejected')], first, ctxOf({ 'chat:a': 6, 'chat:c': 40, 'chat:e': 3 }));
    expect(r.misses).toEqual([{ id: 'chat:e', why: expect.stringContaining('within the threshold'), known: false }]);
    expect(r.standard.threshold).toBe(first.threshold);
    expect(r.standard.separation.separates).toBe(false);
    expect(r.standard.finding).toContain('does NOT separate');
    // once the standard owns the miss up, it prints known and no longer changes the exit code
    const known = recompute(gradeAdapter, [...base, row('chat:e', 'rejected')], { ...r.standard, known_misses: [{ id: 'chat:e', why: 'seen' }] }, ctxOf({ 'chat:a': 6, 'chat:c': 40, 'chat:e': 3 }));
    expect(known.misses.map((m) => m.known)).toEqual([true]);
  });

  test('a later row that replaces an earlier word leaves the earlier out of the sets', () => {
    const rows = [row('chat:a', 'liked'), row('chat:b', 'rejected'), row('chat:b2', 'liked', { supersedes: 'chat:b' })];
    const s = recompute(gradeAdapter, rows, null, ctxOf({ 'chat:a': 6, 'chat:b': 40, 'chat:b2': 5 })).standard;
    expect(s.must_fail).toEqual([]);
    expect(s.liked.map((e) => e.id)).toEqual(['chat:a', 'chat:b2']);
  });

  test('a verdict with no numbers is listed unscored, not guessed', () => {
    const s = recompute(gradeAdapter, [row('chat:a', 'liked'), row('chat:z', 'rejected')], null, ctxOf({ 'chat:a': 6 })).standard;
    expect(s.unscored.map((u) => u.row)).toEqual(['chat:z']);
  });

  test('a clip he refused with gate numbers that pass the gates is a miss, and the gates\' threshold does not move', () => {
    const ctx: ClipCtx = { table: { clips: { 'a-x': { a_spread_after: 0, a_bob_px: 0, b_identity_max: 3, c_upright_dev_max: 0, from: 't' }, 'b-y': { a_spread_after: 0, a_bob_px: 0, b_identity_max: 4, c_upright_dev_max: 0, from: 't' } }, gate_fails: {}, eye_fails: {} } };
    const rows: VerdictRow[] = [
      row('hub:c1:x', 'liked', { subject: 'clip', tool: 'clip-gates', shown: [{ name: 'a-x.gif' }] }),
      row('hub:c2:y', 'rejected', { subject: 'clip', tool: 'clip-gates', shown: [{ name: 'b-y.gif' }] }),
    ];
    const r = recompute(clipAdapter, rows, null, ctx);
    expect(r.standard.threshold).toBe(CLIP_THRESHOLD);
    expect(r.misses.map((m) => m.id)).toEqual(['hub:c2:y#b-y']);
  });
});

describe('the guards', () => {
  test('requireStandard refuses with one line that says what to run', () => {
    const empty = fresh();
    expect(() => requireStandard('grade', empty)).toThrow(StandardMissing);
    expect(() => requireStandard('grade', empty)).toThrow(/^standard missing: tools\/standards\/grade\.json - run pnpm standards:recompute --tool grade/);
    writeFileSync(join(empty, 'grade.json'), 'not json');
    expect(() => requireStandard('grade', empty)).toThrow('unreadable');
    writeFileSync(join(empty, 'grade.json'), '{"tool":"clip-gates"}');
    expect(() => requireStandard('grade', empty)).toThrow('malformed');
  });

  test('the committed standards load', () => {
    expect(requireStandard('grade').tool).toBe('grade');
    expect(requireStandard('clip-gates').tool).toBe('clip-gates');
    expect(STANDARDS_DIR).toContain('standards');
  });

  const havePython = spawnSync('python3', ['-I', '-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
  for (const [tool, command, ...args] of [
    ['grade', process.execPath, '--import', 'tsx', 'tools/src/light/grade-fit.ts', 'a.png', 'b.png', join(scratch, 'grade-output')],
    ['clip-gates', 'python3', '-I', 'tools/anim/prod/process.py', 'x.png', '--kept', 'k', '--out', 'o', '--race', 'human', '--motion', 'walk'],
  ] as const) {
    test.skipIf(tool === 'clip-gates' && !havePython).each(['missing', 'malformed'] as const)('%s standard stops ' + tool + ' with one error line', (problem) => {
      const dir = fresh();
      if (problem === 'malformed') {
        writeFileSync(join(dir, `${tool}.json`), JSON.stringify({ tool, threshold: '1', liked: [], must_fail: [] }));
      }
      const r = spawnSync(command, args, { cwd: root, encoding: 'utf8', env: { ...process.env, VERDICT_STANDARDS_DIR: dir } });
      const repair = `run pnpm standards:recompute --tool ${tool}`;
      const reason = problem === 'malformed'
        ? ` has invalid tool, threshold or example sets - ${repair}`
        : ` - ${repair} ${tool === 'grade' ? 'before grade runs' : 'before clips are processed'}`;
      expect(r.status).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toBe(`standard ${problem}: tools/standards/${tool}.json${reason}\n`);
    });
  }
});

describe('recompute from the ledger through pnpm', () => {
  const run = (dir: string, ...args: string[]) => spawnSync('pnpm', args, {
    cwd: root, encoding: 'utf8', timeout: 10_000, env: { ...process.env, VERDICT_STANDARDS_DIR: dir },
  });
  const rebuild = (dir: string) => run(dir, 'standards:recompute', '--tool', 'grade');
  const add = (dir: string, id: string, verdict: 'liked' | 'rejected', ...extra: string[]) => {
    const r = run(dir, 'verdict', 'add', '--id', id, '--source', 'chat', '--subject', 'grade-light', '--tool', 'grade', '--verdict', verdict, '--words', 'Synthetic grade verdict', ...extra);
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(r.stdout).toContain(`added ${id}`);
  };

  test('a rejection the scorer cannot separate prints one SCORER MISS and exits 3', () => {
    const dir = fresh();
    const grid = (v: number): string => Buffer.alloc(GRID_W * GRID_H * 3, v).toString('base64');
    const target = grid(128);
    const accepted = { result: grid(135), target };
    const path = gradeFixturesPath(dir);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ fixtures: {
      'chat:liked': accepted,
      'chat:reject-far': { result: grid(170), target },
      'chat:reject-close': accepted,
    } }));
    add(dir, 'chat:liked', 'liked');
    add(dir, 'chat:reject-far', 'rejected');
    const baseline = rebuild(dir);
    expect(baseline.status, baseline.stderr || baseline.stdout).toBe(0);

    add(dir, 'chat:reject-close', 'rejected');
    const miss = rebuild(dir);
    expect(miss.status, miss.stderr || miss.stdout).toBe(3);
    expect(miss.stdout.split('\n').filter((line) => line.startsWith('SCORER MISS'))).toEqual([
      expect.stringMatching(/^SCORER MISS grade chat:reject-close: /),
    ]);
    expect(readStandard('grade', dir)?.separation.separates).toBe(false);
  }, 20_000);

  test('a better liked fit becomes the default and a rejection joins must-fail', () => {
    const dir = fresh();
    copyFileSync(LEDGER_PATH, join(dir, 'verdicts.jsonl'));
    copyFileSync(join(STANDARDS_DIR, 'grade.json'), join(dir, 'grade.json'));
    const before = readStandard('grade', dir);
    const better = { fit: 'grade-fit', blur: 6, fit_name: 'test-better' };
    expect(before?.default_recipe_row).toBeNull();
    add(dir, 'chat:test-better', 'liked', '--numbers', 'score=1', '--recipe', JSON.stringify(better));
    let r = rebuild(dir);
    expect(r.status, r.stderr || r.stdout).toBe(0);
    // a live liked result exists again: the threshold is placed midway, no longer stale
    expect.soft(readStandard('grade', dir)).toMatchObject({ default_recipe_row: 'chat:test-better', default_recipe: better, threshold: 5.82 });

    add(dir, 'chat:test-rejected', 'rejected', '--numbers', 'score=30');
    r = rebuild(dir);
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(readStandard('grade', dir)?.must_fail).toContainEqual(expect.objectContaining({ row: 'chat:test-rejected', score: 30 }));
  }, 20_000);
});

describe('the committed ledger and standard, as CI sees them (no pictures, no local grids)', () => {
  test('recompute exits 0 and the only SCORER MISS it prints is the day, a known one', () => {
    const dir = fresh();
    copyFileSync(LEDGER_PATH, join(dir, 'verdicts.jsonl'));
    copyFileSync(join(STANDARDS_DIR, 'grade.json'), join(dir, 'grade.json'));
    const r = spawnSync('pnpm', ['standards:recompute', '--tool', 'grade'], { cwd: root, encoding: 'utf8', timeout: 15_000, env: { ...process.env, VERDICT_STANDARDS_DIR: dir } });
    expect(r.status, r.stdout).toBe(0);
    expect(r.stdout.split('\n').filter((line) => line.startsWith('SCORER MISS'))).toEqual([
      expect.stringMatching(/^SCORER MISS grade hub:valley-grade-result:day-1130 \(known\): /),
    ]);
  }, 20_000);
});

