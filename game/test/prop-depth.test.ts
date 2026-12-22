/** The figure is never drawn over a tree she stands behind (the owner's rule), a tree she can walk past included. */
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world.js';
import { FEET_TIE, figureDepth, isTree, propDepth } from '../src/prop-depth';

const T = 16;
const FLAT = 2;
/** more than any body's drawn feet reach below its row, in world units */
const FEET = 4;
const nameOf = (sprite: string): string => sprite.slice(sprite.lastIndexOf('/') + 1);

const props = loadBundle().map.props;
const trees = props.filter((p) => isTree(nameOf(p.sprite)));
const depthOf = (p: (typeof props)[number]): number => propDepth({ name: nameOf(p.sprite), solid: p.solid }, (p.y + p.h) * T, FLAT);
const bodyOn = (row: number, feet: number): number => figureDepth(row * T + T / 2, feet, Infinity);

describe('a tree of the valley and a body beside it', () => {
  test('the valley has a tree a foot may cross, so the rule is tried', () => {
    expect(trees.filter((p) => !p.solid).length).toBeGreaterThan(0);
  });

  test('a body on the tile behind is under the tree, a body on the tile in front is over it', () => {
    for (const p of trees) {
      const at = `${nameOf(p.sprite)} ${p.x},${p.y} solid ${p.solid}`;
      for (const feet of [0, FEET]) {
        expect(bodyOn(p.y - 1, feet), `behind ${at}`).toBeLessThan(depthOf(p));
        expect(bodyOn(p.y + p.h, feet), `in front of ${at}`).toBeGreaterThan(depthOf(p));
      }
    }
  });
});

describe('the other props', () => {
  test('what lies on the ground stays under every body, and a hanging board stands', () => {
    expect(propDepth({ name: 'crossing_mark', solid: false }, 80, FLAT)).toBe(FLAT);
    expect(propDepth({ name: 'grass_tall', solid: false }, 80, FLAT)).toBe(FLAT);
    expect(propDepth({ name: 'sign_town_board', solid: false, hangs: true }, 80, FLAT)).toBe(80);
    expect(propDepth({ name: 'street_lamp', solid: true }, 80, FLAT)).toBe(80);
  });

  test('a tree is told by its name, not by a word that holds it', () => {
    expect(['tree_oak', 'dead_tree', 'young_tree'].every(isTree)).toBe(true);
    expect(['street_lamp', 'stump', 'fallen_log'].some(isTree)).toBe(false);
  });

  test('the scene takes both depths from here', () => {
    const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
    expect(world).toContain('img.setDepth(propDepth({ name, solid: p.solid, hangs: pivot !== undefined }, bottom, DEPTH.flat));');
    expect(world).toContain('this.player.setDepth(figureDepth(y, feetBelow(this.player), this.sortCap));');
    expect(FEET_TIE).toBeLessThan(1);
  });
});
