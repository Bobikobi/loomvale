/** The menu's Controls page names every key the game listens to for a player action. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { KEY_BUTTON, KEY_DIR, WALK_TOGGLE_KEY, type Button } from '../src/input';
import { CONTROLS, controlsFor } from '../src/ui/controls-list';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

/** How the page writes a key; a letter key is its letter. */
const WRITTEN: Record<string, string> = { Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Shift' };
const written = (code: string): string => WRITTEN[code] ?? code.replace(/^(Key|Digit|Numpad)/, '');
/** The rows a button's key belongs in. */
const ROWS: Partial<Record<Button, string[]>> = { a: ['Act'], b: ['Close a window', 'Throw a stone'], esc: ['Close a window', 'Menu'], bag: ['Bag'], journal: ['Journal'], menu: ['Menu'], jump: ['Jump'], turnLog: ['Turn log'] };

const says = (text: string, word: string): boolean => new RegExp(`\\b${word}\\b`).test(text);
const row = (name: string): string => CONTROLS.find(([k]) => k === name)?.[1] ?? '';

describe('the Controls page', () => {
  test('names the key of every button in the row of what it does, the jump too', () => {
    const missing = Object.entries(KEY_BUTTON).filter(([code, button]) => !(button.startsWith('place') ? ['Places on the bar'] : (ROWS[button] ?? [''])).every((name) => says(row(name), written(code))));
    expect(missing).toEqual([]);
  });

  test('names the keys that walk', () => {
    for (const code of Object.keys(KEY_DIR)) expect(row('Move'), code).toContain(code.startsWith('Arrow') ? 'Arrows' : written(code));
    expect(says(row('Slow walk'), WALK_TOGGLE_KEY)).toBe(true);
  });

  test('names every key a file of the game compares by its code, in the tables or outside them', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    const codes = new Set(files.flatMap((f) => [...readFileSync(join(SRC, f), 'utf8').matchAll(/\.code\s*[!=]==?\s*'(\w+)'/g)].map((m) => m[1]!)));
    expect([...codes], 'the read finds the keys outside the tables').toEqual(expect.arrayContaining(['KeyP', 'Escape', 'ShiftLeft']));
    const all = CONTROLS.map(([, keys]) => keys).join('\n');
    expect([...codes].filter((c) => !says(all, written(c)))).toEqual([]);
  });

  test('in the calm way it says what goes faster, and names the same keys; a page with no choice of pace keeps the list', () => {
    const calm = controlsFor(true);
    expect(calm.map(([k]) => k)).toEqual(CONTROLS.map(([k]) => ({ 'Slow walk': 'Go faster', Run: 'Brisk walk' })[k] ?? k));
    const of = (name: string) => calm.find(([k]) => k === name)![1];
    expect(says(of('Go faster'), 'Shift')).toBe(true);
    expect(says(of('Brisk walk'), WALK_TOGGLE_KEY)).toBe(true);
    expect(controlsFor(false)).toBe(CONTROLS);
  });

  test('where the bar is a row of places, a place is filled from the thing\'s card and nothing is dragged', () => {
    const fill = (rows: typeof CONTROLS) => rows.find(([k]) => k === 'Fill a place')![1];
    expect(fill(CONTROLS)).toMatch(/drag/i);
    for (const calm of [false, true]) {
      expect(fill(controlsFor(calm, true))).toMatch(/tap a number/);
      expect(fill(controlsFor(calm, true))).not.toMatch(/drag/i);
    }
    expect(controlsFor(true, true).some(([k]) => k === 'Go faster')).toBe(true);
  });
});
