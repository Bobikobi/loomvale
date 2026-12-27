import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, test, vi } from 'vitest';

import * as earlyFetch from '../src/early-fetch.js';
import { EarlyImages } from '../src/early-fetch.js';
import { PaintedStream, layerKey } from '../src/painted-stream.js';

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
});

describe('a streamed land takes its early pictures as files (#1019)', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('the file is handed on as it came: no image element, no decode', async () => {
    const file = new Blob(['px']);
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => file }));
    vi.stubGlobal('Image', class { constructor() { throw new Error('decoded to an image element'); } });
    const files = new EarlyImages(earlyFetch.EARLY_FILES);
    files.want([{ key: 'painted:ground@0,0', url: 'ground.webp' }]);
    expect(await files.get('painted:ground@0,0')).toBe(file);
  });

  test('the units go that way, and the stream reads them there; a land laid whole keeps the decoded images the boot scene adds', () => {
    // mountPainted needs a browser and a land, so this holds the source, as painted-flip.test.ts does
    const src = readFileSync(new URL('../src/painted.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/mount\.earlyFiles\.want\(earlyUnits\(mount, tiles, base\)\)/);
    expect(src).toMatch(/mount\.early\.want\(EARLY_ORDER/);
    expect(src).toMatch(/private async decodeUnit\(b: Blob, /);
  });
});
