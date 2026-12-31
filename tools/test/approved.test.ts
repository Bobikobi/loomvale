/** The approved pictures: the kit's file is the picture that was approved, and a row takes new pixels only with a new record. */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APPROVED_FILE, approvedIssues, approvedPicture, pixelHash, type ApprovedList } from '../src/kit/approved';
import { REPO_ROOT } from '../src/load';

const text = readFileSync(join(REPO_ROOT, APPROVED_FILE), 'utf8');
const list = JSON.parse(text) as ApprovedList;
const FIXTURES = join(REPO_ROOT, 'tools', 'test', 'fixtures', 'approved');
const RUBBLE = 'core/props/rubble';
const HEAD = 'core/props/statue_head';

describe('the approved pictures', () => {
  let dir = '';
  const put = (name: string, from: string): void => { const to = join(dir, approvedPicture(name)); mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); };
  const said = (head: ApprovedList | null, base: ApprovedList | null = null): string[] =>
    approvedIssues(head && JSON.stringify(head), base && JSON.stringify(base), dir).map((i) => `${i.where}: ${i.message}`);
  const only = (name: string): ApprovedList => ({ [name]: list[name]! });
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'approved-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('passes on the kit as it stands, row by row, with nothing but a hash and a record id in a row', () => {
    expect(approvedIssues(text, null, REPO_ROOT)).toEqual([]);
    expect(Object.keys(list).length).toBeGreaterThanOrEqual(26);
    for (const row of Object.values(list)) {
      expect(Object.keys(row).sort()).toEqual(['pixels', 'record']);
      expect(row.pixels).toMatch(/^[0-9a-f]{16}$/);
      expect(row.record).toMatch(/^[a-z]+:[\w:-]+$/);
    }
  });

  it('fails on the rubble that stood in the kit before the pick: another candidate of the same board', () => {
    put(RUBBLE, join(FIXTURES, 'rubble-before-pick.png'));
    expect(said(only(RUBBLE))).toEqual([expect.stringContaining('is not the picture that was approved')]);
    expect(said(only(RUBBLE))[0]).toContain('its pixels are 54ff3a27b8becf97, the row says b5cd52217f03aa1d');
  });

  it('fails on the stone head that landed in place of the picked one', () => {
    put(HEAD, join(FIXTURES, 'statue-head-not-picked.png'));
    const picked = { [HEAD]: { pixels: '25fecfd30132c18e', record: 'hub:valley-last-16px-head:head' } }; // the picked draft as the importer brought it to the kit's size
    expect(said(picked)[0]).toContain('its pixels are c03ab0d375e7d85a, the row says 25fecfd30132c18e');
  });

  it('reads pixels, not bytes: a picture packed again is the same, and one changed pixel is not', () => {
    const file = join(REPO_ROOT, approvedPicture(RUBBLE));
    const png = PNG.sync.read(readFileSync(file));
    const packed = PNG.sync.write(png, { deflateLevel: 0 }); // stored whole, so never the bytes the kit's own packing gives
    expect(packed.equals(readFileSync(file))).toBe(false);
    put(RUBBLE, file);
    writeFileSync(join(dir, approvedPicture(RUBBLE)), packed);
    expect(said(only(RUBBLE))).toEqual([]);
    const opaque = png.data.findIndex((v, i) => i % 4 === 3 && v === 255);
    png.data[opaque - 1] = png.data[opaque - 1]! ^ 1;
    writeFileSync(join(dir, approvedPicture(RUBBLE)), PNG.sync.write(png));
    expect(said(only(RUBBLE))).toHaveLength(1);
  });

  it('counts no colour under a fully transparent pixel', () => {
    const a = new PNG({ width: 2, height: 1 });
    const b = new PNG({ width: 2, height: 1 });
    a.data.set([9, 9, 9, 0, 1, 2, 3, 255]);
    b.data.set([0, 0, 0, 0, 1, 2, 3, 255]);
    expect(pixelHash(a)).toBe(pixelHash(b));
    expect([...a.data.subarray(0, 3)]).toEqual([9, 9, 9]); // the shared decode is left as it was
  });

  it('takes a new picture only with a new record', () => {
    put(RUBBLE, join(FIXTURES, 'rubble-before-pick.png'));
    const base = only(RUBBLE);
    expect(said({ [RUBBLE]: { ...list[RUBBLE]!, pixels: '54ff3a27b8becf97' } }, base)).toEqual([expect.stringContaining('took new pixels under the old record')]);
    expect(said({ [RUBBLE]: { pixels: '54ff3a27b8becf97', record: 'hub:a-later-card:rubble' } }, base)).toEqual([]);
  });

  it('refuses a row with no record id, and a list that cannot be read', () => {
    put(RUBBLE, join(FIXTURES, 'rubble-before-pick.png'));
    for (const record of ['', undefined as unknown as string, 'approved'])
      expect(said({ [RUBBLE]: { pixels: '54ff3a27b8becf97', record } }, only(RUBBLE))).toEqual([expect.stringContaining('names no record')]);
    expect(approvedIssues('<<<<<<< HEAD', null, dir).map((i) => i.message)).toEqual([expect.stringContaining('is not JSON')]);
  });

  it('refuses a row taken off while its picture stays, a lost list and a picture that is gone', () => {
    put(RUBBLE, join(REPO_ROOT, approvedPicture(RUBBLE)));
    expect(said({}, only(RUBBLE))).toEqual([expect.stringContaining('put the row back')]);
    expect(said(null, only(RUBBLE))).toHaveLength(1);
    rmSync(join(dir, approvedPicture(RUBBLE)));
    expect(said(only(RUBBLE))).toEqual([expect.stringContaining('is gone')]);
    expect(said({}, only(RUBBLE))).toEqual([]);
  });
});
