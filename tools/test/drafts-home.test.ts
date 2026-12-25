/** Where a draft's row goes (drafts-home.ts) and how a branch's rows move there (drafts-move.ts). */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type Draft, DraftIndex, sha256Hex } from '../src/art/drafts';
import { LOCAL_INDEX, PRIVATE_INDEX, PUBLIC_INDEX, saveRecord } from '../src/art/drafts-home';
import { IN_GAME_FILE, inGameText, moveRows, writeInGame } from '../src/art/drafts-move';
import { indexedHashes as strayHashes } from '../src/art/stray';
import { indexedHashes as retireHashes, ownRows } from '../src/wt-retire-index';

function draft(name: string, over: Partial<Draft> = {}): Draft {
  const sha256 = sha256Hex(Buffer.from(name));
  return {
    id: sha256.slice(0, 16), pool: null, name, spec: null, round: null, route: 'local', recipe: null, model: null, model_version: null, seed: null, denoise: null, canvas: null, asked: null,
    ramps: null, prompt: `draw ${name}`, negative: null, warnings: [], errors: [], run: null, files: { raw: { sha256, bytes: 1 }, full: null, imported: null }, stored: null, review: 'unreviewed',
    at: null, sources: [{ label: name, spec: null, run: null, file: null, at: null, provenance: null }], ...over,
  };
}
const lines = (...rows: object[]): string => rows.map((r) => `${JSON.stringify(r)}\n`).join('');

describe('the home of the drafts index', () => {
  let root = '';
  let record = '';
  let open = '';
  const [old, fresh] = [draft('old'), draft('fresh')];
  const read = (file: string): string => readFileSync(file, 'utf8');
  const put = (file: string, text: string): void => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'drafts-home-'));
    record = join(root, 'record');
    put(join(record, 'tools/save.sh'), 'echo "save: pushed"\n');
    open = join(root, 'game', PUBLIC_INDEX);
    put(open, lines(old));
    process.env['LOOMVALE_RECORD_DIR'] = record;
  });
  afterEach(() => { delete process.env['LOOMVALE_RECORD_DIR']; rmSync(root, { recursive: true, force: true }); });

  it('writes a new row and a later fact to the private file alone, and reads both files as one', () => {
    const index = DraftIndex.open(open);
    expect(index.add(fresh)).toBe('added');
    expect(index.amend({ id: old.id, amend: true, review: 'keep' })).toBe(true);
    expect(read(open)).toBe(lines(old));
    const again = DraftIndex.open(open);
    expect([...again.drafts.keys()]).toEqual([old.id, fresh.id]);
    expect(again.drafts.get(old.id)?.review).toBe('keep');
    expect(again.add(fresh)).toBe('same');
  });

  it('without a record keeps the rows in the checkout, and reads them there', () => {
    process.env['LOOMVALE_RECORD_DIR'] = '';
    DraftIndex.open(open).add(fresh);
    expect(read(join(root, 'game', LOCAL_INDEX))).toBe(lines(fresh));
    expect(DraftIndex.open(open).drafts.size).toBe(2);
    expect(read(open)).toBe(lines(old));
  });

  it('takes a mistyped record folder for no record, so no row goes to a new folder', () => {
    process.env['LOOMVALE_RECORD_DIR'] = join(root, 'recrod');
    DraftIndex.open(open).add(fresh);
    expect(existsSync(join(root, 'recrod'))).toBe(false);
    expect(read(join(root, 'game', LOCAL_INDEX))).toBe(lines(fresh));
    expect(() => moveRows(join(root, 'game'), () => undefined)).toThrow('LOOMVALE_RECORD_DIR');
  });

  it('without a record the rows of a checkout that stays answer for a worktree that goes, and its own rows are counted', () => {
    process.env['LOOMVALE_RECORD_DIR'] = '';
    const [game, other] = [join(root, 'game'), join(root, 'other')];
    put(join(other, LOCAL_INDEX), lines({ id: old.id, amend: true, review: 'keep' }, fresh));
    expect(retireHashes([game, other], [game])).toEqual(new Set([fresh.files.raw.sha256]));
    expect(retireHashes([game, other], [other])).toEqual(new Set([old.files.raw.sha256]));
    expect([ownRows(game), ownRows(other)]).toEqual([0, 2]);
  });

  it('the public rows of drafts this machine does not know stay, and a known draft that left the game goes', () => {
    const [oak, far] = [draft('oak', { in_game: ['oak.png'] }), draft('far', { in_game: ['far.png'] })];
    const file = join(root, 'game', IN_GAME_FILE);
    put(file, inGameText([far, draft('old', { in_game: ['old.png'] })]));
    put(open, lines(old, oak));
    expect(writeInGame(join(root, 'game'), DraftIndex.open(open))).toContain('1 rows of drafts that are not');
    expect(read(file)).toBe(inGameText([oak, far]));
  });

  it('reads on when a private fact names a draft this checkout does not have yet; the public file alone stays strict', () => {
    put(join(record, PRIVATE_INDEX), lines({ id: fresh.id, amend: true, review: 'keep' }));
    expect(DraftIndex.open(open).drafts.size).toBe(1);
    put(open, lines({ id: fresh.id, amend: true, review: 'keep' }));
    expect(() => DraftIndex.open(open)).toThrow('which no line has introduced');
  });

  it('a private row answers for its picture when strays are looked for and when a worktree goes', () => {
    DraftIndex.open(open).add(fresh);
    const game = join(root, 'game');
    expect(strayHashes([game])).toEqual(new Set([old.files.raw.sha256, fresh.files.raw.sha256]));
    expect(retireHashes([game], [game])).toEqual(new Set([fresh.files.raw.sha256]));
  });

  it('a save that fails says where the rows are kept', () => {
    expect(saveRecord(join(root, 'none'))).toContain('the rows are kept in');
    put(join(record, 'tools/save.sh'), 'echo "save: committed, could not reach GitHub"; exit 3\n');
    expect(saveRecord(record)).toBe(`save: committed, could not reach GitHub; the rows are kept in ${join(record, PRIVATE_INDEX)} and go with the next save`);
    put(join(record, 'tools/save.sh'), 'echo "save: pushed abc"\n');
    expect(saveRecord(record)).toBe('save: pushed abc');
  });

  it('the public row of a draft in the game holds its id, hash, route and files, and no prompt', () => {
    expect(inGameText([draft('oak', { in_game: ['content/kit/core/oak.png'] }), old])).toBe(lines({ id: draft('oak').id, sha256: draft('oak').files.raw.sha256, route: 'local', in_game: ['content/kit/core/oak.png'] }));
  });

  describe('move', () => {
    const git = (...a: string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: join(root, 'game'), encoding: 'utf8' });
    const said: string[] = [];
    const say = (t: string): void => void said.push(t);
    const save = (): string => 'saved';
    beforeEach(() => {
      said.length = 0;
      git('init', '-q');
      git('add', PUBLIC_INDEX);
      git('commit', '-qm', 'base');
      git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    });

    it('takes the branch\'s rows and the checkout\'s own, committed or not, then gives the file back; a second run does nothing', () => {
      const [mine, own] = [draft('mine'), draft('own')];
      put(open, lines(old, fresh));
      git('commit', '-qam', 'rows');
      put(open, lines(old, fresh, mine));
      put(join(root, 'game', LOCAL_INDEX), lines(own));
      expect(moveRows(join(root, 'game'), say, { save })).toBe(0);
      expect(read(join(record, PRIVATE_INDEX))).toBe(lines(fresh, mine, own));
      expect(read(open)).toBe(lines(old));
      expect(existsSync(join(root, 'game', LOCAL_INDEX))).toBe(false);
      expect(moveRows(join(root, 'game'), say, { save })).toBe(0);
      expect(said.at(-1)).toContain('holds no row of this branch');
      expect(read(join(record, PRIVATE_INDEX))).toBe(lines(fresh, mine, own));
    });

    it('leaves the public file as it was when a row does not come back', () => {
      put(open, lines(old, fresh));
      expect(moveRows(join(root, 'game'), say, { save, readBack: () => '' })).toBe(1);
      expect(said[0]).toContain('1 rows of this branch, 0 read back');
      expect(read(open)).toBe(lines(old, fresh));
    });
  });
});
