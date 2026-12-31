import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { runCheck } from '../src/check';
import { DOMED_CROWNS, NORMALS, ROOT_MARK, fileHash, leafMark, normalSheet, reliefOf, rootKindSheet, waitsWithItsTree } from '../src/kit/normals';
import { crownDiffers, ROOT_KINDS, ROOT_KIT, rootKindProblem } from '../src/kit/root-kinds';
import { CONTENT_DIR } from '../src/load';
import { readPng } from '../src/pngcache';

const at = (name: string): PNG => readPng(join(CONTENT_DIR, 'kit', 'core', `${name}.png`));
/** a copy with one pixel painted: the decoded pictures are shared, so none is changed in place */
const painted = (png: PNG, x: number, y: number): PNG => {
  const out = new PNG({ width: png.width, height: png.height });
  png.data.copy(out.data);
  out.data.set([200, 40, 200, 255], (y * png.width + x) * 4);
  return out;
};

describe('a root kind is its first drawing, crown and trunk', () => {
  test.each(Object.entries(ROOT_KINDS))('%s: not one pixel over the roots differs, and the roots do', (name, { first, roots }) => {
    expect(crownDiffers(at(first), at(name), roots)).toBe(0);
    expect(crownDiffers(at(first), at(name), 0)).toBeGreaterThan(50);
    expect(rootKindProblem(name, at(first), at(name))).toBeUndefined();
  });

  test('one wrong pixel in the crown, or in the trunk on the last row over the roots, is refused; one in the roots is not', () => {
    const [name, { first, roots }] = Object.entries(ROOT_KINDS)[0]!;
    const [oak, kind] = [at(first), at(name)];
    expect(rootKindProblem(name, oak, painted(kind, 64, 40))).toContain('1 pixel(s) of its crown or trunk');
    expect(rootKindProblem(name, oak, painted(kind, 64, kind.height - roots - 1))).toContain('1 pixel(s)');
    expect(rootKindProblem(name, oak, painted(kind, 64, kind.height - roots))).toBeUndefined();
    // another tree altogether
    expect(rootKindProblem(name, oak, at('props/dead_tree'))).toContain('props/tree_oak');
  });

  test('its row in the light maps\' lock changes with its tree\'s picture, whose light it holds', () => {
    const file = (name: string) => join(CONTENT_DIR, 'kit', 'core', `${name}.png`);
    for (const [name, { first }] of Object.entries(ROOT_KINDS).filter(([, r]) => DOMED_CROWNS.has(ROOT_KIT + r.first))) expect(leafMark(ROOT_KIT + name, file(name)), name).toBe(`${ROOT_MARK}+${fileHash(file(first))}`);
  });

  test('it is lit as its tree while the tree waits for its light, and leaves the wait together with it', () => {
    for (const [name, { first }] of Object.entries(ROOT_KINDS)) {
      expect(DOMED_CROWNS.has(ROOT_KIT + name), name).toBe(false);
      expect(reliefOf(ROOT_KIT + name, at(name)) === NORMALS, name).toBe(DOMED_CROWNS.has(ROOT_KIT + first));
      expect(waitsWithItsTree(ROOT_KIT + name, at(name), new Set([ROOT_KIT + first])), name).toBe(true);
      expect(waitsWithItsTree(ROOT_KIT + name, at(name), new Set()), name).toBe(false);
    }
  });

  test('its map is the tree\'s own over the roots, and no dome on the roots', () => {
    for (const [name, { first, roots }] of Object.entries(ROOT_KINDS)) {
      const map = rootKindSheet(ROOT_KIT + name, at(name))!;
      const tree = normalSheet(at(first));
      const over = Math.floor((map.height * (at(name).height - roots)) / at(name).height) * map.width * 4;
      expect(map.data.subarray(0, over).equals(tree.data.subarray(0, over)), name).toBe(true);
      expect(readPng(join(CONTENT_DIR, 'kit', 'core', `${name}_n.png`)).data.equals(map.data), name).toBe(true);
    }
    expect(rootKindSheet(ROOT_KIT + 'props/tree_oak', at('props/tree_oak'))).toBeUndefined();
  });

  test('a changed crown, another kit or another name has no right to its light', () => {
    const [name, { first }] = Object.entries(ROOT_KINDS)[0]!;
    const waits = new Set([ROOT_KIT + first]);
    expect(waitsWithItsTree(ROOT_KIT + name, painted(at(name), 64, 40), waits)).toBe(false);
    expect(reliefOf(ROOT_KIT + name, painted(at(name), 64, 40)).flat).toBe(true);
    expect(waitsWithItsTree(`x/kit:${name}`, at(name), waits)).toBe(false);
    expect(waitsWithItsTree(`${ROOT_KIT}props/tree_oak_z`, at(name), waits)).toBe(false);
  });

  test('the check says the size of the first drawing and nothing of its root kinds', () => {
    const said = runCheck().issues.map((i) => i.where).filter((w) => /props\/tree_oak/.test(w) && w.startsWith('art.scale.'));
    expect(said).toEqual(['art.scale.core/base-kit:props/tree_oak']);
  });
});
