import { beforeAll, expect, test } from 'vitest';
import type { Bundle } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { noteName } from '../src/note-name';

let base: Bundle;
const named = (ref: string): string => noteName(ref, (r) => base.sprites[r] !== undefined);
beforeAll(() => {
  base = loadBundle();
});

/** Every name a player reads: the prompt's name of each prop with a note, and every title, name and label of the content. */
function names(): string[] {
  const out = base.map.props.filter((p) => p.note).map((p) => named(p.sprite));
  const walk = (v: unknown): void => {
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if ((k === 'title' || k === 'name' || k === 'label') && typeof x === 'string') out.push(x);
      else walk(x);
    }
  };
  walk(base);
  return out;
}

test('no name a player reads ends in a lone letter', () => {
  expect(names().filter((n) => /\s[a-z]$/.test(n))).toEqual([]);
});

test('a note\'s prop is called by the thing, not by its picture file', () => {
  const name = (id: string): string => named(base.map.props.find((p) => p.id === id)!.sprite);
  expect([name('core/hill-lantern'), name('core/town-lantern'), name('core/marked-stone')]).toEqual(['lantern post', 'lantern post', 'standing stone']);
});

test('a material is dropped only from a thing drawn without it too', () => {
  const has = (ref: string): boolean => ref === 'a/b:props/well';
  expect(['a/b:props/well_stone', 'a/b:props/well_wood_b', 'a/b:props/bob_standing_stone', 'a/b:props/cut_standing_stone'].map((r) => noteName(r, has)))
    .toEqual(['well', 'well', 'bob standing stone', 'cut standing stone']);
});
