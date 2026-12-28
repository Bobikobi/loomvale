// A mesh bush and the off-view cull keep the same camera bit on the same sprite (painted-clump-mesh.ts, painted-offview.ts): crossing the view's edge, a bush is never missing and never drawn twice.
import { describe, expect, test } from 'vitest';

import { BushMesh, type MeshGeometry, type MeshLike } from '../src/painted-clump-mesh';
import { PaintedOffview, paintedPieceBounds } from '../src/painted-offview';
import { inReach, leanBoxOf, pieceLean } from '../src/painted-wind';

const ART = 4;
const VIEW_W = 240;
const VIEW_H = 135;
const viewAt = (x: number) => ({ x, y: 0, right: x + VIEW_W, bottom: VIEW_H });

type Drawn = { cameraFilter: number; visible: boolean };

/** a row of bushes across several squares, each with its mesh, as the game holds them */
function land(cull: PaintedOffview<Drawn>) {
  const list: Drawn[] = [];
  const bushes = Array.from({ length: 24 }, (_, i) => {
    const piece = { i, kind: 'bush', h: 80, w: 96 };
    const at = { x: 3 + i * 19, y: 40 + (i % 3) * 30 };
    const spr = { cameraFilter: 0, visible: true };
    const shown = { cameraFilter: 0, visible: false };
    cull.add(spr, paintedPieceBounds(at, piece, ART));
    list.push(shown, spr);
    const mesh: MeshLike = {
      tint: 0,
      setVisible: (on: boolean) => void (shown.visible = on),
      setAlpha: () => undefined,
      setDepth: () => undefined,
      destroy: () => undefined,
    };
    const box = leanBoxOf(at.x, at.y, piece.w, piece.h, pieceLean(piece), ART);
    return { spr, shown, box, bm: new BushMesh(mesh, spr, 1, {} as MeshGeometry, piece.w, piece.h, false) };
  });
  return { list, bushes };
}

describe('a mesh bush across the view\'s edge', () => {
  const walk = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
  // in from the left and out to the right, back again, and a jump each way
  const path = [...walk(-400, 620, 1), ...walk(-400, 620, 3).reverse(), 600, 601, -380, -379, 130, 131, 700, 699, 100];

  test('is drawn once, by its mesh or its sprite, in every frame it meets the view', () => {
    const cull = new PaintedOffview<Drawn>();
    const { list, bushes } = land(cull);
    let last = viewAt(path[0]!);
    let culled = false;
    for (const x of path) {
      // the game's order: the wind step judges reach by the view of the last frame, then the render culls by this one
      for (const b of bushes) b.bm.setReach(inReach(b.box, last));
      const view = viewAt(x);
      const candidates = new Set(cull.prepare(list, view, 1));
      const draws = (o: Drawn) => candidates.has(o) && o.visible && !(o.cameraFilter & 1);
      culled ||= candidates.size < list.length;
      bushes.forEach((b, i) => {
        const [l, t, r, bottom] = b.box;
        const meets = l <= view.right && r >= view.x && t <= view.bottom && bottom >= view.y;
        const times = Number(draws(b.spr)) + Number(draws(b.shown));
        if (meets && times !== 1) throw new Error(`bush ${i} drawn ${times} times with the view at ${x}`);
      });
      last = view;
    }
    expect(culled).toBe(true);
  });
});
