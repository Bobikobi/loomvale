import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';

import { T } from '../src/config';
import { OFFVIEW_CULL_LEVER, holdOf } from '../src/hold-levers';
import type { PaintedObject } from '../src/painted';
import { isMassPiece } from '../src/painted-cover';
import { PaintedOffview, installPaintedOffview, paintedPieceBounds } from '../src/painted-offview';
import { parsePieces, pieceOf } from '../src/painted-pieces';
import { groundMap, parseStands, standRects } from '../src/painted-stand';
import type { StreamUnitMeta } from '../src/painted-stream';
import { pieceLean, type LeanBox } from '../src/painted-wind';

const ART = 4;
const viewOf = (x: number, y: number, w: number, h: number) => ({ x, y, right: x + w, bottom: y + h });
const child = (depth = 0, cameraFilter = 0) => ({ depth, cameraFilter, visible: true });
const compare = (a: ReturnType<typeof child>, b: ReturnType<typeof child>) => a.depth - b.depth;

describe('painted off-view chunks', () => {
  test.each([
    { source: 'shine', left: 220, top: 18, right: 226, bottom: 28, padding: 0 },
    { source: 'woods', left: 191, top: -22, right: 225, bottom: 50, padding: 0 },
    { source: 'lit pane', left: 245, top: 4, right: 260, bottom: 20, padding: 0 },
    { source: 'kit prop', left: 180, top: 8, right: 205, bottom: 43, padding: 0 },
    { source: 'resource node', left: 250, top: 6, right: 281, bottom: 59, padding: 5 },
  ])('$source leaves only the main render list beyond the margin', ({ left, top, right, bottom, padding }) => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const image = { ...child(), getBounds: () => ({ left, top, right, bottom }) };
    const cast = child();
    const list = [cast, image];
    const edge = left - padding - 32;
    const outside = viewOf(0, 0, edge - 0.5, 60);
    cull.addDraw(image, padding);
    expect(cull.prepare(list, outside, 1)).toEqual([cast]);
    expect(image).toMatchObject({ visible: true, cameraFilter: 0 });
    expect(cull.prepare(list, viewOf(0, 0, edge, 60), 1)).toEqual(list);
    expect(cull.prepare(list, outside, 1)).toEqual([cast]);
    expect(cull.prepare(list, undefined, 1)).toBe(list);
  });

  test('a resource whose next drawing reaches farther rejoins at its new margin', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    let left = 205;
    const image = { ...child(), getBounds: () => ({ left, top: 0, right: 215, bottom: 12 }) };
    const view = viewOf(0, 0, 100, 60);
    cull.addDraw(image);
    expect(cull.prepare([image], view, 1)).toEqual([]);
    left = 130;
    cull.addDraw(image);
    expect(cull.prepare([image], view, 1)).toEqual([image]);
    cull.remove(image);
    expect(cull.prepare([], view, 1)).toEqual([]);
  });

  test('a tree stays in reach by its crown, including the widest wind frame', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const tree = child(145);
    const neighbour = child(130);
    const list = [neighbour, tree];
    const bounds = paintedPieceBounds({ x: 200, y: 145 }, { i: 0, kind: 'oak', h: 200, w: 40 }, ART);
    expect(bounds).toEqual([194.25, 95, 205.75, 145]);
    cull.add(tree, bounds);
    cull.add(neighbour, [220, 130, 221, 132]);
    expect(cull.prepare(list, viewOf(205.5, 90, 10, 10), 1)).toEqual(list);
    // Just the wind padding reaches the padded view. Its two sprites switch as one chunk.
    expect(cull.prepare(list, viewOf(152.5, 90, 10, 10), 1)).toEqual(list);
    expect(cull.prepare(list, viewOf(152, 90, 10, 10), 1)).toEqual([]);
    expect([tree.cameraFilter, neighbour.cameraFilter]).toEqual([1, 1]);
    expect([tree.visible, tree.depth]).toEqual([true, 145]);
  });

  test('the same sprite can receive a late sheet and wind frames, then return on a jump', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const piece = { ...child(), visible: false, frame: '__DEFAULT' };
    const list = [piece];
    cull.add(piece, [500, 100, 540, 140]);
    expect(cull.prepare(list, viewOf(0, 0, 60, 60), 1)).toEqual([]);
    piece.visible = true;
    piece.frame = 'wind:3';
    expect(cull.prepare(list, viewOf(0, 0, 60, 60), 1)).toEqual([]);
    expect(cull.rebuilt).toBe(0);
    expect(cull.prepare(list, viewOf(500, 100, 60, 60), 1)).toEqual([piece]);
    expect(piece).toMatchObject({ frame: 'wind:3', visible: true, cameraFilter: 0 });
  });

  test('adds and removes pieces and late depth rows in a culled chunk', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const first = child();
    const arriving = child(0, 2);
    const row = child(1);
    const list = [first];
    const view = viewOf(0, 0, 40, 40);
    cull.add(first, [200, 10, 205, 20]);
    expect(cull.prepare(list, view, 1)).toEqual([]);
    cull.add(arriving, [202, 15, 212, 30]);
    cull.addPart(row, arriving);
    expect([first.cameraFilter, arriving.cameraFilter, row.cameraFilter]).toEqual([1, 3, 1]);
    cull.remove(first);
    cull.remove(row);
    list.splice(0, 1, arriving);
    expect([first.cameraFilter, row.cameraFilter]).toEqual([0, 0]);
    expect(cull.prepare(list, view, 1)).toEqual([]);
    expect(cull.prepare(list, viewOf(0, 0, 190, 40), 1)).toEqual([arriving]);
    expect(arriving.cameraFilter).toBe(2);
  });

  test('a new tall piece extending an off-view chunk into the view wakes that chunk', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const first = child();
    const tall = child();
    const view = viewOf(0, 80, 40, 30);
    cull.add(first, [5, 200, 15, 210]);
    expect(cull.prepare([first], view, 1)).toEqual([]);
    cull.add(tall, [10, 100, 20, 220]);
    expect(cull.prepare([first, tall], view, 1)).toEqual([first, tall]);
    expect([first.cameraFilter, tall.cameraFilter]).toEqual([0, 0]);
  });

  test('steady renders leave off-view children alone and preserve established filters', () => {
    const cull = new PaintedOffview<ReturnType<typeof child>>();
    const prefiltered = child(0, 3);
    const item = child();
    const view = viewOf(0, 0, 40, 40);
    cull.add(prefiltered, [210, 210, 220, 220]);
    cull.add(item, [200, 200, 210, 210]);
    const children = [prefiltered, item];
    const candidates = cull.prepare(children, view, 1);
    expect(cull.rebuilt).toBe(2);
    expect(cull.prepare(children, view, 1)).toBe(candidates);
    expect(cull.rebuilt).toBe(0);
    expect(cull.prepare(children, undefined, 1)).toBe(children);
    expect([prefiltered.cameraFilter, item.cameraFilter]).toEqual([3, 0]);
  });
});

test('camera filter uses the current zoom and size, preserves stable depth ties and leaves the peek independent', () => {
  const back = child(0);
  const front = child(1);
  const distant = { ...child(1), getBounds: () => ({ left: 140, top: 0, right: 160, bottom: 20 }) };
  const list = {
    list: [back, distant, front],
    sortChildrenFlag: false,
    sortByDepth: compare,
    depthSort() {
      this.list.sort(compare);
      this.sortChildrenFlag = false;
    },
  };
  const main = { id: 1, originX: 0.5, originY: 0.5, getViewMatrix: () => ({ a: 1, b: 0, c: 0, d: 1 }), shakeEffect: { isRunning: false }, worldView: viewOf(0, 0, 50, 50) };
  const peek = { ...main, id: 2, worldView: viewOf(140, 0, 30, 30) };
  const cameras = {
    main,
    getVisibleChildren: (children: ReturnType<typeof child>[], camera: typeof main) => children.filter((o) => o.visible && !(o.cameraFilter & camera.id)),
  };
  const events = new EventEmitter();
  const work = { full: 0, walked: 0, submitted: 0, rebuilt: 0 };
  let search = '';
  const scene = { children: list, cameras, events } as unknown as Parameters<typeof installPaintedOffview>[0];
  const cull = installPaintedOffview(scene, () => holdOf(search).has(OFFVIEW_CULL_LEVER), work);
  cull.addDraw(distant as unknown as Parameters<typeof cull.addDraw>[0]);
  const render = () => cameras.getVisibleChildren(list.list, main);
  expect(render()).toEqual([back, front]);
  expect(work).toEqual({ full: 3, walked: 2, submitted: 2, rebuilt: 3 });
  expect(cameras.getVisibleChildren(list.list, peek)).toEqual([back, distant, front]);
  expect(distant.cameraFilter).toBe(0);

  // Two sorts between render calls. The intermediate order decides the final tie.
  front.depth = -1;
  list.sortChildrenFlag = true;
  list.depthSort();
  front.depth = 0;
  list.sortChildrenFlag = true;
  list.depthSort();
  expect(render()[0]).toBe(front);
  expect(render()[1]).toBe(back);
  expect(work.rebuilt).toBe(0);

  main.worldView = viewOf(-30, -20, 150, 90); // zoom out about the same centre
  expect(render()).toEqual([front, back, distant]);
  main.worldView = viewOf(-10, -20, 90, 90); // narrower viewport
  expect(render()).toEqual([front, back]);
  main.getViewMatrix = () => ({ a: 0, b: 1, c: -1, d: 0 });
  expect(render()).toEqual([front, back, distant]);
  main.getViewMatrix = () => ({ a: 1, b: 0, c: 0, d: 1 });
  main.shakeEffect.isRunning = true;
  expect(render()).toEqual([front, back, distant]);
  main.shakeEffect.isRunning = false;
  expect(render()).toEqual([front, back]);
  search = `?hold=${OFFVIEW_CULL_LEVER}`;
  expect(render()).toEqual([front, back, distant]);
  expect(work.walked).toBe(3);
  search = '';
  expect(render()).toEqual([front, back]);
  events.emit('shutdown');
  expect(render()).toEqual([front, back, distant]);
});

test('a burst added to the list or taken off it changes the walked list in place, never rebuilds it; a layer\'s child is not walked', () => {
  const piece = { ...child(5), displayList: null as unknown };
  const near = { ...child(1), displayList: null as unknown };
  const list = {
    list: [near, piece] as (ReturnType<typeof child> & { displayList: unknown })[],
    sortChildrenFlag: false,
    sortByDepth: compare,
    depthSort() {
      if (!this.sortChildrenFlag) return;
      this.list.sort(compare);
      this.sortChildrenFlag = false;
    },
  };
  piece.displayList = near.displayList = list;
  const main = { id: 1, originX: 0.5, originY: 0.5, getViewMatrix: () => ({ a: 1, b: 0, c: 0, d: 1 }), shakeEffect: { isRunning: false }, worldView: viewOf(0, 0, 50, 50) };
  const cameras = { main, getVisibleChildren: (children: ReturnType<typeof child>[], camera: typeof main) => children.filter((o) => o.visible && !(o.cameraFilter & camera.id)) };
  const events = new EventEmitter();
  const work = { full: 0, walked: 0, submitted: 0, rebuilt: 0 };
  const scene = { children: list, cameras, events } as unknown as Parameters<typeof installPaintedOffview>[0];
  const cull = installPaintedOffview(scene, () => false, work);
  cull.add(piece as unknown as Parameters<typeof cull.add>[0], [140, 0, 160, 20]);
  const render = () => {
    list.depthSort();
    return cameras.getVisibleChildren(list.list, main);
  };
  expect(render()).toEqual([near]);
  expect(work.rebuilt).toBe(2);
  // a burst under the near thing: on the list's end, then sorted to its place
  const burst = { ...child(0), displayList: list };
  list.list.push(burst);
  list.sortChildrenFlag = true;
  events.emit('addedtoscene', burst);
  expect(render()).toEqual([burst, near]);
  expect(work).toEqual({ full: 3, walked: 2, submitted: 2, rebuilt: 0 });
  // a child of a layer is announced by the scene too, and is not on the list
  events.emit('addedtoscene', { ...child(0), displayList: {} });
  expect(render()).toEqual([burst, near]);
  list.list.splice(list.list.indexOf(burst), 1);
  events.emit('removedfromscene', burst);
  expect(render()).toEqual([near]);
  expect(work.rebuilt).toBe(0);
  // the piece coming into view still rebuilds, in the list's order
  main.worldView = viewOf(120, 0, 50, 50);
  expect(render()).toEqual([near, piece]);
});

const LAND = new URL('../public/painted/valley-v1/', import.meta.url);

function valleyChildren() {
  const load = (file: string): unknown => JSON.parse(readFileSync(new URL(file, LAND), 'utf8'));
  const scene = load('scene.json') as {
    id: string; width: number; height: number; objects: PaintedObject[];
    tiles: { units: StreamUnitMeta[]; pieces: [number, number, number][] };
  };
  const stands = parseStands(load('stand.json'), scene.id);
  const pics = parsePieces(load('pieces.json'), scene.id);
  const alphas = scene.tiles.units.map((u) => ({
    alpha: inflateSync(readFileSync(new URL(u.alpha!, LAND))),
    stride: u.layers.find((l) => l.name === 'objects')!.w,
  }));
  const cull = new PaintedOffview<ReturnType<typeof child>>();
  const drawables: { object: ReturnType<typeof child>; bounds: LeanBox; label: string }[] = [];
  for (const o of scene.objects) {
    const object = child();
    const x = T + o.x0 / ART;
    const y = T + o.y0 / ART;
    const lean = pieceLean(o, !!stands?.pieces[pieceOf(pics, o.i) ?? ""]);
    cull.add(object, paintedPieceBounds({ x: x + o.w / (2 * ART), y: y + o.h / ART }, o, ART));
    drawables.push({ object, bounds: [x - lean / ART, y, x + (o.w + lean) / ART, y + o.h / ART], label: `piece ${o.i}` });
    const id = pieceOf(pics, o.i);
    const stand = id && stands?.pieces[id];
    if (!stand || lean || isMassPiece(o, scene)) continue;
    const [unit, sx, sy] = scene.tiles.pieces[o.i]!;
    const { alpha, stride } = alphas[unit]!;
    const rows = groundMap(stand, o.fy - o.y0, o.w, o.h);
    standRects(rows, o.w, o.h, (rx, ry) => alpha[(sy + ry) * stride + sx + rx]! > 0).forEach((r, i) => {
      const row = child();
      cull.addPart(row, object);
      drawables.push({ object: row, bounds: [x + r.x / ART, y + r.y / ART, x + (r.x + r.w) / ART, y + (r.y + r.h) / ART], label: `piece ${o.i}, row ${i}` });
    });
  }
  return { scene, cull, drawables };
}

test('every piece and standing row intersecting a grid of real valley views stays in the render list', () => {
  const { scene, cull, drawables } = valleyChildren();
  const list = drawables.map(({ object }) => object);
  let smallestList = list.length;
  for (const [w, h] of [[240, 135], [130, 230], [360, 202]] as const) {
    for (let y = -80; y <= T + scene.height / ART; y += 31) {
      for (let x = -80; x <= T + scene.width / ART; x += 37) {
        const set = new Set(cull.prepare(list, viewOf(x, y, w, h), 1));
        smallestList = Math.min(smallestList, set.size);
        for (const { object, bounds: [l, t, r, b], label } of drawables) {
          const intersects = l <= x + w && t <= y + h && r >= x && b >= y;
          if (intersects && (!set.has(object) || object.cameraFilter & 1)) throw new Error(`${label} went missing at ${x},${y} (${w} × ${h})`);
        }
      }
    }
  }
  expect(smallestList).toBeLessThan(list.length);

  if (process.env.OFFVIEW_COUNTERS === '1') {
    // Standing views and scene totals recorded in the 17.12 cull study (a-k6 and c-k5).
    for (const [name, x, y, full] of [['town', 204.75, 16, 2188], ['camp', 16, 60.5, 2210]] as const) {
      const all = [...list, ...Array.from({ length: full - list.length }, () => child())];
      const view = viewOf(x, y, 240, 135);
      const before = cull.prepare(all, undefined, 1).length;
      const bitOnly = all.filter((o) => o.visible && !(o.cameraFilter & 1)).length;
      const after = cull.prepare(all, view, 1).length;
      const submitted = all.filter((o) => o.visible && !(o.cameraFilter & 1)).length;
      cull.prepare(all, view, 1);
      console.info({ name, modelledPiecesAndRows: list.length, before, bitOnlyWalk: bitOnly, bitOnlySubmissionsSkipped: before - submitted, after, steadyRebuildWalk: cull.rebuilt });
    }
  }
});
