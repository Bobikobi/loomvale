/** Every race stands about as tall in the page's windows (the race cards, the gear window), whatever part of its frame it is drawn in, with its soles on one row. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { STAND_ROWS, bodyVars } from '../src/body-rows';

const KIT = 'core/base-kit:chars/';
const css = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), 'utf8');
/** each size the windows use: its name, the scale the window gives a frame that is filled, the CSS px a sheet px has before it, and the style sheet that reads it */
type Size = readonly [name: string, step: number, px: number, file: string];
const SIZES: readonly Size[] = [['card', 1, 0.75, 'style.css'], ['phone', 1.25, 1, 'ui/kit.css'], ['small', 2, 1, 'ui/kit.css'], ['large', 3, 1, 'ui/kit.css']];

/** where a race's head and soles stand, CSS px under the middle of its box, at one size */
function stands(race: string, [name, step, px]: Size): { top: number; sole: number; scale: number } {
  const ref = `${KIT}${race}_idle_front`;
  const vars = new Map(bodyVars(ref, 128, px).split(';').map((v) => v.split(':') as [string, string]));
  const scale = Number(vars.get(`--body-${name}`) ?? step);
  const shift = (parseFloat(vars.get(`--body-${name}-y`) ?? '0') / 100) * 128 * px;
  const [first, last] = STAND_ROWS[ref]!;
  return { top: (first - 64) * scale * px + shift, sole: (last + 1 - 64) * scale * px + shift, scale: scale * px };
}

describe('a body in the page\'s windows', () => {
  test.each(SIZES)('at the size %s the human stands as tall as the elf, within a twelfth, with her soles on the same row', (...size) => {
    const [her, elf] = [stands('human', size), stands('elf', size)];
    expect(her.sole).toBeCloseTo(elf.sole, 0);
    const share = (her.sole - her.top) / (elf.sole - elf.top);
    expect(share).toBeGreaterThan(11 / 12);
    expect(share).toBeLessThan(13 / 12);
  });
  test('on a card and in the large gear window her pixels stay even: whole CSS px a sheet px', () => {
    for (const size of SIZES.filter(([name]) => name !== 'phone')) expect(stands('human', size).scale).toBeCloseTo(Math.round(stands('human', size).scale), 3);
  });
  test('a sheet that fills its frame, and one nobody measured, are left alone', () => {
    for (const race of ['elf', 'skeleton']) expect(bodyVars(`${KIT}${race}_idle_front`, 128, 1), race).toBe('');
    expect(bodyVars(`${KIT}human_down`, 128, 1)).toBe('');
  });
  test('the style sheets read both properties of every size', () => {
    for (const [name, step, , file] of SIZES) {
      expect(css(file), name).toContain(`var(--body-${name}, ${step})`);
      expect(css(file), name).toContain(`var(--body-${name}-y, 0%)`);
    }
  });
});
