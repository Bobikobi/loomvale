import { describe, expect, test } from 'vitest';

import { EarlyImages } from '../src/early-fetch.js';
import { PaintedStream, firstLayers, layerKey, viewOn } from '../src/painted-stream.js';

function rig(atOnce = 2) {
  const pending: { url: string; done: () => void; fail: () => void }[] = [];
  const early = new EarlyImages<string, string>(
    {
      fetch: (url) => new Promise((res, rej) => pending.push({ url, done: () => res(url), fail: () => rej(new Error('net')) })),
      decode: async (b) => `img:${b}`,
    },
    atOnce,
  );
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  return { early, pending, flush };
}

describe('the early fetch of a painted land (V5b)', () => {
  test('fetches in the order asked, two at once, the next as one lands', async () => {
    const r = rig();
    r.early.want(['a', 'b', 'c', 'd'].map((k) => ({ key: k, url: `${k}.png` })));
    expect(r.pending.map((p) => p.url)).toEqual(['a.png', 'b.png']);
    r.pending.shift()!.done();
    await r.flush();
    expect(r.pending.map((p) => p.url)).toEqual(['b.png', 'c.png']);
    expect(await r.early.get('a')).toBe('img:a.png');
  });

  test('a unit somebody comes for goes ahead with its other parts, the last come for first, and each is still fetched once', async () => {
    const r = rig();
    r.early.want(['a1', 'a2', 'a3', 'b1', 'b2', 'c1', 'c2'].map((k) => ({ key: k, url: `${k}.png`, of: k[0]! })));
    // the title's view came for b; her saved game stands on c, and its second part is come for after
    void r.early.get('b1');
    const c = r.early.get('c1')!;
    void r.early.get('c2');
    expect(r.early.get('c1')).toBe(c);
    const order = ['a1', 'a2'];
    while (r.pending.length) {
      r.pending.shift()!.done();
      await r.flush();
      const next = r.pending.at(-1)?.url.slice(0, 2);
      if (next && !order.includes(next)) order.push(next);
    }
    expect(order).toEqual(['a1', 'a2', 'c1', 'c2', 'b1', 'b2', 'a3']);
    expect(await c).toBe('img:c1.png');
  });

  test('a part already on its way, or in, brings the rest of its unit forward all the same', async () => {
    for (const landed of [false, true]) {
      const r = rig(1);
      r.early.want(['a1', 'b1', 'b2', 'a2'].map((k) => ({ key: k, url: `${k}.png`, of: k[0]! })));
      if (landed) { r.pending.shift()!.done(); await r.flush(); }
      // a1 was taken by the line before anybody came for it
      void r.early.get('a1');
      r.pending.shift()!.done();
      await r.flush();
      expect(r.pending.map((p) => p.url), landed ? 'in' : 'on its way').toEqual(['a2.png']);
    }
  });

  test('a part that failed is asked for again with its unit: the unit\'s waiting parts go ahead with it', async () => {
    const r = rig(1);
    r.early.want(['a1', 'b1', 'c1', 'c2'].map((k) => ({ key: k, url: `${k}.png`, of: k[0]! })));
    r.early.get('a1')!.catch(() => undefined);
    void r.early.get('c1');
    r.pending.shift()!.done();
    await r.flush();
    r.pending.shift()!.fail();
    await r.early.get('c1')!.catch(() => undefined);
    await r.flush();
    // c2 came as c1 failed; b1 waits still, and c1 goes before it
    void r.early.get('c1');
    for (const file of ['c2.png', 'c1.png', 'b1.png']) {
      expect(r.pending.map((p) => p.url)).toEqual([file]);
      r.pending.shift()!.done();
      await r.flush();
    }
  });

  test('a picture that failed is fetched again the next time it is asked for, and still counts as a key', async () => {
    const r = rig();
    r.early.want([{ key: 'a', url: 'a.png' }]);
    const first = r.early.get('a')!;
    r.pending.shift()!.fail();
    await expect(first).rejects.toThrow('net');
    expect(r.early.keys()).toEqual(['a']);
    expect(r.pending).toHaveLength(0);

    const second = r.early.get('a')!;
    expect(r.pending.map((p) => p.url)).toEqual(['a.png']);
    // asked again while the new try is on its way: the same try, not a third
    expect(r.early.get('a')).toBe(second);
    r.pending.shift()!.done();
    expect(await second).toBe('img:a.png');
  });

  test('the stream recovers a start picture whose early fetch failed (public #1672)', async () => {
    const r = rig();
    const unit = { ux: 0, uy: 0, x: 0, y: 0, w: 1280, h: 896, layers: [{ name: 'ground', file: 'ground.png', w: 1280, h: 896, bytes: 1 }] };
    const key = layerKey(unit, 'ground');
    r.early.want([{ key, url: 'scene/ground.png' }]);
    let t = 0;
    const stream = new PaintedStream<string, string>(
      [unit],
      'scene',
      // as painted.ts `buildStream` reads it: the early picture when there is one
      { fetch: async () => r.early.get(key)!, decode: async (b) => b, upload: () => undefined, drop: () => undefined },
      () => t,
    );
    const view = { player: [600, 450] as const, view: { x: 200, y: 250, w: 844, h: 390 } };
    stream.tick(view);
    r.pending.shift()!.fail();
    for (let i = 0; i < 200 && !stream.complete(); i++) {
      t += 16;
      stream.tick(view);
      r.pending.shift()?.done();
      await r.flush();
    }
    expect(stream.complete()).toBe(true);
  });

  test('a key asked twice is fetched once; a key never asked has nothing', () => {
    const r = rig();
    r.early.want([{ key: 'a', url: 'a.png' }]);
    r.early.want([{ key: 'a', url: 'a.png' }]);
    expect(r.pending.length).toBe(1);
    expect(r.early.has('z')).toBe(false);
    expect(r.early.get('z')).toBeUndefined();
  });

  test('a failed fetch fails its own key and the queue goes on', async () => {
    const r = rig(1);
    r.early.want(['a', 'b'].map((k) => ({ key: k, url: `${k}.png` })));
    const a = r.early.get('a')!;
    r.pending.shift()!.fail();
    await expect(a).rejects.toThrow('net');
    await r.flush();
    expect(r.pending.map((p) => p.url)).toEqual(['b.png']);
  });

  /** The valley's four units, as its scene file cuts them. */
  const valley = [[0, 0, 0, 0], [1, 0, 1280, 0], [0, 1, 0, 896], [1, 1, 1280, 896]].map(([ux, uy, x, y]) => ({
    ux: ux!, uy: uy!, x: x!, y: y!, w: ux ? 1203 : 1280, h: 896, layers: ['ground', 'walls', 'objects', 'ground-n', 'walls-n', 'objects-n'].map((name) => ({ name, file: `${name}@${ux},${uy}`, w: 64, h: 64, bytes: 1 })),
  }));
  const spawn = [352, 416] as const;
  const view = { w: 640, h: 360 };
  const start = () => firstLayers(valley, spawn, { x: 32, y: 236, ...view }, { w: 1920 + 384, h: 1080 + 384 }).map(({ unit, layer }) => ({ key: layerKey(unit, layer.name), url: `scene/${layer.file}`, of: `${unit.ux},${unit.uy}` }));

  /** The line brings one picture a turn; she stands or walks where `at` says. */
  async function played(at: (turn: number) => readonly [number, number], begins: number) {
    const r = rig();
    const asked: string[] = [];
    const seen = () => { for (const p of r.pending) if (!asked.includes(p.url.slice(6))) asked.push(p.url.slice(6)); };
    r.early.want(start());
    seen();
    // the world is built while the first pictures come
    for (let i = 0; i < begins; i++) { r.pending.shift()!.done(); await r.flush(); seen(); }
    const before = asked.length;
    let t = 0;
    const late: string[] = [];
    const stream = new PaintedStream<string, string>(valley, 'scene', {
      fetch: (url) => r.early.get(`painted:${url.slice(6)}`) ?? new Promise((done) => r.pending.push({ url, done: () => done(url), fail: () => undefined })),
      decode: async (b) => b, upload: () => undefined, drop: () => undefined, lit: (u) => void late.push(`${u.ux},${u.uy}`),
    }, () => t);
    for (let turn = 0; turn < 60; turn++) {
      const player = at(turn);
      for (let i = 0; i < 6; i++) { t += 16; stream.tick({ player, view: viewOn(player, view.w, view.h, { x: 0, y: 0, w: 2483, h: 1792 }) }); await r.flush(); }
      seen();
      r.pending.shift()?.done();
      await r.flush();
    }
    return { asked, before, lit: late };
  }

  test('a saved game that stands in another unit gets that unit whole before what the start was thought to need', async () => {
    const { asked, before, lit } = await played(() => [2000, 1500], 2);
    expect(asked.slice(before, before + 3)).toEqual(['ground@1,1', 'walls@1,1', 'objects@1,1']);
    expect(lit[0]).toBe('1,1');
  });

  test('a walk east begun at once: the next unit comes whole ahead of what is left of the one to the south', async () => {
    const { asked, lit } = await played((turn) => [Math.min(1152, 352 + 400 * turn), 416], 0);
    expect(asked.indexOf('objects@1,0')).toBeLessThan(asked.indexOf('objects@0,1'));
    // nobody came for the far corner: it is the last of them
    expect(asked.indexOf('ground@1,1')).toBeGreaterThan(asked.indexOf('objects@0,1'));
    expect(lit.slice(0, 2)).toEqual(['0,0', '1,0']);
  });

  test('the view is held at the land\'s edges as the camera is, so a start by the edge counts the unit the camera really shows', () => {
    const bounds = { x: 0, y: 0, w: 2483, h: 1792 };
    expect(viewOn([352, 416], 640, 360, bounds)).toEqual({ x: 32, y: 236, w: 640, h: 360 });
    expect(viewOn([0, 416], 1400, 360, bounds)).toMatchObject({ x: 0 });
    expect(viewOn([2400, 1700], 640, 360, bounds)).toMatchObject({ x: 1843, y: 1432 });
    // a wide window by the west edge: held there, the camera shows the unit to the east, which a box round her feet does not reach
    const first = (v: { x: number; y: number; w: number; h: number }) => firstLayers(valley, [0, 100], v, { w: 4000, h: 3000 })[3]!.unit;
    expect(first(viewOn([0, 100], 1400, 360, bounds))).toMatchObject({ ux: 1, uy: 0 });
    expect(first({ x: -700, y: -80, w: 1400, h: 360 })).toMatchObject({ ux: 0, uy: 1 });
  });
});
