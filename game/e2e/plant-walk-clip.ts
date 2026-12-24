/**
 * A walk filmed on a stepped clock (1/60 s a step), so the machine's load does not show: she walks over the herb plant on tile 6,8 at noon, `side` right and back, `down` down and up; `right` over the one on tile 22,19, with free ground all round it.
 * Writes OUTDIR/<side|down>.mp4 and its positions (.rec.json). usage: tsx game/e2e/plant-walk-clip.ts DIST OUTDIR side|down|right   (E2E_GPU=1)
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, sleep } from './cdp';
import { closeBoxes, serve, wake } from './frame-probe';
import { DESKTOP_1080 } from './viewports';

const [dist, outDir, way = 'side', dry] = process.argv.slice(2) as [string, string, string?, string?];
const out = `${outDir}/${way}.mp4`;
const START: [number, number] = way === 'down' ? [6, 6] : way === 'right' ? [20, 19] : [4, 8];
// seconds, key held (none: she stands)
const ROUTE: [number, string][] = way === 'right' ? [[1, ''], [1, 'ArrowRight'], [1, '']] : way === 'down' ? [[1, ''], [1.1, 'ArrowDown'], [1, ''], [1.1, 'ArrowUp'], [1, '']] : [[1.5, ''], [1.1, 'ArrowRight'], [1.2, ''], [1.1, 'ArrowLeft'], [1.2, ''], [1.1, 'ArrowRight'], [1.2, ''], [1.1, 'ArrowLeft'], [1.5, '']];
const FPS = 60, dt = 1000 / FPS;
const local = await serve(resolve(dist));
const browser = await Browser.launch();
const pid = (browser as unknown as { proc: { pid: number } }).proc.pid;
console.log('browser pid', pid);
try {
  const page = await browser.newPage(DESKTOP_1080);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 123456789; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
  await wake(page, local.url, 'core/west-bank', `&sky=clear&cloud=0`);
  const rend = String(await page.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; })()`));
  console.log('renderer', rend);
  if (/swiftshader|llvmpipe|software/i.test(rend)) throw new Error('software renderer');
  await page.eval(`(() => { const s = __game.session; s.pos = [${START}]; s.report(s.pos, false, 'walk'); s.state.player.at = [${START}]; __game.world.placePlayer(${START}); s.facing = 'right'; __painted.setMinuteFirstDay(720); return 1; })()`);
  await page.eval(`(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; return 1; })()`);
  await sleep(3000);
  await page.waitFor('window.__painted.deferredDone()', 'the land and its grass', 600_000, false);
  await closeBoxes(page);
  await sleep(4000);
  console.log('at', JSON.stringify(await page.eval(`[__game.session.pos, [__game.world.player.x, __game.world.player.y], __painted.wind, __painted.groundBakes ?? null, __painted.bakeFailed ?? null]`)));
  await page.eval(`(() => { let q = []; let v = performance.now(); window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__step = (d) => { v += d; const cbs = q; q = []; for (const cb of cbs) cb(v); return cbs.length; }; return 1; })()`);
  for (let i = 0; i < FPS * 2; i++) await page.eval(`window.__step(${dt})`);
  // not recorded: she walks from a whole tile to where the clip starts, on the way the first takes walked free (a set place is a tile: from a fraction of one no step is allowed)
  for (const [secs, key] of ('1.5,').split(';').map((l) => l.split(',')).map(([a, k]) => [Number(a), k]) as [number, string][]) {
    if (key) await page.key(key, 'keyDown');
    try { for (let i = 0; i < Math.round(secs * FPS); i++) await page.eval(`window.__step(${dt})`); } finally { if (key) await page.key(key, 'keyUp'); }
  }
  // noon again: from here the day runs on the stepped clock alone, 13 s of it, the same on both sides
  await page.eval('(window.__painted.setMinuteFirstDay(720), 1)');
  // the cut as it is drawn: the first hidden row of every column of her frame, taken from the mask's own fills
  await page.eval(`(() => { const p = __game.painted, was = p.grassCut; window.__cut = null;
    p.grassCut = function (draw) { window.__cut = null; return was.call(this, draw && ((ctx, w, h) => { const rows = new Array(w).fill(h); const fill = ctx.fillRect;
      ctx.fillRect = function (x, y, a, b) { for (let c = x; c < x + a; c++) if (c >= 0 && c < w) rows[c] = Math.min(rows[c], y); return fill.call(this, x, y, a, b); };
      try { draw(ctx, w, h); } finally { delete ctx.fillRect; } window.__cut = rows; })); }; return 1; })()`);
  const row = `(() => { const w = __game.world, c = w.cameras.main, p = w.player; return [p.x, p.y, (p.x - c.worldView.x) * c.zoom, (p.y - c.worldView.y) * c.zoom, c.zoom, document.querySelectorAll('.dialog,.story-box').length, w.body.x / 64, w.body.y / 64, p.texture.key, p.frame.name, window.__cut ? window.__cut.join(' ') : '']; })()`;
  const raw = page as unknown as { send<R>(m: string, p?: object): Promise<R> };
  const shot = async (): Promise<Buffer> => Buffer.from((await raw.send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
  mkdirSync(resolve(out, '..'), { recursive: true });
  const ff = dry ? undefined : spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '12', '-threads', '3', resolve(out)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = ff && new Promise<number | null>((ok) => ff.on('close', ok));
  const rows: { key: string; at: (number | string)[] }[] = [];
  const t0 = Date.now();
  let n = 0;
  for (const [secs, key] of ROUTE) {
    if (key) await page.key(key, 'keyDown');
    try {
      for (let i = 0; i < Math.round(secs * FPS); i++, n++) {
        await page.eval(`window.__step(${dt})`);
        rows.push({ key, at: await page.eval<(number | string)[]>(row) });
        if (ff) { const b = await shot(); if (!ff.stdin.write(b)) await new Promise((ok) => ff.stdin.once('drain', ok)); }
        else if (n % 60 === 30) writeFileSync(`${resolve(out)}.${String(n).padStart(4, '0')}.png`, await shot());
        if (n % 120 === 0) console.log('frame', n, ((Date.now() - t0) / 1000).toFixed(0), 's', JSON.stringify(rows.at(-1)));
      }
    } finally { if (key) await page.key(key, 'keyUp'); }
    console.log('leg', secs, key || 'stands', JSON.stringify(rows.at(-1)!.at.map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : String(v).slice(0, 24)))));
  }
  if (ff) { ff.stdin.end(); console.log('ffmpeg', await ended); }
  writeFileSync(`${resolve(out)}.rec.json`, JSON.stringify({ fps: FPS, route: ROUTE, start: START, rows }));
  console.log('frames', n, 'errors', JSON.stringify(page.errors.slice(0, 5)));
} finally { await browser.close(); local.server.close(); }
