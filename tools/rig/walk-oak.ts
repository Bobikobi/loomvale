/**
 * The see-through window on a walk out of a crown and back, frame by frame at a stepped clock: the elf at 27,15 with her torch at 22:30 (the card's scene), the window held
 * off, then let open. Frame 00 is the picture before it. Each frame's seeAmount goes to row.json.
 *   E2E_GPU=1 pnpm exec tsx .scratch/fix9/row/open-row.mts <game-dist> <out-dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { STEPPED_CLOCK } from '../src/pixel-compare';
import { stillSceneWrite } from '../src/still-scene';

const [DIST, OUT] = [process.argv[2]!, process.argv[3]!];
mkdirSync(OUT, { recursive: true });
const local = await serve(DIST);
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, 'core/slid-bank', '&sky=clear&cloud=0', 'Elf');
  await closeBoxes(page);
  await page.eval(`(() => { const g = window.__game, s = g.session;
    s.pos = [27, 15]; s.report(s.pos, false, 'walk'); s.facing = 'down';
    ${stillSceneWrite({ minute: 22 * 60 + 30 })};
    window.__painted.seeThrough = false; g.world.lightLantern(); g.world.refresh(); return 1; })()`);
  await sleep(12_000);
  await closeBoxes(page);
  await page.eval(`(document.getElementById('ui').style.visibility = 'hidden', 1)`);
  // the first reads of a frame's alpha, by step: calls that find nothing kept
  await page.eval(`(() => { const w = window.__game.world, A = w.frameAlpha; if (!A) throw new Error('no frameAlpha'); window.__reads = []; window.__restReads = []; window.__miss = 0; window.__restMiss = 0; let inRest = false; const ra = w.restAlpha.bind(w); w.restAlpha = (c) => { inRest = true; try { return ra(c); } finally { inRest = false; } }; const of = A.of.bind(A);
    A.of = (f) => { if (!A.seen.has(f.texture.key + '#' + f.name)) { window.__miss++; if (inRest) window.__restMiss++; } return of(f); }; return 1; })()`);
  await page.eval(STEPPED_CLOCK);
  await page.eval(`(() => { const step = window.__step; window.__step = (d) => { window.__miss = 0; window.__restMiss = 0; const r = step(d); window.__reads.push(window.__miss); window.__restReads.push(window.__restMiss); return r; }; return 1; })()`);
  const dt = 1000 / 60;
  for (let i = 0; i < 60; i++) await page.eval(`window.__step(${dt})`);
  const raw = page as unknown as { send<T>(m: string, p?: object): Promise<T> };
  const rows: { frame: number; see: number; pos: number[]; lit: boolean }[] = [];
  const take = async (frame: number): Promise<void> => {
    const { data } = await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `${String(frame).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
    rows.push({ frame, ...(await page.eval<{ see: number; pos: number[]; lit: boolean }>(`({ see: window.__painted.seeAmount, pos: window.__game.session.pos, lit: window.__game.world.lanternFor !== undefined })`)) });
  };
  // the walk of the fix desk's control row (the window held off): 90 frames left, 90 back; then left again to the crown's cut and a stop there
  const KEEP = new Set([40, 44, 48, 52, 56, 59, 60, 63, 64, 65, 66, 71, 72, 80, 96, 132, 136, 148]);
  for (let i = 0; i < 40; i++) await page.eval(`window.__step(${dt})`);
  await take(0);
  const key = (type: string, k: string): Promise<unknown> => raw.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowRight: 39 }[k] });
  let f = 0;
  const go = async (k: string, n: number, keep: (f: number) => boolean): Promise<void> => {
    await key('keyDown', k);
    for (let i = 0; i < n; i++) {
      await page.eval(`window.__step(${dt})`);
      if (keep(++f)) await take(f);
    }
    await key('keyUp', k);
  };
  await go('ArrowLeft', 90, (n) => KEEP.has(n));
  await go('ArrowRight', 90, (n) => KEEP.has(n));
  for (let i = 0; i < 60; i++) await page.eval(`window.__step(${dt})`);
  f = 200;
  await go('ArrowLeft', 60, () => false);
  for (const [n, name] of [[30, 330], [60, 390], [90, 480]] as const) {
    for (let i = 0; i < n; i++) await page.eval(`window.__step(${dt})`);
    await take(name);
  }
  writeFileSync(join(OUT, 'row.json'), JSON.stringify(rows, null, 1));
  console.log(rows.map((r) => `${r.frame}:${r.see.toFixed(2)}@${r.pos.map((v) => v.toFixed(1)).join(',')}`).join(' '), 'lit', rows.at(-1)!.lit);
  console.log('READS', JSON.stringify(await page.eval(`window.__reads`)));
  console.log('RESTREADS', JSON.stringify(await page.eval(`window.__restReads`)));
  if (page.errors.length) console.log('page errors', page.errors.slice(0, 5));
} finally {
  await browser.close().catch(() => {});
  local.server.close();
}
console.log('WALK-OAK DONE');
