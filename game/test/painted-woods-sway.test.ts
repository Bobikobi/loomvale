import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CROWN } from '../src/painted-clumps';
import type { BushMesh } from '../src/painted-clump-mesh';
import { REST_MS, TREE_TO, followOak, restsFor, shareAfter, swayOf, type Stood } from '../src/painted-woods-sway';
import type { WoodsData } from '../src/painted-woods';

const data = JSON.parse(readFileSync(new URL('../painted/valley-v1.woods.json', import.meta.url), 'utf8')) as WoodsData;

describe('a new tree rests while the window before her is open', () => {
  const tree = (share: number, drawn = true) => ({ share, rest: false, mesh: { drawn } as BushMesh });
  test('the window waits until the crown has eased to rest, and never more than the ease takes', () => {
    const q = tree(1);
    let waited = 0;
    while (!restsFor(q)) {
      const was = q.share;
      q.share = shareAfter(q.share, q.rest, 1000 / 60);
      // no frame moves the top by more than an eighth of its whole lean
      expect(was - q.share).toBeLessThan(0.125);
      waited += 1000 / 60;
    }
    expect(q.share).toBe(0);
    expect(waited).toBeLessThan(REST_MS + 20);
  });
  test('it comes back as slowly, from rest', () => {
    expect(shareAfter(0, false, 1000 / 60)).toBeLessThan(0.125);
    expect(shareAfter(0.99, false, 1000)).toBe(1);
  });
  test('a thing that does not sway, and a tree its mesh does not draw, hold no window up', () => {
    expect(restsFor(undefined)).toBe(true);
    expect(restsFor(tree(1, false))).toBe(true);
  });
});

describe('the trees of the woods file that sway', () => {
  const fresh = data.trees.filter((t) => t.kind === 'props/new_tree');
  test('are within the size the mesh takes', () => {
    expect(fresh.length).toBeGreaterThan(20);
    for (const t of fresh) expect(Math.max(t.w, t.h), t.id).toBeLessThanOrEqual(TREE_TO);
    expect(swayOf({}).to).toBeGreaterThan(CROWN.to);
  });
  test('a low shrub goes as a bush and never as a crown on a trunk; a stated trunk is a share of the height', () => {
    for (const t of fresh) if (t.h < 55) expect(t.sway, t.id).toBe('bush');
    for (const t of data.trees) if (typeof t.sway === 'number') expect(t.sway > 0 && t.sway < 0.7, t.id).toBe(true);
    expect(swayOf({ sway: 'bush' }).crown).toBe(false);
    expect(swayOf({ sway: 0.5 })).toMatchObject({ crown: true, hold: 0.5 });
  });
});

describe('an oak one can fell shows its mesh only while it stands full grown', () => {
  const oak = () => {
    const spr = { visible: true, active: true, alpha: 1, depth: 300, x: 40, scaleX: 0.25, flipX: false, angle: 0, texture: { key: 'seat1f:cut12:props/tree_oak' } };
    const said = { visible: true, reach: true, alpha: 0, depth: 0, sorts: 0 };
    const mesh = {
      setVisible: (on: boolean) => void (said.visible = on), setReach: (on: boolean) => void (said.reach = on),
      setAlpha: (a: number) => void (said.alpha = a), setDepth: (d: number) => { said.depth = d; said.sorts++; },
    } as unknown as BushMesh;
    const stood: Stood = { key: spr.texture.key, x: 40, scaleX: 0.25, flipX: false, alpha: Number.NaN, depth: Number.NaN };
    return { spr, said, q: { spr, mesh, stood, share: 1, on: true } };
  };
  test.each([
    ['struck', { angle: 1.5 }], ['shaken', { x: 41 }], ['a stump', { texture: { key: 'cut30:props/oak_stump' } }],
    ['growing back', { scaleX: 0.14 }], ['gone', { visible: false }],
  ])('%s: the sprite shows, and the mesh comes back from rest', (_, change) => {
    const { spr, said, q } = oak();
    expect(followOak(q)).toBe(true);
    const was = { ...spr };
    Object.assign(spr, change);
    expect(followOak(q)).toBe(false);
    expect(said).toMatchObject({ visible: false, reach: false });
    expect(q.share).toBe(0);
    Object.assign(spr, was);
    expect(followOak(q)).toBe(true);
    expect(said.visible).toBe(true);
    expect(q.share).toBe(0);
  });
  test('it takes the alpha and the row of its sprite, and sorts the list only when the row changed', () => {
    const { spr, said, q } = oak();
    for (let i = 0; i < 5; i++) followOak(q);
    expect(said).toMatchObject({ alpha: 1, depth: 300, sorts: 1 });
    spr.depth = 301;
    spr.alpha = 0.5;
    followOak(q);
    expect(said).toMatchObject({ alpha: 0.5, depth: 301, sorts: 2 });
  });
});
