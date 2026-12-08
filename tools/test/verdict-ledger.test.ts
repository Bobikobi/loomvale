/**
 * The verdict ledger and its backfill (public #1066, parts 1 and 2): the row's shape, the append-only rule, the pick table, the backfill's
 * idempotence, and the committed ledger itself.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';

import { UnmappedPick, backfill, defaultOptions, pickVerdict, type Options } from '../src/standards/backfill';
import {
  LEDGER_PATH, TOOLS, appendRows, parseLedger, readLedger, retiredOr, rowLine, rowProblems, runCli, type VerdictRow,
} from '../src/standards/verdict';

const scratch = mkdtempSync(join(tmpdir(), 'verdict-ledger-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
let n = 0;
const fresh = (): string => { const d = join(scratch, `t${(n += 1)}`); mkdirSync(d, { recursive: true }); return d; };

const row = (over: Partial<VerdictRow> = {}): VerdictRow => ({
  id: 'chat:test-1', at: '2026-11-30T10:00:00', source: 'chat', subject: 'grade-light', verdict: 'liked', what: 'a thing', words: 'nice', shown: [], tool: 'grade', ...over,
});

describe('the row', () => {
  test('a good row has no problems', () => {
    expect(rowProblems(row())).toEqual([]);
  });

  test.each([
    ['a bad id', { id: 'nope' }, 'is not <kind>:<key>'],
    ['a bad time', { at: '30.11 10:00' }, 'is not YYYY-MM-DDTHH:MM:SS'],
    ['a source out of the list', { source: 'email' as never }, 'source'],
    ['a subject out of the list', { subject: 'music' as never }, 'subject'],
    ['a verdict out of the list', { verdict: 'meh' as never }, 'verdict'],
    ['a shown picture given as a path', { shown: [{ name: 'a/b.png' }] }, 'must be a basename'],
    ['a short sha', { shown: [{ name: 'a.png', sha256: 'abc' }] }, 'sha256'],
    ['an unknown tool', { tool: 'photoshop' as never }, 'tool "photoshop"'],
    ['a retired tool named as the tool', { tool: 'qwen' }, 'is retired'],
    ['a number that is not finite', { numbers: { score: Number.NaN } }, 'finite'],
    ['a private path', { words: `see /${'home'}/someone/pic.png` }, 'public tree'],
  ] as [string, Partial<VerdictRow>, string][])('refuses %s', (_name, over, text) => {
    expect(rowProblems(row(over)).join('\n')).toContain(text);
  });

  test('a retired row has tool null and names the retired tool', () => {
    expect(retiredOr('qwen')).toEqual({ tool: null, retired: true, was: 'qwen' });
    expect(retiredOr('grade')).toEqual({ tool: 'grade' });
    expect(rowProblems(row({ ...retiredOr('door-3d') }))).toEqual([]);
    expect(rowProblems(row({ tool: null, retired: true })).join()).toContain('"was"');
    expect(rowProblems(row({ was: 'qwen' })).join()).toContain('retired row only');
  });

  test('a superseded id must be in the ledger', () => {
    expect(rowProblems(row({ supersedes: 'hub:gone:x' }))).not.toEqual([]);
    expect(rowProblems(row({ supersedes: 'hub:there:x' }), new Set(['hub:there:x']))).toEqual([]);
  });

  test('a row line keeps one key order, so a rerun is a zero diff', () => {
    const a = rowLine(row({ numbers: { score: 1 } }));
    const b = rowLine({ numbers: { score: 1 }, tool: 'grade', shown: [], words: 'nice', what: 'a thing', verdict: 'liked', subject: 'grade-light', source: 'chat', at: '2026-11-30T10:00:00', id: 'chat:test-1' });
    expect(a).toBe(b);
  });
});

describe('append only', () => {
  test('a row is added once; the same row again is `same`; a changed row is not rewritten', () => {
    const path = join(fresh(), 'v.jsonl');
    expect(appendRows([row()], path).added.map((r) => r.id)).toEqual(['chat:test-1']);
    expect(appendRows([row()], path).same).toEqual(['chat:test-1']);
    const again = appendRows([row({ words: 'different' })], path);
    expect(again.changed).toEqual(['chat:test-1']);
    expect(readFileSync(path, 'utf8')).toContain('"words":"nice"');
    expect(readLedger(path)).toHaveLength(1);
  });

  test('a refused row writes nothing, and the rows around it are still added', () => {
    const path = join(fresh(), 'v.jsonl');
    const res = appendRows([row({ id: 'chat:a' }), row({ id: 'bad', tool: 'photoshop' as never }), row({ id: 'chat:b' })], path);
    expect(res.refused.map((r) => r.id)).toEqual(['bad']);
    expect(readLedger(path).map((r) => r.id)).toEqual(['chat:a', 'chat:b']);
  });

  test('a dry run writes nothing', () => {
    const path = join(fresh(), 'v.jsonl');
    expect(appendRows([row()], path, { dryRun: true }).added).toHaveLength(1);
    expect(readLedger(path)).toEqual([]);
  });

  test('a ledger line that is not JSON names its line', () => {
    expect(() => parseLedger('{"id":"a:b"}\nnot json\n')).toThrow('line 2');
  });
});

describe('pnpm verdict add and list', () => {
  const now = (): string => '2026-11-30T12:00:00';
  const add = (path: string, extra: string[] = []): { code: number; out: string } =>
    runCli(['add', '--source', 'chat', '--subject', 'grade-light', '--verdict', 'liked', '--words', 'keep it', '--shown', 'a.png', '--tool', 'grade', ...extra], path, undefined, now);

  test('adds a valid row and lists it', () => {
    const path = join(fresh(), 'v.jsonl');
    const r = add(path);
    expect(r.code).toBe(0);
    const l = runCli(['list', '--tool', 'grade'], path);
    expect(l.out).toContain('keep it');
    expect(l.out).toContain('1 rows');
  });

  test('refuses a verdict, a subject or a tool that is not in the lists, with the reason', () => {
    const path = join(fresh(), 'v.jsonl');
    const bad = runCli(['add', '--source', 'chat', '--subject', 'grade-light', '--verdict', 'adored', '--words', 'x'], path, undefined, now);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('verdict "adored"');
    expect(add(path, ['--tool', 'nonesuch']).code).toBe(1);
    expect(readLedger(path)).toEqual([]);
  });

  test('a retired tool is written as history, tool null', () => {
    const path = join(fresh(), 'v.jsonl');
    expect(runCli(['add', '--source', 'chat', '--subject', 'other', '--verdict', 'rejected', '--words', 'x', '--tool', 'qwen'], path, undefined, now).code).toBe(0);
    expect(readLedger(path)[0]).toMatchObject({ tool: null, retired: true, was: 'qwen' });
  });

  test('the same words twice are refused, not duplicated', () => {
    const path = join(fresh(), 'v.jsonl');
    expect(add(path).code).toBe(0);
    expect(add(path).code).toBe(1);
    expect(readLedger(path)).toHaveLength(1);
  });
});

describe('the pick table', () => {
  test('every wording of the people-town-0712 card is mapped (strict, no policy)', () => {
    const wordings: [string, string][] = [['elder', 'A - long robe, hands free'], ['elder', 'B - long robe, leaning on a staff'], ['pell', 'A - straw hat and coat, no pack'], ['pell', 'B - the same with a wicker basket pack']];
    for (const [key, w] of wordings) {
      expect(pickVerdict(w, 'people-town-0712', key, false)).toBe('best');
    }
    expect(pickVerdict('None of these - write', 'people-town-0712', 'elder', false)).toBe('rejected');
  });

  test('known words map to the four verdicts', () => {
    expect(pickVerdict('like', 'c', 'k', false)).toBe('liked');
    expect(pickVerdict('no', 'c', 'k', false)).toBe('rejected');
    expect(pickVerdict('Needs work', 'c', 'k', false)).toBe('rejected');
    expect(pickVerdict('Keep this grade', 'c', 'k', false)).toBe('liked');
    expect(pickVerdict('B', 'c', 'k', false)).toBe('best');
    expect(pickVerdict('Yes, 45 frames (right)', 'c', 'k', false)).toBe('accepted');
  });

  test.each([
    ['Clear language - go on with this way', 'liked'],
    ['This is the direction - build the whole valley this way', 'liked'],
    ['Right direction', 'liked'],
    ['Good - this is how woods should look', 'liked'],
    ['Ground is right - go on to the things and shadows on it', 'liked'],
    ['Right - go on (light and the game next)', 'liked'],
    ['Off direction', 'rejected'],
    ['Lines still bother me (write where)', 'rejected'],
  ])('maps the explicit verdict "%s" to %s', (pick, verdict) => {
    expect(pickVerdict(pick, 'c', 'k', false)).toBe(verdict);
  });

  test('maps "Off" on the ground trial and leaves unrelated cards unmapped', () => {
    expect(pickVerdict('Off', 'ground-trials-1130-2', 't5', false)).toBe('rejected');
    expect(() => pickVerdict('Off', 'unrelated-card', 'depth', false)).toThrow(UnmappedPick);
  });

  test('maps "A - as drawn" on the card that recommends it', () => {
    const pick = 'A - as drawn (fine detail kept)';
    expect(pickVerdict(pick, 'valley-v1-grain-1201-2', 'grain', false)).toBe('liked');
    expect(() => pickVerdict(pick, 'unrelated-card', 'grain', false)).toThrow(UnmappedPick);
  });

  test.each([
    ['ground-trials-1130-ai', 't4', 'Close - worth another round (write what)', 'rejected'],
    ['valley-build-block-1201', 'block', 'Close - worth another round (write what)', 'rejected'],
    ['valley-depth-foot', 'bridge', 'OLD row gradient', 'best'],
    ['valley-finished-1130', 'depth', 'Off', 'rejected'],
    ['valley-things-shadows-1201', 'bridge', 'Keep the sand path', 'best'],
  ])('maps %s / %s / "%s" to %s', (card, key, pick, verdict) => {
    expect(pickVerdict(pick, card, key, false)).toBe(verdict);
    expect(() => pickVerdict(pick, 'unrelated-card', key, false)).toThrow(UnmappedPick);
  });

  test('a word in no table stops the backfill by name; a policy card takes any choice as accepted', () => {
    expect(() => pickVerdict('Maybe tomorrow', 'card-x', 'k', false)).toThrow(UnmappedPick);
    expect(pickVerdict('Maybe tomorrow', 'card-x', 'k', true)).toBe('accepted');
    expect(pickVerdict(undefined, 'card-x', 'k', false)).toBeNull();
  });

  test('every tool a rule can name exists', () => {
    for (const t of Object.keys(TOOLS)) expect(typeof TOOLS[t as keyof typeof TOOLS].what).toBe('string');
  });
});

describe('the backfill', () => {
  function sources(): Options {
    const d = fresh();
    const hub = join(d, 'hub');
    mkdirSync(join(hub, 'history', 'bridge-pick-1122'), { recursive: true });
    writeFileSync(join(hub, 'history', 'bridge-pick-1122', 'spec.json'), JSON.stringify({ title: 'The bridge', cards: [{ id: 'pick', title: 'Pick one', kind: 'choice', img: ['/nowhere/a.png', '/nowhere/b.png'] }, { id: 'say', title: 'Say', kind: 'text' }] }));
    mkdirSync(join(d, 'answers'));
    writeFileSync(join(d, 'answers', 'bridge-pick-1122.json'), JSON.stringify({ name: 'x', id: 'bridge-pick-1122', picks: { pick: { pick: 'D', note: 'good' }, say: { text: 'free words' } }, received: '2026-11-22T18:44:34' }));
    writeFileSync(join(d, 'lands.jsonl'), `${JSON.stringify({ when: '2026-11-10T20:18:51.923Z', changed: { 'stages:place-dragon-rest:engine': 'Amazing!' } })}\n`);
    writeFileSync(join(d, 'lands.json'), JSON.stringify({ notes: { '2026-11-10T20:18:51.923Z': { verdict: 'liked', subject: 'land-draw', what: 'a place', en: 'Amazing!' } } }));
    writeFileSync(join(d, 'chat.json'), JSON.stringify({ rows: [{ id: 'chat:one', at: '2026-11-13T10:49:00', subject: 'land-mend-join', verdict: 'liked', what: 'a block', words: 'LIKE', tool: 'land-seam' }, { id: 'chat:two', at: '2026-10-27T00:00:00', subject: 'other', verdict: 'best', what: 'old', words: 'A', tool: 'door-3d' }] }));
    const sd = join(d, 'standards');
    mkdirSync(sd);
    return { answersDir: join(d, 'answers'), hubDir: hub, landsFile: join(d, 'lands.jsonl'), landsTable: join(d, 'lands.json'), chatFile: join(d, 'chat.json'), fitDir: join(d, 'fit'), animSet: join(d, 'no-anim'), lanes: join(d, 'no-lanes'), standardsDir: sd, ledger: join(d, 'v.jsonl'), dryRun: false };
  }

  test('reads answers from the hub directory by default', () => {
    const { answersDir, ...o } = sources();
    renameSync(answersDir, join(o.hubDir, 'answers'));
    const r = backfill({ ...defaultOptions(o.hubDir), ...o, dryRun: true });
    expect(r.hub.answers).toBe(1);
    expect(r.append.added).toContainEqual(expect.objectContaining({ id: 'hub:bridge-pick-1122:pick' }));
  });

  /** A card of a subject no table has heard of: pictures, its own option labels, one of them picked. */
  function newSubject(o: Options, id: string, subject: string, options: string[], pick: string): void {
    mkdirSync(join(o.hubDir, 'history', id), { recursive: true });
    writeFileSync(join(o.hubDir, 'history', id, 'spec.json'), JSON.stringify({ subject, cards: [{ id: 'k', kind: 'choice', img: ['/nowhere/a.png'], options }] }));
    writeFileSync(join(o.answersDir, `${id}.json`), JSON.stringify({ id, picks: { k: { pick } }, received: '2026-12-08T08:40:00' }));
  }

  test.each([
    ['C: an engraved gold ring (two lines and marks), the light runs slowly along it', 'best'],
    ['Yes, but stronger by day', 'accepted'],
    ["Keep today's zoom 12", 'rejected'],
    ['Today: a small dark plaque', 'rejected'],
    ['A: today', 'rejected'],
    ['No, another round (write what)', 'rejected'],
    ['Zoom 8, after the engine work it needs', 'accepted'],
  ])("a new subject never stops the backfill: the card's own option \"%s\" is %s", (pick, verdict) => {
    const o = sources();
    newSubject(o, 'brand-new-0812', 'never-seen-before', [pick, 'None of these'], pick);
    const r = backfill(o);
    expect(r.hub.unmapped).toEqual([]);
    const row = readLedger(o.ledger).find((x) => x.id === 'hub:brand-new-0812:k');
    expect(row).toMatchObject({ verdict, subject: 'other' });
    expect(row?.tool ?? null).toBeNull();
    expect(row?.what).toContain(pick.slice(0, 20));
  });

  test.each([
    ['target-marker-look', 'ui-hud'],
    ['gap4-day-light', 'grade-light'],
    ['gap5-gear-window', 'ui-hud'],
    ['gap7-area-title', 'ui-hud'],
    ['theme-detail-0812', 'ui-hud'],
  ])('the spec subject %s is filed under %s', (specSubject, subject) => {
    const o = sources();
    newSubject(o, 'brand-new-0812', specSubject, ['B: the second'], 'B: the second');
    backfill(o);
    expect(readLedger(o.ledger).find((x) => x.id === 'hub:brand-new-0812:k')).toMatchObject({ subject });
  });

  test("a pick that is none of the card's options is still refused, and so is a new wording on a card that scores a tool", () => {
    const o = sources();
    newSubject(o, 'brand-new-0812', 'never-seen-before', ['A: one'], 'Maybe tomorrow');
    newSubject(o, 'valley-ground-joins-0812', 'never-seen-before', ['Maybe tomorrow'], 'Maybe tomorrow');
    const r = backfill(o);
    expect(r.hub.unmapped).toHaveLength(2);
    expect(readLedger(o.ledger)).toEqual([]);
  });

  test('rows from the hub, the lands page and the chat; a free-text answer is skipped, not invented', () => {
    const o = sources();
    const r = backfill(o);
    expect(r.hub.rows).toBe(1);
    expect(r.hub.skipped).toEqual([{ id: 'hub:bridge-pick-1122:say', why: 'free text, no choice' }]);
    const rows = readLedger(o.ledger);
    expect(rows.map((x) => x.id).sort()).toEqual(['chat:one', 'chat:two', 'hub:bridge-pick-1122:pick', 'lands:2026-11-10T20-18-51-923Z:place-dragon-rest:engine']);
    const hub = rows.find((x) => x.id === 'hub:bridge-pick-1122:pick');
    expect(hub).toMatchObject({ verdict: 'best', subject: 'land-mend-join', tool: 'land-seam', words: 'good', source: 'hub' });
    expect(hub?.shown.map((s) => s.name)).toEqual(['a.png', 'b.png']);
    // the lands note carries his words and the English beside them; local time is UTC + 2 in November
    expect(rows.find((x) => x.source === 'lands')).toMatchObject({ words: 'Amazing!', words_en: 'Amazing!', at: '2026-11-10T22:18:51' });
    expect(rows.find((x) => x.id === 'chat:two')).toMatchObject({ tool: null, retired: true, was: 'door-3d' });
  });

  test.each([
    { card: 'ground-library-1130', keys: ['fam-E', 'fam-G', 'fam-F', 'fam-S', 'fam-D', 'fam-N'], pick: 'Keep only the codes I write below', why: 'a filter by the note, no verdict' },
    { card: 'ground-library-1130', keys: ['dropped'], pick: 'Bring back the codes I write below', why: 'a filter by the note, no verdict' },
    { card: 'ground-only-1130', keys: ['only'], pick: 'Reviewed, notes below', why: 'notes carry the verdict' },
    { card: 'ground-whole-1130', keys: ['whole'], pick: 'Not now', why: 'deferred' },
  ])('skips "$pick" on $card and reports "$why"', ({ card, keys, pick, why }) => {
    const o = sources();
    const specDir = join(o.hubDir, 'history', card);
    mkdirSync(specDir, { recursive: true });
    writeFileSync(join(specDir, 'spec.json'), JSON.stringify({
      cards: keys.map((id) => ({ id, img: ['/nowhere/ground.png'] })),
    }));
    writeFileSync(join(o.answersDir, `${card}.json`), JSON.stringify({
      id: card,
      picks: Object.fromEntries(keys.map((key) => [key, { pick, note: 'Owner note' }])),
      received: '2026-11-30T12:00:00',
    }));

    const r = backfill({ ...o, dryRun: true });
    expect(r.hub.skipped).toEqual([
      { id: 'hub:bridge-pick-1122:say', why: 'free text, no choice' },
      ...keys.map((key) => ({ id: `hub:${card}:${key}`, why })),
    ]);
    expect(r.hub.unmapped).toEqual([]);
    expect(r.hub.rows).toBe(1);
    expect(pickVerdict(pick, card, keys[0]!, true)).toBeNull();
    expect(() => pickVerdict(pick, 'unrelated-card', keys[0]!, false)).toThrow(UnmappedPick);
  });

  test('a rerun adds nothing and changes nothing', () => {
    const o = sources();
    backfill(o);
    const before = readFileSync(o.ledger, 'utf8');
    const again = backfill(o);
    expect(again.append.added).toEqual([]);
    expect(again.append.same).toHaveLength(4);
    expect(readFileSync(o.ledger, 'utf8')).toBe(before);
  });

  function cardsAnswer(o: Options, pick: string): void {
    const specDir = join(o.hubDir, 'history', 'wear-example-0101');
    mkdirSync(specDir, { recursive: true });
    writeFileSync(join(specDir, 'spec.json'), JSON.stringify({ cards: [{ id: 'O1', kind: 'choice' }, { id: 'O3', kind: 'choice' }, { id: 'direction', kind: 'choice', img: ['/nowhere/d.png'] }] }));
    writeFileSync(join(o.answersDir, 'wear-example-0101.json'), JSON.stringify({ id: 'wear-example-0101', picks: { direction: { pick } }, received: '2026-12-05T17:50:58' }));
  }

  test('a pick that names another card of the same spec counts as best', () => {
    const o = sources();
    cardsAnswer(o, 'O3');
    const r = backfill(o);
    expect(r.hub.unmapped).toEqual([]);
    expect(readLedger(o.ledger).find((x) => x.id === 'hub:wear-example-0101:direction')).toMatchObject({ verdict: 'best' });
  });

  test.each(['O9', 'direction'])('a pick "%s", which names no other card of its spec, is still refused', (pick) => {
    const o = sources();
    cardsAnswer(o, pick);
    expect(backfill(o).hub.unmapped).toHaveLength(1);
  });

  test('a word in no table stops it before it writes anything', () => {
    const o = sources();
    writeFileSync(join(o.answersDir, 'bridge-pick-1122.json'), JSON.stringify({ id: 'bridge-pick-1122', picks: { pick: { pick: 'Maybe tomorrow' } }, received: '2026-11-22T18:44:34' }));
    const r = backfill(o);
    expect(r.hub.unmapped).toHaveLength(1);
    expect(readLedger(o.ledger)).toEqual([]);
  });
});

describe('the committed ledger', () => {
  const rows = readLedger();

  test('every row is valid and ids are unique', () => {
    const known = new Set<string>();
    const problems: string[] = [];
    for (const r of rows) {
      for (const p of rowProblems(r, known)) problems.push(`${r.id}: ${p}`);
      known.add(r.id);
    }
    expect(problems).toEqual([]);
  });

  test('it holds the owner\'s verdicts from the hub, the lands page and the chat', () => {
    expect(rows.length).toBeGreaterThan(150);
    for (const source of ['hub', 'lands', 'chat'] as const) expect(rows.some((r) => r.source === source)).toBe(true);
  });

  test('a row is one line of the file, in the order of the writer', () => {
    const text = readFileSync(LEDGER_PATH, 'utf8');
    expect(text.trimEnd().split('\n')).toEqual(rows.map(rowLine));
  });

  test('a retired tool\'s rows say so and name it', () => {
    for (const r of rows.filter((x) => x.retired === true)) expect(r).toMatchObject({ tool: null, retired: true });
    for (const r of rows.filter((x) => x.retired === true)) expect(TOOLS[r.was as keyof typeof TOOLS].retired).toBe(true);
  });
});

describe('new hub wordings', () => {
  test.each([
    ['None of these', 'rejected'],
    ['Close - note what to change', 'rejected'],
    ['Not enough - something else is wrong (write what)', 'rejected'],
    ['Still wrong (write where)', 'rejected'],
    ['Still wrong (write which and where)', 'rejected'],
    ['Right - it is one wall now', 'accepted'],
    ['Right - swap the 96 lifted trees into the index', 'accepted'],
    ['Right - use the new cut, and make it a step of drawing every land', 'accepted'],
    ['This one', 'liked'],
    ['Good - they belong on the map', 'accepted'],
  ])('%s maps to %s', (pick, verdict) => {
    expect(pickVerdict(pick, 'example-card', 'choice', false)).toBe(verdict);
  });

  test('the combined movement pick is scoped to walk-pace-0512', () => {
    const pick = 'A as the normal movement (a light run at your pace), and C as a slower walk beside it';
    expect(pickVerdict(pick, 'walk-pace-0512', 'pace', false)).toBe('best');
    expect(() => pickVerdict(pick, 'example-card', 'pace', false)).toThrow(UnmappedPick);
  });
});

describe('pick-check CLI', () => {
  function runPickCheck(spec: object) {
    const dir = fresh();
    const path = join(dir, 'spec.json');
    writeFileSync(path, JSON.stringify(spec));
    const cli = fileURLToPath(new URL('../src/standards/pick-check-cli.ts', import.meta.url));
    const stdoutPath = join(dir, 'stdout');
    const stderrPath = join(dir, 'stderr');
    const stdout = openSync(stdoutPath, 'w');
    const stderr = openSync(stderrPath, 'w');
    try {
      const result = spawnSync(process.execPath, ['--import', 'tsx', cli, path], {
        stdio: ['ignore', stdout, stderr],
      });
      if (result.error) throw result.error;
      return { status: result.status, stdout: readFileSync(stdoutPath, 'utf8'), stderr: readFileSync(stderrPath, 'utf8') };
    } finally {
      closeSync(stdout);
      closeSync(stderr);
    }
  }

  test('passes an option that names another card of the spec', () => {
    const result = runPickCheck({
      id: 'fixture-card',
      cards: [{ id: 'O1', kind: 'choice', options: ['This one'] }, { id: 'direction', kind: 'choice', options: ['O1', 'None of these'] }],
    });
    expect(result.stdout).toContain('3 options, all mapped');
    expect(result.status).toBe(0);
  });

  test('counts mapped string and object labels and skips non-choice items', () => {
    const result = runPickCheck({
      id: 'fixture-card',
      cards: [
        { id: 'sample', kind: 'choice', options: ['A', { label: 'None of these' }] },
        { id: 'reaction', kind: 'likeno', yes: 'Use the cloud brush', no: 'Keep the rain brush' },
        { id: 'notes', kind: 'text' },
      ],
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('pick-check: 2 options, all mapped\n');
  });

  test('lists every unmapped label even on a card eligible for policy fallback', () => {
    const result = runPickCheck({
      name: 'systems-q-fixture',
      items: [{ id: 'sample', kind: 'choice', options: [
        'A', 'Use the cloud brush', { label: 'Keep the rain brush' },
      ] }],
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe([
      'UNMAPPED "Use the cloud brush" (card systems-q-fixture, key sample)',
      'UNMAPPED "Keep the rain brush" (card systems-q-fixture, key sample)',
      '',
    ].join('\n'));
  });

  test.each([
    ['ui-wear-0512', ['C', 'A + C']],
    ['ui-wear-0512-r2', ['A2', 'A2 + D']],
    ['ui-wear-0512-r3', ['D45', 'A2 + D45', 'A2 + D45 warm']],
    ['ui-wear-0512-r4', ['F1', 'F2', 'F3']],
    ['ui-wear-0512-r5', ['P1', 'P2']],
  ])('the direction picks of %s are best on their own card only', (card, picks) => {
    for (const pick of picks) {
      expect(pickVerdict(pick, card, 'direction', false)).toBe('best');
      expect(() => pickVerdict(pick, 'example-card', 'direction', false)).toThrow(UnmappedPick);
    }
  });

  test('None of these on the r5 card is rejected', () => {
    expect(pickVerdict('None of these', 'ui-wear-0512-r5', 'direction', false)).toBe('rejected');
  });
});
