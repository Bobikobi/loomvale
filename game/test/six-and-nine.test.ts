import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

it('draws 6 and 9 from the mending face, ahead of the game face, whose 6 reads as 8', () => {
  const face = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]!).find((b) => b.includes("'Jersey Mends'"))!;
  expect(face).toMatch(/unicode-range:\s*U\+0036,\s*U\+0039;/);
  expect(face).toMatch(/font-weight:\s*700;/);
  expect(face).toMatch(/size-adjust:\s*80%;/);
  const file = /url\('([^']+)'\)/.exec(face)![1]!;
  expect(existsSync(new URL(`../public${file}`, import.meta.url))).toBe(true);
  expect(/--font:\s*([^;]+);/.exec(css)![1]!.startsWith("'Jersey Mends', 'Jersey 15',")).toBe(true);
});
