/**
 * Two small ends of the drafts index's move to the private record repo (`drafts-home.ts`):
 *
 * - `moveRows`: a branch that added rows to the public file, or a checkout that kept rows of its own, takes them to the private index. The public file is given back only after every
 *   moved line was read back from the private one, count and hash equal.
 * - `inGameText`: the one row the public repo keeps of a draft that is in the game: its id, the picture's hash, its route and the game's files.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { RecordMissing } from '../record-home.js';
import type { Draft } from './drafts.js';
import { LOCAL_INDEX, PUBLIC_INDEX, indexHome, saveRecord } from './drafts-home.js';

export const IN_GAME_FILE = 'tools/kit-gen/in-game.jsonl';

type InGame = Pick<Draft, 'id' | 'route' | 'in_game'> & { sha256: string };

export function inGameText(live: readonly Draft[], kept: readonly InGame[] = []): string {
  const rows = live.filter((d) => (d.in_game?.length ?? 0) > 0).map((d): InGame => ({ id: d.id, sha256: d.files.raw.sha256, route: d.route, in_game: d.in_game }));
  return [...rows, ...kept].sort((a, b) => (a.id < b.id ? -1 : 1)).map((r) => `${JSON.stringify(r)}\n`).join('');
}

/** A row whose draft this machine's index does not hold (no record here, or one that is behind) stays: only a draft that is known can leave the file. */
export function writeInGame(root: string, index: { drafts: ReadonlyMap<string, Draft>; live: () => Draft[] }): string {
  const path = join(root, IN_GAME_FILE);
  const had = existsSync(path) ? linesOf(readFileSync(path, 'utf8')).map((l) => JSON.parse(l) as InGame) : [];
  const kept = had.filter((r) => !index.drafts.has(r.id));
  writeFileSync(path, inGameText(index.live(), kept));
  return `wrote ${IN_GAME_FILE}${kept.length > 0 ? `; ${kept.length} rows of drafts that are not in this machine's index stay as they were` : ''}`;
}

const linesOf = (text: string): string[] => text.split('\n').filter((l) => l.trim() !== '');
const sum = (lines: readonly string[]): string => createHash('sha256').update(lines.join('\n')).digest('hex');

export interface MoveSteps {
  /** Read the private rows back; a test hands a file that lost a line. */
  readBack?: (path: string) => string;
  save?: (record: string) => string;
}

/** Exit 0: nothing to move, or moved, read back and the file given back. 1: not every line came back, the public file is as it was. */
export function moveRows(root: string, say: (t: string) => void, steps: MoveSteps = {}): number {
  const path = join(root, PUBLIC_INDEX);
  const home = indexHome(path);
  if (home.record === null) throw new RecordMissing('the drafts index');
  const git = (...args: string[]): string => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 29 });
    if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim().slice(0, 200)}`);
    return r.stdout;
  };
  const base = git('merge-base', 'origin/develop', 'HEAD').trim();
  const before = git('show', `${base}:${PUBLIC_INDEX}`);
  const now = readFileSync(path, 'utf8');
  const known = new Set(linesOf(before));
  const local = join(root, LOCAL_INDEX);
  const added = [...linesOf(now).filter((l) => !known.has(l)), ...linesOf(existsSync(local) ? readFileSync(local, 'utf8') : '')];
  if (now === before && added.length === 0) { say(`drafts move: ${PUBLIC_INDEX} holds no row of this branch`); return 0; }
  const read = steps.readBack ?? ((p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : ''));
  const have = new Set(linesOf(existsSync(home.write) ? readFileSync(home.write, 'utf8') : ''));
  const fresh = added.filter((l) => !have.has(l));
  if (fresh.length > 0) {
    mkdirSync(dirname(home.write), { recursive: true });
    const text = existsSync(home.write) ? readFileSync(home.write, 'utf8') : '';
    appendFileSync(home.write, `${text !== '' && !text.endsWith('\n') ? '\n' : ''}${fresh.join('\n')}\n`);
  }
  const there = new Set(linesOf(read(home.write)));
  const back = added.filter((l) => there.has(l));
  if (back.length !== added.length || sum(back) !== sum(added)) {
    say(`drafts move: ${added.length} rows of this branch, ${back.length} read back from ${home.write}: ${PUBLIC_INDEX} is left as it was`);
    return 1;
  }
  if (now !== before) writeFileSync(path, before);
  if (existsSync(local)) renameSync(local, `${local}.moved`);
  say(`drafts move: ${added.length} rows read back from the private index (${fresh.length} new there, sha256 ${sum(added).slice(0, 16)}); ${PUBLIC_INDEX} is as develop has it${now === before ? '' : ': commit it'}`);
  say(`drafts move: ${(steps.save ?? saveRecord)(home.record)}`);
  return 0;
}
