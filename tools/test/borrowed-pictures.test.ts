/** An item shows its own picture: a new borrower fails, a listed one passes, a stale line fails, a creator's item is only told. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Bundle } from '@game/kernel';
import { SHOWS, WAITING_FILE, borrowedIssues, borrowedLine, borrowedOf, checkBorrowed, readBorrowedWaiting, shownItems } from '../src/borrowed-pictures';
import { runCheck } from '../src/check';
import { RATCHETS, checkRatchets } from '../src/decisions/ratchets';
import { REPO_ROOT } from '../src/load';

const BRANCH = 'core/base-kit:items/branch';
const branch = { id: 'core/branch', sprite: BRANCH };
const cloak = { id: 'core/light-cloak', sprite: BRANCH };

let valley: Bundle;
beforeAll(() => {
  const found = runCheck().assembled.bundle;
  if (!found) throw new Error('Content did not assemble into a bundle.');
  valley = found;
});

/** The game's items with one of them put on another picture. */
const onPicture = (id: string, sprite: string): Bundle => {
  const b = structuredClone(valley);
  b.items[id]!.sprite = sprite;
  return b;
};

describe('a borrowed picture', () => {
  it('fails, and the line names the item, whose picture it is and the picture; the owner of the picture is not named', () => {
    const issues = checkBorrowed([branch, cloak, { id: 'core/sandals', sprite: BRANCH }], { 'core/sandals': 'waits' }, {});
    expect(issues.map((i) => [i.where, i.level])).toEqual([['core/light-cloak.sprite', 'error']]);
    expect(issues[0]!.message).toContain(`shows the picture of core/branch (${BRANCH})`);
  });

  it('passes when it is listed; a listed item that borrows no more fails, and so does a line with no reason', () => {
    expect(checkBorrowed([branch, cloak], { 'core/light-cloak': 'waits' }, {})).toEqual([]);
    const own = { id: 'core/light-cloak', sprite: 'core/base-kit:items/light-cloak' };
    expect(checkBorrowed([branch, own], { 'core/light-cloak': 'waits' }, {}).map((i) => [i.file, i.where, i.level])).toEqual([[WAITING_FILE, 'core/light-cloak', 'error']]);
    expect(checkBorrowed([branch, cloak], { 'core/light-cloak': ' ' }, {})[0]!.message).toMatch(/does not say why/);
  });

  it('is both items when the picture is named after neither', () => {
    const bone = 'core/base-kit:items/long-bone';
    const bones = [{ id: 'core/hare-bone', sprite: bone }, { id: 'core/roe-bone', sprite: bone }];
    expect(borrowedOf(bones, {}).map((b) => b.id)).toEqual(['core/hare-bone', 'core/roe-bone']);
    expect(borrowedOf(bones)).toEqual([]);
    // a third bone is not covered by the row that names two
    expect(borrowedOf([...bones, { id: 'core/wolf-bone', sprite: bone }]).map((b) => b.id)).toEqual(['core/wolf-bone']);
  });

  it("is a warning on a creator's item, which may have the picture's name and still not own it", () => {
    const theirs = { id: 'maru/branch', sprite: BRANCH };
    expect(checkBorrowed([theirs, branch], {}, {}).map((i) => [i.where, i.level])).toEqual([['maru/branch.sprite', 'warning']]);
    // no core item has this name, and the picture is still the core's
    const meat = 'core/base-kit:items/raw-meat';
    const all = checkBorrowed([{ id: 'maru/raw-meat', sprite: meat }, { id: 'core/hare-meat', sprite: meat }], {}, { [meat]: { items: ['core/hare-meat'], why: 'x' } });
    expect(all.map((i) => [i.where, i.level])).toEqual([['maru/raw-meat.sprite', 'warning']]);
    const own = 'maru/kit:items/plum';
    expect(borrowedOf([{ id: 'maru/plum', sprite: own }, { id: 'maru/plum-jam', sprite: own }], {}).map((b) => b.id)).toEqual(['maru/plum-jam']);
  });

  it('a SHOWS row the content left fails', () => {
    expect(checkBorrowed([branch], {}, { [BRANCH]: { items: ['core/twig'], why: 'x' } }).map((i) => i.where)).toEqual(['core/twig']);
  });
});

describe('the game', () => {
  it('has no borrower off the list and no stale line', () => {
    // errors alone: a creator's item may start on a core picture, which the rule tells in a warning (the guide's "One item of your own")
    expect(borrowedIssues(valley, {}, REPO_ROOT).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('refuses the walking staff on the branch, and lets the light cloak leave the list with a picture of its own', () => {
    const errors = (b: Bundle) => borrowedIssues(b, {}, REPO_ROOT).filter((i) => i.level === 'error');
    expect(errors(onPicture('core/walking-staff', BRANCH)).map((i) => i.where)).toEqual(['core/walking-staff.sprite']);
    expect(errors(onPicture('core/light-cloak', 'core/base-kit:items/light-cloak')).map((i) => i.file)).toEqual([WAITING_FILE]);
  });

  it('names only items that exist in SHOWS', () => {
    const ids = new Set(shownItems(valley).map((i) => i.id));
    for (const row of Object.values(SHOWS)) for (const id of row.items) expect(ids.has(id), id).toBe(true);
  });
});

describe('the list', () => {
  it('is a registered ratchet: a new line is refused against the base', () => {
    const ratchet = RATCHETS.find((r) => r.file === WAITING_FILE)!;
    const list = readBorrowedWaiting(REPO_ROOT);
    const text = JSON.stringify(list);
    expect(checkRatchets(() => text, () => text, [ratchet])).toEqual([]);
    expect(checkRatchets(() => JSON.stringify({ ...list, 'core/walking-staff': 'x' }), () => text, [ratchet])).toHaveLength(1);
  });

  it('is told by name in one line', () => {
    expect(borrowedLine({ 'core/light-cloak': 'x', 'core/sandals': 'y' })).toMatch(/2 items .*: light-cloak, sandals$/);
    expect(borrowedLine({})).toMatch(/every item shows its own/);
  });
});
