/** What stands up sorts by its foot row, whether or not a body can cross its tile: the figure is never drawn over a thing she stands behind (the owner's rule for trees). */
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import classesFile from '../../tools/src/angles/classes.json' with { type: 'json' };
import { loadBundle } from '../../tools/test/helpers/world.js';
import { variantBase } from '../src/cast';
import { LIES_FLAT, figureDepth, propDepth } from '../src/prop-depth';

const T = 16;
const FLAT = 2;
/** more than any body's drawn feet reach below its row, in world units */
const FEET = 4;
const CLASS = classesFile.sprites as Record<string, string>;
const nameOf = (sprite: string): string => sprite.slice(sprite.lastIndexOf('/') + 1);
/** `core/base-kit:props/dead_tree` is `core/props/dead_tree` in the classes. */
const classOf = (sprite: string): string | undefined => CLASS[sprite.replace(/\/[^/:]+:/, '/')];
const isFlat = (cls: string): boolean => cls.startsWith('flat-');

const props = loadBundle().map.props;
const crossed = props.filter((p) => !p.solid);
const depthOf = (p: (typeof props)[number]): number => propDepth(nameOf(p.sprite), p.solid, (p.y + p.h) * T, FLAT);
const bodyOn = (row: number, feet: number): number => figureDepth(row * T + T / 2, feet, Infinity);

describe('the valley\'s props a body can cross', () => {
  test('each has a class, by name', () => {
    expect(crossed.filter((p) => classOf(p.sprite) === undefined).map((p) => `${p.sprite} at ${p.x},${p.y}: add it to tools/src/angles/classes.json`)).toEqual([]);
    expect(new Set(crossed.map((p) => isFlat(classOf(p.sprite) ?? ''))).size, 'both kinds are there, so both rules are tried').toBe(2);
  });

  test('what stands covers a body on the tile behind and is covered by one in front; what lies flat is under both', () => {
    const wrong: string[] = [];
    for (const p of crossed) {
      const flat = isFlat(classOf(p.sprite) ?? '');
      for (const feet of [0, FEET]) {
        const covers = depthOf(p) > bodyOn(p.y - 1, feet);
        const covered = depthOf(p) < bodyOn(p.y + p.h, feet);
        if (covers === flat || !covered) wrong.push(`${nameOf(p.sprite)} ${p.x},${p.y}: depth ${depthOf(p)}, behind ${bodyOn(p.y - 1, feet)}, in front ${bodyOn(p.y + p.h, feet)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

test('every solid tree covers a body behind it too', () => {
  const trees = props.filter((p) => /(^|_)tree(_|$)/.test(nameOf(p.sprite)));
  expect(trees.length).toBeGreaterThan(1);
  for (const p of trees) expect(depthOf(p), `${nameOf(p.sprite)} ${p.x},${p.y}`).toBeGreaterThan(bodyOn(p.y - 1, FEET));
});

test('the game\'s list of flat props is the classes\' own', () => {
  const flat = Object.entries(CLASS).filter(([key, cls]) => key.includes('/props/') && isFlat(cls)).map(([key]) => variantBase(nameOf(key)));
  expect([...LIES_FLAT].sort()).toEqual([...new Set(flat)].sort());
});

test('the scene sorts no prop by whether a body can cross it', () => {
  const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
  expect(world.match(/\.solid\b[^;\n]*\?[^;\n]*DEPTH\.flat/g)).toBeNull();
  expect(world.match(/propDepth\(/g)?.length).toBe(3);
});
