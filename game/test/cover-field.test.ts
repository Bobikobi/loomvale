/**
 * The covers listed by change (cover-field.ts) are the covers the rule gives when every thing is read afresh for every body: the same things in the same order, whatever happened between
 * two gathers (track #1204, the list by change).
 */
import { describe, expect, it } from 'vitest';
import { CoverField, type CoverHost, type CoverThing } from '../src/cover-field';
import { nearBy } from '../src/cover-near';
import { T } from '../src/config';

type Thing = CoverThing & { id: number; piece?: Thing; mark?: unknown; swings?: boolean };
const ROOF = 8000;

function random(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

let ids = 0;
function thing(x: number, y: number, extra: Partial<Thing> = {}): Thing {
  const t: Thing = {
    id: ids++, x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth: y / T, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, texture: { key: 'bush' }, frame: { name: '0' },
    ...extra,
  };
  t.data = { get: (k) => (k === 'laidOn' ? t.mark : undefined) };
  return t;
}

function field(list: unknown[]): CoverField<Thing> {
  const host: CoverHost<Thing> = {
    list: () => list,
    takes: (g): g is Thing => (g as Thing).texture !== undefined,
    pieceOf: (o) => o.piece,
    plain: (o) => o.alpha >= 0.5 && o.blendMode === 0 && o.rotation === 0,
    board: (o) => o.swings === true,
    dead: (o) => o.frame === null,
    own: () => false,
  };
  return new CoverField(host, ROOF);
}

const boxOf = (o: Thing): { x: number; y: number; right: number; bottom: number } => {
  const x = o.x - o.originX * o.displayWidth;
  const y = o.y - o.originY * o.displayHeight;
  return { x, y, right: x + o.displayWidth, bottom: y + o.displayHeight };
};

/** The rule, everything read now. */
function judge(list: Thing[], p: Thing, lo: number, f: CoverField<Thing>): number[] {
  const pb = boxOf(p);
  return list
    .filter((o) => {
      const b = boxOf(o);
      const at = o.piece ?? o;
      return o !== p && o.piece !== p && nearBy(at.x, at.y, p.x, p.y) && (o.depth > lo || o.mark === p) && o.depth < Math.min(ROOF, lo + 8 * T) && o.visible && o.active && o.alpha >= 0.5 && o.blendMode === 0 &&
        o.rotation === 0 && !o.swings && b.right > pb.x && b.x < pb.right && b.bottom > pb.y && b.y < pb.bottom;
    })
    .sort((a, b) => a.depth - b.depth || f.numberOf(a) - f.numberOf(b))
    .map((o) => o.id);
}

function change(o: Thing, r: () => number, all: Thing[]): void {
  const k = Math.floor(r() * 11);
  if (k === 0) o.visible = !o.visible;
  else if (k === 1) o.active = !o.active;
  else if (k === 2) o.alpha = r() < 0.5 ? 0.2 : 1;
  else if (k === 3) o.blendMode = o.blendMode === 0 ? 1 : 0;
  else if (k === 4) o.rotation = o.rotation === 0 ? 0.3 : 0;
  else if (k === 5) o.depth += Math.round((r() - 0.5) * 6);
  else if (k === 6) { o.x += Math.round((r() - 0.5) * 40); o.y += Math.round((r() - 0.5) * 40); }
  else if (k === 7) (o as { displayHeight: number }).displayHeight = 8 + Math.round(r() * 60);
  else if (k === 8) o.mark = r() < 0.5 ? all[Math.floor(r() * 12)] : undefined;
  else if (k === 9) o.swings = !o.swings;
  else o.frame = { name: String(r()) };
}

describe('the covers listed by change', () => {
  it('are the covers the rule gives afresh, in order, over rounds of changes, things put in and things taken away', () => {
    let lists = 0;
    let covers = 0;
    for (const seed of [1, 7, 99, 2026]) {
      const r = random(seed);
      const list: Thing[] = Array.from({ length: 700 }, () => thing(Math.round(r() * 40 * T), Math.round(r() * 40 * T), { displayWidth: 8 + Math.round(r() * 60), displayHeight: 8 + Math.round(r() * 60) }));
      const bodies = list.slice(0, 12);
      for (let i = 20; i < 60; i++) list[i]!.piece = bodies[i % 12];
      const f = field(list);
      for (let round = 0; round < 150; round++) {
        f.begin();
        for (const p of bodies) {
          expect(f.over(p, boxOf(p), p.depth).map((x) => x.o.id)).toEqual(judge(list, p, p.depth, f));
          lists++;
          covers += f.over(p, boxOf(p), p.depth).length;
        }
        for (let k = 0; k < 8; k++) change(list[Math.floor(r() * list.length)]!, r, list);
        if (round % 5 === 0) {
          const added = thing(Math.round(r() * 40 * T), Math.round(r() * 40 * T), { displayWidth: 40, displayHeight: 40 });
          list.push(added);
          f.added(added);
          f.removed(list.splice(12 + Math.floor(r() * (list.length - 12)), 1)[0]!);
        }
        // a change nobody told of: the list's length gives it away
        if (round % 40 === 7) list.push(thing(bodies[3]!.x, bodies[3]!.y + 4, { depth: bodies[3]!.depth + 1 }));
      }
      expect(f.counts.kept).toBeGreaterThan(f.counts.made);
    }
    expect(lists).toBe(4 * 150 * 12);
    expect(covers).toBeGreaterThan(lists);
  });

  it('a still scene keeps every list, and a picture changed for one of the same size changes none', () => {
    const p = thing(100, 100);
    const bush = thing(104, 108);
    const f = field([p, bush, thing(400, 400)]);
    f.begin();
    const first = f.over(p, boxOf(p), p.depth);
    expect(first.map((x) => x.o)).toEqual([bush]);
    bush.frame = { name: '1' };
    f.begin();
    expect(f.over(p, boxOf(p), p.depth)).toBe(first);
    expect(f.counts).toMatchObject({ made: 1, kept: 1 });
    bush.visible = false;
    f.begin();
    expect(f.over(p, boxOf(p), p.depth)).toHaveLength(0);
  });

  it('what is no cover before a change and none after it makes no list again, and is one once it may be', () => {
    const p = thing(100, 100);
    const speck = thing(104, 108, { alpha: 0.2 });
    const f = field([p, speck]);
    f.begin();
    f.over(p, boxOf(p), p.depth);
    for (let i = 0; i < 5; i++) {
      speck.x += 1;
      f.begin();
      expect(f.over(p, boxOf(p), p.depth)).toHaveLength(0);
    }
    expect(f.counts).toMatchObject({ made: 1, kept: 5 });
    speck.alpha = 1;
    f.begin();
    expect(f.over(p, boxOf(p), p.depth).map((x) => x.o)).toEqual([speck]);
  });

  it('an animal that stood for long and is set down before a body from far away is its cover in that same gather', () => {
    const body = thing(1000, 1000);
    const animal = thing(3000, 3000);
    // enough things that the table's own round does not come to the animal by chance
    const all = [body, ...Array.from({ length: 400 }, (_, i) => thing(6000 + i * 40, 6000)), animal];
    const f = field(all);
    const covers = (): number[] => {
      f.begin();
      return f.over(body, boxOf(body), body.depth).map((r) => r.o.id);
    };
    covers();
    // it took one step in its life, long ago
    animal.x += 1;
    for (let i = 0; i < 400; i++) expect(covers()).toEqual([]);
    Object.assign(animal, { x: 1000, y: 1004, depth: body.depth + 1 });
    expect(covers()).toEqual([animal.id]);
  });

  it('a still thing below a body that is given a taller picture covers it in that same gather', () => {
    const body = thing(1000, 1000);
    // its top is a tile and a half under the body's feet: nearer than two tiles, farther than one
    const bush = thing(1000, 1000 + 1.5 * T + 16, { depth: body.depth + 2 });
    const f = field([body, ...Array.from({ length: 400 }, (_, i) => thing(6000 + i * 40, 6000)), bush]);
    for (let i = 0; i < 40; i++) {
      f.begin();
      expect(f.over(body, boxOf(body), body.depth)).toHaveLength(0);
    }
    (bush as { displayHeight: number }).displayHeight = 60;
    f.begin();
    expect(f.over(body, boxOf(body), body.depth).map((r) => r.o.id)).toEqual([bush.id]);
  });

  it('a stump far below a body that is told to be a tall tree again covers it in that same gather, and is compared near or far once', () => {
    const body = thing(1000, 1000);
    const stump = thing(1000, 1000 + 6 * T, { displayHeight: 8, depth: body.depth + 6 });
    const f = field([body, ...Array.from({ length: 400 }, (_, i) => thing(6000 + i * 40, 6000)), stump]);
    for (let i = 0; i < 40; i++) {
      f.begin();
      expect(f.over(body, boxOf(body), body.depth)).toHaveLength(0);
    }
    (stump as { displayHeight: number }).displayHeight = 7 * T;
    f.changed(stump);
    f.begin();
    expect(f.over(body, boxOf(body), body.depth).map((r) => r.o.id)).toEqual([stump.id]);
  });

  it('a thing told to have another picture is compared once for it, and is not watched as a mover after', () => {
    const things = Array.from({ length: 320 }, (_, i) => thing(6000 + i * 40, 6000));
    const f = field(things);
    f.begin();
    for (const o of things.slice(0, 100)) {
      (o as { displayHeight: number }).displayHeight = 60;
      f.changed(o);
    }
    f.begin();
    f.begin();
    const before = f.counts.round;
    f.begin();
    // a sixteenth of all, and nothing more
    expect(f.counts.round - before).toBe(20);
  });

  it('an animal hidden since the start that comes into sight before a body is its cover once the scene names it', () => {
    const body = thing(1000, 1000);
    const animal = thing(3000, 3000, { visible: false });
    const f = field([body, ...Array.from({ length: 400 }, (_, i) => thing(6000 + i * 40, 6000)), animal]);
    f.begin();
    f.over(body, boxOf(body), body.depth);
    Object.assign(animal, { x: 1000, y: 1004, depth: body.depth + 1, visible: true });
    f.begin();
    f.look([animal]);
    expect(f.over(body, boxOf(body), body.depth).map((r) => r.o.id)).toEqual([animal.id]);
  });

  it('a body asked for at two depths keeps a list for each', () => {
    const body = thing(1000, 1000);
    const front = thing(1000, 1004, { depth: body.depth + 3 });
    const between = thing(1000, 1002, { depth: body.depth + 1 });
    const f = field([body, front, between]);
    const ask = (lo: number): number[] => f.over(body, boxOf(body), lo).map((r) => r.o.id);
    for (let i = 0; i < 5; i++) {
      f.begin();
      expect(ask(body.depth)).toEqual([between.id, front.id]);
      expect(ask(body.depth + 2)).toEqual([front.id]);
    }
    expect(f.counts.made).toBe(2);
  });

  it('a hidden thing whose picture was taken from the page is read without its size, and is a thing again with a new picture', () => {
    const p = thing(100, 100);
    const bush = thing(104, 108, { frame: null, visible: false });
    // as the engine's getters: the size is asked of the frame
    Object.defineProperty(bush, 'displayWidth', { get: () => (bush.frame as { w: number }).w });
    const f = field([p, bush]);
    f.begin();
    expect(f.over(p, boxOf(p), p.depth)).toHaveLength(0);
    Object.assign(bush, { frame: { w: 16 }, visible: true });
    f.begin();
    expect(f.over(p, boxOf(p), p.depth).map((x) => x.o)).toEqual([bush]);
    bush.frame = null;
    f.begin();
    expect(f.over(p, boxOf(p), p.depth)).toHaveLength(0);
  });
});
