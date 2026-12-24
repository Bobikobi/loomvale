// A search, not a gate: on which slide of the view a unit's shadow picture that was left behind while its water was out of view changes what is seen, and by how many pixels.
// The camera is slid over the lake in eighths of a tile. The fault is worked out beside the game: a unit out of view is marked as sent and keeps its old picture. Where the two pictures differ
// under water in view, the old one is put on the card, a frame is taken, the right one is put back, and another is taken.
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import { it } from 'vitest';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { stillSceneWrite } from '../src/still-scene';

const PAGE = `(() => { const raf = window.requestAnimationFrame.bind(window); let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
 const step = window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return new Promise((ok) => raf(() => ok(cbs.length))); };
 const s = window.__painted.still, w = window.__game.world; let view; const vn = s.viewNow; s.viewNow = function (...a) { return (view = vn.apply(this, a)); };
 const tex = (k) => w.textures.get(s.cells.get(k)[0].u.shadeKey), old = new Map();
 const cut = (r) => { const x0 = Math.max(r.x, Math.floor(view.x0)), y0 = Math.max(r.y, Math.floor(view.y0)), x1 = Math.min(r.x + r.w, Math.ceil(view.x1)), y1 = Math.min(r.y + r.h, Math.ceil(view.y1)); return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null; };
 const keep = (k, o) => { const c = tex(k).getSourceImage(); o.c.width = c.width; o.c.height = c.height; o.c.getContext('2d').drawImage(c, 0, 0); };
 window.__fresh = () => { old.clear(); for (const k of s.cells.keys()) { const o = { c: document.createElement('canvas'), at: s.shadeDraws }; keep(k, o); old.set(k, o); } return old.size; };
 window.__slide = async (x, y) => { const g = window.__game; g.session.pos = [x, y]; w.placePlayer(x, y); await step(${1000 / 60}); let gap = 0; const bad = [];
  for (const k of s.cells.keys()) { let o = old.get(k); if (!o) { o = { c: document.createElement('canvas'), at: -1 }; keep(k, o); old.set(k, o); }
   const parts = s.cells.get(k).map((p) => [p, cut(p.r)]).filter((p) => p[1]);
   if (!parts.length) { o.at = s.shadeDraws; continue; }
   if (o.at !== s.shadeDraws) { keep(k, o); o.at = s.shadeDraws; continue; }
   const a = tex(k).getContext(), b = o.c.getContext('2d'); let n = 0;
   for (const [p, r] of parts) { const A = a.getImageData(r[0] - p.u.x, r[1] - p.u.y, r[2], r[3]).data, B = b.getImageData(r[0] - p.u.x, r[1] - p.u.y, r[2], r[3]).data; for (let i = 3; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) > 8) n++; }
   if (n) { gap += n; bad.push(k); } }
  window.__bad = bad; return [gap, s.shades.inView, s.shadeDraws, Math.round(view.x0), Math.round(view.y0)]; };
 const saved = new Map();
 window.__stale = async () => { for (const k of window.__bad) { const t = tex(k), c = t.getSourceImage(), h = document.createElement('canvas'); h.width = c.width; h.height = c.height; h.getContext('2d').drawImage(c, 0, 0); saved.set(k, h); const x = t.getContext(); x.clearRect(0, 0, c.width, c.height); x.drawImage(old.get(k).c, 0, 0); t.refresh(); } await step(0); return 1; };
 window.__right = async () => { for (const [k, h] of saved) { const t = tex(k), x = t.getContext(); x.clearRect(0, 0, h.width, h.height); x.drawImage(h, 0, 0); t.refresh(); } saved.clear(); await step(0); return 1; };
 return 1; })()`;
/** from, to, in tiles */
const SLIDES: [number, number, number, number][] = [
  ...[17, 19, 15, 21, 13, 23, 11, 25].map((y): [number, number, number, number] => [18.5, y + 0.5, 9.5, y + 0.5]),
  ...[12, 8, 15].map((x): [number, number, number, number] => [x + 0.5, 34.5, x + 0.5, 22.5]),
  ...[12, 8].map((x): [number, number, number, number] => [x + 0.5, 2.5, x + 0.5, 12.5]),
];

it('finds where a picture left behind is seen', async () => {
  const local = await serve(resolve('game/dist'));
  const browser = await Browser.launch();
  const began = Date.now();
  try {
    const page = await browser.newPage(DESKTOP_1080);
    const shot = async (): Promise<PNG> => PNG.sync.read(Buffer.from((await (page as unknown as { send(m: string, p: object): Promise<{ data: string }> }).send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await wake(page, local.url, undefined, '&hold=nothreads,wind,water,air,clock,fog,cloud', 'Human');
    await page.eval(`(() => { const g = window.__game, w = g.world; w.skyForce = 'clear'; g.session.pos = [18, 17]; ${stillSceneWrite({ minute: 960 })}; w.placePlayer(18, 17); return 1; })()`);
    for (let i = 0; i < 400; i++) { await sleep(2000); await closeBoxes(page); if (i > 8 && (await page.eval<boolean>('!!window.__painted && window.__painted.settled()'))) break; }
    await page.eval(PAGE);
    await page.eval('window.__step(16)');
    for (const [x0, y0, x1, y1] of SLIDES) {
      if (Date.now() - began > 45 * 60_000) { console.log('no time for the rest'); break; }
      for (let i = 0; i < 6; i++) await page.eval(`window.__slide(${x0}, ${y0})`);
      await page.eval('window.__fresh()');
      const n = Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 8), out: string[] = [];
      let best = 0;
      for (let i = 1; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
        const [gap, seen, , vx, vy] = await page.eval<number[]>(`window.__slide(${x}, ${y})`);
        if (gap! < 100 || gap! < best * 1.2) continue;
        best = gap!;
        await page.eval('window.__stale()');
        const a = await shot();
        await page.eval('window.__right()');
        const b = await shot();
        let px = 0;
        for (let k = 0; k < a.data.length; k += 4) if (a.data[k] !== b.data[k] || a.data[k + 1] !== b.data[k + 1] || a.data[k + 2] !== b.data[k + 2]) px++;
        out.push(`${x.toFixed(2)},${y.toFixed(2)} (view ${vx},${vy}, units ${seen}): ${gap} texels, ${px} px`);
      }
      console.log(`${((Date.now() - began) / 60_000).toFixed(1)} min, slide ${x0},${y0} to ${x1},${y1}: ${out.length ? out.join('; ') : 'nothing'}`);
    }
    console.log('errors', page.errors.length, page.errors.slice(0, 2));
  } finally { await browser.close(); local.server.close(); }
}, 55 * 60_000);
