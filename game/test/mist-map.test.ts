import { describe, expect, it } from 'vitest';
import { type StandingPiece, TILE } from '../src/mist-heights';
import { HeightMaker, HeightMap, type MapAsk, type MapMade } from '../src/mist-map';

const W = TILE * 12;
const H = TILE * 9;
const tree = (x: number, y: number, w = 40, h = 120): StandingPiece => ({ x, y, w, h, foot: y + h, plant: true, tall: h >= 80, alpha: new Uint8Array(w * h).fill(255) });
const wood = (): [string, StandingPiece][] => Array.from({ length: 14 }, (_, i) => [`t${i}`, tree((i * 211) % (W - 60), (i * 137) % (H - 130), 30 + ((i * 7) % 50), 60 + ((i * 29) % 90))]);

/** A land's heights as the texture would hold them, with a worker that answers when told to (or none). */
function land(withWorker: boolean) {
  const px = new Uint8Array(W * H);
  let laid = 0;
  const asks: MapAsk[] = [];
  const maker = new HeightMaker();
  const map = new HeightMap(W, H, (t, x, y) => {
    laid++;
    for (let r = 0; r < TILE; r++) px.set(t.subarray(r * TILE, (r + 1) * TILE), (y + r) * W + x);
  }, withWorker ? (a) => asks.push(a) : undefined);
  const answer = (): void => {
    for (const a of asks.splice(0)) {
      const m: MapMade | undefined = maker.take(a);
      if (m) map.made(m);
    }
  };
  const all = (): void => {
    for (let i = 0; i < 5000 && !map.done; i++) {
      map.step(1000, 0, 0);
      answer();
    }
    expect(map.done).toBe(true);
  };
  return { map, px, asks, answer, all, laid: () => laid };
}

describe('the map of the mist\'s heights', () => {
  it('is the same made by the worker as made here', () => {
    const [a, b] = [land(true), land(false)];
    for (const l of [a, b]) {
      wood().forEach(([id, p]) => l.map.set(id, p));
      l.all();
    }
    expect(a.px.some((v) => v > 60)).toBe(true);
    expect(a.px).toEqual(b.px);
  });

  it('asks for the tiles nearest to her first, and for no more at once than the worker may hold', () => {
    const l = land(true);
    wood().forEach(([id, p]) => l.map.set(id, p));
    l.map.step(3, 600, 400);
    const tiles = l.asks.flatMap((a) => (a.t === 'tile' ? [Math.hypot(a.x + TILE / 2 - 600, a.y + TILE / 2 - 400)] : []));
    expect(tiles).toHaveLength(24);
    expect(tiles).toEqual([...tiles].sort((p, q) => p - q));
    l.asks.length = 0;
    l.map.step(3, 600, 400);
    expect(l.asks).toHaveLength(0);
    expect(l.map.left(TILE, 600, 400)).toBeGreaterThan(0);
  });

  it('a tree felled while its tile is with the worker is gone from the map in the end', () => {
    const l = land(true);
    l.map.set('a', tree(100, 100));
    l.map.step(3, 0, 0);
    l.map.set('a', undefined);
    l.all();
    expect(l.px.every((v) => v === 0)).toBe(true);
    expect(l.laid()).toBeGreaterThan(1);
  });

  it('goes on here when the worker is lost, with what was out', () => {
    const [a, b] = [land(true), land(false)];
    for (const l of [a, b]) wood().forEach(([id, p]) => l.map.set(id, p));
    a.map.step(3, 0, 0);
    a.answer();
    a.map.step(0, 0, 0);
    a.map.lost();
    a.all();
    b.all();
    expect(a.px).toEqual(b.px);
  });

  it('hands the worker a copy: the page goes on reading the piece\'s own alpha', () => {
    const l = land(true);
    const p = tree(10, 10);
    l.map.set('a', p);
    const sent = l.asks[0];
    expect(sent?.t === 'piece' && sent.piece?.alpha).toEqual(p.alpha);
    expect(sent?.t === 'piece' && sent.piece?.alpha.buffer).not.toBe(p.alpha.buffer);
  });

  it('a unit that has gone lets its alpha go and keeps the heights of its land', () => {
    const l = land(false);
    l.map.set('a', tree(100, 100));
    l.all();
    const was = l.px.slice();
    l.map.forget('a');
    expect(l.map.done).toBe(true);
    expect(l.px).toEqual(was);
  });
});
