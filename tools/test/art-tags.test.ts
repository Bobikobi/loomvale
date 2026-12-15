import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test } from 'vitest';

import { type Draft, DraftIndex, type DraftLine, foldIndex, parseIndex, sha256Hex } from '../src/art/drafts.js';
import { collectLine } from '../src/art/drafts.js';
import { readCutover, stalePagesOf, tagIssues, untaggedNewDrafts } from '../src/art/tags-check.js';
import { findCommand, findDrafts } from '../src/art/tags-cli.js';
import { readKitFiles, readMaps, resolveInGame, tagRecord } from '../src/art/tags-facts.js';
import { assignGroups, hamming } from '../src/art/tags-group.js';
import { buildAnimIndex, readRequired, renderAnimJson, renderAnimMd, renderSummary, takeOf } from '../src/art/tags-pages.js';
import { planTags } from '../src/art/tags-plan.js';
import { EMPTY_VOCAB, type Field, type Fixture, RULES, UNKNOWN, type Vocab, contextOf, statusOf, tagDraft, wordsOf } from '../src/art/tags.js';

const scratch = mkdtempSync(join(tmpdir(), 'art-tags-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const VOCAB: Vocab = { ...EMPTY_VOCAB, creatures: new Set(['wolf', 'crow', 'roe']), npcs: new Set(['elder']) };

let n = 0;
/** A draft as the index holds it, from the few fields a rule reads. */
function draft(f: Fixture['draft'], extra: Partial<Draft> = {}): Draft {
  n += 1;
  const id = f.id ?? n.toString(16).padStart(16, '0');
  const src = (label: string, run: string, file: string) => ({ label, spec: null, run, file, at: null, provenance: null });
  return {
    id, pool: f.pool ?? null, name: f.name, spec: null, round: null, route: null, recipe: null, model: null, model_version: null, seed: null, denoise: null,
    canvas: null, asked: null, ramps: null, prompt: null, negative: null, warnings: [], errors: [], run: null,
    files: { raw: { sha256: id.padEnd(64, '0'), bytes: 1 }, full: null, imported: null }, stored: null, review: 'unreviewed', at: null,
    sources: [src(f.label ?? 'lane', f.run ?? 'out', f.file ?? `${f.name}.png`), ...(f.extra ?? []).map((e) => src(e.label, e.run, e.file))],
    ...extra,
  };
}

const fixtureVocab = (fx: Fixture): Vocab => ({ ...VOCAB, ...fx.vocab });

describe('the rule table', () => {
  test('every rule has a must-tag and a must-not-tag fixture, and ids are unique', () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const rule of RULES) {
      expect(rule.mustTag, rule.id).toBeDefined();
      expect(rule.mustNot, rule.id).toBeDefined();
      expect(Object.keys(rule.mustTag.expect).length, `${rule.id} must-tag expects something`).toBeGreaterThan(0);
    }
  });

  for (const rule of RULES) {
    test(`${rule.id}: tags its must-tag fixture and leaves its must-not-tag fixture alone`, () => {
      const yes = rule.mustTag;
      const evidences = rule.apply(contextOf(draft(yes.draft), fixtureVocab(yes)));
      expect(evidences.length, 'must-tag gives evidence').toBeGreaterThan(0);
      for (const [field, value] of Object.entries(yes.expect) as [Field, string][]) expect(evidences.map((e) => e[field]), `${rule.id} ${field}`).toContain(value);
      const no = rule.mustNot;
      const none = rule.apply(contextOf(draft(no.draft), fixtureVocab(no)));
      expect(none, 'must-not gives no evidence').toEqual([]);
    });

    test(`${rule.id}: alone, the table's decision for the must-tag fixture is the fixture's`, () => {
      const yes = rule.mustTag;
      const t = tagDraft(draft(yes.draft), fixtureVocab(yes), [rule]);
      for (const [field, value] of Object.entries(yes.expect) as [Field, string][]) expect(t[field]).toBe(value);
    });
  }
});

describe('reading names', () => {
  test('words drop digits and extensions and compounds keep their meaning', () => {
    expect(wordsOf('hit_heavy-left', 'walk-front2.png')).toEqual(['hitheavy', 'left', 'walk', 'front']);
  });

  test('a prop that shares a word is not a pose: fish alone, front alone, a race alone stay unknown', () => {
    for (const name of ['fish_dried', 'door_front', 'elf-plants-00', 'human_city', 'walk']) {
      const t = tagDraft(draft({ name, run: 'props' }), VOCAB);
      expect([t.subject, t.verb, t.view], name).toEqual([UNKNOWN, UNKNOWN, UNKNOWN]);
    }
  });

  test('a clip name gives body, verb and view; left is the side view', () => {
    const t = tagDraft(draft({ name: 'p03', run: 'throw-human-left-s2' }), VOCAB);
    expect([t.subject, t.verb, t.view]).toEqual(['human', 'throw', 'side']);
  });

  test('b<race> is the B base body of the race, an unconfirmed letter prefix is not an alias', () => {
    expect(tagDraft(draft({ name: 'contact', run: 'belf-run-left-1' }), VOCAB).subject).toBe('elf');
    expect(tagDraft(draft({ name: 'contact', run: 'ddie-back-1' }), VOCAB).subject).toBe(UNKNOWN);
    expect(tagDraft(draft({ name: 'contact', run: 'ddie-back-1' }), VOCAB).verb).toBe(UNKNOWN);
  });

  test('two bodies in one source is a conflict, not a pick', () => {
    expect(tagDraft(draft({ name: 'human-elf-walk-front' }), VOCAB).subject).toBe(UNKNOWN);
  });

  test('sources that disagree leave the field unknown; a source that knows nothing does not veto', () => {
    const conflict = draft({ name: 'f0', run: 'walk-front', extra: [{ label: 'lane', run: 'walk-back', file: 'f0.png' }] });
    expect(tagDraft(conflict, VOCAB).view).toBe(UNKNOWN);
    const quiet = draft({ name: 'f0', run: 'walk-front', extra: [{ label: 'lane', run: 'out_1', file: 'p03.png' }] });
    expect(tagDraft(quiet, VOCAB).view).toBe('front');
  });

  test('a stronger tier beats a weaker one: the codex up/down words beat left/right', () => {
    const t = tagDraft(draft({ name: 'walk_up-left_01_id', label: 'codex-rich-opening' }), VOCAB);
    expect([t.verb, t.view]).toEqual(['walk', 'three-quarter']);
  });

  test('provenance and prompts are never read', () => {
    const d = draft({ name: 'p05', run: 'out' });
    d.sources[0]!.provenance = 'PixelLab, animate from the human walk stance, elf run front';
    d.prompt = 'an elf walking, front view';
    const t = tagDraft(d, VOCAB);
    expect([t.subject, t.verb, t.view]).toEqual([UNKNOWN, UNKNOWN, UNKNOWN]);
  });

  test('an exact object name is an object, still, no view; a name that only starts with it is not', () => {
    const v: Vocab = { ...VOCAB, objects: new Map([['tree_oak', 'core/props/tree_oak']]) };
    expect(tagDraft(draft({ name: 'tree_oak-3' }), v)).toMatchObject({ subject: 'core/props/tree_oak', verb: 'still', view: 'none' });
    expect(tagDraft(draft({ name: 'tree_oak_big' }), v).subject).toBe(UNKNOWN);
  });
});

describe('status', () => {
  test('in-game beats review beats candidate beats untagged', () => {
    const base = { review: 'unreviewed' as const, in_game: undefined, subject: undefined, verb: undefined, view: undefined };
    expect(statusOf({ ...base })).toBe('untagged');
    expect(statusOf({ ...base, verb: 'walk' })).toBe('candidate');
    expect(statusOf({ ...base, verb: 'walk', review: 'keep' })).toBe('keep');
    expect(statusOf({ ...base, review: 'archive', in_game: ['content/kit/core/x.png'] })).toBe('in-game');
  });
});

describe('the plan and the index', () => {
  const lines = (): DraftLine[] => [
    draft({ name: 'walk-front-f1', run: 'human', id: 'a'.repeat(16) }),
    draft({ name: 'p03', run: 'throw-elf-back-s1', id: 'b'.repeat(16) }, { review: 'keep', review_by: 'owner', review_note: 'the good one' }),
    draft({ name: 'p05', run: 'out', id: 'c'.repeat(16) }),
  ];

  function indexFile(content: DraftLine[]): string {
    mkdirSync(scratch, { recursive: true });
    const path = join(scratch, `index-${(n += 1)}.jsonl`);
    writeFileSync(path, content.map((l) => JSON.stringify(l)).join('\n') + '\n');
    return path;
  }

  test('an owner review survives tagging: review, review_by and review_note are untouched and never in an amendment', () => {
    const path = indexFile(lines());
    const index = DraftIndex.open(path);
    const plan = planTags({ drafts: index.live(), vocab: VOCAB, hashes: new Map() });
    expect(plan.amendments.length).toBe(2);
    for (const a of plan.amendments) {
      expect(Object.keys(a).filter((k) => k.startsWith('review'))).toEqual([]);
      expect(a.tag_by).toBe('code');
      index.amend(a);
    }
    const kept = DraftIndex.open(path).drafts.get('b'.repeat(16))!;
    expect(kept).toMatchObject({ review: 'keep', review_by: 'owner', review_note: 'the good one', subject: 'elf', verb: 'throw', view: 'back', tag_by: 'code' });
    expect(readFileSync(path, 'utf8').split('\n').filter((l) => l.includes('"amend":true')).every((l) => !l.includes('review'))).toBe(true);
  });

  test('a second run adds nothing, and the file only grew at its end', () => {
    const path = indexFile(lines());
    const before = readFileSync(path, 'utf8');
    const index = DraftIndex.open(path);
    for (const a of planTags({ drafts: index.live(), vocab: VOCAB, hashes: new Map() }).amendments) index.amend(a);
    const after = readFileSync(path, 'utf8');
    expect(after.startsWith(before)).toBe(true);
    const again = DraftIndex.open(path);
    expect(planTags({ drafts: again.live(), vocab: VOCAB, hashes: new Map() }).amendments).toEqual([]);
    expect(after.length).toBeGreaterThan(before.length);
  });

  test('unknown is never written: a draft the rules know nothing about gets no line', () => {
    const plan = planTags({ drafts: [draft({ name: 'p05', run: 'out' })], vocab: VOCAB, hashes: new Map() });
    expect(plan.amendments).toEqual([]);
  });

  test("a tag a person gave (tag_by push) is not overwritten", () => {
    const d = draft({ name: 'walk-front-f1', run: 'human' }, { subject: 'skeleton', verb: 'walk', view: 'front', tag_by: 'push' });
    expect(planTags({ drafts: [d], vocab: VOCAB, hashes: new Map() }).amendments).toEqual([]);
  });

  test('in_game is written from the vocabulary and is the same on a second run', () => {
    const d = draft({ name: 'f07', run: 'out', id: 'd'.repeat(16) });
    const vocab: Vocab = { ...VOCAB, inGame: new Map([[d.id, ['content/kit/core/creatures/wolf_idle_left.png']]]) };
    const first = planTags({ drafts: [d], vocab, hashes: new Map() });
    expect(first.amendments).toEqual([{ id: d.id, amend: true, in_game: ['content/kit/core/creatures/wolf_idle_left.png'] }]);
    const next = { ...d, in_game: ['content/kit/core/creatures/wolf_idle_left.png'] };
    expect(planTags({ drafts: [next], vocab, hashes: new Map() }).amendments).toEqual([]);
  });

  test('tags written by code are in AMENDABLE: folded back they read as the fields', () => {
    const id = 'e'.repeat(16);
    const first = draft({ name: 'x', id });
    const folded = foldIndex(parseIndex([JSON.stringify(first), JSON.stringify({ id, amend: true, subject: 'wolf', verb: 'bite', view: 'side', in_game: ['a.png'], group: id, phash: '0'.repeat(16), tag_by: 'code' })].join('\n')));
    expect(folded.get(id)).toMatchObject({ subject: 'wolf', verb: 'bite', view: 'side', in_game: ['a.png'], group: id, tag_by: 'code' });
  });
});

describe('the manager rules', () => {
  const T793 = 'anim-routes creature clips trial 793';
  const vocabWith = (maps: [string, { rule: string; subject?: string; verb?: string; view?: string }][]): Vocab => ({ ...VOCAB, maps: new Map(maps) });

  test('a label row stamps manager-rule and the rule id, and never touches a review', () => {
    const d = draft({ name: 'f01', label: T793, run: 'R2-wolf-bite15' }, { review: 'keep', review_by: 'owner', review_note: 'the good one' });
    const [a] = planTags({ drafts: [d], vocab: VOCAB, hashes: new Map() }).amendments;
    expect(a).toMatchObject({ id: d.id, tag_by: 'manager-rule', subject: 'wolf', view: 'side' });
    expect(String(a!.tag_rule).split(',')).toContain('793-wolf-run');
    expect(Object.keys(a!).filter((k) => k.startsWith('review'))).toEqual([]);
  });

  test('an id map fills the fields it names and leaves the others unknown', () => {
    const d = draft({ name: 'zz', label: 'some-lane', run: 'r' });
    const vocab = vocabWith([[d.id, { rule: 'lane-map', subject: 'human', verb: 'fell' }]]);
    const [a] = planTags({ drafts: [d], vocab, hashes: new Map() }).amendments;
    expect(a).toMatchObject({ subject: 'human', verb: 'fell', tag_by: 'manager-rule', tag_rule: 'lane-map' });
    expect(a).not.toHaveProperty('view');
  });

  test('a second run adds nothing and a person\'s tag (push) is left alone', () => {
    const d = draft({ name: 'zz', label: 'some-lane', run: 'r' });
    const vocab = vocabWith([[d.id, { rule: 'lane-map', subject: 'human', verb: 'fell', view: 'side' }]]);
    const first = planTags({ drafts: [d], vocab, hashes: new Map() }).amendments;
    const { id: _id, amend: _amend, ...fields } = first[0]!;
    expect(planTags({ drafts: [{ ...d, ...fields } as Draft], vocab, hashes: new Map() }).amendments).toEqual([]);
    const pushed = { ...d, subject: 'elf', verb: 'fell', view: 'side', tag_by: 'push' as const };
    expect(planTags({ drafts: [pushed], vocab, hashes: new Map() }).amendments).toEqual([]);
  });

  test('readMaps reads each file and treats an empty part of the key as unknown', () => {
    const root = join(scratch, `root-${(n += 1)}`);
    mkdirSync(join(root, 'tools/art/tags-maps'), { recursive: true });
    writeFileSync(join(root, 'tools', 'art', 'tags-maps', 'm.json'), JSON.stringify({ rule: 'm', tags: { 'human|fell|side': ['a1'], '|still|': ['b2'] } }));
    const maps = readMaps(root);
    expect(maps.get('a1')).toEqual({ rule: 'm', subject: 'human', verb: 'fell', view: 'side' });
    expect(maps.get('b2')).toEqual({ rule: 'm', verb: 'still' });
  });

  test('the figure-moves contacts map reads each lane job name as a clip, once, and leaves the shared stance frames without a verb', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const doc = JSON.parse(readFileSync(join(root, 'tools/art/tags-maps/figure-moves-contacts.json'), 'utf8')) as { rule: string; tags: Record<string, string[]>; shared_frames: Record<string, string[]> };
    expect(doc.rule).toBe('figure-moves-contacts');
    const ids = Object.values(doc.tags).flat();
    expect(ids.length).toBe(76);
    expect(new Set(ids).size).toBe(ids.length);
    for (const key of Object.keys(doc.tags)) {
      const [subject, verb, view] = key.split('|');
      expect(['human', 'elf']).toContain(subject);
      expect(verb).toMatch(/^[a-z_]+$/);
      expect(['front', 'back', 'side', '']).toContain(view);
    }
    const maps = readMaps(root);
    for (const id of ids) expect(maps.get(id)?.rule, id).toBe('figure-moves-contacts');
    const shared = Object.keys(doc.shared_frames);
    expect(shared.length).toBe(12);
    for (const id of shared) {
      expect(maps.get(id)?.verb, id).toBeUndefined();
      expect(doc.shared_frames[id]!.length, id).toBeGreaterThan(1);
    }
  });
});

describe('the valley verbs read from VALLEY_GAPS.md', () => {
  const md = [
    '| B4 | Figure verbs the route needs and no clip exists for: kindle (and feed), craft, talk | 3 verbs x 3 views |',
    '| B7 | An animal that grazes: | Alert 2 kinds x 3 views = 6; run 1 kind (hare) x 3 = 3; flee 1 kind (crow: it flies) x 3 = 3; sleep 1 kind (wolf) x 1 view = 1. 13 sheets |',
  ].join('\n');
  const rows = readRequired(md, ['human', 'elf'], ['wolf', 'hare', 'crow']);

  test('B4 gives its verbs once each for every race, a parenthesis being a note', () => {
    expect(rows.filter((r) => r.gap === 'B4').map((r) => `${r.body}:${r.verb}`)).toEqual(['human:kindle', 'elf:kindle', 'human:craft', 'elf:craft', 'human:talk', 'elf:talk']);
  });

  test('B7 gives the kinds a parenthesis names, else every creature, with the views asked', () => {
    expect(rows.filter((r) => r.verb === 'run').map((r) => r.body)).toEqual(['hare']);
    expect(rows.filter((r) => r.verb === 'flee').map((r) => r.body)).toEqual(['crow']);
    expect(rows.filter((r) => r.verb === 'alert').length).toBe(3);
    expect(rows.find((r) => r.verb === 'sleep')).toMatchObject({ body: 'wolf', views: 1 });
  });

  test('a page without the rows gives nothing', () => {
    expect(readRequired('# nothing here', ['human'], ['wolf'])).toEqual([]);
  });
});

describe('groups', () => {
  test('hamming counts differing bits', () => {
    expect(hamming('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hamming('0000000000000003', '0000000000000000')).toBe(2);
  });

  test('a take joins the first member within the bits; chaining is not allowed', () => {
    const c = (id: string, hash: string) => ({ id, key: 'k', hash });
    const groups = assignGroups([c('01', '0000000000000000'), c('02', '0000000000000003'), c('03', '000000000000000f')], new Map(), 2);
    // 02 is 2 bits from 01 and joins it; 03 is 4 bits from 01 (the first member) though 2 from 02, so it starts its own group
    expect([groups.get('01'), groups.get('02'), groups.get('03')]).toEqual(['01', '01', '03']);
  });

  test('different keys never meet, and an existing group takes a late arrival', () => {
    const groups = assignGroups([{ id: '09', key: 'a', hash: '0000000000000000' }, { id: '0a', key: 'b', hash: '0000000000000000' }], new Map([['a', [{ id: '01', hash: '0000000000000001' }]]]), 2);
    expect([groups.get('09'), groups.get('0a')]).toEqual(['01', '0a']);
  });
});

describe('find', () => {
  const drafts = [
    draft({ name: 'a', id: '1'.repeat(16) }, { subject: 'elf', verb: 'idle', view: 'front', review: 'keep', group: '1'.repeat(16), in_game: ['content/kit/core/chars/elf_idle_front.png'] }),
    draft({ name: 'b', id: '2'.repeat(16) }, { subject: 'elf', verb: 'idle', view: 'front' }),
    draft({ name: 'c', id: '3'.repeat(16) }, { subject: 'elf', verb: 'walk', view: 'back' }),
    draft({ name: 'd', id: '4'.repeat(16) }),
  ];

  test('filters by subject, verb, view and status', () => {
    expect(findDrafts(drafts, { subject: 'elf', verb: 'idle', view: 'front' }).map((f) => f.id)).toEqual(['1'.repeat(16), '2'.repeat(16)]);
    expect(findDrafts(drafts, { status: 'candidate' }).map((f) => f.id)).toEqual(['2'.repeat(16), '3'.repeat(16)]);
    expect(findDrafts(drafts, { status: 'in-game' })[0]).toMatchObject({ kit: 'content/kit/core/chars/elf_idle_front.png', group: '1'.repeat(16) });
    expect(findDrafts(drafts, { status: 'untagged' }).map((f) => f.id)).toEqual(['4'.repeat(16)]);
  });

  test('the command prints the columns and the count, as JSON on request', () => {
    const path = join(scratch, `find-${(n += 1)}.jsonl`);
    writeFileSync(path, drafts.map((d) => JSON.stringify(d)).join('\n') + '\n');
    process.env['ART_DRAFTS_INDEX'] = path;
    try {
      const out: string[] = [];
      findCommand(['--subject', 'elf', '--verb', 'idle'], (t) => out.push(t));
      expect(out.join('\n')).toContain('2 drafts');
      const json: string[] = [];
      findCommand(['--subject', 'elf', '--json'], (t) => json.push(t));
      expect((JSON.parse(json.join('\n')) as unknown[]).length).toBe(3);
    } finally {
      delete process.env['ART_DRAFTS_INDEX'];
    }
  });

  test('a query over a large index is fast', () => {
    const many = Array.from({ length: 30000 }, (_, i) => draft({ name: `n${i}`, id: i.toString(16).padStart(16, '0') }, i % 3 === 0 ? { subject: 'elf', verb: 'idle', view: 'front' } : {}));
    const t = Date.now();
    expect(findDrafts(many, { subject: 'elf', verb: 'idle', view: 'front' }).length).toBe(10000);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe('the in-game resolver', () => {
  test('a kit picture with a draft\'s bytes, a manifest line naming the draft, and a pack frame each resolve; a sprite with none is listed', () => {
    const root = mkdtempSync(join(scratch, 'repo-'));
    mkdirSync(join(root, 'content/kit/core/props'), { recursive: true });
    mkdirSync(join(root, 'content/kit/core/creatures'), { recursive: true });
    mkdirSync(join(root, 'tools/kit-gen'), { recursive: true });
    const png = (seed: number): Buffer => {
      const p = new PNG({ width: 2, height: 2 });
      p.data.fill(seed);
      return PNG.sync.write(p);
    };
    writeFileSync(join(root, 'content/kit/core/props/rock.png'), png(7));
    writeFileSync(join(root, 'content/kit/core/props/bush.png'), png(9));
    writeFileSync(join(root, 'content/kit/core/props/lost.png'), png(11));
    writeFileSync(join(root, 'content/kit/core/creatures/wolf_idle_left.png'), png(13));
    const byBytes = draft({ name: 'rock' }, {});
    byBytes.files.raw = { sha256: sha256Hex(png(7)), bytes: 1 };
    byBytes.id = byBytes.files.raw.sha256.slice(0, 16);
    const byManifest = draft({ name: 'bush', id: '0123456789abcdef' });
    const byPack = draft({ name: 'f07', id: 'fedcba9876543210' });
    writeFileSync(join(root, 'tools/kit-gen/m.jsonl'), `{"sprite":"props/other"}\n{"sprite":"props/bush","draft":"0123456789abcdef"}\n`);
    writeFileSync(join(root, 'content/kit/core/kit.json'), JSON.stringify({ kit: { sprites: {
      'props/rock': { file: 'props/rock.png', density: 4 },
      'props/bush': { file: 'props/bush.png', density: 4, source: { manifest: 'tools/kit-gen/m.jsonl:2' } },
      'props/lost': { file: 'props/lost.png', density: 4 },
      'creatures/wolf_idle_left': { file: 'creatures/wolf_idle_left.png', density: 4, creature_clip: { creature: 'core/wolf', view: 'left', verb: 'idle' } },
    } } }));
    expect(readKitFiles(root).length).toBe(4);
    const packs = new Map([['wolf', { creature: 'wolf', clips: [{ view: 'left', verb: 'idle', frames: ['fedcba9876543210'] }] }]]);
    const r = resolveInGame([byBytes, byManifest, byPack], root, packs);
    expect(r.byDraft.get(byBytes.id)).toEqual(['content/kit/core/props/rock.png']);
    expect(r.byDraft.get('0123456789abcdef')).toEqual(['content/kit/core/props/bush.png']);
    expect(r.byDraft.get('fedcba9876543210')).toEqual(['content/kit/core/creatures/wolf_idle_left.png']);
    expect(r.unresolved.map((u) => u.id)).toEqual(['props/lost']);
  });
});

describe('entering tagged', () => {
  test('a draft pushed with explicit tags records them, tag_by push; the rules fill the rest', () => {
    const d = draft({ name: 'p03', run: 'carry-human-left-s2' });
    tagRecord(d, { verb: 'carry' }, scratch); // given: the verb; read by the rules: human, side
    expect([d.subject, d.verb, d.view, d.tag_by]).toEqual(['human', 'carry', 'side', 'push']);
    const e = draft({ name: 'f00', run: 'frames' });
    tagRecord(e, { subject: 'elf', verb: 'idle', view: 'front' }, scratch);
    expect([e.subject, e.verb, e.view, e.tag_by]).toEqual(['elf', 'idle', 'front', 'push']);
  });

  test('a bad view is refused', () => {
    expect(() => tagRecord(draft({ name: 'x' }), { view: 'sideways' }, scratch)).toThrow(/--view must be one of/);
  });

  test('a manifest line with tags becomes a draft with them (kit:gen\'s write path)', () => {
    const dir = mkdtempSync(join(scratch, 'run-'));
    mkdirSync(join(dir, 'raw'), { recursive: true });
    const p = new PNG({ width: 2, height: 2 });
    p.data.fill(3);
    writeFileSync(join(dir, 'raw/rock.png'), PNG.sync.write(p));
    const c = collectLine(dir, { name: 'rock', raw: 'raw/rock.png', out: null, subject: 'rock_big', verb: 'still', view: 'none' }, { label: 'lane' });
    expect(c?.record).toMatchObject({ subject: 'rock_big', verb: 'still', view: 'none', tag_by: 'push' });
  });
});

describe('the pages', () => {
  const rows = [
    { id: 'core/elf:idle:front', kind: 'figure clip', state: 'drawn clip', frames: 9, sheet: 'content/kit/core/chars/elf_idle_front.png' },
    { id: 'core/elf:idle:back', kind: 'figure clip', state: 'code-drawn', frames: null, sheet: null },
    { id: 'core/elf:idle:left', kind: 'figure clip', state: 'code-drawn', frames: null, sheet: null },
    { id: 'core/wolf:walk:left', kind: 'creature clip', state: 'drawn clip', frames: 8, sheet: 'content/kit/core/creatures/wolf_walk_left.png' },
  ];
  const drafts = [
    draft({ name: 'a', id: '1'.repeat(16), run: 'r1' }, { subject: 'elf', verb: 'idle', view: 'back', group: '1'.repeat(16) }),
    draft({ name: 'b', id: '2'.repeat(16), run: 'r1' }, { subject: 'elf', verb: 'idle', view: 'back', group: '1'.repeat(16) }),
    draft({ name: 'c', id: '3'.repeat(16), run: 'r2' }, { subject: 'elf', verb: 'idle', view: 'back', group: '3'.repeat(16) }),
    draft({ name: 'd', id: '4'.repeat(16) }, { subject: 'elf', verb: 'chop', view: 'front' }),
    draft({ name: 'e', id: '5'.repeat(16) }),
  ];

  test('cells are in game, draft only or missing; a take is one run folder of one label', () => {
    const idx = buildAnimIndex(drafts, rows);
    const elf = idx.bodies.find((b) => b.id === 'elf')!;
    const cell = (verb: string, view: string) => elf.cells.find((c) => c.verb === verb && c.view === view)!;
    expect(cell('idle', 'front')).toMatchObject({ state: 'in game', frames: 9, asked: true });
    expect(cell('idle', 'back')).toMatchObject({ state: 'draft only', takes: 2, groups: ['1'.repeat(16), '3'.repeat(16)], asked: true });
    expect(cell('idle', 'side')).toMatchObject({ state: 'missing', asked: true });
    expect(cell('chop', 'front')).toMatchObject({ state: 'draft only', takes: 1, asked: false });
    expect(takeOf(drafts[0]!)).toBe('lane|r1');
    expect(idx.totals).toMatchObject({ 'in game': 2, askedMissing: 1 });
    expect(idx.bodies.map((b) => b.id)).toEqual(['elf', 'wolf']);
  });

  test('the pages name the missing view and carry the TODO line for VALLEY_GAPS.md', () => {
    const md = renderAnimMd(buildAnimIndex(drafts, rows));
    expect(md).toContain('## elf (race)');
    expect(md).toContain('**missing**');
    expect(md).toMatch(/names no required verbs .*VALLEY_GAPS|VALLEY_GAPS\.md.* names no required verbs/);
    expect(renderAnimMd(buildAnimIndex(drafts, rows, "| B4 | x | no clip exists for: kindle, craft | 2 verbs |"))).toContain("Required verbs, read from");
    expect(JSON.parse(renderAnimJson(buildAnimIndex(drafts, rows))).totals.cells).toBeGreaterThan(0);
    expect(renderSummary(drafts)).toContain('Leftovers');
  });

  test('a bird run sheet fills its flee requirement while an undrawn view stays open', () => {
    const birds = [
      { id: 'core/crow:run:front', kind: 'creature clip', state: 'drawn clip', frames: 6, sheet: 'content/kit/core/creatures/crow_run_front.png' },
      { id: 'core/crow:run:back', kind: 'creature clip', state: 'code-drawn', frames: null, sheet: null },
    ];
    const index = buildAnimIndex([], birds, '| B7 | Birds | flee 1 kind (crow) x 3 views |');
    expect(index.required).toEqual([{ gap: 'B7', body: 'crow', verb: 'flee', views: 3, inGame: 1, draftOnly: 0 }]);
  });

  test('a bird flee clip, if one is ever drawn, is counted with its run sheets', () => {
    const birds = [
      { id: 'core/crow:run:front', kind: 'creature clip', state: 'drawn clip', frames: 6, sheet: 'content/kit/core/creatures/crow_run_front.png' },
      { id: 'core/crow:flee:back', kind: 'creature clip', state: 'drawn clip', frames: 4, sheet: 'content/kit/core/creatures/crow_flee_back.png' },
    ];
    const index = buildAnimIndex([], birds, '| B7 | Birds | flee 1 kind (crow) x 3 views |');
    expect(index.required[0]!.inGame).toBe(2);
  });

  test('generating twice gives the same bytes, with no thumbnails folder and no clock', () => {
    const a = [renderAnimMd(buildAnimIndex(drafts, rows)), renderAnimJson(buildAnimIndex(drafts, rows)), renderSummary(drafts)];
    const b = [renderAnimMd(buildAnimIndex([...drafts].reverse(), rows)), renderAnimJson(buildAnimIndex([...drafts].reverse(), rows)), renderSummary([...drafts].reverse())];
    expect(b).toEqual(a);
  });

  test('the freshness check: a page that is not what the repo makes is stale, and writing it makes it fresh', () => {
    const root = mkdtempSync(join(scratch, 'pages-'));
    mkdirSync(join(root, 'docs/art'), { recursive: true });
    expect(stalePagesOf(drafts, root).sort()).toEqual(['docs/art/ANIM_INDEX.json', 'docs/art/ANIM_INDEX.md', 'docs/art/DRAFTS_SUMMARY.md']);
    const idx = buildAnimIndex(drafts, []);
    writeFileSync(join(root, 'docs/art/ANIM_INDEX.md'), renderAnimMd(idx));
    writeFileSync(join(root, 'docs/art/ANIM_INDEX.json'), renderAnimJson(idx));
    writeFileSync(join(root, 'docs/art/DRAFTS_SUMMARY.md'), renderSummary(drafts));
    expect(stalePagesOf(drafts, root)).toEqual([]);
    writeFileSync(join(root, 'docs/art/DRAFTS_SUMMARY.md'), 'old');
    expect(stalePagesOf(drafts, root)).toEqual(['docs/art/DRAFTS_SUMMARY.md']);
  });
});

describe('the entry check of pnpm check', () => {
  function repo(first: Draft[], later: Draft[], cutover: number): { root: string; path: string } {
    const root = mkdtempSync(join(scratch, 'entry-'));
    mkdirSync(join(root, 'tools/kit-gen'), { recursive: true });
    mkdirSync(join(root, 'tools/art'), { recursive: true });
    mkdirSync(join(root, 'docs/art'), { recursive: true });
    const path = join(root, 'tools/kit-gen/drafts.jsonl');
    writeFileSync(path, [...first, ...later].map((d) => JSON.stringify(d)).join('\n') + '\n');
    writeFileSync(join(root, 'tools/art/tags-cutover.json'), JSON.stringify({ drafts: cutover }));
    const live = DraftIndex.open(path).live();
    const idx = buildAnimIndex(live, []);
    writeFileSync(join(root, 'docs/art/ANIM_INDEX.md'), renderAnimMd(idx));
    writeFileSync(join(root, 'docs/art/ANIM_INDEX.json'), renderAnimJson(idx));
    writeFileSync(join(root, 'docs/art/DRAFTS_SUMMARY.md'), renderSummary(live));
    return { root, path };
  }

  test('fires for a draft added after the cutover with no tags, is silent for an existing draft and a tagged new one', () => {
    const old = draft({ name: 'p05', run: 'out' });
    const tagged = draft({ name: 'x1' }, { subject: 'wolf', verb: 'bite', view: 'side' });
    const bare = draft({ name: 'p09', run: 'out' });
    const { root, path } = repo([old], [tagged, bare], 1);
    const issues = tagIssues(root, path);
    expect(issues.map((i) => i.where)).toEqual([bare.id]);
    expect(issues[0]).toMatchObject({ level: 'warning' });
    expect(untaggedNewDrafts(DraftIndex.open(path), 1).map((u) => u.draft.id)).toEqual([bare.id]);
    expect(tagIssues(repo([old], [tagged], 1).root, undefined)).toEqual([]);
  });

  test('says stale for a page that is not fresh, and nothing when there is no index', () => {
    const { root, path } = repo([draft({ name: 'a' })], [], 1);
    writeFileSync(join(root, 'docs/art/DRAFTS_SUMMARY.md'), 'old');
    expect(tagIssues(root, path).map((i) => i.file)).toEqual(['docs/art/DRAFTS_SUMMARY.md']);
    expect(tagIssues(join(scratch, 'nowhere'))).toEqual([]);
  });
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
describe('the real repo', () => {
  test('the cutover marker is committed and readable, so the entry check is live', () => {
    expect(readCutover(root)).not.toBeNull();
  });

  test('its committed pages are fresh against its index', () => {
    if (!existsSync(join(root, 'docs/art/ANIM_INDEX.md'))) return; // before the first generation
    const live = DraftIndex.open().live();
    expect(stalePagesOf(live, root)).toEqual([]);
  });
});
