// Rig, never merged: what the torch hoops cost standing still at each stair, this branch beside develop. tsx trial/hoop-counts.ts <dist> <beside> OUT
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Browser } from '../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../game/e2e/viewports';
const [dist, beside, out] = process.argv.slice(2) as [string, string, string];
mkdirSync(resolve(out), { recursive: true });
const code = readFileSync(join(import.meta.dirname, 'torch-hoop-counts.js'), 'utf8');
const browser = await Browser.launch();
const rows: unknown[] = [];
try {
  for (const [build, d] of [['hoop', dist], ['develop', beside]] as const) {
    const local = await serve(resolve(d));
    const page = await browser.newPage(DESKTOP_1080);
    await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0');
    await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false);
    await closeBoxes(page);
    await page.eval(`(() => { ${code}\n; return 1; })()`);
    for (const stair of ['south', 'ruins']) for (const hour of ['day', 'night']) for (const row of [10, 12]) {
      await page.eval(`(window.__got = undefined, hoopCounts.sample('${stair}', '${hour}', 240, ${row}).then((r) => { window.__got = r; }, (e) => { window.__got = { error: String(e) }; }), 1)`);
      await page.waitFor('window.__got !== undefined', 'the sample', 180_000, false);
      const r = await page.eval<{ draws?: number[]; redraw?: number; fill?: number; visibleHoops?: number; error?: string }>('window.__got');
      const s = [...(r.draws ?? [])].sort((a, b) => a - b);
      const line = { build, stair, hour, row, error: r.error, hoops: r.visibleHoops, redraw: r.redraw, fill: r.fill, drawsMedian: s[s.length >> 1], drawsMin: s[0], drawsMax: s.at(-1) };
      rows.push(line); console.log(JSON.stringify(line));
    }
    page.close(); local.server.close();
  }
} finally { await browser.close(); }
writeFileSync(join(resolve(out), 'counts.json'), JSON.stringify(rows, null, 1));
