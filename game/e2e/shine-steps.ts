/** The sun's step across the shine, in stills for the look lead: before, 5 frames in, 20 frames in, after, at 10:02, 12:12 and 14:22. Between two pictures of a step the page's clock runs 0.001 ms a frame, so only the shine and the minute differ. usage: tsx game/e2e/shine-steps.ts DIST OUTDIR   (E2E_GPU=1) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';
const [dist, out] = process.argv.slice(2) as [string, string]; mkdirSync(out, { recursive: true });
const START = [18, 4];
const local = await serve(resolve(dist)); const browser = await Browser.launch(); const rows: unknown[] = [];
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, 'core/west-bank', '&sky=clear&cloud=0');
  await page.eval(`(() => { const s = __game.session; s.pos = [${START}]; s.report(s.pos, false, 'walk'); s.state.player.at = [${START}]; __game.world.placePlayer(${START}); s.facing = 'down'; __painted.setMinute(590); return 1; })()`);
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
  await sleep(3000); await page.waitFor('window.__painted.deferredDone()', 'the land', 600_000, false); await closeBoxes(page); await sleep(3000);
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; }; window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  const step = async (n: number, d = 0.001) => { for (let i = 0; i < n; i++) await page.eval(`window.__step(${d})`); };
  const settle = async () => { for (let i = 0; i < 400; i++) { await step(1); if ((await page.eval<number>('__painted.shine.waiting')) === 0) break; } await step(2); };
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const shot = async (name: string) => writeFileSync(`${out}/${name}.png`, Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await step(120, 1000 / 60); await page.eval('(__painted.shine.force = 0, 1)');
  for (const [label, from, to] of [['1002', 595, 612], ['1212', 724, 740], ['1422', 854, 870]] as const) {
    await page.eval(`(__painted.setMinute(${from}), 1)`); await settle();
    let at = 0;
    for (let m = from + 1; m <= to && !at; m++) { await page.eval(`(__painted.setMinute(${m}), 1)`); await step(1); if ((await page.eval<number>('__painted.shine.waiting')) > 5) at = m; else await settle(); }
    if (!at) { console.log(label, 'no step found'); continue; }
    // back to the minute before, all cut; then the step itself, counted from its first frame
    await page.eval(`(__painted.setMinute(${at - 1}), 1)`); await settle(); await shot(`${label}-0before`);
    await page.eval(`(__painted.setMinute(${at}), 1)`); await step(5); await shot(`${label}-1f5`); await step(15); await shot(`${label}-2f20`); await settle(); await shot(`${label}-3after`);
    const pieces = await page.eval(`(() => { const c = __game.world.cameras.main, w = c.worldView; return __painted.shine.entries.map((e) => { const r = e.piece.rect, z = c.zoom; return { key: e.piece.key, cls: e.piece.cls, lit: !!e.piece.lit, across: e.across, side: e.side, x: (e.at[0] - r.w / 8 - w.x) * z, y: (e.at[1] - r.h / 8 - w.y) * z, w: r.w / 4 * z, h: r.h / 4 * z }; }).filter((p) => p.x > 0 && p.y > 0 && p.x + p.w < 1920 && p.y + p.h < 1080); })()`);
    rows.push({ label, minute: at, pieces }); console.log(label, 'steps at minute', at, 'pieces in view', (pieces as unknown[]).length);
  }
} finally { writeFileSync(`${out}/pieces.json`, JSON.stringify(rows)); await browser.close(); local.server.close(); }
