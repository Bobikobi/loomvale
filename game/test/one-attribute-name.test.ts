import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = new URL('../../', import.meta.url).pathname;
const files = (dir: string, ext: string): string[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith(ext)).map((f) => join(root, dir, f));
const names: Record<string, string> = JSON.parse(readFileSync(join(root, 'content/core/params.json'), 'utf8')).params.attribute_names;

// a second name is the id written as a word ("Senses" for Keen eyes), or a name spelled again in the client's code
const ids = Object.entries(names).filter(([id, name]) => name.toLowerCase() !== id).map(([id]) => id[0]!.toUpperCase() + id.slice(1));
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');

it('gives each attribute one name on screen, the content\'s', () => {
  expect(ids.sort()).toEqual(['Agility', 'Senses']);
  const found: string[] = [];
  const spelled = new RegExp(`\\b(${ids.join('|')})\\b|['"\`](${Object.values(names).filter((n) => n.includes(' ')).join('|')})\\b`);
  for (const file of files('game/src', '.ts')) if (spelled.test(code(readFileSync(file, 'utf8')))) found.push(file);
  const word = new RegExp(`\\b(${ids.join('|')})\\b`);
  for (const file of files('content', '.json')) if (word.test(readFileSync(file, 'utf8'))) found.push(file);
  expect(found).toEqual([]);
});

it('never makes an attribute\'s label out of its id', () => {
  const made = /\b(attr|e\.attr)(\[0\]!?|\.charAt\(0\))\??\.toUpperCase\(\)/;
  expect(files('game/src', '.ts').filter((f) => made.test(readFileSync(f, 'utf8')))).toEqual([]);
});
