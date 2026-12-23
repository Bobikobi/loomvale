import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { type Draft, DraftIndex, type Gh, foldIndex, isRemoved } from '../src/art/drafts.js';
import { type ListRow, coldCopy, deleteFromStore, parseList, rowsThatFail } from '../src/art/prune-apply.js';
import { readCloses, scanUses } from '../src/art/prune-cli.js';
import { type Choice, type PickClose, type PruneInput, planPrune, protectedBy, sampleFor } from '../src/art/prune.js';

const scratch = mkdtempSync(join(tmpdir(), 'art-prune-test-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const NOW = new Date('2026-11-22T12:00:00Z');

function draft(seed: string, over: Partial<Draft> = {}): Draft {
  const h = sha(seed);
  return {
    id: h.slice(0, 16), pool: null, name: seed, spec: null, round: null, route: 'codex', recipe: 'codex', model: null, model_version: null, seed: null,
    denoise: null, canvas: [64, 64], asked: [64, 64], ramps: null, prompt: 'p', negative: null, warnings: [], errors: [], run: null,
    files: { raw: { sha256: h, bytes: 100 }, full: null, imported: null },
    stored: { repo: 'x/y', tag: 'run-20261001-aaaaaa', assets: { raw: `${h.slice(0, 16)}.png` } },
    review: 'unreviewed', at: '2026-10-25T10:00:00.000Z',
    sources: [{ label: 'a-wave', spec: null, run: 'run-1', file: `${seed}.png`, at: '2026-10-25T10:00:00.000Z', provenance: null }],
    ...over,
  };
}

function input(drafts: Draft[], over: Partial<PruneInput> = {}): PruneInput {
  return {
    drafts, owner: new Map<string, Choice>(), uses: new Map(), closes: [], hubOk: () => true, retired: [], nameHits: () => [], present: null,
    objects: new Set(), now: NOW, ...over,
  };
}

const removedIds = (p: ReturnType<typeof planPrune>, rule: string): string[] => p.remove.filter((v) => v.rule === rule).map((v) => v.id);

describe('R1 owner-archive', () => {
  test('the owner\'s page archive is removed; an agent\'s archive is not', () => {
    const mine = draft('mine');
    const agents = draft('agents', { review: 'archive', review_by: 'claude-sonnet-5-5 (agent suggestion)' });
    const plan = planPrune(input([mine, agents], { owner: new Map([[mine.id, { review: 'archive', at: '2026-11-02T09:00:00Z' }]]) }));
    expect(removedIds(plan, 'R1')).toEqual([mine.id]);
  });
  test('an index review archive stamped by the owner is removed, unless the page changed his mind', () => {
    const a = draft('a', { review: 'archive', review_by: 'owner' });
    const b = draft('b', { review: 'archive', review_by: 'elad' });
    const plan = planPrune(input([a, b], { owner: new Map([[b.id, { review: 'unreviewed', at: '2026-11-03T09:00:00Z' }]]) }));
    expect(removedIds(plan, 'R1')).toEqual([a.id]);
  });
  test('kept: archived on the page but reviewed keep in the index, or used by a file, or a wrong draw kept for another role', () => {
    const keep = draft('keep', { review: 'keep' });
    const used = draft('used');
    const wrong = draft('wrong', { review: 'archive', review_by: 'owner', looks_like: 'a cutting board' });
    const archive: Choice = { review: 'archive', at: '2026-11-02T09:00:00Z' };
    const plan = planPrune(input([keep, used, wrong], { owner: new Map([[keep.id, archive], [used.id, archive]]), uses: new Map([[used.id, ['content/kit/core/props/x.png']]]) }));
    expect(plan.remove).toEqual([]);
    expect(plan.held.map((h) => h.by)).toEqual(expect.arrayContaining(['reviewed keep', 'used by content/kit/core/props/x.png', 'a wrong draw kept for another role']));
  });
  test('the owner\'s page keep beats an index archive', () => {
    const d = draft('d', { review: 'archive', review_by: 'owner' });
    expect(planPrune(input([d], { owner: new Map([[d.id, { review: 'keep', at: '2026-11-03T09:00:00Z' }]]) })).remove).toEqual([]);
  });
  test('an archived object with no kept draft and no sprite is the doubtful one', () => {
    const lonely = draft('lonely_thing');
    const homed = draft('homed_thing');
    const twin = draft('twin', { name: 'homed_thing_keep', review: 'keep' });
    void twin;
    const archive: Choice = { review: 'archive', at: '2026-11-02T09:00:00Z' };
    const plan = planPrune(input([lonely, homed], { owner: new Map([[lonely.id, archive], [homed.id, archive]]), objects: new Set(['homed_thing']) }));
    const by = new Map(plan.remove.map((v) => [v.id, v.sure]));
    expect(by.get(lonely.id)).toBeLessThan(by.get(homed.id)!);
  });
});

describe('R2 pick-lost', () => {
  const close: PickClose = {
    id: 'trial', closed: '2026-11-22', decision: 'x', hub: 'trial',
    lost: [{ label: 'trial', run: '^R1-walk(8|15)$' }],
    scratch: [{ label: 'trial', run: '^(frames|walk8)$' }],
    keep: [{ label: 'trial', run: '(bite|R2b)' }],
  };
  const src = (run: string, label = 'trial'): Draft['sources'][number] => ({ label, spec: null, run, file: 'f.png', at: null, provenance: null });
  test('a draft whose only homes are lost options (and the trial\'s working folders) is removed, even when young', () => {
    const lost = draft('lost', { at: '2026-11-21T00:00:00Z', sources: [src('R1-walk8'), src('walk8')] });
    expect(removedIds(planPrune(input([lost], { closes: [close], now: new Date('2026-11-22T12:00:00Z') })), 'R2')).toEqual([lost.id]);
  });
  test('kept: a frame the winner also holds, a bite, or an option of another pick', () => {
    const shared = draft('shared', { sources: [src('R1-walk8'), src('R1c-walk8')] });
    const bite = draft('bite', { sources: [src('R1-walk8'), src('R1c-bite8')] });
    const other = draft('other', { sources: [src('R1c-walk8')] });
    const elsewhere = draft('elsewhere', { sources: [src('R1-walk8', 'other-bench')] });
    expect(planPrune(input([shared, bite, other, elsewhere], { closes: [close] })).remove).toEqual([]);
  });
  test('a missing hub answer makes the verdict doubtful', () => {
    const lost = draft('lost2', { sources: [src('R1-walk15')] });
    const plan = planPrune(input([lost], { closes: [close], hubOk: () => false }));
    expect(plan.remove[0]?.sure).toBeLessThan(0.5);
  });
});

describe('R3 old-era', () => {
  test('a draft made before the 64 px decision at 32 px, or named at the old scale, is removed', () => {
    const early = draft('early', { at: '2026-10-17T10:00:00Z', asked: [32, 32] });
    const named = draft('named', { name: 'campfire-16px', canvas: [16, 16], at: null, sources: [{ label: 'campfire-unlit-16px', spec: null, run: null, file: 'c-16px.png', at: null, provenance: null }] });
    expect(removedIds(planPrune(input([early, named])), 'R3').sort()).toEqual([early.id, named.id].sort());
  });
  test('kept: a 32 px draft of the 64 px era, a 64 px draft, a reviewed or used one', () => {
    const later = draft('later', { at: '2026-11-02T10:00:00Z', asked: [32, 32] });
    const big = draft('big', { at: '2026-10-17T10:00:00Z', asked: [64, 64] });
    const reviewed = draft('reviewed', { at: '2026-10-17T10:00:00Z', asked: [32, 32], review: 'rework' });
    const used = draft('usedone', { at: '2026-10-17T10:00:00Z', asked: [32, 32] });
    const plan = planPrune(input([later, big, reviewed, used], { uses: new Map([[used.id, ['content/kit/core/x.png']]]) }));
    expect(plan.remove).toEqual([]);
  });
});

describe('R4 retired-subject', () => {
  const retired = [{ name: 'old_hero', why: 'retired by decision 43' }];
  test('removed when the pools retire the subject and nothing names it', () => {
    const d = draft('old_hero');
    expect(removedIds(planPrune(input([d], { retired })), 'R4')).toEqual([d.id]);
  });
  test('kept while a file of content/ or docs/design/ still names it, or it is 3D', () => {
    const d = draft('old_hero');
    const plan = planPrune(input([d], { retired, nameHits: () => ['content/kit/core/kit.json'] }));
    expect(plan.remove).toEqual([]);
    expect(plan.held[0]?.by).toContain('still names it');
    const glb = draft('old_hero_3d', { name: 'old_hero_3d', files: { raw: { sha256: sha('g'), bytes: 9, ext: '.glb' }, full: null, imported: null } });
    expect(planPrune(input([glb], { retired: [{ name: 'old_hero_3d', why: 'x' }] })).remove).toEqual([]);
  });
});

describe('R5 duplicate', () => {
  test('a draft whose raw picture is another draft\'s imported file goes when the other ranks higher', () => {
    const imported = sha('shared bytes');
    const keeper = draft('keeper', { review: 'keep', files: { raw: { sha256: sha('keeper'), bytes: 9 }, full: null, imported: { sha256: imported, bytes: 9 } } });
    const dup = draft('dup', { files: { raw: { sha256: imported, bytes: 9 }, full: null, imported: null } });
    // a draft id is the first 16 hex of its raw hash
    dup.id = imported.slice(0, 16);
    expect(removedIds(planPrune(input([keeper, dup])), 'R5')).toEqual([dup.id]);
  });
  test('kept: when the other is the one being removed by another rule, when it ranks lower, or when the draft has a file nobody else holds', () => {
    const imported = sha('shared 2');
    const archived = draft('archived', { files: { raw: { sha256: sha('a2'), bytes: 9 }, full: null, imported: { sha256: imported, bytes: 9 } } });
    const dup = draft('dup2', { files: { raw: { sha256: imported, bytes: 9 }, full: null, imported: null } });
    dup.id = imported.slice(0, 16);
    const plan = planPrune(input([archived, dup], { owner: new Map([[archived.id, { review: 'archive', at: '2026-11-02T09:00:00Z' }]]) }));
    expect(removedIds(plan, 'R5')).toEqual([]);
    const own = draft('own', { files: { raw: { sha256: imported, bytes: 9 }, full: null, imported: { sha256: sha('only mine'), bytes: 9 } } });
    own.id = imported.slice(0, 16);
    const keeper = draft('keeper2', { review: 'keep', files: { raw: { sha256: sha('k2'), bytes: 9 }, full: null, imported: { sha256: imported, bytes: 9 } } });
    expect(removedIds(planPrune(input([keeper, own])), 'R5')).toEqual([]);
  });
});

describe('R6 broken', () => {
  test('errors set, an empty file, or a file missing from the store are removed', () => {
    const errored = draft('errored', { errors: ['import: nothing on its magenta'] });
    const empty = draft('empty', { files: { raw: { sha256: sha('empty'), bytes: 0 }, full: null, imported: null } });
    const gone = draft('gone');
    const here = draft('here');
    const plan = planPrune(input([errored, empty, gone, here], { present: new Set([`${here.id}.png`, `${errored.id}.png`, `${empty.id}.png`]) }));
    expect(removedIds(plan, 'R6').sort()).toEqual([errored.id, empty.id, gone.id].sort());
  });
  test('kept: a sound draft, a reviewed one, a young one', () => {
    const fine = draft('fine');
    const reviewed = draft('rev', { errors: ['x'], review: 'reuse-parts' });
    const young = draft('young', { errors: ['x'], at: '2026-11-20T00:00:00Z', sources: [] });
    expect(planPrune(input([fine, reviewed, young], { present: null })).remove).toEqual([]);
  });
});

/** A taken picture, never drawn by a route: what a screenshot of the running game looks like in the index. */
function shot(seed: string, label: string, run: string, canvas: [number, number] | null, over: Partial<Draft> = {}): Draft {
  const d = draft(seed, { route: null, recipe: null, prompt: null, canvas, asked: null, sources: [{ label, spec: null, run, file: `${seed}.png`, at: '2026-10-25T10:00:00.000Z', provenance: null }], ...over });
  return d;
}

describe('R7 not-art', () => {
  test('removed: a phone-shaped capture of the game in a listed label, whatever its scale', () => {
    const phone = shot('phone', 'iso', 'iso', [390, 844]);
    const big = shot('big', 'grass-tufts', 'f', [1170, 2532]);
    const half = shot('half', 'grass-tufts', 'd', [500, 1082]);
    const plan = planPrune(input([phone, big, half]));
    expect(removedIds(plan, 'R7').sort()).toEqual([phone.id, big.id, half.id].sort());
    expect(plan.remove[0]?.why).toContain('phone screen shape');
  });
  test('removed: a capture folder\'s desktop shot and review page, and a video frame whose size was measured', () => {
    const desktop = shot('desktop', 'rich-opening-review', 'frames', [1440, 900]);
    const page = shot('page', 'rich-opening-review', 'water-review-2026-10-26', [1050, 850]);
    const frame = shot('frame', 'wt-feat-grass-tufts-tufts', 'c1', null, { files: { raw: { sha256: sha('frame'), bytes: 100, ext: '.jpg' }, full: null, imported: null } });
    const facts = new Map([[frame.files.raw.sha256, { size: [780, 1688] as const }]]);
    const plan = planPrune(input([desktop, page, frame], { facts }));
    expect(removedIds(plan, 'R7').sort()).toEqual([desktop.id, page.id, frame.id].sort());
    // the shape and the folder together are surer than either alone
    const sure = new Map(plan.remove.map((v) => [v.id, v.sure]));
    expect(sure.get(page.id)!).toBeLessThan(sure.get(frame.id)!);
  });
  test('kept: a real tile of the grass-tufts label (a 700x600 crop of the ground), a close-up, a wide strip', () => {
    // the first cell of the grass-tufts sheet: crop.png, flowers and ground, 700x600
    const tile = shot('crop', 'grass-tufts', 'a', [700, 600]);
    const close = shot('close', 'grass-tufts', 'tufts', [700, 500]);
    const strip = shot('strip', 'light-bench', 'light-bench', [1950, 872]);
    const plan = planPrune(input([tile, close, strip]));
    expect(removedIds(plan, 'R7')).toEqual([]);
  });
  test('kept: phone-shaped but drawn by a route, outside the listed labels, or with no size known', () => {
    const drawn = shot('drawn', 'iso', 'iso', [390, 844], { route: 'codex' });
    const prompted = shot('prompted', 'iso', 'iso', [390, 844], { prompt: 'a phone mock' });
    const elsewhere = shot('elsewhere', 'a-wave', 'run-1', [390, 844]);
    const unknown = shot('unknown', 'grass-tufts', 'c1', null);
    expect(planPrune(input([drawn, prompted, elsewhere, unknown])).remove).toEqual([]);
  });
  test('kept: the protections hold for a screenshot (reviewed, used, a wrong draw kept, 3D, young)', () => {
    const reviewed = shot('reviewed', 'iso', 'iso', [390, 844], { review: 'keep' });
    const used = shot('used', 'iso', 'iso', [390, 844]);
    const wrong = shot('wrong', 'iso', 'iso', [390, 844], { looks_like: 'a screenshot kept as a reference' });
    const threeD = shot('meshy phone', 'iso', 'iso', [390, 844]);
    const young = shot('young', 'iso', 'iso', [390, 844], { at: '2026-11-20T10:00:00.000Z', sources: [{ label: 'iso', spec: null, run: 'iso', file: 'young.png', at: '2026-11-20T10:00:00.000Z', provenance: null }] });
    const plan = planPrune(input([reviewed, used, wrong, threeD, young], { uses: new Map([[used.id, ['docs/x.md']]]), owner: new Map<string, Choice>() }));
    expect(removedIds(plan, 'R7')).toEqual([]);
    expect(plan.held.map((h) => h.by)).toEqual(expect.arrayContaining(['reviewed keep', 'used by docs/x.md', 'a wrong draw kept for another role', 'the 3D door (paused, not retired)', 'under 7 days old']));
  });
});

describe('R7 and R8 age of an undated draft', () => {
  const undated = (seed: string): Draft => shot(seed, 'iso', 'iso', [390, 844], { at: null, stored: { repo: 'x/y', tag: 'run-undated-iso', assets: { raw: `${sha(seed).slice(0, 16)}.png` } }, sources: [{ label: 'iso', spec: null, run: 'iso', file: 'x.png', at: null, provenance: null }] });
  test('an undated draft is held without an upload time, removed when it was uploaded long ago, held when uploaded this week', () => {
    const d = undated('undated');
    const asset = d.stored!.assets.raw!;
    const plan = (up?: string): ReturnType<typeof planPrune> => planPrune(input([d], up === undefined ? {} : { uploaded: new Map([[asset, up]]) }));
    expect(removedIds(plan(), 'R7')).toEqual([]);
    expect(plan().held.map((h) => h.by)).toContain('age unknown');
    expect(removedIds(plan('2026-11-04T10:00:00Z'), 'R7')).toEqual([d.id]);
    expect(removedIds(plan('2026-11-20T10:00:00Z'), 'R7')).toEqual([]);
  });
});

describe('R8 failed-eval', () => {
  const eval1 = (seed: string, over: Partial<Draft> = {}): Draft => draft(seed, { route: null, canvas: [64, 64], sources: [{ label: 'work-art-wave-run-lora', spec: null, run: 'eval', file: `${seed}.png`, at: '2026-11-04T10:00:00.000Z', provenance: null }], ...over });
  const facts = (d: Draft, leak: { share: number; patches: number }): PruneInput['facts'] => new Map([[d.files.raw.sha256, { leak }]]);
  test('removed: an eval draw with the key colour all through the object', () => {
    const bleed = eval1('jug_202_ckpt600_64');
    const plan = planPrune(input([bleed], { facts: facts(bleed, { share: 0.27, patches: 73 }) }));
    expect(removedIds(plan, 'R8')).toEqual([bleed.id]);
    expect(plan.remove[0]?.why).toContain('27% of the object in 73 patches');
  });
  test('kept: a clean eval draw, one with only a ring or a hollow mouth, one not measured, one of another run', () => {
    const clean = eval1('key_101_base_64');
    const hollow = eval1('bucket_101_lora_64');
    const unmeasured = eval1('rope_101_base_64');
    const other = eval1('bucket_x', { sources: [{ label: 'work-art-wave-run-lora', spec: null, run: 'out', file: 'b.png', at: '2026-11-04T10:00:00.000Z', provenance: null }] });
    const all = new Map([...facts(clean, { share: 0.01, patches: 6 })!, ...facts(hollow, { share: 0.175, patches: 5 })!, ...facts(other, { share: 0.5, patches: 90 })!]);
    expect(planPrune(input([clean, hollow, unmeasured, other], { facts: all })).remove).toEqual([]);
  });
  test('kept: the protections hold for an eval draw', () => {
    const keep = eval1('k', { review: 'keep' });
    const used = eval1('u');
    const young = eval1('y', { at: '2026-11-20T10:00:00.000Z', sources: [{ label: 'work-art-wave-run-lora', spec: null, run: 'eval', file: 'y.png', at: '2026-11-20T10:00:00.000Z', provenance: null }] });
    const bleed = { share: 0.3, patches: 50 };
    const all = new Map([...facts(keep, bleed)!, ...facts(used, bleed)!, ...facts(young, bleed)!]);
    const plan = planPrune(input([keep, used, young], { facts: all, uses: new Map([[used.id, ['content/x.json']]]) }));
    expect(plan.remove).toEqual([]);
    expect(plan.held.map((h) => h.by)).toEqual(expect.arrayContaining(['reviewed keep', 'used by content/x.json', 'under 7 days old']));
  });
});

describe('the pixel facts', () => {
  test('a key-coloured ground with a speckled object reads as bleed, a clean one and a ring do not', async () => {
    const { PNG } = await import('pngjs');
    const { measureLeak } = await import('../src/art/prune-pixels.js');
    const make = (paint: (x: number, y: number) => [number, number, number]): InstanceType<typeof PNG> => {
      const png = new PNG({ width: 256, height: 256 });
      // a 64 px picture enlarged four times, as the measure sees it
      for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) { const [r, g, b] = paint(x >> 2, y >> 2); const i = (y * 256 + x) * 4; png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255; }
      return png;
    };
    const KEY: [number, number, number] = [255, 0, 255];
    const WOOD: [number, number, number] = [140, 90, 40];
    const inside = (x: number, y: number): boolean => x >= 12 && x < 52 && y >= 12 && y < 52;
    const clean = measureLeak(make((x, y) => (inside(x, y) ? WOOD : KEY)));
    const speckled = measureLeak(make((x, y) => (inside(x, y) ? ((x * 7 + y * 3) % 5 === 0 && x % 2 === 0 ? KEY : WOOD) : KEY)));
    const ring = measureLeak(make((x, y) => (inside(x, y) && !(x >= 28 && x < 36 && y >= 28 && y < 36) ? WOOD : KEY)));
    expect(clean.share).toBe(0);
    expect(speckled.share).toBeGreaterThan(0.08);
    expect(speckled.patches).toBeGreaterThan(20);
    expect(ring.patches).toBe(0 + 1);
    expect(ring.share).toBeGreaterThan(0.03);
  });
});

describe('the protections', () => {
  test('a draft under 7 days old is kept, except by a pick that closed on it', () => {
    const young = draft('young2', { errors: ['x'], at: '2026-11-20T00:00:00Z', sources: [] });
    expect(planPrune(input([young])).remove).toEqual([]);
    expect(protectedBy(young, input([young]))).toBeNull();
  });
  test('the 3D door is never removed', () => {
    const glb = draft('model', { files: { raw: { sha256: sha('m'), bytes: 0, ext: '.glb' }, full: null, imported: null } });
    expect(planPrune(input([glb])).remove).toEqual([]);
  });
  test('an undated draft is kept by the rules that need an age', () => {
    const d = draft('undated', { at: null, sources: [], errors: [], asked: null });
    expect(planPrune(input([d])).remove).toEqual([]);
  });
  test('the sample is deterministic and puts the least sure first', () => {
    const vs = Array.from({ length: 80 }, (_, i) => ({ id: i.toString(16).padStart(16, '0'), rule: 'R1' as const, code: 'owner-archive', why: '', sure: i === 79 ? 0.4 : 1, bytes: 1 }));
    const a = sampleFor(vs, 812);
    expect(a.doubtful[0]?.id).toBe(vs[79]!.id);
    expect(sampleFor(vs, 812)).toEqual(a);
    expect(a.doubtful.length + a.sample.length).toBe(48);
  });
});

describe('the removal', () => {
  function store(...drafts: Draft[]): { gh: Gh; calls: string[][]; blobs: Map<string, string> } {
    const calls: string[][] = [];
    const blobs = new Map<string, string>();
    const gh: Gh = (args) => {
      calls.push([...args]);
      if (args[0] === 'release' && args[1] === 'download') {
        const dir = args[args.indexOf('--dir') + 1]!;
        for (let i = 0; i < args.length; i += 1) if (args[i] === '-p') { const body = blobs.get(args[i + 1]!); if (body !== undefined) writeFileSync(join(dir, args[i + 1]!), body); }
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    for (const d of drafts) blobs.set(d.stored!.assets.raw!, d.name);
    return { gh, calls, blobs };
  }
  const rowOf = (d: Draft): ListRow => ({ id: d.id, rule: 'R1', code: 'owner-archive', name: d.name, tag: d.stored!.tag, assets: Object.values(d.stored!.assets), bytes: 1 });
  // the file's bytes are the draft's name, so its hash is the draft's raw hash
  const mk = (name: string): Draft => { const d = draft(name); return d; };

  test('a cold copy is checked against the index and kept under tag/asset', () => {
    const d = mk('one');
    const s = store(d);
    const dest = join(scratch, 'cold-ok');
    const r = coldCopy([rowOf(d)], new Map([[d.id, d]]), dest, s.gh);
    expect(r.failures).toEqual([]);
    expect(r.copied).toBe(1);
    expect(readFileSync(join(dest, d.stored!.tag, d.stored!.assets.raw!), 'utf8')).toBe('one');
  });
  test('a file that fails its check is a failure and is not kept', () => {
    const d = mk('two');
    const s = store(d);
    s.blobs.set(d.stored!.assets.raw!, 'tampered');
    const dest = join(scratch, 'cold-bad');
    const r = coldCopy([rowOf(d)], new Map([[d.id, d]]), dest, s.gh);
    expect(r.failures[0]).toContain('sha256');
    expect(existsSync(join(dest, d.stored!.tag, d.stored!.assets.raw!))).toBe(false);
  });
  test('a missing download is a failure', () => {
    const d = mk('three');
    const s = store(d);
    s.blobs.delete(d.stored!.assets.raw!);
    expect(coldCopy([rowOf(d)], new Map([[d.id, d]]), join(scratch, 'cold-missing'), s.gh).failures[0]).toContain('not downloaded');
  });
  test('deletes go by asset id, and a release left empty is deleted too', () => {
    const a = mk('four');
    const b = mk('five');
    b.stored!.tag = 'run-other';
    const c = mk('six');
    const s = store();
    const listing = [
      { id: 1, name: a.stored!.assets.raw!, tag: a.stored!.tag },
      { id: 2, name: c.stored!.assets.raw!, tag: a.stored!.tag },
      { id: 3, name: b.stored!.assets.raw!, tag: 'run-other' },
    ];
    const r = deleteFromStore([rowOf(a), rowOf(b)], new Map([[a.id, a], [b.id, b]]), listing, s.gh);
    expect(r.deleted).toBe(2);
    expect(r.releasesDeleted).toEqual(['run-other']);
    expect(s.calls.map((x) => x.join(' '))).toEqual(expect.arrayContaining([expect.stringContaining('releases/assets/1'), expect.stringContaining('releases/assets/3'), expect.stringContaining('release delete run-other')]));
    expect(s.calls.some((x) => x.join(' ').includes('releases/assets/2'))).toBe(false);
  });
  test('rows that no longer hold stop the run', () => {
    const d = draft('seven');
    const plan = planPrune(input([d]));
    expect(rowsThatFail([rowOf(d)], plan)[0]).toContain('no longer removes it');
    expect(rowsThatFail([], plan)).toEqual([]);
  });
  test('the list parses and refuses a line that is not a row', () => {
    expect(parseList(`${JSON.stringify(rowOf(draft('eight')))}\n`)).toHaveLength(1);
    expect(() => parseList('{"id":"x"}\n')).toThrow();
  });
  test('the amendment folds into `removed` and the index only grows', () => {
    const d = draft('nine');
    const path = join(scratch, 'idx.jsonl');
    writeFileSync(path, `${JSON.stringify(d)}\n`);
    const index = DraftIndex.open(path);
    expect(index.markRemoved(d.id, 'owner-archive', '2026-11-22T12:00:00Z')).toBe(true);
    expect(index.markRemoved(d.id, 'owner-archive', '2026-11-22T13:00:00Z')).toBe(false);
    const text = readFileSync(path, 'utf8');
    expect(text.startsWith(`${JSON.stringify(d)}\n`)).toBe(true);
    const line = JSON.parse(text.trim().split('\n').at(-1)!) as Record<string, unknown>;
    expect(line).toEqual({ id: d.id, amend: true, removed: 'owner-archive', at: '2026-11-22T12:00:00Z' });
    const folded = foldIndex(text.trim().split('\n').map((l) => JSON.parse(l) as never)).get(d.id)!;
    expect(isRemoved(folded)).toBe(true);
    expect(folded.removed_at).toBe('2026-11-22T12:00:00Z');
    expect(readdirSync(scratch).length).toBeGreaterThan(0);
    mkdirSync(join(scratch, 'x'), { recursive: true });
  });
});

describe('the uses of a draft', () => {
  test('a job spec in the private record counts, a list of drafts there does not', () => {
    const root = mkdtempSync(join(scratch, 'uses-'));
    spawnSync('git', ['init', '-q', root]);
    const d = draft('used');
    const jobs = join(root, 'record/jobs');
    mkdirSync(join(jobs, 'pixellab'), { recursive: true });
    mkdirSync(join(root, 'record/public/docs/art'), { recursive: true });
    writeFileSync(join(root, 'record/public/docs/art/triage-1.md'), d.id);
    const more = [jobs, join(root, 'record/public'), join(root, 'none')];
    expect(scanUses([d], root, more).size).toBe(0);
    writeFileSync(join(jobs, 'pixellab/spec.json'), JSON.stringify({ image: d.id }));
    expect(scanUses([d], root, more).get(d.id)).toEqual(['pixellab/spec.json']);
  });
});

describe('the closed picks file', () => {
  test('is read from the job files of the checkout when there is no private record, and a missing one is no close', () => {
    const root = mkdtempSync(join(scratch, 'closes-'));
    expect(readCloses(root)).toEqual([]);
    mkdirSync(join(root, '.scratch/art-jobs/prune'), { recursive: true });
    const put = (closes: object[]): void => writeFileSync(join(root, '.scratch/art-jobs/prune/pick-closes.json'), JSON.stringify({ closes }));
    put([{ id: 'a-pick', closed: '2026-12-01', decision: 'B', lost: ['a'] }]);
    expect(readCloses(root).map((c) => c.id)).toEqual(['a-pick']);
    put([{ id: 'a-pick' }]);
    expect(() => readCloses(root)).toThrow(/a close needs id, closed, decision and lost/);
  });
});
