import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Browser } from '../../game/e2e/cdp';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { serveSlow } from '../src/slow-line';

it('Chrome takes it, over h2, in a page and in a worker, and keeps what it may', async () => {
  delete process.env.E2E_GPU;
  process.env.E2E_SOFT = '1';
  const dist = mkdtempSync(join(tmpdir(), 'line-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), `<!doctype html><title>x</title><script src="./assets/m.js"></script>`);
  writeFileSync(join(dist, 'assets', 'm.js'), `window.ready = 1;`);
  writeFileSync(join(dist, 'assets', 'w.js'), `onmessage = async (e) => { const t = performance.now(); const b = await (await fetch(e.data)).arrayBuffer(); postMessage([performance.now() - t, b.byteLength]); };`);
  for (const n of ['a', 'b']) writeFileSync(join(dist, 'assets', n + '.png'), Buffer.alloc(500_000, n));
  const s = await serveSlow(dist, { latency: 150, mbit: 20 });
  const browser = await Browser.launch(s.flags);
  try {
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.navigate', { url: s.url });
    await page.waitFor('window.ready === 1', 'the page', 20_000, false);
    await page.send('Runtime.evaluate', { expression: `(async () => { const get = async (u) => { const t = performance.now(); const b = await (await fetch(u)).arrayBuffer(); return [performance.now() - t, b.byteLength]; };
      const first = await get('/assets/a.png'); const again = await get('/assets/a.png');
      const w = new Worker('/assets/w.js'); const worker = await new Promise((ok) => { w.onmessage = (e) => ok(e.data); w.postMessage('/assets/b.png'); });
      window.out = { first, again, worker, h: performance.getEntriesByType('resource').map((r) => r.nextHopProtocol) }; })()` });
    const out = await page.waitFor<{ first: number[]; again: number[]; worker: number[]; h: string[] }>('window.out', 'the answers', 20_000, false);
    console.log('SMOKE', JSON.stringify(out));
    // 500 KB at 20 Mbit/s is 200 ms, after 150
    expect(out.first[0]).toBeGreaterThan(330);
    expect(out.first[0]).toBeLessThan(600);
    expect(out.worker[0]).toBeGreaterThan(330);
    expect(out.again[0]).toBeLessThan(100);
    expect(out.h[0]).toBe('h2');
  } finally {
    await browser.close();
    await s.close();
  }
}, 90_000);
