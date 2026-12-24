import { describe, expect, it } from 'vitest';
import { type StandingPiece, TILE } from '../src/mist-heights';
import { HeightMaker, HeightMap, type MapAsk, type SheetSlot, type UnitFile } from '../src/mist-map';

const W = TILE * 12;
const H = TILE * 9;
const tree = (x: number, y: number, w = 40, h = 120): StandingPiece => ({ x, y, w, h, foot: y + h, plant: true, tall: h >= 80, alpha: new Uint8Array(w * h).fill(255) });
const wood = (): [string, StandingPiece][] => Array.from({ length: 14 }, (_, i) => [`t${i}`, tree((i * 211) % (W - 60), (i * 137) % (H - 130), 30 + ((i * 7) % 50), 60 + ((i * 29) % 90))]);

/** A land's heights as the texture would hold them, with a worker that answers when told to (or none). */
function land(withWorker: boolean, files: Record<string, Uint8Array> = {}) {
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
      if (a.t === 'tile') map.made(maker.tile(a.k, a.x, a.y, a.wide));
      else if (a.t === 'piece') maker.piece(a.id, a.piece);
      else map.unitRead({ u: a.u, ok: !!files[a.file.url] && maker.unit(a.file, files[a.file.url]!) });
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

  /** the wood as a unit of the land: its pieces' alpha side by side in one sheet */
  const sheet = (): { file: UnitFile; alpha: Uint8Array } => {
    const all = wood();
    const w = all.reduce((n, [, p]) => n + p.w, 0);
    const alpha = new Uint8Array(w * 160);
    let sx = 0;
    const pieces = all.map(([id, { alpha: own, ...box }]): SheetSlot => {
      for (let r = 0; r < box.h; r++) alpha.set(own.subarray(r * box.w, (r + 1) * box.w), (4 + r) * w + sx);
      const at = { ...box, id, sx, sy: 4 };
      sx += box.w;
      return at;
    });
    return { file: { url: 'wood', w, h: 160, pieces }, alpha };
  };

  it('a unit the worker reads from the land\'s file gives the heights its pieces give one by one, and the page\'s pieces add no work', () => {
    const { file, alpha } = sheet();
    const [a, b] = [land(true, { wood: alpha }), land(false)];
    a.map.read([file]);
    expect(a.map.unit(0)).toBe('out');
    expect(a.map.done).toBe(false);
    a.answer();
    expect(a.map.unit(0)).toBe('in');
    a.all();
    wood().forEach(([id, p]) => b.map.set(id, p));
    b.all();
    expect(a.px.some((v) => v > 60)).toBe(true);
    expect(a.px).toEqual(b.px);
    wood().forEach(([id, p]) => a.map.set(id, p));
    wood().forEach(([id]) => a.map.forget(id));
    expect(a.map.done).toBe(true);
    expect(a.asks).toHaveLength(0);
  });

  it('a file that does not read leaves its pieces to the page', () => {
    const { file } = sheet();
    const [a, b] = [land(true, { wood: new Uint8Array(3) }), land(false)];
    a.map.read([file]);
    a.answer();
    expect(a.map.unit(0)).toBe('none');
    for (const l of [a, b]) {
      wood().forEach(([id, p]) => l.map.set(id, p));
      l.all();
    }
    expect(a.px).toEqual(b.px);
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
