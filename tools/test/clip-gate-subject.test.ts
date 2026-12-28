import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { type ClipMeta, checkCompare } from '../src/clip-gate';
import { buildSha, checkSubject, sheetEntries, stepsBeside } from '../src/clip-gate-subject';

const JOG = { file: 'chars/human_jog_left.png', w: 128, h: 128, frames: 5, density: 4, clip: { race: 'core/human', view: 'left', verb: 'jog', frame_ms: 120, travel_mpx: 19750, anchor: [64, 118] } };
const IDLE = { ...JOG, file: 'chars/human_idle_left.png', clip: { ...JOG.clip, verb: 'idle' } };
const ELF = { ...JOG, file: 'chars/elf_jog_left.png', clip: { ...JOG.clip, race: 'core/elf' } };
// the bundle leaves a `false` field out of its entry
const ELF_KIT = { ...ELF, clip: { ...ELF.clip, bob: false } };
const PELL = { file: 'chars/pell_walk_left.png', w: 128, h: 128, frames: 6, density: 4 };
const CARRY = { ...JOG, file: 'chars/human_carry_left.png', clip: { ...JOG.clip, verb: 'carry' } };
const SPRITES = { 'chars/human_jog_left': JOG, 'chars/human_idle_left': IDLE, 'chars/elf_jog_left': ELF, 'chars/pell_walk_left': PELL, 'chars/human_carry_left': CARRY };
const PICTURES = { 'chars/human_jog_left': 'the jog as develop has it', 'chars/human_idle_left': 'the idle as develop has it', 'chars/elf_jog_left': "the elf's jog", 'chars/pell_walk_left': "Pell's walk", 'chars/human_carry_left': 'the carry' };

let root: string;
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, stdio: 'pipe' });
const put = (path: string, text: string) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), text);
};

/** A made-up build: the pictures as they are, the entries in one script as JSON and the painted scale in another as the minifier writes it. */
function build(name: string, pictures: Record<string, string> = PICTURES, sprites: Record<string, object> = SPRITES, fit = 698): void {
  for (const [ref, bytes] of Object.entries(pictures)) put(`${name}/kit/core/base-kit/${ref}.png`, bytes);
  put(`${name}/assets/index-x.js`, `const a={sprites:${JSON.stringify(Object.fromEntries(Object.entries(sprites).map(([k, v]) => [`core/base-kit:${k}`, v])))}};`);
  put(`${name}/index.html`, `<script src="./assets/index-${name}.js"></script>`);
  put(`${name}/assets/painted-x.js`, `var p={"core/base-kit:chars/human_jog_left":{density:5.36,clip:{verb:\`jog\`,fit_permille:${fit}}}};`);
}

const walk = (): ClipMeta => ({
  body: 'figure-walk', view: 'front', pace_ms_per_tile: 364.5, poses: 8, cycle_ms: 333.3, ground_speed_art_px_per_s: 175.6,
  heading_samples: [{ heading_deg: 0, facing_deg: 0 }, { heading_deg: 45, facing_deg: 0 }],
});
const mist = (about = 'the valley mist, thick, with a clear circle round her'): ClipMeta => ({ ...walk(), compare: { about, beside: 'day-today.mp4', builds: { today: '../dist-today', ours: '../dist-mist' } } });
const showing = (...sheets: string[]) => ({ ...mist(), measured_from: { sheets } }) as ClipMeta;
const judge = (meta: ClipMeta) => checkSubject(meta, join(root, 'clips/day-mist.mp4'), root, meta.body, 'develop');
const problems = (meta: ClipMeta) => (judge(meta).value as { problems?: string[] }).problems ?? [];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'clip-subject-'));
  git('init', '-q', '-b', 'develop');
  put('content/kit/core/kit.json', JSON.stringify({ id: 'core/base-kit', kit: { sprites: { ...SPRITES, 'chars/elf_jog_left': ELF_KIT } } }));
  for (const [ref, bytes] of Object.entries(PICTURES)) put(`content/kit/core/${ref}.png`, bytes);
  git('add', 'content');
  git('commit', '-q', '-m', 'develop');
  build('dist-today');
  build('dist-mist');
  put('clips/day-today.mp4', 'a clip');
  put('clips/day-today.mp4.meta.json', JSON.stringify(walk()));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('a clip that is about something else than the walk in it', () => {
  test("passes when both builds hold develop's walk sheets and today's game walks the same walk beside it", () => {
    expect(judge(mist())).toMatchObject({ pass: true, value: { about: expect.stringContaining('mist'), beside: 'day-today.mp4', walk_sheets: 4 } });
    expect(problems(mist())).toEqual([]);
  });

  test('a carry is not about something else when its words are the carry; a walk past a carried torch may be', () => {
    const about = 'carrying the large stone';
    expect(problems({ ...mist(about), body: 'figure-carry' })).toEqual(expect.arrayContaining([expect.stringContaining('names a gait')]));
    expect(problems({ ...mist(), body: 'figure-carry' }).join()).not.toContain('names a gait');
    expect(problems(mist('the light of the torch she is carrying')).join()).not.toContain('names a gait');
  });

  test('never passes alone: the clip itself is not the one beside it', () => {
    expect(checkSubject(mist(), join(root, 'clips/day-today.mp4'), root, 'figure-walk', 'develop').value).toMatchObject({ problems: ['compare.beside is the clip itself'] });
    // nor is a copy of it
    put('clips/day-mist.mp4', 'a clip');
    expect(problems(mist())).toEqual(['compare.beside is the clip itself']);
  });

  test('passes with another picture of a sheet that is no walk', () => {
    build('dist-mist', { ...PICTURES, 'chars/human_idle_left': 'a new idle' });
    expect(judge(mist()).pass).toBe(true);
  });

  test('fails when a walk sheet differs, though the clip names another subject', () => {
    build('dist-mist', { ...PICTURES, 'chars/human_jog_left': 'a new jog' });
    expect(problems(mist())).toEqual(['core/base-kit:chars/human_jog_left is not the same picture in the two builds']);
  });

  test.each(['chars/pell_walk_left', 'chars/human_carry_left'])('a walk that is no gait by its verb counts too: %s', (ref) => {
    build('dist-mist', { ...PICTURES, [ref]: 'drawn again' });
    expect(problems(mist())).toEqual([`core/base-kit:${ref} is not the same picture in the two builds`]);
  });

  test('fails when both builds lay the same picture another way than develop, or are one build', () => {
    for (const name of ['dist-today', 'dist-mist']) build(name, PICTURES, { ...SPRITES, 'chars/human_jog_left': { ...JOG, clip: { ...JOG.clip, travel_mpx: 21000 } } });
    expect(problems(mist())).toEqual([expect.stringContaining("not laid as develop's kit file says")]);
    expect(problems({ ...mist(), compare: { about: 'the mist', beside: 'day-today.mp4', builds: { today: '../dist-mist', ours: '../dist-mist' } } })).toEqual(['compare.builds names one build twice']);
  });

  test.each([['a name no build has', 'chars/elf_jog_left'], ['no walk among them', 'core/base-kit:chars/human_idle_left']])('a list of shown sheets with %s is not believed', (_name, ref) => {
    put('content/kit/core/chars/human_jog_left.png', 'the next jog');
    git('commit', '-q', '-a', '-m', 'a new jog lands');
    expect(problems(showing(ref))).toEqual(["core/base-kit:chars/human_jog_left is not develop's picture"]);
  });

  test("fails when both builds hold the same walk but it is not develop's", () => {
    for (const name of ['dist-today', 'dist-mist']) build(name, { ...PICTURES, 'chars/human_jog_left': 'a new jog' });
    expect(problems(mist())).toEqual(["core/base-kit:chars/human_jog_left is not develop's picture"]);
    // and naming other sheets as the ones shown does not help a picture that never landed
    expect(problems(showing('core/base-kit:chars/elf_jog_left'))).toEqual(['core/base-kit:chars/human_jog_left is a picture develop never held']);
  });

  test('develop moved on while the clips were made: fine for a sheet the clip does not show, not for the one it shows', () => {
    put('content/kit/core/chars/human_jog_left.png', 'the next jog');
    git('commit', '-q', '-a', '-m', 'a new jog lands');
    expect(judge(showing('core/base-kit:chars/elf_jog_left'))).toMatchObject({ pass: true, value: { not_shown_and_older_than_develop: ['core/base-kit:chars/human_jog_left'] } });
    for (const meta of [mist(), showing('core/base-kit:chars/human_jog_left')]) expect(problems(meta)).toEqual(["core/base-kit:chars/human_jog_left is not develop's picture"]);
  });

  test.each([
    ['its travel in the kit', { ...SPRITES, 'chars/human_jog_left': { ...JOG, clip: { ...JOG.clip, travel_mpx: 21000 } } }, 698],
    ['its painted scale', SPRITES, 640],
  ])('fails when the same picture is laid another way: %s', (_name, sprites, fit) => {
    build('dist-mist', PICTURES, sprites, fit);
    expect(problems(mist())).toEqual([expect.stringContaining('laid another way')]);
  });

  test('fails on a walk sheet develop does not have', () => {
    build('dist-mist', { ...PICTURES, 'chars/human_run_left': 'a run' }, { ...SPRITES, 'chars/human_run_left': { ...JOG, clip: { ...JOG.clip, verb: 'run' } } });
    expect(problems(mist())).toEqual(['core/base-kit:chars/human_run_left is not the same picture in the two builds']);
  });

  test.each(['her new walk', 'the side jog in the mist', 'running in the rain', 'how the feet stand', 'the pace', 'her striding in the rain', 'stepping over a log'])('a clip about a gait can never use it: "%s"', (about) => {
    expect(problems(mist(about))).toEqual([expect.stringContaining('names a gait')]);
  });

  test('fails with no subject, no build, no clip of today, or a measured block beside it', () => {
    expect(problems(mist(' '))).toEqual([expect.stringContaining('must say what the clip is about')]);
    expect(problems({ ...mist(), compare: { ...(mist().compare as object), beside: undefined } } as unknown as ClipMeta)).toEqual([expect.stringContaining('compare.beside must name')]);
    expect(problems({ ...mist(), compare: { about: 'the mist', beside: 'day-today.mp4' } } as unknown as ClipMeta)).toEqual([expect.stringContaining('must name the two builds')]);
    expect(problems({ ...mist(), compare: { about: 'the mist', beside: 'gone.mp4', builds: { today: '../dist-today', ours: '../gone' } } })).toEqual([expect.stringContaining('gone.mp4'), expect.stringContaining('the build of ours is not there')]);
    expect(problems({ ...mist(), compare: { ...(mist().compare as object), refs: [] } } as unknown as ClipMeta)).toEqual([expect.stringContaining('do not go together')]);
    expect(problems({ ...mist(), body: 'core/bank-wolf' })[0]).toContain('not for body "core/bank-wolf"');
  });

  test("fails when today's clip walks another walk", () => {
    put('clips/day-today.mp4.meta.json', JSON.stringify({ ...walk(), view: 'side', ground_speed_art_px_per_s: 90 }));
    expect(problems(mist())).toEqual([expect.stringContaining('view'), expect.stringContaining('ground_speed_art_px_per_s')]);
  });

  test('fails when develop cannot be read', () => {
    expect(checkSubject(mist(), join(root, 'clips/day-mist.mp4'), root, 'figure-walk', 'no-such-branch').pass).toBe(false);
  });

  test('reads an entry whole, with braces and quotes inside its strings', () => {
    put('dist-odd/assets/a.js', 'x={"core/base-kit:chars/a_jog_left":{"note":"a } and a \\" in it","clip":{"verb":"jog"}},y:1}');
    expect(sheetEntries(join(root, 'dist-odd')).get('core/base-kit:chars/a_jog_left')).toEqual(['{"note":"a } and a \\" in it","clip":{"verb":"jog"}}']);
  });
});

describe('the compare line', () => {
  test('takes the read of the builds for such a clip, and fails without one', () => {
    expect(checkCompare(mist(), undefined, 'figure-walk', undefined, () => judge(mist()))).toMatchObject({ id: 'compare', pass: true });
    expect(checkCompare(mist(), undefined)).toMatchObject({ id: 'compare', pass: false });
  });

  test('a reason for no reference still fails, and the builds are not read', () => {
    expect(checkCompare(mist(), undefined, 'figure-walk', 'no reference', () => { throw new Error('read'); })).toMatchObject({ pass: false, value: 'not compared: no reference' });
  });
});

describe('the step log of the clip beside it', () => {
  const meta = (steps?: string): ClipMeta => ({ ...mist(), compare: { ...(mist().compare as object), steps } }) as ClipMeta;
  const read = (steps: string | undefined, cells: Parameters<typeof stepsBeside>[3] = {}) => stepsBeside(meta(steps), join(root, 'clips/day-mist.mp4'), root, cells, 'develop');
  const JOG_REF = 'core/base-kit:chars/human_jog_left';

  const log = (name: string, dist?: string): string => {
    put(`clips/${name}`, JSON.stringify({ ...(dist === undefined ? {} : { build: buildSha(join(root, dist)) }), rows: [] }));
    return join(root, 'clips', name);
  };

  test('is read from the folder of the clip; one that is not named, not there or the own one says so', () => {
    const own = log('steps-mist.json', 'dist-mist');
    log('steps-today.json', 'dist-today');
    expect(read('steps-today.json', { log: own })).toMatchObject({ log: expect.stringContaining('"rows":[]') });
    expect(read('steps-today.json', { log: own })).not.toHaveProperty('problem');
    // today's own clip is held to the new one the same way
    expect(read('steps-mist.json', { log: join(root, 'clips/steps-today.json') })).not.toHaveProperty('problem');
    expect(read(undefined)).not.toHaveProperty('problem');
    expect(read('gone.json', { log: own }).problem).toContain('gone.json');
    expect(read('steps-mist.json', { log: own }).problem).toContain('this clip itself');
  });

  test('is refused when it does not carry the sha of the other build of the pair', () => {
    const own = log('steps-mist.json', 'dist-mist');
    build('dist-old');
    log('steps-old.json', 'dist-old');
    log('steps-bare.json');
    log('steps-again.json', 'dist-mist');
    expect(read('steps-old.json', { log: own }).problem).toContain('the log of the clip beside it carries no `build`');
    expect(read('steps-bare.json', { log: own }).problem).toContain('the log of the clip beside it carries no `build`');
    expect(read('steps-again.json', { log: own }).problem).toContain('both logs were taken on one build');
    log('steps-today.json', 'dist-today');
    expect(read('steps-today.json', { log: join(root, 'clips/steps-bare.json') }).problem).toContain('the log of this clip carries no `build`');
    expect(read('steps-today.json').problem).toContain('the log of this clip carries no `build`');
    put('clips/steps-broken.json', '{');
    expect(read('steps-broken.json', { log: own }).problem).toContain('could not be read');
    expect(read('.', { log: own }).problem).toContain('could not be read');
  });

  test("knows develop's own picture of a sheet from a changed one, and its cells' width", () => {
    const sheet = Buffer.from(PICTURES['chars/human_jog_left']);
    expect(read(undefined, { sheet }).shipped(JOG_REF)).toBe(true);
    expect(read(undefined, { sheet, width: 128 }).shipped(JOG_REF)).toBe(true);
    expect(read(undefined, { sheet, width: 64 }).shipped(JOG_REF)).toBe(false);
    expect(read(undefined, { sheet: Buffer.from('drawn again') }).shipped(JOG_REF)).toBe(false);
    expect(read(undefined, { sheet }).shipped('core/base-kit:chars/elf_jog_left')).toBe(false);
    expect(read(undefined).shipped(JOG_REF)).toBe(false);
    // develop's picture now, but the builds were made with the one before it
    build('dist-mist', { ...PICTURES, 'chars/human_jog_left': 'the jog before' });
    expect(read(undefined, { sheet }).shipped(JOG_REF)).toBe(false);
  });

  test('checks the shown sheet and its actual cell width for foot-hold without a step log', () => {
    const sheet = Buffer.from(PICTURES['chars/human_jog_left']);
    const hold = (meta: ClipMeta, width = 128, picture = sheet) =>
      stepsBeside(meta, join(root, 'clips/day-mist.mp4'), root, { sheet: picture }, 'develop').shippedHold?.(width);
    expect(judge(showing(JOG_REF)).pass).toBe(true);
    expect(hold(showing(JOG_REF))).toBe(true);
    expect(hold(showing(JOG_REF), 64)).toBe(false);
    expect(hold(showing(JOG_REF), 128, Buffer.from('drawn again'))).toBe(false);
    expect(hold(showing('core/base-kit:chars/elf_jog_left'))).toBe(false);
    expect(hold(mist())).toBe(true);
  });
});
