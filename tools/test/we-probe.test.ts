// where the still water of a unit is in view (still.shades.inView) by her tile, then walks to the left from the first tile where it is not
import { resolve } from 'node:path';
import { it } from 'vitest';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { stillSceneWrite } from '../src/still-scene';
const CLOCK = `(() => { const raf = window.requestAnimationFrame.bind(window); let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
 window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return new Promise((ok) => raf(() => ok(cbs.length))); };
 window.__steps = async (n) => { for (let i = 0; i < n; i++) await window.__step(${1000 / 30}); const w = window.__game.world, s = window.__painted.still; return [w.body.x / 64, w.body.y / 64, s && s.shades ? s.shades.inView : -1, s && s.shades ? s.shades.uploads : -1].map((v) => Math.round(v * 10) / 10); };
 window.__put = (x, y) => { const g = window.__game, q = g.session, w = g.world; q.pos = [x, y]; q.report(q.pos, false, 'walk'); w.placePlayer(x, y); return window.__steps(2); }; return 1; })()`;
it('tells where the water comes into view', async () => {
const local = await serve(resolve('game/dist'));
const browser = await Browser.launch();
try {
  const page = await browser.newPage(DESKTOP_1080);
  await wake(page, local.url, undefined, '&hold=nothreads,wind,air,clock,fog,cloud', 'Human');
  await page.eval(`(() => { const g = window.__game, w = g.world; w.skyForce = 'clear'; g.session.pos = [21, 17]; ${stillSceneWrite({ minute: 780 })}; w.placePlayer(21, 17); return 1; })()`);
  for (let i = 0; i < 400; i++) { await sleep(2000); await closeBoxes(page); if (i > 8 && (await page.eval<boolean>('!!window.__painted && window.__painted.settled()'))) break; }
  await page.eval(CLOCK);
  const rows = [17, 15, 19, 13];
  const first: [number, number][] = [];
  for (const y of rows) {
    const line: string[] = [];
    let at = 0;
    for (let x = 11; x <= 24; x++) { const r = await page.eval<number[]>(`window.__put(${x}, ${y})`); line.push(String(r[2])); if (!at && r[2] === 0) at = x; }
    console.log(`y ${y}, x 11-24: ${line.join(' ')}`);
    if (at > 11) first.push([at, y]);
  }
  for (const [x, y] of first) {
    await page.eval(`window.__put(${x + 1}, ${y})`);
    await page.key('ArrowLeft', 'keyDown');
    const out: string[] = [];
    for (let i = 0; i < 8; i++) out.push((await page.eval<number[]>('window.__steps(8)')).join('/'));
    await page.key('ArrowLeft', 'keyUp');
    console.log(`walk from ${x + 1},${y} (x/y/in view/uploads each 8 steps of 1/30 s): ${out.join('  ')}`);
  }
  console.log('errors', page.errors.length, page.errors.slice(0, 2));
} finally { await browser.close(); local.server.close(); }
}, 50 * 60_000);
