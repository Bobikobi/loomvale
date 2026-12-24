/**
 * The contact cells a stop ends on, read a sheet at a time ahead of the first stop (game/src/walk-contacts.ts), are the ones the pixel by pixel read gave, on every walk
 * sheet the kit has.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { gaitSheets, type ClipSprites } from '../../game/src/clips';
import { contactCells, soleRows } from '../../game/src/foot-track';
import { WalkContacts } from '../../game/src/walk-contacts';

const KIT = 'content/kit/core';
interface Entry { file: string; frames: number; w: number; h: number; clip?: { race: string } }
const kit = (JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Entry> } }).kit.sprites;
const races = [...new Set(Object.values(kit).flatMap((s) => (s.clip ? [s.clip.race] : [])))];
const sheets = races.flatMap((race) => gaitSheets(kit as unknown as ClipSprites, race));

/** The sheets as the texture manager gives them, and a page that counts the pictures read. */
function page() {
  const images = new Map(sheets.map(([key]) => {
    const { width, height, data } = PNG.sync.read(readFileSync(join(KIT, kit[key]!.file)));
    return [key, { width, height, data }] as const;
  }));
  const reads: number[] = [];
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => {
    let image: { data: Buffer } | undefined;
    return { drawImage: (i: { data: Buffer }) => { image = i; }, getImageData: (_x: number, _y: number, w: number, h: number) => { reads.push(w * h); return { data: image!.data }; } };
  } }) });
  const textures = {
    exists: (key: string) => images.has(key),
    getFrame: (key: string, cell: number) => {
      const image = images.get(key)!;
      const { w, h } = kit[key]!;
      const across = image.width / w;
      return { cutX: (cell % across) * w, cutY: Math.floor(cell / across) * h, cutWidth: w, cutHeight: h, source: { image } };
    },
  };
  const slices: ((left?: number) => void)[] = [];
  const contacts = new WalkContacts(textures as never, (run) => { slices.push((left = 8) => run({ timeRemaining: () => left })); });
  return { images, reads, slices, contacts, textures };
}

/** The read before this: one pixel at a time, through the frame's own cut. */
function byPixel(p: ReturnType<typeof page>, key: string, frames: number): ReturnType<typeof soleRows> {
  const { width, data } = p.images.get(key)!;
  return soleRows((cell, x, y) => {
    const f = p.textures.getFrame(key, cell);
    return data[((f.cutY + y) * width + f.cutX + x) * 4 + 3]! > 0;
  }, frames, kit[key]!.w, kit[key]!.h);
}

afterEach(() => vi.unstubAllGlobals());

describe('the contact cells of the walk sheets', () => {
  test('the kit has the walk sheets of three races in three views', () => {
    expect(sheets.length).toBeGreaterThanOrEqual(9);
    expect(sheets.map(([key]) => key)).toEqual(expect.arrayContaining(['chars/human_jog_front', 'chars/human_jog_back', 'chars/human_jog_left']));
  });

  test.each(sheets)('%s: the same sole rows and cells as pixel by pixel', (key, frames, sole) => {
    const p = page();
    const cells = p.contacts.of(key, frames, sole);
    expect(cells.length).toBeGreaterThan(0);
    const rows = byPixel(p, key, frames);
    expect(p.contacts.soles(key, frames)).toEqual(rows);
    expect(cells).toEqual(contactCells(rows, sole));
  });

  test('a gait whose foot travels with the ground names the row she stands on, and a stop finds a pose at it within a third of a cycle', () => {
    const named = sheets.filter(([, , sole]) => sole !== undefined);
    expect(named.map(([key]) => key).sort()).toEqual(['chars/human_jog_back', 'chars/human_jog_front', 'chars/human_run_front']);
    for (const [key, frames, sole] of named) {
      const cells = page().contacts.of(key, frames, sole);
      const wait = Array.from({ length: frames }, (_, c) => Array.from({ length: frames }, (_, k) => k).find((k) => cells.includes((c + k) % frames))!);
      expect(Math.max(...wait), key).toBeLessThanOrEqual(frames / 3);
      // read by its lowest row, as every other sheet, the same drawing names two poses half a cycle apart
      expect(contactCells(page().contacts.soles(key, frames)).length, key).toBe(2);
    }
  });

  test('asked for ahead, each slice reads one picture at most and a stop reads none', () => {
    const p = page();
    p.contacts.ahead(sheets);
    p.contacts.ahead(sheets);
    expect(p.reads).toHaveLength(0);
    expect(p.slices).toHaveLength(1);
    while (p.slices.length > 0) {
      const before = p.reads.length;
      p.slices.shift()!();
      expect(p.reads.length - before).toBeLessThanOrEqual(1);
    }
    expect(p.reads).toHaveLength(sheets.length);
    for (const [key, frames] of sheets) p.contacts.of(key, frames);
    expect(p.reads).toHaveLength(sheets.length);
  });

  test('a slice with no time left reads nothing and asks for another', () => {
    const p = page();
    p.contacts.ahead(sheets);
    p.slices.shift()!(0);
    expect(p.reads).toHaveLength(0);
    expect(p.slices).toHaveLength(1);
    p.slices.shift()!();
    expect(p.reads).toHaveLength(1);
  });

  test('a sheet that is not loaded is passed over, and one a stop needs first is read then, once', () => {
    const p = page();
    const [key, frames] = sheets[0]!;
    p.contacts.ahead([['chars/none', 8], [key, frames]]);
    p.contacts.of(key, frames);
    while (p.slices.length > 0) p.slices.shift()!();
    expect(p.reads).toHaveLength(1);
  });
});
